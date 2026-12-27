import asyncio
import hashlib
import hmac
import json
import time

import httpx
import pytest

from app.api import deps
from app.core import db, limits
from app.core.config import config
from app.core.security import norm_any, norm_phone
from app.main import bootstrap
from app.services import backup, hooks, reqlog, sms, worker

from .conftest import bal, boss, client, make, until


def auth(k, **h):
    return {"authorization": f"Bearer {k}", **h}


async def send(u, key=None, to="+998901234567", code="482913", **h):
    async with client() as c:
        return await c.post("/api/v1/telegram/send", json={"to": to, "code": code}, headers=auth(key or u.live, **h))


async def callback(body, token="tok-test", ts=None):
    raw, ts = json.dumps(body).encode(), str(ts or int(time.time()))
    sig = hmac.new(hashlib.sha256(token.encode()).digest(), ts.encode() + b"\n" + raw, hashlib.sha256).hexdigest()
    async with client() as c:
        return await c.post("/hooks/telegram-gateway", content=raw, headers={"x-request-timestamp": ts, "x-request-signature": sig})


@pytest.mark.parametrize("v,out", [("90 123 45 67", "+998901234567"), ("998901234567", "+998901234567"), ("+998 (90) 123-45-67", "+998901234567"), ("+79991234567", None), ("12", None), ("+998001234567", None), ("abc901234567", None)])
def test_phone(v, out):
    assert norm_phone(v) == out


async def test_send_deliver_and_money(tg):
    u = await make(tg)
    r = await send(u)
    assert r.status_code == 202 and r.json()["status"] == "queued" and r.json()["price"] == 160
    mid = r.json()["id"]
    m = await until(mid, "sent")
    assert tg.sent[0]["code"] == "482913" and tg.sent[0]["phone_number"] == "+998901234567" and m["code"] is None
    assert await bal(u.id) == 9840
    assert (await callback({"request_id": m["provider_id"], "delivery_status": {"status": "delivered", "updated_at": int(time.time())}})).status_code == 200
    assert (await until(mid, "delivered"))["delivered_at"]
    # eski hisobot holatni orqaga qaytarmaydi
    await callback({"request_id": m["provider_id"], "delivery_status": {"status": "expired", "updated_at": 1}})
    assert (await until(mid, "delivered"))["refunded"] is False and await bal(u.id) == 9840


async def test_refunds_once(tg):
    u = await make(tg)
    m = await until((await send(u)).json()["id"], "sent")
    for _ in range(3):
        await callback({"request_id": m["provider_id"], "delivery_status": {"status": "expired", "updated_at": int(time.time())}})
    assert (await until(m["id"], "failed"))["error"] == "not_delivered" and await bal(u.id) == 10_000
    tg.error = "PHONE_NUMBER_NOT_FOUND"
    m = await until((await send(u, to="+998901234568")).json()["id"], "failed")
    assert m["error"] == "no_telegram" and await bal(u.id) == 10_000


async def test_timeout_never_sends_twice(tg):
    u = await make(tg)
    tg.raise_ = httpx.ReadTimeout("x")
    m = await until((await send(u)).json()["id"], "failed")
    assert m["attempts"] == 1 and await bal(u.id) == 10_000
    tg.raise_ = httpx.ConnectError("x")
    mid = (await send(u, to="+998901234569")).json()["id"]
    await asyncio.sleep(0.2)
    tg.raise_ = None
    assert (await until(mid, "sent"))["attempts"] == 2 and sum(b["phone_number"] == "+998901234569" for b in tg.sent) == 1


async def test_idempotency(tg):
    u = await make(tg)
    rs = await asyncio.gather(*(send(u, **{"idempotency-key": "k1"}) for _ in range(8)))
    ids = {r.json().get("id") for r in rs if r.status_code < 300}
    assert len(ids) == 1
    assert (await send(u, **{"idempotency-key": "k1"})).status_code == 200
    assert (await send(u, code="1111", **{"idempotency-key": "k1"})).json()["error"] == "idempotency_mismatch"
    mid = ids.pop()
    await until(mid, "sent")
    assert sum(b["payload"] == mid for b in tg.sent) == 1 and await bal(u.id) == 9840


async def test_balance_never_negative(tg):
    u = await make(tg, balance=500)  # faqat 3 taga yetadi
    rs = await asyncio.gather(*(send(u, to=f"+99890200{i:04d}") for i in range(12)))
    assert sorted(r.status_code for r in rs) == [202] * 3 + [402] * 9
    assert await bal(u.id) == 20


async def test_guards(tg):
    u = await make(tg, verified=False)
    assert (await send(u)).json()["error"] == "not_verified"
    assert (await send(u, "mz_live_yoq")).status_code == 401
    assert (await send(u, to="123")).json()["error"] == "phone_invalid"
    assert (await send(u, code="12a4")).json()["error"] == "code_invalid"
    async with client() as c:
        r = await c.post("/api/v1/telegram/send", json={"to": "+998901234567"}, headers=auth(u.live))
        assert r.status_code == 400 and r.json()["field"] == "code"
        assert (await c.post("/api/v1/telegram/send", content=b"x" * 70_000, headers=auth(u.live))).status_code in (400, 413)
        assert (await c.get("/api/panel/me")).status_code == 401
    u2 = await make(tg)
    for want in (202, 202, 429):
        assert (await send(u2)).status_code == want


async def test_daily_limit(tg):
    u, a = await make(tg), await boss()
    await a.post(f"/api/admin/users/{u.id}/limit", json={"daily_limit": 1})
    assert (await send(u)).status_code == 202
    assert (await send(u, to="+998901234571")).json()["error"] == "limit_reached"
    assert await bal(u.id) == 9840


async def test_test_mode_free(tg):
    u = await make(tg, verified=False, balance=0)
    ok, no = (await send(u, u.test)).json()["id"], (await send(u, u.test, to="+998900000001")).json()["id"]
    await until(ok, "delivered")
    assert (await until(no, "failed"))["error"] == "test"
    assert tg.sent == [] and await bal(u.id) == 0
    async with client() as c:
        assert (await c.get(f"/api/v1/messages/{ok}", headers=auth(u.test))).json()["status"] == "delivered"
        assert (await c.get(f"/api/v1/messages/{ok}", headers=auth(u.live))).status_code == 404


async def test_callback_signature(tg):
    b = {"request_id": "r1", "delivery_status": {"status": "read"}}
    assert (await callback(b, token="boshqa")).status_code == 403
    assert (await callback(b, ts=int(time.time()) - 5000)).status_code == 403


async def test_isolation_and_roles(tg):
    a, b = await make(tg), await make(tg)
    mid = (await send(a)).json()["id"]
    b.c.headers["x-project"] = str(a.project)
    assert (await b.c.get("/api/panel/messages")).status_code == 404
    b.c.headers["x-project"] = str(b.project)
    assert (await b.c.get(f"/api/panel/messages/{mid}")).status_code == 404
    for path in ("overview", "users", f"users/{a.id}", "messages", "tickets", "settings", "audit"):
        assert (await b.c.get(f"/api/admin/{path}")).status_code == 403
    assert (await b.c.post(f"/api/admin/users/{b.id}/balance", json={"amount": 999, "note": "oʻzimga", "key": "12345678"})).status_code == 403
    r = await a.c.post("/api/panel/projects", json={"name": "Yangi"}, headers={"x-panel": "0"})
    assert r.status_code == 403  # boshqa saytdan yuborilgan soʻrov


async def test_key_and_block(tg):
    u, a = await make(tg), await boss()
    assert (await send(u)).status_code == 202
    k = [x for x in (await u.c.get("/api/panel/keys")).json() if x["mode"] == "live"][0]
    assert u.live not in json.dumps(k) and "••••" in k["mask"]
    assert (await u.c.delete(f"/api/panel/keys/{k['id']}")).status_code == 200
    assert (await send(u)).status_code == 401
    await a.post(f"/api/admin/users/{u.id}/block", json={"blocked": True, "reason": "sinov"})
    assert (await u.c.get("/api/panel/me")).status_code == 401
    assert (await send(u, u.test)).json()["error"] == "blocked"
    assert (await u.c.post("/api/auth/login", json={"phone": u.phone, "password": "parol1234"})).json()["error"] == "blocked"


async def test_admin_money(tg):
    u, a = await make(tg, balance=0), await boss()
    b = {"amount": 50_000, "note": "naqd toʻladi", "key": "oyna-1-abc"}
    rs = await asyncio.gather(*(a.post(f"/api/admin/users/{u.id}/balance", json=b) for _ in range(4)))
    assert sorted(r.status_code for r in rs) == [200, 409, 409, 409] and await bal(u.id) == 50_000
    r = await a.post(f"/api/admin/users/{u.id}/balance", json={"amount": -60_000, "note": "xato", "key": "oyna-2-abc"})
    assert r.status_code == 400 and await bal(u.id) == 50_000
    d = (await a.get(f"/api/admin/users/{u.id}")).json()
    assert d["ledger"][0]["amount"] == 50_000 and d["ledger"][0]["admin"] == "MIZAN"
    assert (await a.get("/api/admin/audit")).json()["items"][0]["action"] == "balance"
    with pytest.raises(Exception, match="ozgartirilmaydi|zgartirilmaydi"):
        await db.pool().execute("UPDATE ledger SET amount=1 WHERE user_id=$1", u.id)


async def test_login_and_reset(tg):
    u = await make(tg)
    c = client()
    for p in ("+998939999999", u.phone):
        assert (await c.post("/api/auth/login", json={"phone": p, "password": "notogri1"})).json()["message"] == "Raqam yoki parol notoʻgʻri."
    assert (await c.post("/api/auth/signup", json={"phone": "+998901239999", "password": "parol1234", "name": "Al", "surname": "Va", "age": 20, "purpose": "xx", "code_id": "soxta"})).json()["error"] == "code_invalid"
    from app.core import limits
    limits.reset()
    cid = (await c.post("/api/auth/code", json={"phone": u.phone, "purpose": "reset"})).json()["id"]
    for _ in range(5):
        assert (await c.post("/api/auth/code/check", json={"id": cid, "code": "000"})).status_code == 400
    assert (await c.post("/api/auth/code/check", json={"id": cid, "code": tg.code(u.phone)})).status_code == 400  # 5 urinish tugadi
    limits.reset()
    cid = (await c.post("/api/auth/code", json={"phone": u.phone, "purpose": "reset"})).json()["id"]
    await c.post("/api/auth/code/check", json={"id": cid, "code": tg.code(u.phone)})
    assert (await c.post("/api/auth/reset", json={"phone": u.phone, "password": "yangi1234", "code_id": cid})).status_code == 200
    deps.forget()
    assert (await u.c.get("/api/panel/me")).status_code == 401 and (await c.get("/api/panel/me")).status_code == 200
    assert (await c.post("/api/auth/reset", json={"phone": u.phone, "password": "yana12345", "code_id": cid})).status_code == 400


async def test_panel_reads(tg):
    u, a = await make(tg), await boss()
    mid = (await u.c.post("/api/panel/messages", json={"to": "901234567", "code": "123456"})).json()["id"]
    await send(u, to="+998901234500")
    await until(mid, "sent")
    await reqlog.flush()
    for p in ("home", "stats?days=30", "messages?status=kutilmoqda&q=9012", "logs", "ledger", "ledger?kind=sarf", "webhook", "tickets", "keys"):
        r = await u.c.get(f"/api/panel/{p}")
        assert r.status_code == 200, (p, r.text)
    lg = (await u.c.get("/api/panel/logs")).json()["items"][0]
    assert lg["request"]["code"] == "4••••3" and lg["status"] == 202
    assert (await u.c.post("/api/panel/tickets", json={"topic": "Boshqa", "body": "Kod kelmayapti, yordam bering"})).status_code == 200
    t = (await a.get("/api/admin/tickets")).json()
    await a.post(f"/api/admin/tickets/{t[-1]['id']}", json={"reply": "Hal qildik"})
    assert (await u.c.get("/api/panel/tickets")).json()[0]["reply"] == "Hal qildik"
    for p in ("overview", "users?q=Ali&f=tasdiqlangan", "users?q=%25", "messages", "tickets?open=false", "settings", "audit"):
        r = await a.get(f"/api/admin/{p}")
        assert r.status_code == 200, (p, r.text)
    pw = (await a.post(f"/api/admin/users/{u.id}/password")).json()["password"]
    assert (await client().post("/api/auth/login", json={"phone": u.phone, "password": pw})).status_code == 200


async def test_webhook(tg, monkeypatch):
    u = await make(tg)
    assert (await u.c.put("/api/panel/webhook", json={"url": "http://sayt.uz/x"})).status_code == 400
    assert (await u.c.put("/api/panel/webhook", json={"url": "https://sayt.uz/x"})).status_code == 200
    got = []

    async def fake(url, secret, event, payload):
        got.append((url, event, payload))
        return 200, "", 5.0
    monkeypatch.setattr(hooks, "post", fake)
    mid = (await send(u, u.test)).json()["id"]
    await until(mid, "delivered")
    for _ in range(40):
        if got:
            break
        await asyncio.sleep(0.05)
    assert got[0][1] == "message.delivered" and got[0][2]["id"] == mid and "code" not in got[0][2]


async def test_webhook_no_private_network():
    for u in ("https://127.0.0.1.nip.io/", "https://10.0.0.5/", "https://169.254.169.254/latest", "https://localhost.localdomain/"):
        code, err, _ = await hooks.post(u, "s", "e", {})
        assert code is None and err


async def test_stuck_is_refunded(tg):
    u = await make(tg)
    tg.raise_ = httpx.ConnectError("x")
    mid = (await send(u)).json()["id"]
    await asyncio.sleep(0.15)
    await db.pool().execute("UPDATE messages SET status='sending', next_at=now()-interval '1 second' WHERE id=$1", mid)
    await worker.step_stuck()
    assert (await until(mid, "failed"))["refunded"] and await bal(u.id) == 10_000


async def test_signup_by_sms(tg, devsms):
    c, ph = client(), "+998977001122"
    assert (await c.get("/api/auth/config")).json() == {"codes": True, "via": "sms", "signup_open": True}
    cid = (await c.post("/api/auth/code", json={"phone": ph, "purpose": "signup"})).json()["id"]
    s = devsms.sent[-1]
    assert (s["phone"], s["type"], s["template_type"]) == ("998977001122", "universal_otp", 3) and not tg.sent
    body = {"phone": ph, "password": "parol1234", "name": "Ali", "surname": "Valiyev", "age": 25, "purpose": "Sinov", "code_id": cid}
    assert (await c.post("/api/auth/signup", json=body)).status_code == 400  # kodsiz ochilmaydi
    assert (await c.post("/api/auth/code/check", json={"id": cid, "code": s["otp_code"]})).status_code == 200
    assert (await c.post("/api/auth/signup", json=body)).status_code == 200
    limits.reset()
    assert (await c.post("/api/auth/code", json={"phone": ph, "purpose": "reset"})).status_code == 200 and devsms.sent[-1]["template_type"] == 2


async def test_sms_errors(tg, devsms):
    c, a = client(), await boss()
    devsms.reply = (400, {"success": False, "error": "Balansda yetarli mablagʻ yoʻq"})
    r = await c.post("/api/auth/code", json={"phone": "+998977001133", "purpose": "signup"})
    assert r.status_code >= 500 and "mablag" not in r.text  # sabab faqat adminga
    assert "mablag" in (await a.get("/api/admin/overview")).json()["sms_error"]
    for i, (rep, exc) in enumerate([((400, {"success": False, "error": "nomaʼlum", "charged": True}), None), (None, httpx.ReadTimeout("t"))]):
        devsms.reply, devsms.raise_ = rep, exc  # natija noma'lum: SMS yetgan bo'lishi mumkin, kod ishlayversin
        cid = (await c.post("/api/auth/code", json={"phone": f"+99897700114{i}", "purpose": "signup"})).json()["id"]
        assert (await c.post("/api/auth/code/check", json={"id": cid, "code": devsms.sent[-1]["otp_code"]})).status_code == 200


async def test_backup(monkeypatch, tmp_path):
    monkeypatch.setattr(config(), "backup_dir", str(tmp_path))
    for i in range(20):
        (tmp_path / f"devs-2020-01-{i + 1:02}.dump").write_bytes(b"x")
    f = await backup.run()
    assert f and f.read_bytes()[:5] == b"PGDMP" and f.stat().st_mode & 0o77 == 0
    assert len(list(tmp_path.glob("devs-*.dump"))) == 14 and f.exists()


async def test_production_needs_codes(monkeypatch):
    monkeypatch.setattr(config(), "telegram_gateway_token", "")
    monkeypatch.setattr(config(), "environment", "production")
    c, b = client(), {"phone": "+998977005566", "password": "parol1234", "name": "Ali", "surname": "Valiyev", "age": 25, "purpose": "Sinov"}
    assert (await c.get("/api/auth/config")).json()["signup_open"] is False
    assert (await c.post("/api/auth/signup", json=b)).status_code == 403


async def test_admin_phone_not_hijacked(monkeypatch):
    """Admin raqamini begona odam oldinroq kodsiz ochib qo'ysa, admin huquqi unga o'tmaydi."""
    monkeypatch.setattr(config(), "telegram_gateway_token", "")
    c, ph = client(), "+998977005577"
    b = {"phone": ph, "password": "begona1234", "name": "Ali", "surname": "Valiyev", "age": 25, "purpose": "Sinov"}
    assert (await c.post("/api/auth/signup", json=b)).status_code == 200
    monkeypatch.setattr(config(), "admin_phone", ph)
    monkeypatch.setattr(config(), "admin_password", "")
    await bootstrap()
    assert (await c.get("/api/admin/overview")).status_code == 403
    monkeypatch.setattr(config(), "admin_password", "egasi-parol-1")
    await bootstrap()
    assert (await c.get("/api/panel/me")).status_code == 401
    assert (await c.post("/api/auth/login", json={"phone": ph, "password": "begona1234"})).status_code == 400
    assert (await c.post("/api/auth/login", json={"phone": ph, "password": "egasi-parol-1"})).status_code == 200
    assert (await c.get("/api/admin/overview")).status_code == 200


@pytest.mark.parametrize("v,out", [("+7 999 123-45-67", "+79991234567"), ("90 123 45 67", "+998901234567"), ("79991234567", None), ("+998001234567", None), ("+0123456789", None), ("+123", None), ("+1234567890123456", None)])
def test_recipient_any_country(v, out):
    assert norm_any(v) == out


async def test_telegram_abroad_sms_not(tg, request):
    u = await make(tg)
    devsms = request.getfixturevalue("devsms")
    m = (await send(u, to="+79991234567")).json()
    assert m["to"] == "+79991234567" and (await until(m["id"], "sent", "delivered"))["phone"] == "+79991234567"
    n = len(devsms.sent)
    r = await u.c.post("/api/auth/code", json={"phone": "+79991234567", "purpose": "signup"})
    assert r.status_code == 400
    with pytest.raises(sms.SmsError):
        await sms.send("+79991234567", "123456", "signup")
    assert len(devsms.sent) == n
