"""Kim so'rayapti: panel sessiyasi (cookie) yoki API kaliti. Natija bir necha soniya xotirada."""

import datetime as dt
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
DAYS = 30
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


def ip_of(r: Request) -> str:
    n = config().trusted_proxies
    if n and (x := r.headers.get("x-forwarded-for")):
        parts = [i.strip() for i in x.split(",")]
        return parts[-min(n, len(parts))][:64]
    return r.client.host if r.client else ""


async def open_session(r: Request, resp: Response, user_id: int) -> None:
    tok = secrets.token_urlsafe(32)
    await db.pool().execute(
        "INSERT INTO sessions (id,user_id,ip,agent,expires_at) VALUES ($1,$2,$3,$4,$5)",
        sha(tok), user_id, ip_of(r), r.headers.get("user-agent", "")[:200], dt.datetime.now(dt.UTC) + dt.timedelta(days=DAYS),
    )
    resp.set_cookie(COOKIE, tok, max_age=DAYS * 86400, httponly=True, secure=not config().dev, samesite="lax", path="/")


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
