"""Hisob ochish va kirish: faqat telefon raqami va parol.

Raqam kod bilan tasdiqlanadi: DevSMS ulangan bo'lsa SMS, bo'lmasa Telegram orqali."""

import re

import asyncpg
from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, Field

from ..core import db
from ..core.config import config
from ..core.errors import ApiError
from ..core.limits import clear, hit
from ..core.security import check_password, hash_password, new_code, new_id, norm_phone, rand, same, sha
from ..services import gateway, settings, sms
from . import deps

r = APIRouter(prefix="/api/auth", tags=["auth"])


MAX_ACCOUNTS = 3  # bitta qurilmadan


def phone_of(v: str) -> str:
    p = norm_phone(v)  # hisob faqat O'zbekiston raqamiga
    if not p:
        raise ApiError("phone_invalid", field="phone")
    return p


def good_password(p: str) -> str:
    if not 8 <= len(p) <= 128 or not re.search(r"[^\W\d_]", p) or not re.search(r"\d", p):
        raise ApiError("body_invalid", "Parol kamida 8 ta belgi, ichida harf va raqam boʻlsin.", field="password")
    return p


async def few_accounts(q: Request) -> None:
    dev = deps.device_of(q)
    if dev and await db.pool().fetchval("SELECT count(*) FROM users WHERE device=$1", dev) >= MAX_ACCOUNTS:
        e = await deps.device_blocked(dev)
        raise ApiError("device_blocked", e.message.replace("Qurilmangiz xavfli deb topildi", "Bu qurilmadan koʻp hisob ochilgan"))


def codes_on() -> bool:
    return sms.ready() or gateway.ready()


async def signup_open() -> bool:
    """Jonli serverda raqamni kod bilan tasdiqlab bo'lmasa, hisob ochish yopiq turadi."""
    return (await settings.get())["signup_open"] and (codes_on() or config().dev)


def panel_only(q: Request) -> None:
    if q.headers.get("x-panel") != "1":
        raise ApiError("forbidden")


@r.get("/config")
async def cfg() -> dict:
    return {"codes": codes_on(), "via": "sms" if sms.ready() else "telegram", "signup_open": await signup_open()}


class CodeIn(BaseModel):
    phone: str = Field(max_length=24)
    purpose: str = Field(pattern="^(signup|reset)$")


@r.post("/code")
async def send_code(b: CodeIn, q: Request) -> dict:
    panel_only(q)
    ph = phone_of(b.phone)
    if not codes_on():
        raise ApiError("channel_off", "Hozir kod yuborib boʻlmaydi. Parolni tiklash uchun Yordamga yozing.")
    await deps.check_device(q)
    await hit(f"code:ip:{deps.ip_of(q)}", 15, 3600)
    exists = await db.pool().fetchval("SELECT 1 FROM users WHERE phone=$1", ph)
    if b.purpose == "signup":
        if not await signup_open():
            raise ApiError("forbidden", "Hozircha yangi hisob ochish yopiq.")
        if exists:
            raise ApiError("conflict", "Bu raqamda hisob bor. “Kirish” ni tanlang.", field="phone")
        await few_accounts(q)
    elif not exists:
        raise ApiError("not_found", "Bu raqam bilan hisob yoʻq.", field="phone")
    await hit(f"code:m:{ph}", 1, 55, message="Kod yuborildi. Yangisini bir daqiqadan keyin soʻrang.")
    await hit(f"code:d:{ph}", 6, 86400, message="Bugun juda koʻp kod soʻraldi. Ertaga urinib koʻring.")
    await hit("code:all:d", 2000, 86400)
    await hit("code:all", 300, 3600)  # begona raqamlarga yog'dirib pulimizni kuydirmasin
    code, cid = new_code(), new_id("cd")
    try:
        if sms.ready():
            await sms.send(ph, code, b.purpose)
        else:
            await gateway.send(ph, code, 300, "")
    except sms.SmsError as e:
        raise ApiError("server_error", "SMS yuborib boʻlmadi. Birozdan keyin qayta urinib koʻring.") from e
    except gateway.GatewayError as e:
        if e.code.startswith("PHONE_N"):
            raise ApiError("phone_invalid", "Bu raqamda Telegram topilmadi. Telegram ochilgan raqamni yozing.", field="phone") from e
        raise ApiError("server_error", "Telegram hozir javob bermadi. Birozdan keyin qayta urinib koʻring.") from e
    await db.pool().execute(
        "INSERT INTO phone_codes (id,phone,purpose,code_hash,expires_at) VALUES ($1,$2,$3,$4,now()+interval '10 minutes')",
        cid, ph, b.purpose, sha(cid + code),
    )
    return {"id": cid}


class CheckIn(BaseModel):
    id: str = Field(max_length=40)
    code: str = Field(max_length=8)


@r.post("/code/check")
async def check_code(b: CheckIn, q: Request) -> dict:
    panel_only(q)
    c = await db.pool().fetchrow(
        "UPDATE phone_codes SET attempts=attempts+1 WHERE id=$1 AND NOT used AND expires_at>now() AND attempts<5 RETURNING *", b.id
    )
    if c is None:
        raise ApiError("code_invalid", "Kod eskirgan yoki koʻp marta notoʻgʻri yozildi. Yangi kod oling.", field="code")
    if not same(c["code_hash"], sha(b.id + b.code)):
        raise ApiError("code_invalid", "Kod notoʻgʻri. Qayta yozing yoki yangi kod oling.", field="code")
    await db.pool().execute("UPDATE phone_codes SET verified=true WHERE id=$1", b.id)
    return {"ok": True}


async def use_code(c, cid: str, phone: str, purpose: str) -> None:
    if not await c.fetchval(
        """UPDATE phone_codes SET used=true WHERE id=$1 AND phone=$2 AND purpose=$3 AND verified AND NOT used
           AND expires_at>now()-interval '20 minutes' RETURNING true""", cid, phone, purpose,
    ):
        raise ApiError("code_invalid", "Raqam tasdiqlanmagan. Yangi kod oling.", field="code")


class SignupIn(BaseModel):
    phone: str = Field(max_length=24)
    password: str = Field(max_length=128)
    name: str = Field(max_length=60)
    surname: str = Field(max_length=60)
    age: int = Field(ge=16, le=100)
    purpose: str = Field(min_length=2, max_length=120)
    code_id: str = Field("", max_length=40)


@r.post("/signup")
async def signup(b: SignupIn, q: Request, resp: Response) -> dict:
    panel_only(q)
    ph = phone_of(b.phone)
    good_password(b.password)
    await deps.check_device(q)
    await few_accounts(q)
    name, surname = b.name.strip(), b.surname.strip()
    if len(name) < 2:
        raise ApiError("body_invalid", "Ismingizni yozing.", field="name")
    if len(surname) < 2:
        raise ApiError("body_invalid", "Familiyangizni yozing.", field="surname")
    if not await signup_open():
        raise ApiError("forbidden", "Hozircha yangi hisob ochish yopiq.")
    await hit(f"signup:{deps.ip_of(q)}", 10, 3600)
    await hit(f"signup:d:{deps.ip_of(q)}", 30, 86400)  # mobil operatorda koʻp odam bitta IP da boʻladi, shuning uchun juda tor emas
    h = await hash_password(b.password)
    try:
        async with db.pool().acquire() as c, c.transaction():
            if codes_on():
                await use_code(c, b.code_id, ph, "signup")
            uid = await c.fetchval(
                """INSERT INTO users (phone,phone_verified,password_hash,name,surname,age,purpose,signup_ip,device,terms_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,now()) RETURNING id""",
                ph, codes_on(), h, name, surname, b.age, b.purpose.strip(), deps.ip_of(q), deps.device_of(q, resp),
            )
            await c.execute("INSERT INTO projects (user_id,name,webhook_secret) VALUES ($1,'Birinchi loyiha',$2)", uid, "whsec_" + rand(32))
    except asyncpg.UniqueViolationError as e:
        raise ApiError("conflict", "Bu raqamda hisob bor. “Kirish” ni tanlang.", field="phone") from e
    await deps.open_session(q, resp, uid)
    return {"ok": True}


class LoginIn(BaseModel):
    phone: str = Field(max_length=24)
    password: str = Field(max_length=128)


@r.post("/login")
async def login(b: LoginIn, q: Request, resp: Response) -> dict:
    panel_only(q)
    ph = phone_of(b.phone)
    ip = deps.ip_of(q)
    await hit(f"login:ip:{ip}", 40, 900)
    await hit(f"login:{ph}:{ip}", 8, 900, message="Koʻp marta notoʻgʻri urinildi. 15 daqiqadan keyin qayta urinib koʻring.")
    await hit(f"login:{ph}", 50, 3600)
    u = await db.pool().fetchrow("SELECT id, password_hash, blocked, block_reason, role FROM users WHERE phone=$1", ph)
    if not await check_password(u["password_hash"] if u else None, b.password):
        if dev := deps.device_of(q):
            try:
                await hit(f"guess:{dev}", 25, 3600)
            except ApiError:  # parol terib ko'ryapti
                await deps.block_device(dev, "Parolni koʻp marta notoʻgʻri terdi")
                raise await deps.device_blocked(dev) from None
        raise ApiError("body_invalid", "Raqam yoki parol notoʻgʻri.", status=400, field="password")
    if u["blocked"]:
        raise ApiError("blocked", f"Hisob toʻxtatilgan. {u['block_reason']}".strip())
    if u["role"] != "admin":
        await deps.check_device(q)
    await clear(f"login:{ph}:{ip}")
    await clear(f"login:{ph}")
    await deps.open_session(q, resp, u["id"])
    return {"ok": True}


class ResetIn(BaseModel):
    phone: str = Field(max_length=24)
    password: str = Field(max_length=128)
    code_id: str = Field(max_length=40)


@r.post("/reset")
async def reset(b: ResetIn, q: Request, resp: Response) -> dict:
    panel_only(q)
    ph = phone_of(b.phone)
    good_password(b.password)
    await deps.check_device(q)
    await hit(f"reset:{deps.ip_of(q)}", 10, 3600)
    h = await hash_password(b.password)
    async with db.pool().acquire() as c, c.transaction():
        await use_code(c, b.code_id, ph, "reset")
        uid = await c.fetchval("UPDATE users SET password_hash=$2, phone_verified=true WHERE phone=$1 AND NOT blocked RETURNING id", ph, h)
        if uid is None:
            raise ApiError("blocked")
        await c.execute("DELETE FROM sessions WHERE user_id=$1", uid)
    deps.forget(uid)
    await deps.open_session(q, resp, uid)
    return {"ok": True}


@r.post("/logout")
async def logout(q: Request, resp: Response) -> dict:
    panel_only(q)
    if t := q.cookies.get(deps.COOKIE):
        await db.pool().execute("DELETE FROM sessions WHERE id=$1", sha(t))
        deps._sess.pop(sha(t), None)
    resp.delete_cookie(deps.COOKIE, path="/")
    return {"ok": True}
