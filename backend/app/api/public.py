"""Dasturchilar uchun ochiq API: /api/v1. Shakli o'zgarmaydi, yangi maydon qo'shiladi xolos."""

from fastapi import APIRouter, Header, Request, Response
from pydantic import BaseModel, ConfigDict

from ..core import db
from ..core.errors import ApiError
from ..services import gateway, messages
from .deps import Key

r = APIRouter(prefix="/api/v1", tags=["API"])


class SendIn(BaseModel):
    model_config = ConfigDict(json_schema_extra={"example": {"to": "+998901234567", "code": "482913"}})
    to: str | int
    code: str | int
    ttl: int = 300


@r.post("/telegram/send", status_code=202, summary="Telegram orqali kod yuborish")
async def telegram_send(b: SendIn, k: Key, resp: Response, idempotency_key: str | None = Header(None, max_length=100)) -> dict:
    m, new = await messages.accept(
        user_id=k["user_id"], project_id=k["project_id"], key_id=k["id"], mode=k["mode"],
        to=str(b.to), code=str(b.code), ttl=b.ttl, idem=idempotency_key,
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
