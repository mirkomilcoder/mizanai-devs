"""Kim so'rayapti: panel sessiyasi (cookie) yoki API kaliti. Natija bir necha soniya xotirada."""

import datetime as dt
import ipaddress
import logging
import secrets
import time
from typing import Annotated

from fastapi import Depends, Request, Response

from ..core import db
from ..core.config import config
from ..core.errors import ApiError
from ..core.limits import hit
from ..core.security import sha

COOKIE = "mizan_devs"
DAYS, MAX_DEVICES = 30, 10
_sess: dict[str, tuple[float, object]] = {}
_keys: dict[str, tuple[float, object]] = {}
TTL = 5.0


def forget(user_id: int | None = None) -> None:
    """Bloklash, kalit o'chirish kabi ishlardan keyin: eski ruxsat darhol tugaydi."""
    for c in (_sess, _keys):
        if user_id is None:
            c.clear()
        else:
            for k in [k for k, (_, v) in c.items() if v["user_id"] == user_id]:  # type: ignore[index]
                del c[k]


def _put(cache: dict, k: str, v: object) -> None:
    if len(cache) > 20_000:
        cache.clear()
    cache[k] = (time.monotonic() + TTL, v)


log = logging.getLogger("devs.ip")
# Cloudflare manzillari (cloudflare.com/ips). CF-Connecting-IP ga faqat so'rov chindan Cloudflare'dan kelgan bo'lsa ishonamiz
CF = [ipaddress.ip_network(i) for i in (
    "173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22", "141.101.64.0/18", "108.162.192.0/18", "190.93.240.0/20",
    "188.114.96.0/20", "197.234.240.0/22", "198.41.128.0/17", "162.158.0.0/15", "104.16.0.0/13", "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22",
    "2400:cb00::/32", "2606:4700::/32", "2803:f800::/32", "2405:b500::/32", "2405:8100::/32", "2a06:98c0::/29", "2c0f:f248::/32")]
_seen: set[str] = set()


def _addr(v: str) -> ipaddress.IPv4Address | ipaddress.IPv6Address | None:
    try:
        a = ipaddress.ip_address(v.strip())
    except ValueError:
        return None
    return getattr(a, "ipv4_mapped", None) or a


def ip_of(r: Request) -> str:
    return client(r)[0]


def client(r: Request) -> tuple[str, str]:
    """Haqiqiy mijoz manzili va Cloudflare aytgan davlat (bo'lsa). Odam X-Forwarded-For ga o'zi yozgan qiymat zanjirning chap tomonida qoladi, unga yetib bormaymiz.
    IPv6 da bitta odamga butun /64 beriladi: limit aylanib o'tilmasin uchun shu bo'lak qaytadi."""
    peer = _addr(r.client.host) if r.client else None
    if not config().trusted_proxies:
        return _short(peer), ""
    chain = [*(_addr(i) for i in r.headers.get("x-forwarded-for", "").split(",") if i.strip()), peer]
    kinds, out, land = [], None, ""
    for a in reversed(chain):
        kind = "?" if a is None else "ichki" if not a.is_global else "cloudflare" if any(a in n for n in CF if n.version == a.version) else "mijoz"
        kinds.append(kind)
        if kind == "ichki":
            continue
        out = a
        if kind == "cloudflare":
            out = _addr(r.headers.get("cf-connecting-ip", ""))
        if out is not None and out == _addr(r.headers.get("cf-connecting-ip", "")):  # tunnel orqali: Cloudflare ham shu manzilni aytyapti
            land = r.headers.get("cf-ipcountry", "")[:2].upper()
            kinds.append("cf tasdiqladi")
        break
    else:  # tashqi manzil umuman ko'rinmadi (tunnel)
        out = _addr(r.headers.get("cf-connecting-ip", "")) or peer
    if (k := " < ".join(kinds)) not in _seen and len(_seen) < 20:
        _seen.add(k)
        log.info("Proksi zanjiri: %s", k)  # manzilsiz, faqat turi
    return _short(out or peer), land


def _short(a: ipaddress.IPv4Address | ipaddress.IPv6Address | None) -> str:
    return "" if a is None else str(a) if a.version == 4 else str(ipaddress.ip_network((a, 64), strict=False))


async def open_session(r: Request, resp: Response, user_id: int) -> None:
    tok = secrets.token_urlsafe(32)
    await db.pool().execute(
        "INSERT INTO sessions (id,user_id,ip,agent,expires_at) VALUES ($1,$2,$3,$4,$5)",
        sha(tok), user_id, ip_of(r), r.headers.get("user-agent", "")[:200], dt.datetime.now(dt.UTC) + dt.timedelta(days=DAYS),
    )
    await db.pool().execute(  # eng eski qurilmalar chiqariladi
        "DELETE FROM sessions WHERE user_id=$1 AND id NOT IN (SELECT id FROM sessions WHERE user_id=$1 ORDER BY created_at DESC LIMIT $2)", user_id, MAX_DEVICES)
    resp.set_cookie(COOKIE, tok, max_age=DAYS * 86400, httponly=True, secure=not config().dev, samesite="lax", path="/")


def device_of(r: Request, resp: Response) -> str:
    """Brauzerning tasodifiy belgisi: bitta odam ochgan hisoblarni bog'lash uchun, boshqa narsaga ishlatilmaydi."""
    v = r.cookies.get("mizan_dev", "")
    if not (len(v) == 32 and v.isascii() and v.isalnum()):
        v = secrets.token_hex(16)
        resp.set_cookie("mizan_dev", v, max_age=400 * 86400, httponly=True, secure=not config().dev, samesite="lax", path="/")
    return v


async def session(r: Request):
    # Boshqa sayt foydalanuvchi nomidan amal qila olmasin: maxsus sarlavhani faqat o'z panelimiz qo'shadi
    if r.method not in ("GET", "HEAD") and r.headers.get("x-panel") != "1":
        raise ApiError("forbidden")
    tok = r.cookies.get(COOKIE)
    if not tok:
        raise ApiError("login_required")
    h = sha(tok)
    if (c := _sess.get(h)) and c[0] > time.monotonic():
        return c[1]
    u = await db.pool().fetchrow(
        """SELECT s.id AS sid, u.id AS user_id, u.role, u.blocked, u.last_seen_at FROM sessions s JOIN users u ON u.id=s.user_id
           WHERE s.id=$1 AND s.expires_at>now()""", h,
    )
    if u is None:
        raise ApiError("login_required")
    if u["blocked"]:
        raise ApiError("blocked")
    if u["last_seen_at"] is None or dt.datetime.now(dt.UTC) - u["last_seen_at"] > dt.timedelta(minutes=5):
        await db.pool().execute("UPDATE users SET last_seen_at=now() WHERE id=$1", u["user_id"])
        await db.pool().execute("UPDATE sessions SET expires_at=now()+make_interval(days => $2) WHERE id=$1", h, DAYS)
    _put(_sess, h, u)
    return u


Me = Annotated[object, Depends(session)]


async def admin(u: Me):
    if u["role"] != "admin":  # type: ignore[index]
        raise ApiError("forbidden")
    return u


Admin = Annotated[object, Depends(admin)]


async def project(r: Request, u: Me):
    """Panel so'rovidagi loyiha (X-Project). Faqat o'ziniki."""
    v = r.headers.get("x-project", "")
    p = await db.pool().fetchrow("SELECT * FROM projects WHERE id=$1 AND user_id=$2", int(v), u["user_id"]) if v.isdigit() and len(v) < 18 else None  # type: ignore[index]
    if p is None:
        raise ApiError("not_found", "Loyiha topilmadi.")
    return p


Project = Annotated[object, Depends(project)]


def mode(r: Request) -> str:
    return "test" if r.headers.get("x-mode") == "test" else "live"


Mode = Annotated[str, Depends(mode)]


async def api_key(r: Request):
    a = r.headers.get("authorization", "")
    tok = a[7:].strip() if a[:7].lower() == "bearer " else ""
    if not tok.startswith("mz_") or len(tok) > 80:
        await hit(f"badkey:{ip_of(r)}", 60, 60)
        raise ApiError("key_invalid")
    h = sha(tok)
    if (c := _keys.get(h)) and c[0] > time.monotonic():
        k = c[1]
    else:
        k = await db.pool().fetchrow(
            """UPDATE api_keys k SET last_used_at=now() FROM projects p JOIN users u ON u.id=p.user_id
               WHERE k.hash=$1 AND k.revoked_at IS NULL AND p.id=k.project_id
               RETURNING k.id, k.mode, k.mask, k.project_id, p.user_id, u.blocked""", h,
        )
        if k is None:
            await hit(f"badkey:{ip_of(r)}", 60, 60)
            raise ApiError("key_invalid")
        _put(_keys, h, k)
    r.state.key = k
    if k["blocked"]:  # type: ignore[index]
        raise ApiError("blocked")
    await hit(f"key:{k['id']}", 20, 1)  # type: ignore[index]
    return k


Key = Annotated[object, Depends(api_key)]
