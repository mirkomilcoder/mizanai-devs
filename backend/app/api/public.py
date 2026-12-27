"""Dasturchilar uchun ochiq API: /api/v1. Shakli o'zgarmaydi, yangi maydon qo'shiladi xolos."""

import json
from urllib.parse import parse_qsl

from fastapi import APIRouter, Header, Request, Response
from pydantic import BaseModel, ConfigDict

from ..core import db
from ..core.errors import ApiError
from ..services import gateway, messages, payments
from . import deps
from .deps import Key

r = APIRouter(prefix="/api/v1", tags=["API"])


class SendIn(BaseModel):
    model_config = ConfigDict(json_schema_extra={"example": {"to": "+998901234567", "code": "482913"}})
    to: str | int
    code: str | int
    ttl: int = 300


@r.post("/telegram/send", status_code=202, summary="Telegram orqali kod yuborish")
async def telegram_send(b: SendIn, k: Key, q: Request, resp: Response, idempotency_key: str | None = Header(None, max_length=100)) -> dict:
    m, new = await messages.accept(
        user_id=k["user_id"], project_id=k["project_id"], key_id=k["id"], mode=k["mode"],
        to=str(b.to), code=str(b.code), ttl=b.ttl, idem=idempotency_key, ip=deps.ip_of(q),
    )
    if not new:
        resp.status_code = 200
    return messages.public(m, brief=True)


@r.get("/messages/{mid}", summary="Xabar holati")
async def message(mid: str, k: Key) -> dict:
    m = await db.pool().fetchrow("SELECT * FROM messages WHERE id=$1 AND project_id=$2 AND mode=$3", mid[:40], k["project_id"], k["mode"])
    if m is None:
        raise ApiError("not_found", "Bunday xabar yoʻq. Id va kalit rejimini tekshiring.")
    return messages.public(m)


@r.get("/balance", summary="Balans")
async def balance(k: Key) -> dict:
    return {"balance": await db.pool().fetchval("SELECT balance FROM users WHERE id=$1", k["user_id"]), "currency": "UZS"}


hooks = APIRouter(include_in_schema=False)


@hooks.post("/hooks/telegram-gateway")
async def gateway_report(q: Request) -> dict:
    body = await q.body()
    if not gateway.check_signature(body, q.headers.get("x-request-timestamp", ""), q.headers.get("x-request-signature", "")):
        raise ApiError("forbidden")
    await messages.report(await q.json())
    return {"ok": True}


@hooks.post("/hooks/payme")
async def payme(q: Request) -> dict:
    raw = await q.body()
    try:
        body = json.loads(raw)
    except ValueError:
        body = None
    if not payments.payme_authorized(q.headers.get("authorization", "")):
        return payments.payme_error(body.get("id") if isinstance(body, dict) else None, -32504)
    return await payments.payme(body)


async def _click(q: Request, complete: bool) -> dict:
    return await payments.click(dict(parse_qsl((await q.body()).decode("utf-8", "replace"), keep_blank_values=True)), complete)


@hooks.post("/hooks/click/prepare")
async def click_prepare(q: Request) -> dict:
    return await _click(q, False)


@hooks.post("/hooks/click/complete")
async def click_complete(q: Request) -> dict:
    return await _click(q, True)
