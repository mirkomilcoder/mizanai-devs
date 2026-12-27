"""DevSMS (devsms.uz/docs/api): faqat bizning hisoblarni tasdiqlash uchun SMS kod.

Operator tasdiqlagan tayyor shablonlar ishlatiladi, matnni o'zimiz yozmaymiz."""

import logging

import httpx

from ..core.config import config
from ..core.security import norm_phone
from . import worker

log = logging.getLogger("devs.sms")
SERVICE = "MIZAN Devs"  # SMS ichida ko'rinadigan nom
TEMPLATE = {"reset": 2, "signup": 3}
_http: httpx.AsyncClient | None = None


class SmsError(Exception):
    pass


def ready() -> bool:
    return bool(config().devsms_token)


def client() -> httpx.AsyncClient:
    global _http
    if _http is None:
        _http = httpx.AsyncClient(timeout=httpx.Timeout(15, connect=4))
    return _http


async def close() -> None:
    global _http
    if _http is not None:
        await _http.aclose()
        _http = None


async def send(phone: str, code: str, purpose: str) -> None:
    """Aniq ketmagan bo'lsa SmsError. Natija noma'lum bo'lsa (javob kelmadi) SMS yetib borishi mumkin: xato emas."""
    if norm_phone(phone) != phone:  # SMS faqat O'zbekistonga: chet el SMS'i juda qimmat
        raise SmsError("faqat Oʻzbekiston raqami")
    try:
        r = await client().post(f"{config().devsms_url.rstrip('/')}/sms/send", headers={"Authorization": f"Bearer {config().devsms_token}"}, json={
            "phone": phone.lstrip("+"), "type": "universal_otp", "template_type": TEMPLATE[purpose], "service_name": SERVICE, "otp_code": code})
    except (httpx.ConnectError, httpx.ConnectTimeout, httpx.PoolTimeout) as e:
        raise fail("ulanib boʻlmadi") from e
    except httpx.HTTPError:
        log.warning("DevSMS javobi kelmadi, SMS yetgan boʻlishi mumkin")
        return
    try:
        b = r.json()
    except ValueError as e:
        raise fail(f"HTTP {r.status_code}") from e
    if not isinstance(b, dict):
        raise fail(f"HTTP {r.status_code}")
    if b.get("success"):
        worker.alerts.pop("sms", None)
        d = b.get("data") or {}
        if d.get("balance") is not None:
            worker.alerts["sms_balance"] = str(d["balance"])
    elif not b.get("charged"):
        raise fail(str(b.get("error") or f"HTTP {r.status_code}")[:200])


def fail(why: str) -> SmsError:
    log.error("DevSMS: %s", why)
    worker.alerts["sms"] = why  # admin panelda ko'rinadi
    return SmsError(why)
