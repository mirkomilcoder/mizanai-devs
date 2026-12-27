"""Admin panel. Har bir amal `audit` ga yoziladi: kim, kimga, nima, qachon, qayerdan."""

import re

import asyncpg
from fastapi import APIRouter, Query, Request, Response
from pydantic import BaseModel, Field

from ..core import db
from ..core.errors import ApiError
from ..core.security import hash_password, rand
from ..services import files, gateway, ledger, messages, payments, settings, sms, trace, worker
from . import deps
from .deps import Admin
from .panel import STATUS, P, rows, view

TZ_OK = ["Asia/Tashkent", "Asia/Samarkand"]  # brauzer soati boshqa davlatniki boʻlsa, VPN belgisi
r = APIRouter(prefix="/api/admin", tags=["admin"])


async def note(c, a, q: Request, action: str, user_id: int | None = None, **data) -> None:
    await c.execute("INSERT INTO audit (admin_id,user_id,action,data,ip) VALUES ($1,$2,$3,$4,$5)", a["user_id"], user_id, action, data, deps.ip_of(q))


@r.get("/overview")
async def overview(a: Admin) -> dict:
    c = db.pool()
    n = await c.fetchrow(
        """SELECT count(*) AS users, count(*) FILTER (WHERE created_at>now()-interval '7 days') AS new_users, count(*) FILTER (WHERE kind_ask<>'' OR verify='pending') AS pending,
             count(*) FILTER (WHERE blocked) AS blocked, COALESCE(sum(balance),0)::bigint AS balances FROM users"""
    )
    d = await c.fetch(
        """SELECT d::date AS day, count(m.id) AS sent, count(m.id) FILTER (WHERE m.status IN ('delivered','read')) AS ok, count(m.id) FILTER (WHERE m.status='failed') AS bad,
             COALESCE(sum(m.price) FILTER (WHERE NOT m.refunded),0)::bigint AS income, COALESCE(sum(m.provider_cost) FILTER (WHERE NOT m.refunded),0)::float AS cost_usd
           FROM generate_series(($1::date-29)::timestamp, $1::date::timestamp, '1 day') d
           LEFT JOIN messages m ON m.mode='live' AND m.created_at>=(d AT TIME ZONE 'Asia/Tashkent') AND m.created_at<((d+interval '1 day') AT TIME ZONE 'Asia/Tashkent')
           GROUP BY 1 ORDER BY 1""", messages.today(),
    )
    t = await c.fetchval("SELECT count(*) FROM tickets WHERE replied_at IS NULL")
    q = await c.fetchval("SELECT count(*) FROM messages WHERE status='queued'")
    topups = await c.fetchval(
        """SELECT ((SELECT COALESCE(sum(amount),0) FROM payments WHERE status='paid' AND paid_at>=x.t) + (SELECT COALESCE(sum(amount),0) FROM topups WHERE status='approved' AND decided_at>=x.t))::bigint
           FROM (SELECT $1::date::timestamp AT TIME ZONE 'Asia/Tashkent' AS t) x""", messages.today())
    asks = await c.fetchval("SELECT count(*) FROM topups WHERE status='pending'")
    top = await c.fetch("SELECT u.id,u.name,u.surname,u.phone,count(*) AS n FROM messages m JOIN users u ON u.id=m.user_id WHERE m.mode='live' AND m.created_at>now()-interval '30 days' GROUP BY u.id ORDER BY n DESC LIMIT 5")
    return {**dict(n), "days": rows(d), "tickets": t, "queue": q, "top": rows(top), "telegram_ready": gateway.ready(),
            "telegram_error": worker.alerts.get("telegram", ""), "telegram_balance": worker.alerts.get("telegram_balance"),
            "pay": payments.providers(), "topups": topups, "asks": asks, "sms_ready": sms.ready(), "sms_error": worker.alerts.get("sms", ""), "sms_balance": worker.alerts.get("sms_balance"), "backup_error": worker.alerts.get("backup", "")}


@r.get("/users")
async def users(a: Admin, q: str = Query("", max_length=60), f: str = "", page: int = Query(1, ge=1, le=10000)) -> dict:
    w = """($1='' OR ($2<>'' AND phone LIKE '%'||$2||'%') OR (name||' '||surname) ILIKE '%'||$1||'%')
           AND ($3='' OR ($3='kutmoqda' AND (verify='pending' OR kind_ask<>'')) OR ($3='tasdiqlangan' AND verify='ok') OR ($3='yangi' AND verify IN ('none','rejected'))
             OR ($3='bloklangan' AND blocked) OR ($3='admin' AND role='admin') OR ($3='shubhali' AND role<>'admin' AND (
               (u.device<>'' AND EXISTS(SELECT 1 FROM users x WHERE x.device=u.device AND x.id<>u.id))
               OR EXISTS(SELECT 1 FROM access s WHERE s.user_id=u.id AND ((s.tz<>'' AND s.tz<>ALL($5::text[])) OR EXISTS(SELECT 1 FROM device_blocks b WHERE b.device=s.device))))))"""
    d = "".join(c for c in q if c.isdigit())
    s = q.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    x = await db.pool().fetch(
        f"""SELECT id,phone,name,surname,role,verify,kind,kind_ask,blocked,balance,created_at,last_seen_at,count(*) OVER () AS total,
              (SELECT count(*) FROM messages m WHERE m.user_id=u.id AND m.mode='live' AND m.created_at>now()-interval '30 days') AS sent
            FROM users u WHERE {w} ORDER BY (verify='pending' OR kind_ask<>'') DESC, id DESC LIMIT {P} OFFSET $4""",  # noqa: S608 (w o'zgarmas)
        s, d, f, (page - 1) * P, TZ_OK,
    )
    total = x[0]["total"] if x else 0
    return {"items": [{k: v for k, v in dict(i).items() if k != "total"} for i in x], "total": total, "pages": max(1, -(-total // P))}


@r.get("/users/{uid}")
async def user(uid: int, a: Admin) -> dict:
    c = db.pool()
    u = await c.fetchrow(
        """SELECT id,phone,phone_verified,name,surname,age,purpose,role,verify,verify_note,verify_reason,verify_requested_at,verified_at,kind,kind_ask,org,stir,blocked,block_reason,balance,daily_limit,created_at,last_seen_at,device,terms_at,
             CASE WHEN signup_ip='' THEN 0 ELSE (SELECT count(*)-1 FROM users x WHERE x.signup_ip=u.signup_ip) END AS same_ip,
             COALESCE((SELECT n FROM daily_usage WHERE user_id=u.id AND day=$2),0) AS used_today FROM users u WHERE id=$1""", uid, messages.today(),
    )
    if u is None:
        raise ApiError("not_found")
    s = await c.fetchrow("SELECT count(*) AS sent, count(*) FILTER (WHERE status='failed') AS bad, COALESCE(sum(price) FILTER (WHERE NOT refunded),0)::bigint AS spent FROM messages WHERE user_id=$1 AND mode='live'", uid)
    lg = await c.fetch("SELECT l.id,l.kind,l.amount,l.balance_after,l.note,l.created_at,a.name AS admin FROM ledger l LEFT JOIN users a ON a.id=l.admin_id WHERE l.user_id=$1 ORDER BY l.id DESC LIMIT 20", uid)
    ms = await c.fetch("SELECT * FROM messages WHERE user_id=$1 ORDER BY created_at DESC LIMIT 10", uid)
    cfg = await settings.get()
    pr = await c.fetch("SELECT p.id,p.name,p.about,p.link,p.webhook_url,(SELECT count(*) FROM api_keys WHERE project_id=p.id AND revoked_at IS NULL) AS keys FROM projects p WHERE user_id=$1 ORDER BY id", uid)
    ac = await c.fetch(
        """SELECT kind,ip,device,country,agent,tz,hits,first_at,last_at, tz<>'' AND tz<>ALL($2::text[]) AS odd_tz,
             EXISTS(SELECT 1 FROM device_blocks b WHERE b.device=a.device) AS blocked FROM access a WHERE user_id=$1 ORDER BY last_at DESC LIMIT 30""", uid, TZ_OK)
    kin = await c.fetch(
        """SELECT DISTINCT x.id,x.name,x.surname,x.phone,x.verify,x.blocked FROM users x LEFT JOIN access s ON s.user_id=x.id
           WHERE x.id<>$1 AND ((x.device<>'' AND x.device=$2) OR (s.device<>'' AND s.device IN (SELECT device FROM access WHERE user_id=$1))) ORDER BY x.id LIMIT 20""", uid, u["device"])
    u = {k: v for k, v in dict(u).items() if k != "device"}
    fs = await c.fetch("SELECT id,name,kind,size,created_at FROM files WHERE user_id=$1 AND verify ORDER BY created_at DESC LIMIT 9", uid)
    return {"files": rows(fs), "project_max": settings.projects_of(cfg, u["verify"] == "ok", u["kind"]), "access": rows(ac), "kin": rows(kin), "user": u, "stats": dict(s), "ledger": rows(lg), "messages": [view(m) for m in ms], "projects": rows(pr), "default_limit": cfg["daily_limit"], "limits": settings.limits_of(cfg, u["daily_limit"], u["verify"] == "ok")}


class MoneyIn(BaseModel):
    amount: int = Field(ge=-100_000_000, le=100_000_000)  # manfiy: ayirish
    note: str = Field(min_length=3, max_length=200)
    key: str = Field(min_length=8, max_length=60)  # bitta oyna uchun bitta: ikki marta bosilsa ham bir marta qo'shiladi


@r.post("/users/{uid}/balance")
async def money(uid: int, b: MoneyIn, a: Admin, q: Request) -> dict:
    if b.amount == 0:
        raise ApiError("body_invalid", "Summani yozing.", field="amount")
    try:
        async with db.pool().acquire() as c, c.transaction():
            if not await c.fetchval("SELECT 1 FROM users WHERE id=$1", uid):
                raise ApiError("not_found")
            bal = await ledger.move(c, uid, b.amount, "admin", admin_id=a["user_id"], note=b.note.strip(), idem_key=f"admin:{b.key}")
            await note(c, a, q, "balance", uid, amount=b.amount, note=b.note.strip(), balance=bal)
    except asyncpg.UniqueViolationError as e:
        raise ApiError("conflict", "Bu amal allaqachon bajarilgan.") from e
    except ApiError as e:
        if e.code == "balance_low":
            raise ApiError("body_invalid", "Balansda buncha pul yoʻq.", field="amount") from e
        raise
    return {"balance": bal}


class VerifyIn(BaseModel):
    ok: bool
    reason: str = Field("", max_length=300)
    kind: str | None = Field(None, pattern="^(person|yatt|mchj)$")  # berilmasa, soʻralgani


@r.post("/users/{uid}/verify")
async def verify(uid: int, b: VerifyIn, a: Admin, q: Request) -> dict:
    if not b.ok and len(b.reason.strip()) < 3:
        raise ApiError("body_invalid", "Sababini yozing, foydalanuvchi koʻradi.", field="reason")
    bonus = int((await settings.get())["welcome_bonus"])
    async with db.pool().acquire() as c, c.transaction():
        x = await c.fetchrow("SELECT verify,kind,kind_ask FROM users WHERE id=$1 FOR UPDATE", uid)
        if x is None:
            raise ApiError("not_found")
        kind = (b.kind or x["kind_ask"] or x["kind"]) if b.ok else x["kind"]
        up = x["verify"] == "ok" and x["kind_ask"] != ""  # tasdiqlangan hisob turini oshirmoqchi: rad etilsa, eskisi qoladi
        if (x["verify"] == "ok" and x["kind"] == kind and not x["kind_ask"]) if b.ok else x["verify"] == "rejected":
            raise ApiError("conflict", "Holat allaqachon shunday.")
        await c.execute(
            """UPDATE users SET verify=$2, verify_reason=$3, kind=$4, kind_ask='', verified_at=CASE WHEN $2='ok' THEN COALESCE(CASE WHEN verify='ok' THEN verified_at END,now()) END WHERE id=$1""",
            uid, "ok" if b.ok or up else "rejected", "" if b.ok else b.reason.strip(), kind)
        if b.ok and bonus > 0 and not await c.fetchval("SELECT 1 FROM ledger WHERE idem_key=$1", f"bonus:{uid}"):
            await ledger.move(c, uid, bonus, "admin", admin_id=a["user_id"], note="Tanishuv sovgʻasi", idem_key=f"bonus:{uid}")
        await note(c, a, q, "verify" if b.ok else "reject", uid, reason=b.reason.strip(), kind=kind)
    return {"ok": True}


class BlockIn(BaseModel):
    blocked: bool
    reason: str = Field("", max_length=300)


@r.post("/users/{uid}/block")
async def block(uid: int, b: BlockIn, a: Admin, q: Request) -> dict:
    if uid == a["user_id"]:
        raise ApiError("forbidden", "Oʻzingizni bloklay olmaysiz.")
    await trace.flush()
    async with db.pool().acquire() as c, c.transaction():
        if not await c.fetchval("UPDATE users SET blocked=$2, block_reason=$3 WHERE id=$1 RETURNING true", uid, b.blocked, b.reason.strip() if b.blocked else ""):
            raise ApiError("not_found")
        if b.blocked:
            await c.execute("DELETE FROM sessions WHERE user_id=$1", uid)
            await c.execute(  # qurilmasi ham: boshqa raqamdan qayta hisob ochmasin. Admin qurilmasiga tegilmaydi
                """INSERT INTO device_blocks (device,reason,user_id) SELECT DISTINCT device,$2,$1::bigint FROM (SELECT device FROM access WHERE user_id=$1 UNION SELECT device FROM users WHERE id=$1) d
                   WHERE device<>'' AND NOT EXISTS (SELECT 1 FROM access s JOIN users x ON x.id=s.user_id WHERE s.device=d.device AND x.role='admin') ON CONFLICT DO NOTHING""", uid, b.reason.strip())
        else:
            await c.execute("DELETE FROM device_blocks WHERE user_id=$1 OR device IN (SELECT device FROM access WHERE user_id=$1 UNION SELECT device FROM users WHERE id=$1)", uid)
        await note(c, a, q, "block" if b.blocked else "unblock", uid, reason=b.reason.strip())
    deps.forget()
    return {"ok": True}


class DevIn(BaseModel):
    device: str = Field(pattern="^[0-9a-zA-Z]{8,32}$")  # to'liq belgi yoki egasi aytgan 8 xonali kod


@r.get("/devices")
async def devices(a: Admin) -> list[dict]:
    return rows(await db.pool().fetch(
        """SELECT b.device,b.reason,b.auto,b.created_at,b.user_id,u.name||' '||u.surname AS "user",u.phone FROM device_blocks b LEFT JOIN users u ON u.id=b.user_id ORDER BY b.created_at DESC LIMIT 200"""))


@r.post("/devices/open")
async def device_open(b: DevIn, a: Admin, q: Request) -> dict:
    async with db.pool().acquire() as c, c.transaction():
        if not await c.fetch("DELETE FROM device_blocks WHERE left(device,length($1))=$1 RETURNING 1", b.device.lower()):
            raise ApiError("not_found", "Bunday bloklangan qurilma yoʻq.")
        await note(c, a, q, "device_open", None, device=b.device[:8].upper())
    deps.forget()
    return {"ok": True}


class LimitIn(BaseModel):
    daily_limit: int | None = Field(None, ge=0, le=1_000_000)


@r.post("/users/{uid}/limit")
async def limit(uid: int, b: LimitIn, a: Admin, q: Request) -> dict:
    async with db.pool().acquire() as c, c.transaction():
        if not await c.fetchval("UPDATE users SET daily_limit=$2 WHERE id=$1 RETURNING true", uid, b.daily_limit):
            raise ApiError("not_found")
        await note(c, a, q, "limit", uid, daily_limit=b.daily_limit)
    return {"ok": True}


class RoleIn(BaseModel):
    role: str = Field(pattern="^(user|admin)$")


@r.post("/users/{uid}/role")
async def role(uid: int, b: RoleIn, a: Admin, q: Request) -> dict:
    if uid == a["user_id"]:
        raise ApiError("forbidden", "Oʻz huquqingizni oʻzgartira olmaysiz.")
    async with db.pool().acquire() as c, c.transaction():
        if not await c.fetchval("UPDATE users SET role=$2 WHERE id=$1 RETURNING true", uid, b.role):
            raise ApiError("not_found")
        await note(c, a, q, "role", uid, role=b.role)
    deps.forget(uid)
    return {"ok": True}


@r.post("/users/{uid}/password")
async def temp_password(uid: int, a: Admin, q: Request) -> dict:
    """Vaqtinchalik parol: bir marta ko'rsatiladi, eski sessiyalar yopiladi."""
    if uid == a["user_id"]:
        raise ApiError("forbidden", "Oʻz parolingizni Profilda almashtiring.")
    pw = rand(9) + "7a"
    h = await hash_password(pw)
    async with db.pool().acquire() as c, c.transaction():
        if not await c.fetchval("UPDATE users SET password_hash=$2 WHERE id=$1 RETURNING true", uid, h):
            raise ApiError("not_found")
        await c.execute("DELETE FROM sessions WHERE user_id=$1", uid)
        await note(c, a, q, "password", uid)
    deps.forget(uid)
    return {"password": pw}


@r.get("/messages")
async def msgs(a: Admin, status: str = "", q: str = Query("", max_length=40), page: int = Query(1, ge=1, le=2000)) -> dict:
    d = "".join(c for c in q if c.isdigit())
    x = await db.pool().fetch(
        """SELECT m.*, u.name AS u_name, u.surname AS u_surname, p.name AS p_name FROM messages m JOIN users u ON u.id=m.user_id JOIN projects p ON p.id=m.project_id
           WHERE m.mode='live' AND ($1::text[] IS NULL OR m.status=ANY($1)) AND ($2='' OR m.id=$2 OR ($3<>'' AND m.phone LIKE '%'||$3||'%'))
           ORDER BY m.created_at DESC LIMIT $4 OFFSET $5""", list(STATUS[status]) if status in STATUS else None, q.strip(), d, P + 1, (page - 1) * P,
    )
    return {"items": [{**view(m), "user_id": m["user_id"], "user": f"{m['u_name']} {m['u_surname']}", "project": m["p_name"], "cost_usd": float(m["provider_cost"] or 0)} for m in x[:P]], "more": len(x) > P}


@r.get("/payments")
async def pays(a: Admin, status: str = "", page: int = Query(1, ge=1, le=2000)) -> dict:
    x = await db.pool().fetch(
        """SELECT p.id,p.provider,p.amount,p.status,p.txn,p.created_at,p.paid_at,p.user_id,u.name||' '||u.surname AS user, u.phone FROM payments p JOIN users u ON u.id=p.user_id
           WHERE ($1='' OR ($1='tolandi' AND status='paid') OR ($1='kutilmoqda' AND status IN ('pending','processing')) OR ($1='bekor' AND status IN ('cancelled','expired')))
           ORDER BY p.id DESC LIMIT $2 OFFSET $3""", status, P + 1, (page - 1) * P,
    )
    return {"items": rows(x[:P]), "more": len(x) > P}


@r.get("/files/{fid}")
async def file(fid: str, a: Admin) -> Response:
    x = await db.pool().fetchrow("SELECT kind,data FROM files WHERE id=$1", fid)
    if x is None:
        raise ApiError("not_found")
    return files.serve(x["kind"], x["data"])


@r.get("/topups")
async def topups(a: Admin, status: str = Query("pending", pattern="^(pending|approved|rejected)$"), page: int = Query(1, ge=1, le=2000)) -> dict:
    x = await db.pool().fetch(
        """SELECT t.id,t.user_id,t.amount,t.payer,t.telegram,t.phone,t.status,t.reason,t.ip,t.created_at,t.decided_at,u.name||' '||u.surname AS "user",u.balance,u.blocked,d.name AS admin,
             substring(r.image FOR 4)='%PDF'::bytea AS pdf
           FROM topups t JOIN receipts r ON r.topup_id=t.id JOIN users u ON u.id=t.user_id LEFT JOIN users d ON d.id=t.decided_by WHERE t.status=$1
           ORDER BY CASE WHEN $1='pending' THEN t.id ELSE -t.id END LIMIT $2 OFFSET $3""", status, P + 1, (page - 1) * P)
    return {"items": rows(x[:P]), "more": len(x) > P}


@r.get("/topups/{tid}/receipt")
async def receipt(tid: int, a: Admin) -> Response:
    img = await db.pool().fetchval("SELECT image FROM receipts WHERE topup_id=$1", tid)
    if img is None:
        raise ApiError("not_found")
    return files.serve("pdf" if img.startswith(b"%PDF") else "image", img)


@r.post("/topups/{tid}")
async def topup_decide(tid: int, b: VerifyIn, a: Admin, q: Request) -> dict:
    """Tasdiqlansa, so'ralgan summa bir marta qo'shiladi. Ikki admin bir vaqtda bossa ham."""
    if not b.ok and len(b.reason.strip()) < 3:
        raise ApiError("body_invalid", "Sababini yozing, foydalanuvchi koʻradi.", field="reason")
    async with db.pool().acquire() as c, c.transaction():
        t = await c.fetchrow(
            "UPDATE topups SET status=$2,reason=$3,decided_at=now(),decided_by=$4 WHERE id=$1 AND status='pending' RETURNING user_id,amount",
            tid, "approved" if b.ok else "rejected", "" if b.ok else b.reason.strip(), a["user_id"])
        if t is None:
            raise ApiError("conflict", "Bu soʻrov allaqachon koʻrib chiqilgan.")
        if b.ok:
            await ledger.move(c, t["user_id"], t["amount"], "topup", admin_id=a["user_id"], note="karta orqali", idem_key=f"topup:{tid}")
        await note(c, a, q, "topup_ok" if b.ok else "topup_no", t["user_id"], amount=t["amount"], reason=b.reason.strip(), topup=tid)
    return {"ok": True}


@r.get("/tickets")
async def tickets(a: Admin, open: bool = True) -> list[dict]:
    return rows(await db.pool().fetch(
        """SELECT t.*, u.name, u.surname, u.phone,
             (SELECT COALESCE(jsonb_agg(jsonb_build_object('id',f.id,'name',f.name,'kind',f.kind,'size',f.size) ORDER BY f.created_at),'[]') FROM files f WHERE f.ticket_id=t.id) AS files FROM tickets t JOIN users u ON u.id=t.user_id
           WHERE (t.replied_at IS NULL)=$1 ORDER BY CASE WHEN $1 THEN t.id ELSE -t.id END LIMIT 100""", open))


class ReplyIn(BaseModel):
    reply: str = Field(min_length=2, max_length=3000)


@r.post("/tickets/{tid}")
async def reply(tid: int, b: ReplyIn, a: Admin, q: Request) -> dict:
    async with db.pool().acquire() as c, c.transaction():
        uid = await c.fetchval("UPDATE tickets SET reply=$2, replied_at=now(), replied_by=$3 WHERE id=$1 RETURNING user_id", tid, b.reply.strip(), a["user_id"])
        if uid is None:
            raise ApiError("not_found")
        await note(c, a, q, "reply", uid, ticket=tid)
    return {"ok": True}


class SetIn(BaseModel):
    price_telegram: int = Field(ge=0, le=100_000)
    basic_hourly: int = Field(ge=0, le=1_000_000)
    basic_daily: int = Field(ge=0, le=1_000_000)
    basic_monthly: int = Field(ge=0, le=30_000_000)
    hourly_limit: int = Field(ge=0, le=1_000_000)
    daily_limit: int = Field(ge=0, le=1_000_000)
    monthly_limit: int = Field(ge=0, le=30_000_000)
    projects_basic: int = Field(ge=1, le=1000)
    projects_person: int = Field(ge=1, le=1000)
    projects_yatt: int = Field(ge=1, le=1000)
    projects_mchj: int = Field(ge=1, le=1000)
    welcome_bonus: int = Field(ge=0, le=1_000_000)
    require_verify: bool
    signup_open: bool
    only_uz: bool
    no_vpn: bool
    pay_card: str = Field("", max_length=30)
    pay_card_name: str = Field("", max_length=60)
    support_contact: str = Field("", max_length=80)


@r.get("/settings")
async def sget(a: Admin) -> dict:
    return await settings.get()


@r.put("/settings")
async def sput(b: SetIn, a: Admin, q: Request) -> dict:
    for f, h, d, m in (("basic_daily", b.basic_hourly, b.basic_daily, b.basic_monthly), ("daily_limit", b.hourly_limit, b.daily_limit, b.monthly_limit)):
        if not h <= d <= m:
            raise ApiError("body_invalid", "Soatlik limit kunlikdan, kunlik oylikdan katta boʻlmasin.", field=f)
    b.pay_card, b.pay_card_name = " ".join(b.pay_card.split()), b.pay_card_name.strip()
    if b.pay_card and not re.fullmatch(r"\d{16}", b.pay_card.replace(" ", "")):
        raise ApiError("body_invalid", "Karta raqami 16 ta raqam boʻlsin.", field="pay_card")
    old, new = await settings.get(), b.model_dump()
    async with db.pool().acquire() as c, c.transaction():
        await settings.put(c, new)
        await note(c, a, q, "settings", None, **{k: [old[k], v] for k, v in new.items() if old[k] != v})
    settings.drop()
    return new


@r.get("/audit")
async def audit(a: Admin, before: int | None = None) -> dict:
    x = await db.pool().fetch(
        """SELECT l.id,l.action,l.data,l.ip,l.created_at,l.user_id, a.name||' '||a.surname AS admin, u.name||' '||u.surname AS "user" FROM audit l
           LEFT JOIN users a ON a.id=l.admin_id LEFT JOIN users u ON u.id=l.user_id WHERE ($1::bigint IS NULL OR l.id<$1) ORDER BY l.id DESC LIMIT $2""", before, P + 1,
    )
    return {"items": rows(x[:P]), "more": len(x) > P}
