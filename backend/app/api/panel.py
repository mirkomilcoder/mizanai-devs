"""Foydalanuvchi paneli."""

import base64
import datetime as dt
import hashlib
import re
from urllib.parse import unquote

import asyncpg
from fastapi import APIRouter, Header, Query, Request
from pydantic import BaseModel, Field

from ..core import db
from ..core.errors import ApiError
from ..core.limits import hit
from ..core.security import check_password, hash_password, new_id, new_key, rand, sha
from ..services import files, gateway, hooks, messages, payments, settings
from . import deps
from .auth import good_password
from .deps import Me, Mode, Project

r = APIRouter(prefix="/api/panel", tags=["panel"])
P = 30


def rows(x) -> list[dict]:
    return [dict(i) for i in x]


@r.get("/me")
async def me(u: Me) -> dict:
    p, cfg = db.pool(), await settings.get()
    x = await p.fetchrow(
        """SELECT id,phone,phone_verified,name,surname,age,purpose,role,verify,verify_reason,verify_requested_at,verified_at,kind,kind_ask,org,stir,balance,daily_limit,created_at,
             COALESCE((SELECT n FROM daily_usage WHERE user_id=u.id AND day=$2),0) AS used,
             COALESCE((SELECT hour_n FROM daily_usage WHERE user_id=u.id AND day=$2 AND hour=$3),0) AS used_hour,
             COALESCE((SELECT sum(n) FROM daily_usage WHERE user_id=u.id AND day>=date_trunc('month',$2::date)),0)::int AS used_month FROM users u WHERE id=$1""", u["user_id"], messages.today(), dt.datetime.now(messages.TZ).hour,
    )
    pr = await p.fetch(
        """SELECT p.id, p.name, p.about, p.link, p.created_at, (SELECT count(*) FROM api_keys WHERE project_id=p.id AND revoked_at IS NULL) AS keys,
             EXISTS(SELECT 1 FROM messages WHERE project_id=p.id) AS sent FROM projects p WHERE user_id=$1 ORDER BY id""", u["user_id"],
    )
    top = await p.fetchrow("SELECT id,amount,status,reason,created_at,decided_at FROM topups WHERE user_id=$1 ORDER BY id DESC LIMIT 1", u["user_id"])
    d = dict(x)
    own = d.pop("daily_limit")
    lim = settings.limits_of(cfg, own, d["verify"] == "ok")
    return {"user": d, "projects": rows(pr), "limit": {"used": d.pop("used"), "max": lim["day"], "hour": lim["hour"], "used_hour": d.pop("used_hour"), "month": lim["month"], "used_month": d.pop("used_month")},
            "price": cfg["price_telegram"], "require_verify": cfg["require_verify"], "full_limit": cfg["daily_limit"], "own_limit": own is not None, "project_max": settings.projects_of(cfg, d["verify"] == "ok", d["kind"]),
            "levels": [{**settings.limits_of(cfg, None, i > 0), "projects": settings.projects_of(cfg, i > 0, k)} for i, k in enumerate(("basic", "person", "yatt", "mchj"))], "telegram_ready": gateway.ready(), "pay": payments.providers(), "card": {"number": cfg["pay_card"], "name": cfg["pay_card_name"]} if cfg["pay_card"] else None,
            "topup": dict(top) if top else None}


class MeIn(BaseModel):
    name: str = Field(min_length=2, max_length=60)
    surname: str = Field(min_length=2, max_length=60)
    age: int = Field(ge=16, le=100)
    purpose: str = Field(min_length=2, max_length=120)


@r.put("/me")
async def me_put(b: MeIn, u: Me) -> dict:
    await db.pool().execute("UPDATE users SET name=$2,surname=$3,age=$4,purpose=$5 WHERE id=$1", u["user_id"], b.name.strip(), b.surname.strip(), b.age, b.purpose.strip())
    return {"ok": True}


class PwIn(BaseModel):
    old: str = Field(max_length=128)
    password: str = Field(max_length=128)


@r.post("/me/password")
async def password(b: PwIn, u: Me) -> dict:
    await hit(f"pw:{u['user_id']}", 8, 900)
    h = await db.pool().fetchval("SELECT password_hash FROM users WHERE id=$1", u["user_id"])
    if not await check_password(h, b.old):
        raise ApiError("body_invalid", "Hozirgi parol notoʻgʻri.", field="old")
    await db.pool().execute("UPDATE users SET password_hash=$2 WHERE id=$1", u["user_id"], await hash_password(good_password(b.password)))
    await db.pool().execute("DELETE FROM sessions WHERE user_id=$1 AND id<>$2", u["user_id"], u["sid"])
    deps.forget(u["user_id"])
    return {"ok": True}


@r.get("/me/sessions")
async def sessions(u: Me) -> list[dict]:
    x = await db.pool().fetch("SELECT id,ip,agent,created_at FROM sessions WHERE user_id=$1 AND expires_at>now() ORDER BY created_at DESC", u["user_id"])
    return [{"id": i["id"][:16], "ip": i["ip"], "agent": i["agent"], "created_at": i["created_at"], "current": i["id"] == u["sid"]} for i in x]


@r.post("/me/sessions/close")
async def sessions_close(u: Me) -> dict:
    """Shu qurilmadan boshqa hammasidan chiqish."""
    await db.pool().execute("DELETE FROM sessions WHERE user_id=$1 AND id<>$2", u["user_id"], u["sid"])
    deps.forget(u["user_id"])
    return {"ok": True}


class VerIn(BaseModel):
    note: str = Field(min_length=5, max_length=600)
    kind: str = Field("person", pattern="^(person|yatt|mchj)$")
    org: str = Field("", max_length=120)
    stir: str = Field("", max_length=20)
    files: list[str] = Field([], max_length=files.PER_TICKET)


@r.post("/me/verify")
async def verify(b: VerIn, u: Me) -> dict:
    """Birinchi tasdiqlash yoki turini oshirish (shaxs -> YATT -> MChJ). Tasdiqlangan hisob kutish paytida ham ishlayveradi."""
    org, stir = b.org.strip(), re.sub(r"\D", "", b.stir)
    if b.kind != "person":
        if len(org) < 3:
            raise ApiError("body_invalid", "Guvohnomadagi toʻliq nomni yozing.", field="org")
        if len(stir) not in ((9,) if b.kind == "mchj" else (9, 14)):
            raise ApiError("body_invalid", "STIR 9 ta raqam boʻladi." if b.kind == "mchj" else "STIR (9 ta raqam) yoki JSHSHIR (14 ta raqam) yozing.", field="stir")
        if not b.files:
            raise ApiError("body_invalid", "Guvohnoma rasmini yoki PDF ini biriktiring.", field="files")
    async with db.pool().acquire() as c, c.transaction():
        if not await c.fetchval(
            """UPDATE users SET verify=CASE WHEN verify='ok' THEN 'ok' ELSE 'pending' END, verify_note=$2, verify_reason='', verify_requested_at=now(), kind_ask=$3, org=$4, stir=$5
               WHERE id=$1 AND kind_ask='' AND (verify IN ('none','rejected') OR (verify='ok' AND kind<>$3)) RETURNING true""", u["user_id"], b.note.strip(), b.kind, org, stir,
        ):
            raise ApiError("conflict", "Soʻrov allaqachon yuborilgan.")
        await files.attach(c, u["user_id"], b.files, verify=True)
    return {"ok": True}


# ---------------------------------------------------------------- loyihalar va kalitlar
class NameIn(BaseModel):
    name: str = Field(min_length=2, max_length=50)
    about: str = Field("", max_length=300)  # nima qiladi: jonli yuborishdan oldin shart
    link: str = Field("", max_length=200)


def about_of(b: NameIn) -> str:
    v = b.about.strip()
    if len(v) < 10:
        raise ApiError("body_invalid", "Loyiha nima qilishini bir gapda yozing.", field="about")
    return v


@r.post("/projects")
async def project_add(b: NameIn, u: Me) -> dict:
    about, cfg = about_of(b), await settings.get()
    async with db.pool().acquire() as c, c.transaction():
        x = await c.fetchrow("SELECT verify, kind FROM users WHERE id=$1 FOR UPDATE", u["user_id"])  # ikki marta bosilsa ham limitdan oshmaydi
        n = settings.projects_of(cfg, x["verify"] == "ok", x["kind"])
        if u["role"] != "admin" and await c.fetchval("SELECT count(*) FROM projects WHERE user_id=$1", u["user_id"]) >= n:
            raise ApiError("limit_reached", f"Hisobingizga koʻpi bilan {n} ta loyiha ochiladi. Koʻproq kerak boʻlsa, Profilda hisobni tasdiqlang yoki turini oshiring.")
        return {"id": await c.fetchval("INSERT INTO projects (user_id,name,webhook_secret,about,link) VALUES ($1,$2,$3,$4,$5) RETURNING id", u["user_id"], b.name.strip(), "whsec_" + rand(32), about, b.link.strip())}


@r.put("/project")
async def project_put(b: NameIn, p: Project) -> dict:
    await db.pool().execute("UPDATE projects SET name=$2, about=$3, link=$4 WHERE id=$1", p["id"], b.name.strip(), about_of(b), b.link.strip())
    return {"ok": True}


@r.get("/keys")
async def keys(p: Project) -> list[dict]:
    return rows(await db.pool().fetch("SELECT id,name,mode,mask,created_at,last_used_at FROM api_keys WHERE project_id=$1 AND revoked_at IS NULL ORDER BY id DESC", p["id"]))


class KeyIn(BaseModel):
    name: str = Field(min_length=1, max_length=50)
    mode: str = Field(pattern="^(live|test)$")


@r.post("/keys")
async def key_add(b: KeyIn, p: Project) -> dict:
    if await db.pool().fetchval("SELECT count(*) FROM api_keys WHERE project_id=$1 AND revoked_at IS NULL", p["id"]) >= 20:
        raise ApiError("forbidden", "Koʻpi bilan 20 ta kalit. Keraksizini oʻchiring.")
    k, mask = new_key(b.mode)
    i = await db.pool().fetchval("INSERT INTO api_keys (project_id,name,mode,hash,mask) VALUES ($1,$2,$3,$4,$5) RETURNING id", p["id"], b.name.strip(), b.mode, sha(k), mask)
    return {"id": i, "key": k, "mask": mask}


@r.delete("/keys/{kid}")
async def key_del(kid: int, p: Project) -> dict:
    if not await db.pool().fetchval("UPDATE api_keys SET revoked_at=now() WHERE id=$1 AND project_id=$2 AND revoked_at IS NULL RETURNING true", kid, p["id"]):
        raise ApiError("not_found")
    deps.forget(p["user_id"])
    return {"ok": True}


# ---------------------------------------------------------------- xabarlar
class SendIn(BaseModel):
    to: str = Field(max_length=24)
    code: str = Field(max_length=12)
    ttl: int = 300


def view(m) -> dict:
    return {**messages.public(m), "code": m["code_mask"], "source": "api" if m["key_id"] else "panel", "ttl": m["ttl"]}


@r.post("/messages")
async def send(b: SendIn, q: Request, u: Me, p: Project, mode: Mode, idempotency_key: str | None = Header(None, max_length=100)) -> dict:
    await hit(f"panel:{u['user_id']}", 30, 60)
    m, _ = await messages.accept(user_id=u["user_id"], project_id=p["id"], key_id=None, mode=mode, to=b.to, code=b.code, ttl=b.ttl, idem=idempotency_key, ip=deps.ip_of(q))
    return view(m)


STATUS = {"yetdi": ("delivered", "read"), "kutilmoqda": ("queued", "sending", "sent"), "xato": ("failed",)}


@r.get("/messages")
async def message_list(p: Project, mode: Mode, status: str = "", q: str = Query("", max_length=40), before: str = Query("", max_length=40)) -> dict:
    d = "".join(c for c in q if c.isdigit())
    x = await db.pool().fetch(
        """SELECT * FROM messages WHERE project_id=$1 AND mode=$2 AND ($3::text[] IS NULL OR status=ANY($3))
             AND ($4='' OR id=$4 OR ($5<>'' AND phone LIKE '%'||$5||'%')) AND ($6='' OR (created_at,id)<(SELECT created_at,id FROM messages WHERE id=$6 AND project_id=$1))
           ORDER BY created_at DESC, id DESC LIMIT $7""", p["id"], mode, list(STATUS[status]) if status in STATUS else None, q.strip(), d, before, P + 1,
    )
    return {"items": [view(m) for m in x[:P]], "more": len(x) > P}


@r.get("/messages/{mid}")
async def message_one(mid: str, p: Project) -> dict:
    m = await db.pool().fetchrow("SELECT * FROM messages WHERE id=$1 AND project_id=$2", mid, p["id"])
    if m is None:
        raise ApiError("not_found")
    return view(m)


@r.get("/stats")
async def stats(p: Project, mode: Mode, days: int = Query(7, ge=2, le=90)) -> dict:
    c = db.pool()
    since = dt.datetime.combine(messages.today() - dt.timedelta(days=days - 1), dt.time(), messages.TZ)
    x = await c.fetch(
        """SELECT (created_at AT TIME ZONE 'Asia/Tashkent')::date AS day, count(*) AS sent,
             count(*) FILTER (WHERE status IN ('delivered','read')) AS ok, count(*) FILTER (WHERE status='failed') AS bad,
             count(*) FILTER (WHERE status='read') AS read, COALESCE(sum(price) FILTER (WHERE NOT refunded),0)::bigint AS cost
           FROM messages WHERE project_id=$1 AND mode=$2 AND created_at>=$3 GROUP BY 1""", p["id"], mode, since,
    )
    by = {i["day"]: dict(i) for i in x}
    out = [by.get(d, {"day": d, "sent": 0, "ok": 0, "bad": 0, "read": 0, "cost": 0}) for d in (since.date() + dt.timedelta(days=i) for i in range(days))]
    e = await c.fetch("SELECT error, count(*) AS n FROM messages WHERE project_id=$1 AND mode=$2 AND created_at>=$3 AND status='failed' GROUP BY 1 ORDER BY 2 DESC", p["id"], mode, since)
    s = await c.fetchval("SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM delivered_at-created_at)) FROM messages WHERE project_id=$1 AND mode=$2 AND created_at>=$3 AND delivered_at IS NOT NULL", p["id"], mode, since)
    return {"days": out, "errors": [{"error": i["error"], "text": messages.REASONS.get(i["error"], i["error"]), "n": i["n"]} for i in e], "speed": round(float(s), 1) if s is not None else None}


@r.get("/home")
async def home(p: Project, mode: Mode) -> dict:
    """Bosh sahifa bitta so'rovda: grafik, oxirgi xabarlar, e'tibor kerak ishlar."""
    c = db.pool()
    st = await stats(p, mode, 7)
    last = await c.fetch("SELECT * FROM messages WHERE project_id=$1 AND mode=$2 ORDER BY created_at DESC LIMIT 6", p["id"], mode)
    bad = await c.fetchval("SELECT count(*) FROM webhook_deliveries WHERE project_id=$1 AND status='failed' AND created_at>now()-interval '1 day'", p["id"])
    return {"stats": st, "last": [view(m) for m in last], "failed_today": st["days"][-1]["bad"], "webhook_failed": bad}


# ---------------------------------------------------------------- webhook va loglar
@r.get("/webhook")
async def webhook(p: Project) -> dict:
    x = await db.pool().fetch("SELECT id,message_id,event,payload,status,attempts,http_status,error,ms,created_at FROM webhook_deliveries WHERE project_id=$1 ORDER BY created_at DESC LIMIT 30", p["id"])
    return {"url": p["webhook_url"], "secret": p["webhook_secret"], "items": rows(x)}


class HookIn(BaseModel):
    url: str = Field(max_length=500)


@r.put("/webhook")
async def webhook_put(b: HookIn, p: Project) -> dict:
    await db.pool().execute("UPDATE projects SET webhook_url=$2 WHERE id=$1", p["id"], hooks.check_url(b.url) if b.url.strip() else "")
    return {"ok": True}


@r.post("/webhook/secret")
async def webhook_secret(p: Project) -> dict:
    s = "whsec_" + rand(32)
    await db.pool().execute("UPDATE projects SET webhook_secret=$2 WHERE id=$1", p["id"], s)
    return {"secret": s}


@r.post("/webhook/test")
async def webhook_test(p: Project) -> dict:
    if not p["webhook_url"]:
        raise ApiError("body_invalid", "Avval manzilni saqlang.", field="url")
    await hit(f"hooktest:{p['id']}", 10, 60)
    now = dt.datetime.now(messages.TZ).isoformat(timespec="seconds")
    body = {"event": "message.delivered", "id": "tg_sinov", "channel": "telegram", "to": "+998901234567", "status": "delivered", "price": 0, "mode": "test", "created_at": now, "delivered_at": now}
    code, err, ms = await hooks.post(p["webhook_url"], p["webhook_secret"], "message.delivered", body)
    await db.pool().execute(
        "INSERT INTO webhook_deliveries (id,project_id,event,payload,status,attempts,http_status,error,ms) VALUES ($1,$2,'message.delivered',$3,$4,1,$5,$6,$7)",
        new_id("wh"), p["id"], body, "failed" if err else "ok", code, err, ms,
    )
    return {"ok": not err, "http_status": code, "error": err, "ms": ms}


@r.post("/webhook/{wid}/retry")
async def webhook_retry(wid: str, p: Project) -> dict:
    if not await db.pool().fetchval("UPDATE webhook_deliveries SET status='pending', attempts=0, next_at=now() WHERE id=$1 AND project_id=$2 AND status='failed' RETURNING true", wid, p["id"]):
        raise ApiError("not_found")
    messages.hooks_wake.set()
    return {"ok": True}


@r.get("/logs")
async def logs(p: Project, mode: Mode, status: str = "", before: dt.datetime | None = None) -> dict:
    x = await db.pool().fetch(
        """SELECT * FROM request_logs WHERE project_id=$1 AND mode=$2 AND ($3='' OR ($3='ok' AND status<400) OR ($3='xato' AND status>=400))
             AND ($4::timestamptz IS NULL OR created_at<$4) ORDER BY created_at DESC LIMIT $5""", p["id"], mode, status, before, P + 1,
    )
    return {"items": rows(x[:P]), "more": len(x) > P}


# ---------------------------------------------------------------- balans va yordam
@r.get("/ledger")
async def ledger(u: Me, kind: str = "", before: int | None = None) -> dict:
    c = db.pool()
    kinds = {"kirim": ["topup", "admin", "refund"], "sarf": ["message"]}.get(kind)
    x = await c.fetch(
        """SELECT id,kind,amount,balance_after,message_id,CASE WHEN kind='admin' AND note<>'Tanishuv sovgʻasi' THEN '' ELSE note END AS note,created_at FROM ledger WHERE user_id=$1 AND ($2::text[] IS NULL OR kind=ANY($2))
             AND ($3::bigint IS NULL OR id<$3) ORDER BY id DESC LIMIT $4""", u["user_id"], kinds, before, P + 1,
    )
    s = await c.fetchrow(
        """SELECT count(*) FILTER (WHERE NOT refunded) AS n, COALESCE(sum(price) FILTER (WHERE NOT refunded),0)::bigint AS cost
           FROM messages WHERE user_id=$1 AND mode='live' AND created_at>now()-interval '30 days'""", u["user_id"],
    )
    return {"items": rows(x[:P]), "more": len(x) > P, "month": dict(s)}


class PayIn(BaseModel):
    provider: str = Field(pattern="^(click|payme)$")
    amount: int


@r.post("/payments")
async def pay(b: PayIn, u: Me) -> dict:
    await hit(f"pay:{u['user_id']}", 30, 3600)
    return await payments.create(u["user_id"], b.provider, b.amount)


@r.get("/payments/{pid}")
async def pay_one(pid: int, u: Me) -> dict:
    p = await db.pool().fetchrow("SELECT id,provider,amount,status FROM payments WHERE id=$1 AND user_id=$2", pid, u["user_id"])
    if p is None:
        raise ApiError("not_found")
    return dict(p)


class TicketIn(BaseModel):
    topic: str = Field(min_length=2, max_length=60)
    body: str = Field(min_length=10, max_length=3000)
    ref: str = Field("", max_length=60)
    files: list[str] = Field([], max_length=files.PER_TICKET)


@r.post("/files")
async def file_add(u: Me, q: Request, x_name: str = Header("", max_length=600)) -> dict:
    """Faylning o'zi so'rov tanasida. Turi ichidan aniqlanadi."""
    await hit(f"files:{u['user_id']}", 20, 86400, message="Bugun juda koʻp fayl yuklandi. Ertaga urinib koʻring.")
    await hit("files:all", 1000, 86400)
    return await files.save(u["user_id"], unquote(x_name), await q.body())


class TopupIn(BaseModel):
    amount: int = Field(ge=10_000, le=100_000_000)
    payer: str = Field(max_length=80)
    telegram: str = Field(max_length=80)
    image: str = Field(max_length=2_000_000)  # JPEG yoki PDF, base64


@r.post("/topups")
async def topup_add(b: TopupIn, u: Me, q: Request) -> dict:
    """Karta orqali to'ldirish: chek rasmi shart. Telefon raqami hisobdan olinadi, foydalanuvchi o'zgartira olmaydi."""
    if not (await settings.get())["pay_card"]:
        raise ApiError("forbidden", "Karta orqali toʻldirish hozircha yopiq.")
    payer = " ".join(b.payer.split())
    if len(payer) < 3:
        raise ApiError("body_invalid", "Pul oʻtkazgan odamning ismini yozing.", field="payer")
    t = re.fullmatch(r"(?:https?://)?(?:t\.me/)?@?([A-Za-z][A-Za-z0-9_]{4,31})", b.telegram.strip())
    if not t:
        raise ApiError("body_invalid", "Telegram nomini toʻliq yozing, masalan @sardor_dev.", field="telegram")
    try:
        img = base64.b64decode(b.image, validate=True)
    except ValueError:
        img = b""
    if len(img) < 1000 or not (files.jpeg_ok(img) or img.startswith(b"%PDF-")):
        raise ApiError("body_invalid", "Chekning rasmini yoki PDF ini tanlang.", field="image")
    await hit(f"topup:{u['user_id']}", 10, 3600)
    try:
        async with db.pool().acquire() as c, c.transaction():
            i = await c.fetchval(
                """INSERT INTO topups (user_id,amount,payer,telegram,phone,ip,receipt_hash) SELECT id,$2,$3,$4,phone,$5,$6 FROM users WHERE id=$1 RETURNING id""",
                u["user_id"], b.amount, payer, t[1], deps.ip_of(q), hashlib.sha256(img).hexdigest())
            await c.execute("INSERT INTO receipts (topup_id,image) VALUES ($1,$2)", i, img)
    except asyncpg.UniqueViolationError as e:
        if e.constraint_name == "topups_one_pending":
            raise ApiError("conflict", "Avvalgi soʻrovingiz hali koʻrib chiqilmoqda.") from e
        raise ApiError("conflict", "Bu chek avval yuborilgan. Yangi toʻlov chekini tanlang.", field="image") from e
    return {"id": i}


@r.get("/tickets")
async def tickets(u: Me) -> list[dict]:
    return rows(await db.pool().fetch(
        """SELECT id,topic,body,ref,reply,replied_at,created_at, (SELECT COALESCE(jsonb_agg(f.name ORDER BY f.created_at),'[]') FROM files f WHERE f.ticket_id=t.id) AS files
           FROM tickets t WHERE user_id=$1 ORDER BY id DESC LIMIT 30""", u["user_id"]))


@r.post("/tickets")
async def ticket_add(b: TicketIn, u: Me) -> dict:
    await hit(f"ticket:{u['user_id']}", 8, 3600)
    async with db.pool().acquire() as c, c.transaction():
        i = await c.fetchval("INSERT INTO tickets (user_id,topic,body,ref) VALUES ($1,$2,$3,$4) RETURNING id", u["user_id"], b.topic, b.body.strip(), b.ref.strip())
        await files.attach(c, u["user_id"], b.files, ticket=i)
    return {"id": i}


