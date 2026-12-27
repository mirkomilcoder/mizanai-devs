"""Telegram Gateway API (core.telegram.org/gateway/api). Kod “Verification Codes” nomidan boradi."""

import hashlib
import hmac
import time

import httpx

from ..core.config import config

_http: httpx.AsyncClient | None = None


class GatewayError(Exception):
    """retry=True: so'rov Telegramga yetmagani aniq, qayta yuborsa ikki marta ketmaydi."""

    def __init__(self, code: str, retry: bool = False):
        self.code, self.retry = code, retry
        super().__init__(code)


def client() -> httpx.AsyncClient:
    global _http
    if _http is None:
        _http = httpx.AsyncClient(
            base_url=config().telegram_gateway_url, timeout=httpx.Timeout(12, connect=4),
            limits=httpx.Limits(max_connections=60, max_keepalive_connections=30, keepalive_expiry=60),
        )
    return _http


async def close() -> None:
    global _http
    if _http is not None:
        await _http.aclose()
        _http = None


def ready() -> bool:
    return bool(config().telegram_gateway_token)


async def _call(method: str, data: dict) -> dict:
    try:
        r = await client().post(f"/{method}", json=data, headers={"Authorization": f"Bearer {config().telegram_gateway_token}"})
    except (httpx.ConnectError, httpx.ConnectTimeout, httpx.PoolTimeout) as e:
        raise GatewayError("network", retry=True) from e
    except httpx.HTTPError as e:
        raise GatewayError("timeout") from e  # yetgan bo'lishi mumkin, qayta yuborilmaydi
    if r.status_code == 429:
        raise GatewayError("flood", retry=True)
    try:
        b = r.json()
    except ValueError as e:
        raise GatewayError(f"http_{r.status_code}", retry=r.status_code in (502, 503)) from e
    if not b.get("ok"):
        code = str(b.get("error") or f"http_{r.status_code}")
        raise GatewayError(code, retry=code.startswith("FLOOD_WAIT"))
    return b["result"]


async def send(phone: str, code: str, ttl: int, payload: str) -> dict:
    return await _call("sendVerificationMessage", {
        "phone_number": phone, "code": code, "ttl": ttl, "payload": payload,
        "callback_url": f"{config().public_url.rstrip('/')}/hooks/telegram-gateway",
    })


async def status(request_id: str) -> dict:
    return await _call("checkVerificationStatus", {"request_id": request_id})


def check_signature(body: bytes, timestamp: str, signature: str) -> bool:
    """HMAC-SHA256("vaqt\\nbody", SHA256(token)). 10 daqiqadan eski hisobot qabul qilinmaydi."""
    if not ready() or not timestamp.isdigit() or abs(time.time() - int(timestamp)) > 600:
        return False
    key = hashlib.sha256(config().telegram_gateway_token.encode()).digest()
    want = hmac.new(key, timestamp.encode() + b"\n" + body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(want, signature.lower())
