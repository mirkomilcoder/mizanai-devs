"""Bitta jarayon: API, panel, admin, tayyor frontend va fon ishchisi."""

import base64
import hashlib
import json
import logging
import mimetypes
import re
import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response
from starlette.exceptions import HTTPException

from .api import admin, auth, deps, panel, public
from .core import db, geo, limits
from .core.config import config
from .core.errors import ApiError
from .core.security import hash_password, mask_code, new_id, norm_phone, rand
from .services import files, gateway, reqlog, settings, sms, trace, worker

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logging.getLogger("httpx").setLevel(logging.WARNING)
log = logging.getLogger("app")
DIST = (Path(__file__).resolve().parents[1] / config().static_dir).resolve()
MAX_BODY = 64 * 1024
BIG = {"/api/panel/topups": 2 * 1024 * 1024, "/api/panel/files": files.MAX}  # faqat fayl olinadigan joylar


async def bootstrap() -> None:
    ph = norm_phone(config().admin_phone)
    if not ph:
        return
    p = db.pool()
    old, pw = await p.fetchrow("SELECT id, phone_verified OR role='admin' AS own FROM users WHERE phone=$1", ph), config().admin_password
    if old and not old["own"]:
        # Raqam kodsiz ochilgan: begona odam bo'lishi mumkin. Faqat serverdagi parol bilan egasiga qaytariladi
        if len(pw) < 8:
            return log.warning("ADMIN_PHONE raqami tasdiqlanmagan hisobda: ADMIN_PASSWORD kiriting")
        async with p.acquire() as c, c.transaction():
            await c.execute("UPDATE users SET password_hash=$2, phone_verified=true WHERE id=$1", old["id"], await hash_password(pw))
            await c.execute("DELETE FROM sessions WHERE user_id=$1", old["id"])
            await c.execute("UPDATE api_keys SET revoked_at=now() WHERE revoked_at IS NULL AND project_id IN (SELECT id FROM projects WHERE user_id=$1)", old["id"])
        deps.forget(old["id"])
    if old:
        await p.execute("UPDATE users SET role='admin', verify='ok', blocked=false WHERE id=$1", old["id"])
        return
    if len(pw) < 8:
        log.warning("Admin yaratilmadi: ADMIN_PASSWORD yoʻq yoki 8 belgidan qisqa")
    else:
        uid = await p.fetchval(
            """INSERT INTO users (phone,phone_verified,password_hash,name,surname,role,verify,verified_at,purpose) VALUES ($1,true,$2,'MIZAN','Admin','admin','ok',now(),'Boshqaruv')
               ON CONFLICT (phone) DO NOTHING RETURNING id""", ph, await hash_password(pw),
        )
        if uid:
            await p.execute("INSERT INTO projects (user_id,name,webhook_secret) VALUES ($1,'MIZAN AI',$2)", uid, "whsec_" + rand(32))
            log.info("Birinchi admin yaratildi")


@asynccontextmanager
async def life(app: FastAPI):
    await db.connect()
    done = await db.migrate()
    if done:
        log.info("Migratsiya: %s", ", ".join(done))
    await limits.connect()
    await bootstrap()
    worker.start()
    reqlog.start()
    if not gateway.ready():
        log.warning("TELEGRAM_GATEWAY_TOKEN yoʻq: jonli kod yuborilmaydi, test rejimi ishlaydi")
    yield
    await worker.stop()
    await reqlog.stop()
    await trace.flush()
    await gateway.close()
    await sms.close()
    await limits.disconnect()
    await db.disconnect()


app = FastAPI(title="MIZAN Devs API", version="1.0", lifespan=life, docs_url=None, redoc_url=None, openapi_url=None)
for x in (auth.r, panel.r, admin.r, public.r, public.hooks):
    app.include_router(x)


def fail(e: ApiError) -> JSONResponse:
    return JSONResponse(e.body(), e.status, headers={"Retry-After": str(e.retry_after)} if e.retry_after else None)


@app.exception_handler(ApiError)
async def on_api(q: Request, e: ApiError):
    return fail(e)


@app.exception_handler(RequestValidationError)
async def on_valid(q: Request, e: RequestValidationError):
    f = next((str(i["loc"][-1]) for i in e.errors() if i.get("loc")), "")
    missing = any(i["type"] == "missing" for i in e.errors())
    return fail(ApiError("body_invalid", f"“{f}” {'yozilmagan' if missing else 'notoʻgʻri'}." if f and not f.isdigit() else "", field=f))


@app.exception_handler(HTTPException)
async def on_http(q: Request, e: HTTPException):
    return JSONResponse({"error": "not_found" if e.status_code == 404 else "body_invalid", "message": "Bunday manzil yoʻq." if e.status_code == 404 else "Soʻrov usuli notoʻgʻri."}, e.status_code)


def inline_hash() -> str:
    """index.html ichidagi o'z skriptimiz xeshi: boshqa ichki skript ishlamaydi."""
    f = DIST / "index.html"
    x = re.findall(r"<script>(.*?)</script>", f.read_text(encoding="utf-8"), re.S) if f.is_file() else []
    return "".join(f" 'sha256-{base64.b64encode(hashlib.sha256(i.encode()).digest()).decode()}'" for i in x)


CSP = ("default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; script-src 'self'" + inline_hash() + "; "
       "connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
HEADERS = [(b"x-content-type-options", b"nosniff"), (b"referrer-policy", b"same-origin"), (b"x-frame-options", b"DENY"),
           (b"strict-transport-security", b"max-age=31536000"), (b"content-security-policy", CSP.encode())]


async def wall(q: Request) -> str:
    """Sayt, panel va kirish chet eldan yopiq. Ochiq qoladi: mijoz serveri uchun /api/v1, to'lov tizimlari /hooks, /health, fayllar."""
    p = q.url.path
    if p.startswith(("/api/v1/", "/hooks/", "/assets/")) or p == "/health" or (not p.startswith("/api/") and "." in p.rsplit("/", 1)[-1]):
        return ""
    k = "" if config().geo_off else geo.wall(*deps.client(q))
    return k if k and (await settings.get())["only_uz" if k == "abroad" else "no_vpn"] else ""


class Edge:
    """Xavfsizlik sarlavhalari, so'rov hajmi cheklovi, /api/v1 jurnali, kutilmagan xatoda toza javob."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        path, t0 = scope["path"], time.perf_counter()
        logged = path.startswith("/api/v1/")
        got, out, status, started, size = b"", b"", 500, False, 0

        async def rx():
            nonlocal got, size
            m = await receive()
            if m["type"] == "http.request":
                b = m.get("body", b"")
                size += len(b)
                if size > BIG.get(path, MAX_BODY):
                    raise ApiError("body_invalid", "Fayl juda katta." if path in BIG else "Soʻrov juda katta.", status=413)
                if logged:
                    got += b
            return m

        async def tx(m):
            nonlocal status, started, out
            if m["type"] == "http.response.start":
                started, status = True, m["status"]
                h = [*m.get("headers", []), *HEADERS]
                if path.startswith("/api/"):
                    h.append((b"cache-control", b"no-store"))
                m = {**m, "headers": h}
            elif logged and len(out) < 8000:
                out += m.get("body", b"")
            await send(m)

        try:
            if w := await wall(Request(scope)):
                if path.startswith("/api/"):
                    raise ApiError("region_blocked" if w == "abroad" else "vpn_blocked")
                return await HTMLResponse(geo.page(w), 403, headers={"Cache-Control": "no-store"})(scope, receive, tx)
            await self.app(scope, rx, tx)
        except ApiError as e:
            if not started:
                await fail(e)(scope, receive, tx)
        except Exception:
            log.exception("%s %s", scope["method"], path)
            if not started:
                await fail(ApiError("server_error"))(scope, receive, tx)
        finally:
            k = scope.get("state", {}).get("key")
            if logged and k is not None:
                self.note(Request(scope), k, got, out, status, (time.perf_counter() - t0) * 1000)

    @staticmethod
    def note(q: Request, k, got: bytes, out: bytes, status: int, ms: float) -> None:
        def js(b: bytes):
            try:
                v = json.loads(b) if b else None
            except ValueError:
                return None
            if isinstance(v, dict):
                v = {str(a)[:40]: (x if isinstance(x, int | float | bool | None) else str(x)[:200]) for a, x in list(v.items())[:20]}
                if v.get("code"):  # kod jurnalda ochiq turmaydi
                    c = str(v["code"])
                    v["code"] = mask_code(c) if len(c) >= 4 else "•"
                return v
            return None

        res = js(out)
        reqlog.add((new_id("req"), k["project_id"], k["mode"], k["mask"], q.method, q.url.path[:200], status, ms,
                    (res or {}).get("error", "") or "", deps.ip_of(q), js(got), res))


app.add_middleware(Edge)


@app.get("/health", include_in_schema=False)
async def health() -> Response:
    try:
        await db.pool().fetchval("SELECT 1", timeout=3)
    except Exception:
        log.exception("baza javob bermadi")
        return JSONResponse({"ok": False}, 503)
    return JSONResponse({"ok": True})


@app.api_route("/{path:path}", methods=["GET", "HEAD"], include_in_schema=False)
async def site(path: str, q: Request) -> Response:
    if path.startswith(("api/", "hooks/")):
        raise ApiError("not_found", "Bunday manzil yoʻq.")
    f = (DIST / path).resolve()
    asset = path.startswith("assets/")
    if not path or not f.is_relative_to(DIST) or not f.is_file():
        if asset:
            raise ApiError("not_found", "Fayl topilmadi.")
        f, path = DIST / "index.html", "index.html"
        if not f.is_file():
            return JSONResponse({"ok": True, "name": "MIZAN Devs API"})
    h = {"Cache-Control": "public, max-age=31536000, immutable" if asset else "no-cache", "Vary": "Accept-Encoding"}
    mt = mimetypes.guess_type(path)[0] or "application/octet-stream"
    for enc, ext in (("br", ".br"), ("gzip", ".gz")):
        if enc in q.headers.get("accept-encoding", "") and (z := f.with_name(f.name + ext)).is_file():
            return FileResponse(z, media_type=mt, headers={**h, "Content-Encoding": enc})
    return FileResponse(f, media_type=mt, headers=h)
