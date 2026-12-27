"""Kod yuborish: qabul qilish (tez, bitta tranzaksiya), holat o'zgarishi, pulni qaytarish."""

import asyncio
import datetime as dt
from zoneinfo import ZoneInfo

import asyncpg

from ..core import db
from ..core.errors import ApiError
from ..core.limits import hit
from ..core.security import mask_code, new_id, norm_any
from . import gateway, ledger, settings

TZ = ZoneInfo("Asia/Tashkent")
TEST_FAIL = "+998900000001"
wake = asyncio.Event()       # navbatga yangi ish tushdi
hooks_wake = asyncio.Event()

# Mijozga ko'rinadigan sabablar
REASONS = {
    "not_delivered": "Kod muddatida yetib bormadi",
    "no_telegram": "Bu raqamda Telegram yoʻq yoki kod qabul qilmaydi",
    "provider": "Telegram vaqtincha qabul qilmadi",
    "test": "Sinov raqami: doim xato qaytaradi",
}
RANK = {"queued": 0, "sending": 1, "sent": 2, "delivered": 3, "read": 4, "failed": 9}


def today() -> dt.date:
    return dt.datetime.now(TZ).date()


def public(m, *, brief: bool = False) -> dict:
    """Mijozga ko'rinadigan shakl (API, webhook, panel bir xil)."""
    t = lambda k: m[k].astimezone(TZ).isoformat(timespec="seconds") if m[k] else None  # noqa: E731
    st = {"sending": "queued"}.get(m["status"], m["status"])
    o = {"id": m["id"], "channel": m["channel"], "to": m["phone"], "status": st, "price": 0 if m["refunded"] else m["price"], "mode": m["mode"], "created_at": t("created_at")}
    if m["error"]:
        o["error"], o["error_message"] = m["error"], REASONS.get(m["error"], m["error"])
    if not brief:
        o |= {k: t(k) for k in ("sent_at", "delivered_at", "read_at", "failed_at")}
    return o


async def accept(
    *, user_id: int, project_id: int, key_id: int | None, mode: str, to: str, code: str, ttl: int = 300, idem: str | None = None, ip: str = "",
) -> tuple[asyncpg.Record, bool]:
    """Xabarni qabul qiladi, pulni yechadi, navbatga qo'yadi. (xabar, yangimi) qaytaradi."""
    phone = norm_any(to)
    if not phone:
        raise ApiError("phone_invalid", "Raqam notoʻgʻri. Oʻzbekiston: +998 va 9 ta raqam. Boshqa davlat: + va davlat kodi bilan.", field="to")
    if not isinstance(code, str) or not (code.isascii() and code.isdigit() and 4 <= len(code) <= 8):
        raise ApiError("code_invalid", field="code")
    if not 30 <= ttl <= 3600:
        raise ApiError("ttl_invalid", field="ttl")
    live = mode == "live"
    cfg = await settings.get()
    p = db.pool()

    async def old() -> asyncpg.Record | None:
        if not idem:
            return None
        m = await p.fetchrow("SELECT * FROM messages WHERE project_id=$1 AND mode=$2 AND idem_key=$3", project_id, mode, idem)
        if m and (m["phone"] != phone or m["code_mask"] != mask_code(code)):
            raise ApiError("idempotency_mismatch")
        return m

    if m := await old():
        return m, False
    if live:
        if not gateway.ready():
            raise ApiError("channel_off")
        # Firibgarlikdan himoya: bitta raqamga ketma-ket kod yog'dirib bo'lmaydi
        await hit(f"to:{project_id}:{phone}:m", 2, 60, "recipient_limit")
        await hit(f"to:{phone}:h", 10, 3600, "recipient_limit")
    price = int(cfg["price_telegram"]) if live else 0
    mid = new_id("tg")
    try:
        async with p.acquire() as c, c.transaction():
            u = await c.fetchrow("SELECT blocked, verify, daily_limit, device, signup_ip, role, (SELECT about FROM projects WHERE id=$2) AS about FROM users WHERE id=$1 FOR NO KEY UPDATE", user_id, project_id)
            if u is None or u["blocked"]:
                raise ApiError("blocked")
            if live:
                if cfg["require_verify"] and u["verify"] != "ok":
                    raise ApiError("not_verified")
                if not u["about"] and u["role"] != "admin":
                    raise ApiError("project_info")
                ok = u["verify"] == "ok"
                lim, now = settings.limits_of(cfg, u["daily_limit"], ok), dt.datetime.now(TZ)
                n = await c.fetchrow(
                    """INSERT INTO daily_usage (user_id, day, n, hour, hour_n) VALUES ($1,$2,1,$3,1)
                       ON CONFLICT (user_id, day) DO UPDATE SET n = daily_usage.n + 1, hour = $3,
                         hour_n = CASE WHEN daily_usage.hour = $3 THEN daily_usage.hour_n + 1 ELSE 1 END RETURNING n, hour_n""", user_id, now.date(), now.hour,
                )
                if n["n"] > lim["day"]:
                    raise ApiError("limit_reached")
                if n["hour_n"] > lim["hour"]:
                    raise ApiError("limit_reached", f"Soatlik limit tugadi: {lim['hour']} ta. {now.hour + 1:02}:00 da yangilanadi.", retry_after=3600 - now.minute * 60 - now.second)
                if await c.fetchval("SELECT sum(n) FROM daily_usage WHERE user_id=$1 AND day>=$2", user_id, now.date().replace(day=1)) > lim["month"]:
                    raise ApiError("limit_reached", f"Oylik limit tugadi: {lim['month']} ta. Koʻproq kerak boʻlsa, Yordamga yozing.")
                if not ok and u["daily_limit"] is None and (u["device"] or u["signup_ip"]):
                    # Ko'p hisob ochib limitni ko'paytirib bo'lmaydi: bitta qurilma bitta limit, bitta IP esa 5 barobari (mobil operatorda IP umumiy)
                    s = await c.fetchrow(
                        """SELECT COALESCE(sum(d.n) FILTER (WHERE x.device<>'' AND x.device=$1),0) AS dev, COALESCE(sum(d.n) FILTER (WHERE x.signup_ip<>'' AND x.signup_ip=$2),0) AS ip
                           FROM users x JOIN daily_usage d ON d.user_id=x.id AND d.day=$3
                           WHERE x.verify<>'ok' AND ((x.device<>'' AND x.device=$1) OR (x.signup_ip<>'' AND x.signup_ip=$2))""", u["device"], u["signup_ip"], now.date(),
                    )
                    if s["dev"] > lim["day"] or s["ip"] > lim["day"] * 5:
                        raise ApiError("limit_reached", "Tasdiqlanmagan hisoblarning umumiy limiti tugadi. Hisobingizni tasdiqlang yoki ertaga qayta urinib koʻring.")
            m = await c.fetchrow(
                """INSERT INTO messages (id,user_id,project_id,key_id,mode,phone,code,code_mask,ttl,price,idem_key,ip)
                   VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *""",
                mid, user_id, project_id, key_id, mode, phone, code, mask_code(code), ttl, price, idem, ip,
            )
            if price:
                await ledger.move(c, user_id, -price, "message", message_id=mid)
    except asyncpg.UniqueViolationError:  # bir xil so'rov bir vaqtda ikki marta keldi
        if m := await old():
            return m, False
        raise
    wake.set()
    return m, True


async def advance(mid: str, status: str, *, error: str = "", at: dt.datetime | None = None) -> bool:
    """Holatni faqat oldinga suradi. failed bo'lsa pul bir marta qaytadi. Webhook navbatga tushadi."""
    at = at or dt.datetime.now(dt.UTC)
    async with db.pool().acquire() as c, c.transaction():
        m = await c.fetchrow("SELECT * FROM messages WHERE id=$1 FOR UPDATE", mid)
        if m is None or m["status"] == "failed" or RANK[status] <= RANK[m["status"]]:
            return False
        if status == "failed" and m["status"] in ("delivered", "read"):
            return False
        at = max(at, m["created_at"])  # Telegram soati bizdan orqada bo'lsa ham vaqt manfiy chiqmaydi
        final = status in ("delivered", "read", "failed")
        m = await c.fetchrow(
            """UPDATE messages SET status=$2::text, error=$3, sent_at=COALESCE(sent_at, CASE WHEN $2::text IN ('sent','delivered','read') THEN $4::timestamptz END),
                  delivered_at=COALESCE(delivered_at, CASE WHEN $2::text IN ('delivered','read') THEN $4::timestamptz END),
                  read_at=CASE WHEN $2::text='read' THEN $4::timestamptz END, failed_at=CASE WHEN $2::text='failed' THEN $4::timestamptz END,
                  code=CASE WHEN $5::bool THEN NULL ELSE code END, refunded=($2::text='failed' AND price>0)
                WHERE id=$1 RETURNING *""",
            mid, status, error, at, final or status == "sent",
        )
        if m["refunded"]:
            await ledger.move(c, m["user_id"], m["price"], "refund", message_id=mid, note=REASONS.get(error, error))
        if m["status"] == "failed" and m["mode"] == "live":
            await c.execute("UPDATE daily_usage SET n = GREATEST(n-1,0), hour_n = GREATEST(hour_n-1,0) WHERE user_id=$1 AND day=$2", m["user_id"], m["created_at"].astimezone(TZ).date())
        if final and await c.fetchval("SELECT webhook_url <> '' FROM projects WHERE id=$1", m["project_id"]):
            await c.execute(
                "INSERT INTO webhook_deliveries (id,project_id,message_id,event,payload) VALUES ($1,$2,$3,$4,$5)",
                new_id("wh"), m["project_id"], mid, f"message.{status}", {"event": f"message.{status}", **public(m)},
            )
    hooks_wake.set()  # tranzaksiya tugagandan keyin: ishchi yozuvni koʻradi
    return True


async def report(r: dict) -> bool:
    """Telegram holat hisoboti (callback yoki checkVerificationStatus)."""
    d = r.get("delivery_status") or {}
    st = d.get("status")
    mid = await db.pool().fetchval("SELECT id FROM messages WHERE provider_id=$1 OR id=$2", r.get("request_id"), str(r.get("payload") or ""))
    if not mid or not st:
        return False
    at = dt.datetime.fromtimestamp(d["updated_at"], dt.UTC) if isinstance(d.get("updated_at"), int) else None
    if st in ("sent", "delivered", "read"):
        return await advance(mid, st, at=at)
    if st in ("expired", "revoked"):
        return await advance(mid, "failed", error="not_delivered", at=at)
    return False
