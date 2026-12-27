import asyncio
import base64
import datetime as dt
import hashlib
import hmac
import ipaddress
import json
import time
from pathlib import Path
from urllib.parse import quote

import httpx
import pytest
from starlette.requests import Request

from app.api import deps
from app.core import db, geo, limits
from app.core.config import config
from app.core.security import norm_any, norm_phone
from app.main import bootstrap
from app.services import backup, hooks, payments, reqlog, settings, sms, trace, worker
from app.services.messages import TZ

from .conftest import bal, boss, client, make, until

JPG = b"\xff\xd8\xff\xe0\x00\x04ab\xff\xc0\x00\x11\x08\x01\x00\x01\x00" + b"x" * 20  # 256x256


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


async def test_guards(tg, monkeypatch):
    u = await make(tg, verified=False)
    settings.drop()
    with monkeypatch.context() as x:
        x.setitem(settings.DEFAULTS, "require_verify", True)
        assert (await send(u)).json()["error"] == "not_verified"
    settings.drop()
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


@pytest.fixture
def pay(monkeypatch):
    for k, v in {"payme_merchant_id": "m1", "payme_key": "pk", "click_service_id": "77", "click_merchant_id": "88", "click_secret_key": "ck"}.items():
        monkeypatch.setattr(config(), k, v)


async def rpc(method, key="pk", **params):
    async with client() as c:
        return (await c.post("/hooks/payme", json={"id": 5, "method": method, "params": params}, headers={"authorization": "Basic " + base64.b64encode(f"Paycom:{key}".encode()).decode()})).json()


async def invoice(u, provider, amount=50_000):
    r = await u.c.post("/api/panel/payments", json={"provider": provider, "amount": amount})
    assert r.status_code == 200, r.text
    return r.json()


async def test_payme(tg, pay):
    u = await make(tg, balance=0)
    i = await invoice(u, "payme")
    assert f"ac.invoice={i['id']};a=5000000" in base64.b64decode(i["url"].rsplit("/", 1)[1]).decode()
    acc, t = {"invoice": str(i["id"])}, int(time.time() * 1000)
    assert (await rpc("CheckPerformTransaction", key="x", amount=5_000_000, account=acc))["error"]["code"] == -32504
    assert (await rpc("CheckPerformTransaction", amount=5_000_001, account=acc))["error"]["code"] == -31001
    assert (await rpc("CheckPerformTransaction", amount=5_000_000, account={"invoice": "1"}))["error"]["code"] == -31050
    assert (await rpc("CheckPerformTransaction", amount=5_000_000, account=acc))["result"] == {"allow": True}
    new = {"id": f"t{i['id']}", "time": t, "amount": 5_000_000, "account": acc}
    a = await rpc("CreateTransaction", **new)
    assert a["result"] == {"create_time": t, "transaction": str(i["id"]), "state": 1} and a == await rpc("CreateTransaction", **new)
    assert (await rpc("CreateTransaction", **{**new, "id": "boshqa"}))["error"]["code"] == -31051
    assert await bal(u.id) == 0
    done = await asyncio.gather(*(rpc("PerformTransaction", id=new["id"]) for _ in range(5)))  # takror so'rov
    assert all(d == done[0] and d["result"]["state"] == 2 for d in done) and await bal(u.id) == 50_000
    assert (await u.c.get(f"/api/panel/payments/{i['id']}")).json()["status"] == "paid"
    assert [x["account"]["invoice"] for x in (await rpc("GetStatement", **{"from": t, "to": t}))["result"]["transactions"]] == [str(i["id"])]
    c = await rpc("CancelTransaction", id=new["id"], reason=5)
    assert c["result"]["state"] == -2 and c == await rpc("CancelTransaction", id=new["id"], reason=5) and await bal(u.id) == 0
    assert (await rpc("CheckTransaction", id=new["id"]))["result"]["reason"] == 5
    assert (await rpc("PerformTransaction", id=new["id"]))["error"]["code"] == -31008
    assert (await rpc("CheckTransaction", id="yoq"))["error"]["code"] == -31003


async def test_payme_spent_money_not_returned(tg, pay):
    u = await make(tg, balance=0)
    i = await invoice(u, "payme")
    await rpc("CreateTransaction", id=f"s{i['id']}", time=int(time.time() * 1000), amount=5_000_000, account={"invoice": str(i["id"])})
    await rpc("PerformTransaction", id=f"s{i['id']}")
    assert (await send(u)).status_code == 202
    assert (await rpc("CancelTransaction", id=f"s{i['id']}", reason=5))["error"]["code"] == -31007
    assert await bal(u.id) == 50_000 - 160


async def click_call(step, i, trans, secret="ck", amount="50000.00", error="0", prep=None):
    f = {"click_trans_id": trans, "service_id": "77", "click_paydoc_id": "1", "merchant_trans_id": str(i["id"]), "amount": amount, "action": "1" if step == "complete" else "0", "error": error, "error_note": "", "sign_time": "2026-12-27 12:00:00"}
    if step == "complete":
        f["merchant_prepare_id"] = str(prep or i["id"])
    f["sign_string"] = hashlib.md5((trans + "77" + secret + f["merchant_trans_id"] + f.get("merchant_prepare_id", "") + amount + f["action"] + f["sign_time"]).encode()).hexdigest()
    async with client() as c:
        return (await c.post(f"/hooks/click/{step}", data=f)).json()


async def test_click(tg, pay):
    u = await make(tg, balance=0)
    i = await invoice(u, "click")
    assert f"transaction_param={i['id']}" in i["url"] and "amount=50000.00" in i["url"]
    assert (await click_call("prepare", i, "c1", secret="x"))["error"] == -1
    assert (await click_call("prepare", i, "c1", amount="1.00"))["error"] == -2
    assert (await click_call("prepare", {"id": 5}, "c1"))["error"] == -5
    assert (await click_call("complete", i, "c1"))["error"] == -6
    assert (await click_call("prepare", i, "c1"))["merchant_prepare_id"] == i["id"]
    assert (await click_call("prepare", i, "c2"))["error"] == 0  # qayta urinish
    assert (await click_call("complete", i, "c1"))["error"] == -6 and await bal(u.id) == 0
    r = await asyncio.gather(*(click_call("complete", i, "c2") for _ in range(4)))
    assert sorted(x["error"] for x in r) == [-4, -4, -4, 0] and await bal(u.id) == 50_000
    j = await invoice(u, "click")
    await click_call("prepare", j, "c3")
    assert (await click_call("complete", j, "c3", error="-5017"))["error"] == -9 and await bal(u.id) == 50_000
    assert (await click_call("complete", j, "c3"))["error"] == -9 and await bal(u.id) == 50_000


async def test_pay_guards(tg, pay):
    u, v = await make(tg, balance=0), await make(tg, balance=0)
    for body in ({"provider": "payme", "amount": 9_999}, {"provider": "payme", "amount": 10_000_001}, {"provider": "alif", "amount": 50_000}):
        assert (await u.c.post("/api/panel/payments", json=body)).status_code == 400
    i = await invoice(u, "payme")
    assert (await v.c.get(f"/api/panel/payments/{i['id']}")).status_code == 404
    await db.pool().execute("UPDATE payments SET created_at=now()-interval '2 days' WHERE id=$1", i["id"])
    assert (await rpc("CheckPerformTransaction", amount=5_000_000, account={"invoice": str(i["id"])}))["error"]["code"] == -31052
    await payments.step_expire()
    assert (await u.c.get(f"/api/panel/payments/{i['id']}")).json()["status"] == "expired"
    assert (await (await boss()).get("/api/admin/payments?status=bekor")).json()["items"][0]["id"] == i["id"]
    assert (await u.c.get("/api/admin/payments")).status_code == 403


async def test_hour_and_month_limits(tg):
    u = await make(tg)
    cfg = {"hourly_limit": 50, "daily_limit": 100, "monthly_limit": 2000}
    assert settings.limits_of(cfg, None) == {"hour": 50, "day": 100, "month": 2000}
    assert settings.limits_of(cfg, 5000) == {"hour": 2500, "day": 5000, "month": 100_000}
    assert settings.limits_of(cfg, 0)["hour"] == 0
    await db.pool().execute("UPDATE users SET daily_limit=8 WHERE id=$1", u.id)  # soatiga 2, oyiga 120
    assert [(await send(u, to=f"+99890111223{i}")).status_code for i in range(3)] == [202, 202, 403]
    r = await send(u, to="+998901112239")
    assert r.json()["error"] == "limit_reached" and "Soatlik" in r.json()["message"] and int(r.headers["retry-after"]) <= 3600
    await db.pool().execute("UPDATE daily_usage SET hour=-1, n=1 WHERE user_id=$1", u.id)  # keyingi soat
    first = dt.datetime.now(TZ).date().replace(day=1)
    await db.pool().execute("INSERT INTO daily_usage (user_id,day,n) VALUES ($1,$2,130) ON CONFLICT (user_id,day) DO UPDATE SET n=130", u.id, first if first != dt.datetime.now(TZ).date() else first + dt.timedelta(days=1))
    assert "Oylik" in (await send(u, to="+998901112238")).json()["message"]
    me = (await u.c.get("/api/panel/me")).json()["limit"]
    assert (me["max"], me["hour"], me["month"]) == (8, 2, 120) and me["used_month"] >= 130
    assert await bal(u.id) == 10_000 - 2 * 160  # rad etilganlari uchun pul yechilmadi


@pytest.mark.parametrize("peer,xff,cf,out", [
    ("172.18.0.2", "5.5.5.5, 84.54.70.9", "", "84.54.70.9"),               # odam o'zi yozgan 5.5.5.5 o'tmaydi
    ("172.18.0.2", "5.5.5.5, 84.54.70.9, 162.158.1.1", "84.54.70.9", "84.54.70.9"),  # Cloudflare orqali
    ("172.18.0.2", "84.54.70.9", "1.1.1.1", "84.54.70.9"),                 # Cloudflare'siz kelgan soxta sarlavha
    ("172.18.0.2", "84.54.70.9, 162.158.1.1, 10.0.0.4", "84.54.70.9", "84.54.70.9"),
    ("172.18.0.2", "10.0.0.4", "84.54.70.9", "84.54.70.9"),
    ("172.18.0.2", "2a02:4780:1:2:3:4:5:6", "", "2a02:4780:1:2::/64"),
])
def test_client_ip(monkeypatch, peer, xff, cf, out):
    monkeypatch.setattr(config(), "trusted_proxies", 1)
    h = [(b"x-forwarded-for", xff.encode()), (b"cf-connecting-ip", cf.encode())]
    assert deps.ip_of(Request({"type": "http", "headers": h, "client": (peer, 1)})) == out


async def test_devices_and_same_ip(tg):
    u = await make(tg)
    cs = [client() for _ in range(12)]
    for i, c in enumerate(cs):
        limits.reset()
        assert (await c.post("/api/auth/login", json={"phone": u.phone, "password": "parol1234"})).status_code == 200, i
    deps.forget()
    assert len((await cs[-1].get("/api/panel/me/sessions")).json()) == 10 and (await cs[0].get("/api/panel/me")).status_code == 401
    assert (await cs[-1].post("/api/panel/me/sessions/close")).status_code == 200
    assert (await cs[-2].get("/api/panel/me")).status_code == 401
    assert [x["current"] for x in (await cs[-1].get("/api/panel/me/sessions")).json()] == [True]
    assert (await (await boss()).get(f"/api/admin/users/{u.id}")).json()["user"]["same_ip"] >= 1


async def test_password_guessing(tg):
    u = await make(tg)
    r = [(await client().post("/api/auth/login", json={"phone": u.phone, "password": f"xato{i}abcd"})).status_code for i in range(10)]
    assert r[:8] == [400] * 8 and r[8:] == [429] * 2


async def test_unverified_and_multi_accounts(tg):
    adm, old = await boss(), await settings.get()
    assert settings.limits_of(settings.DEFAULTS, None, False) == {"hour": 100, "day": 300, "month": 3000}
    assert (await adm.put("/api/admin/settings", json={**old, "basic_hourly": 9, "basic_daily": 4})).json()["field"] == "basic_daily"
    assert (await adm.put("/api/admin/settings", json={**old, "basic_hourly": 3, "basic_daily": 4})).status_code == 200
    try:
        a, b, c = await make(tg, verified=False), await make(tg, verified=False), await make(tg, verified=False)
        assert [(await send(a, to=f"+9989022233{i:02}")).status_code for i in range(4)] == [202] * 3 + [403]
        dev = await db.pool().fetchval("SELECT device FROM users WHERE id=$1", a.id)
        assert len(dev) == 32 and dev != await db.pool().fetchval("SELECT device FROM users WHERE id=$1", b.id)
        await db.pool().execute("UPDATE users SET device=$1 WHERE id=ANY($2)", dev, [b.id, c.id])  # shu odamning boshqa hisoblari
        assert (await send(b, to="+998902224400")).status_code == 202
        r = await send(c, to="+998902225500")
        assert r.status_code == 403 and "umumiy limit" in r.json()["message"] and await bal(c.id) == 10_000
        assert {x["id"] for x in (await adm.get(f"/api/admin/users/{c.id}")).json()["kin"]} >= {a.id, b.id}
        assert c.id in [x["id"] for x in (await adm.get("/api/admin/users?f=shubhali")).json()["items"]]
        await adm.post(f"/api/admin/users/{c.id}/verify", json={"ok": True})  # tasdiqlangach o'z limiti ochiladi
        assert (await send(c, to="+998902225500")).status_code == 202
    finally:
        await adm.put("/api/admin/settings", json=old)


async def test_devices_trace_and_block(tg):
    u, adm = await make(tg), await boss()
    await send(u)
    await u.c.get("/api/panel/me", headers={"x-tz": "Europe/Berlin", "user-agent": "Mozilla iPhone Safari"})
    await trace.flush()
    d = (await adm.get(f"/api/admin/users/{u.id}")).json()
    assert {x["kind"] for x in d["access"]} == {"api", "panel"} and any(x["odd_tz"] for x in d["access"]) and "device" not in d["user"]
    assert d["projects"][0]["about"] and await db.pool().fetchval("SELECT ip FROM messages WHERE user_id=$1", u.id) == "127.0.0.1"
    dev = await db.pool().fetchval("SELECT device FROM users WHERE id=$1", u.id)
    # hisob bloklansa, shu qurilmadan boshqa raqam bilan ham ochib bo'lmaydi; cookie o'chirilsa ham
    assert (await adm.post(f"/api/admin/users/{u.id}/block", json={"blocked": True, "reason": "firibgarlik"})).status_code == 200
    new = {"phone": "+998935999001", "purpose": "signup"}
    r = await u.c.post("/api/auth/code", json=new)
    assert r.status_code == 403 and r.json()["error"] == "device_blocked" and dev[:8].upper() in r.json()["message"]
    assert (await client().post("/api/auth/code", json=new, headers={"x-device": dev})).json()["error"] == "device_blocked"
    assert (await adm.get("/api/admin/devices")).json()[0]["reason"] == "firibgarlik"
    assert (await adm.post("/api/admin/devices/open", json={"device": dev[:8].upper()})).status_code == 200
    limits.reset()
    assert (await u.c.post("/api/auth/code", json=new)).status_code == 200


async def test_guessing_blocks_device_and_many_accounts(tg):
    c = client()
    c.cookies.set("mizan_dev", "a" * 32)
    for i in range(26):
        r = await c.post("/api/auth/login", json={"phone": f"+9989150000{i:02}", "password": "xato1234"})
    assert r.json()["error"] == "device_blocked"
    assert (await c.post("/api/auth/code", json={"phone": "+998935999002", "purpose": "signup"})).json()["error"] == "device_blocked"
    x = [await make(tg, balance=0) for _ in range(3)]
    await db.pool().execute("UPDATE users SET device=$1 WHERE id=ANY($2)", "b" * 32, [i.id for i in x])
    c = client()
    c.cookies.set("mizan_dev", "b" * 32)
    r = await c.post("/api/auth/code", json={"phone": "+998935999003", "purpose": "signup"})
    assert r.status_code == 403 and "koʻp hisob" in r.json()["message"]


async def test_project_info_required(tg):
    u = await make(tg)
    await db.pool().execute("UPDATE projects SET about='' WHERE id=$1", u.project)
    r = await send(u)
    assert r.json()["error"] == "project_info" and await bal(u.id) == 10_000
    assert (await u.c.put("/api/panel/project", json={"name": "Bot", "about": "qisqa"})).json()["field"] == "about"


async def test_only_uzbekistan(tg, monkeypatch):
    settings.drop()
    monkeypatch.setattr(config(), "trusted_proxies", 1)
    c, uz, us = client(), {"x-forwarded-for": "84.54.70.9"}, {"x-forwarded-for": "8.8.8.8"}
    assert (await c.get("/api/auth/config", headers=uz)).status_code == 200
    r = await c.get("/api/auth/config", headers=us)
    assert r.status_code == 403 and r.json()["error"] == "region_blocked"
    r = await c.get("/balans", headers=us)
    assert r.status_code == 403 and "faqat Oʻzbekistonda" in r.text and r.headers["cache-control"] == "no-store"
    assert (await c.get("/health", headers=us)).status_code == 200  # hosting tekshiruvi
    assert (await c.get("/api/v1/balance", headers=us)).status_code == 401  # mijoz serveri chet elda bo'lishi mumkin
    # davlatni sarlavhada o'zi yozib o'tib bo'lmaydi, chindan Cloudflare'dan kelsa ishonamiz
    assert (await c.get("/api/auth/config", headers={**us, "cf-ipcountry": "UZ", "cf-connecting-ip": "84.54.70.9"})).status_code == 403
    cf = {"x-forwarded-for": "8.8.8.8, 162.158.1.1", "cf-connecting-ip": "8.8.8.8"}
    assert (await c.get("/api/auth/config", headers={**cf, "cf-ipcountry": "UZ"})).status_code == 200
    assert (await c.get("/api/auth/config", headers={**cf, "cf-ipcountry": "US"})).status_code == 403
    vpn = {"x-forwarded-for": str(ipaddress.ip_network(Path(geo.__file__).with_name("vpn.txt").read_text().split()[0]).network_address)}
    assert (await c.get("/api/auth/config", headers=vpn)).json()["error"] == "vpn_blocked" and "VPN bilan" in (await c.get("/", headers=vpn)).text
    assert geo.wall("104.28.1.1", "UZ") == "vpn" and geo.wall("127.0.0.1") == "" and geo.wall("", "") == ""
    monkeypatch.setattr(config(), "geo_off", True)
    assert (await c.get("/api/auth/config", headers=us)).status_code == 200


def test_country_through_tunnel(monkeypatch):
    monkeypatch.setattr(config(), "trusted_proxies", 1)
    h = [(b"x-forwarded-for", b"84.54.70.9, 8.8.8.8, 10.0.0.2"), (b"cf-connecting-ip", b"8.8.8.8"), (b"cf-ipcountry", b"US")]
    assert deps.client(Request({"type": "http", "headers": h, "client": ("172.18.0.2", 1)})) == ("8.8.8.8", "US")


async def test_topup_with_receipt(tg):
    adm, old, u = await boss(), await settings.get(), await make(tg, balance=0)
    jpg = JPG + u.phone.encode() * 200
    body = {"amount": 100_000, "payer": "Ali  Valiyev", "telegram": "https://t.me/ali_dev", "image": base64.b64encode(jpg).decode()}
    settings.drop()
    assert (await u.c.post("/api/panel/topups", json=body)).status_code == 403  # karta kiritilmagan
    assert (await adm.put("/api/admin/settings", json={**old, "pay_card": "8600 12"})).json()["field"] == "pay_card"
    assert (await adm.put("/api/admin/settings", json={**old, "pay_card": "8600 1234 5678 9012", "pay_card_name": "ALI V"})).status_code == 200
    try:
        for k, v in (("image", ""), ("image", base64.b64encode(b"<svg>" * 500).decode()), ("telegram", "ali"), ("payer", " ")):
            assert (await u.c.post("/api/panel/topups", json={**body, k: v})).json()["field"] == k
        big = base64.b64encode(b"%PDF-1.7" + b"a" * 1_000_000 + u.phone.encode()).decode()
        assert (await u.c.post("/api/panel/topups", json={**body, "image": big + "A" * 1_000_000})).status_code in (400, 413)
        limits.reset()
        i = (await u.c.post("/api/panel/topups", json={**body, "phone": "+998901111111"})).json()["id"]
        assert (await u.c.post("/api/panel/topups", json={**body, "image": big})).json()["error"] == "conflict"  # bittasi kutmoqda
        me = (await u.c.get("/api/panel/me")).json()
        assert me["topup"]["status"] == "pending" and me["card"]["number"] == "8600 1234 5678 9012"
        t = next(x for x in (await adm.get("/api/admin/topups")).json()["items"] if x["id"] == i)
        assert (t["phone"], t["telegram"], t["payer"], t["amount"]) == (u.phone, "ali_dev", "Ali Valiyev", 100_000)
        r = await adm.get(f"/api/admin/topups/{i}/receipt")
        assert r.content == jpg and r.headers["content-type"] == "image/jpeg"
        assert (await u.c.get(f"/api/admin/topups/{i}/receipt")).status_code == 403  # chekni faqat admin ko'radi
        rs = await asyncio.gather(*(adm.post(f"/api/admin/topups/{i}", json={"ok": True}) for _ in range(5)))
        assert sorted(x.status_code for x in rs) == [200, 409, 409, 409, 409] and await bal(u.id) == 100_000
        v = await make(tg, balance=0)  # o'sha chek boshqa hisobdan
        assert "avval yuborilgan" in (await v.c.post("/api/panel/topups", json=body)).json()["message"]
        j = (await v.c.post("/api/panel/topups", json={**body, "image": big})).json()["id"]
        assert (await adm.post(f"/api/admin/topups/{j}", json={"ok": False})).json()["field"] == "reason"
        assert (await adm.post(f"/api/admin/topups/{j}", json={"ok": False, "reason": "Chekda boshqa summa"})).status_code == 200
        assert (await adm.get(f"/api/admin/topups/{j}/receipt")).headers["content-type"] == "application/octet-stream"
        assert [x["pdf"] for x in (await adm.get("/api/admin/topups?status=rejected")).json()["items"] if x["id"] == j] == [True]
        assert (await v.c.get("/api/panel/me")).json()["topup"]["reason"] == "Chekda boshqa summa" and await bal(v.id) == 0
        assert (await v.c.post("/api/panel/topups", json={**body, "image": big})).status_code == 200  # rad etilgach qayta yuborsa bo'ladi
    finally:
        await adm.put("/api/admin/settings", json=old)


async def test_files_only_safe_kinds(tg):
    u, v, adm = await make(tg, balance=0), await make(tg, balance=0), await boss()

    async def up(name, data, c=u.c):
        limits.reset()
        return await c.post("/api/panel/files", content=data, headers={"x-name": quote(name)})

    bomb = JPG.replace(b"\x01\x00\x01\x00", b"\xff\xff\xff\xff")
    for name, data in (("a.exe", b"MZ\x90\x00"), ("rasm.jpg", b"MZ\x90\x00\x03"), ("a.html", b"<script>1</script>"), ("a.svg", b"<svg/>"), ("a.zip", b"PK\x03\x04"),
                       ("log.txt", b"\x7fELF\x02\x01\x01\x00"), ("a.sh", b"rm -rf /"), ("bomba.jpg", bomb), ("bosh.txt", b""), ("a.txt", b"\xff\xfe\x41\x00")):
        r = await up(name, data)
        assert r.status_code == 400 and r.json()["error"] == "body_invalid", name
    assert (await up("katta.pdf", b"%PDF-" + b"0" * (5 * 1024 * 1024))).status_code == 413
    ids = []
    for name, data, kind in (("ekran.png", JPG, "image"), ("../../etc/chek\u202efdp.pdf", b"%PDF-1.7 ...", "pdf"), ("xato.json", '{"error": "soʻm"}'.encode(), "text")):
        r = (await up(name, data)).json()
        assert r["kind"] == kind and "/" not in r["name"] and "\u202e" not in r["name"]
        ids.append(r["id"])
    t = {"topic": "Boshqa", "body": "Kod kelmayapti, rasmi bor"}
    assert (await v.c.post("/api/panel/tickets", json={**t, "files": ids})).json()["field"] == "files"  # birovning fayli
    assert (await u.c.post("/api/panel/tickets", json={**t, "files": ids})).status_code == 200
    assert (await u.c.post("/api/panel/tickets", json={**t, "files": ids[:1]})).status_code == 400  # ikki marta ishlatilmaydi
    assert len((await u.c.get("/api/panel/tickets")).json()[0]["files"]) == 3
    got = next(x for x in (await adm.get("/api/admin/tickets")).json() if x["user_id"] == u.id)["files"]
    assert [x["id"] for x in got] == ids
    for x, ct in zip(got, ("image/jpeg", "application/octet-stream", "text/plain; charset=utf-8"), strict=True):
        r = await adm.get(f"/api/admin/files/{x['id']}")
        assert r.headers["content-type"] == ct and r.headers["x-content-type-options"] == "nosniff" and "sandbox" in r.headers["content-security-policy"]
        assert (await u.c.get(f"/api/admin/files/{x['id']}")).status_code == 403


async def test_project_limit_by_kind(tg):
    u, adm = await make(tg, verified=False, balance=0), await boss()

    async def add():
        return (await u.c.post("/api/panel/projects", json={"name": "Yangi", "about": "Yangi loyiha tavsifi"})).status_code

    async def ask(**k):
        return await u.c.post("/api/panel/me/verify", json={"note": "Doʻkon uchun", **k})

    async def me():
        return (await u.c.get("/api/panel/me")).json()

    assert await add() == 403 and [x["projects"] for x in (await me())["levels"]] == [1, 3, 5, 10]
    assert (await ask()).status_code == 200 and (await ask()).status_code == 409
    assert (await adm.post(f"/api/admin/users/{u.id}/verify", json={"ok": True})).status_code == 200
    assert sorted(await asyncio.gather(*(add() for _ in range(5)))) == [200, 200, 403, 403, 403]  # jami 3 ta
    assert (await ask(kind="mchj", org="Doʻkon MChJ", stir="12345")).json()["field"] == "stir"
    assert (await ask(kind="mchj", org="Doʻkon MChJ", stir="123456789")).json()["field"] == "files"
    f = (await u.c.post("/api/panel/files", content=JPG, headers={"x-name": "guvohnoma.jpg"})).json()["id"]
    assert (await ask(kind="mchj", org="Doʻkon MChJ", stir="123 456 789", files=[f])).status_code == 200
    m = (await me())["user"]
    assert (m["verify"], m["kind"], m["kind_ask"]) == ("ok", "person", "mchj")  # kutish paytida ham ishlaydi
    assert u.id in [x["id"] for x in (await adm.get("/api/admin/users?f=kutmoqda")).json()["items"]]
    await adm.post(f"/api/admin/users/{u.id}/verify", json={"ok": False, "reason": "Guvohnoma oʻqilmaydi"})
    m = (await me())["user"]
    assert (m["verify"], m["kind"], m["kind_ask"], m["verify_reason"]) == ("ok", "person", "", "Guvohnoma oʻqilmaydi")
    assert (await adm.post(f"/api/admin/users/{u.id}/verify", json={"ok": True, "kind": "yatt"})).status_code == 200
    assert (await adm.post(f"/api/admin/users/{u.id}/verify", json={"ok": True, "kind": "yatt"})).status_code == 409
    assert [await add() for _ in range(3)] == [200, 200, 403] and (await me())["project_max"] == 5
    d = (await adm.get(f"/api/admin/users/{u.id}")).json()
    assert d["user"]["stir"] == "123456789" and d["files"][0]["id"] == f


async def test_limit_is_shared_by_all_projects(tg):
    u = await make(tg)
    p2 = (await u.c.post("/api/panel/projects", json={"name": "Ikkinchi", "about": "Ikkinchi loyiha tavsifi"})).json()["id"]
    k2 = (await u.c.post("/api/panel/keys", json={"name": "J", "mode": "live"}, headers={"x-project": str(p2)})).json()["key"]
    await db.pool().execute("UPDATE users SET daily_limit=8 WHERE id=$1", u.id)  # soatiga 2
    assert (await send(u, to="+998901113301")).status_code == 202
    assert [(await client().post("/api/v1/telegram/send", json={"to": f"+99890111330{i}", "code": "123456"}, headers={"Authorization": f"Bearer {k2}"})).status_code for i in (2, 3)] == [202, 403]
