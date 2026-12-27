"""Parol, token, kalit, telefon raqami, kod niqobi."""

import asyncio
import hashlib
import hmac
import re
import secrets
import string

from argon2 import PasswordHasher
from argon2.exceptions import Argon2Error, InvalidHashError

# 19 MiB, 2 aylanish (OWASP tavsiyasi): ~20-30 ms, xotira kichik serverga ham sig'adi
_ph = PasswordHasher(time_cost=2, memory_cost=19456, parallelism=1)
_gate = asyncio.Semaphore(4)  # bir vaqtda koʻpi 4 ta hisob: 512 MB serverda xotira toshmaydi
_ALPHA = string.ascii_letters + string.digits


async def hash_password(p: str) -> str:
    async with _gate:
        return await asyncio.to_thread(_ph.hash, p)


_dummy = ""


async def check_password(stored: str | None, p: str) -> bool:
    """Hisob yo'q bo'lsa ham bir xil vaqt ketadi: raqam bor-yo'qligi vaqtdan bilinmaydi."""
    global _dummy
    if not stored and not _dummy:
        _dummy = await hash_password(secrets.token_hex(8))

    def run() -> bool:
        try:
            return _ph.verify(stored or _dummy, p) and bool(stored)
        except (Argon2Error, InvalidHashError):
            return False

    async with _gate:
        return await asyncio.to_thread(run)


def sha(v: str) -> str:
    return hashlib.sha256(v.encode()).hexdigest()


def same(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode(), b.encode())


def rand(n: int) -> str:
    return "".join(secrets.choice(_ALPHA) for _ in range(n))


def new_id(prefix: str) -> str:
    return f"{prefix}_{rand(18)}"


def new_code(n: int = 6) -> str:
    return str(secrets.randbelow(9 * 10 ** (n - 1)) + 10 ** (n - 1))


def new_key(mode: str) -> tuple[str, str]:
    """(to'liq kalit, niqob). To'liq kalit bazaga yozilmaydi, bir marta ko'rsatiladi."""
    k = f"mz_{mode}_{rand(32)}"
    return k, f"{k[:12]}••••{k[-4:]}"


# O'zbekiston mobil kodlari
OPERATORS = {
    "90": "Beeline", "91": "Beeline", "93": "Ucell", "94": "Ucell", "50": "Ucell", "97": "Mobiuz", "88": "Mobiuz",
    "87": "Mobiuz", "95": "Uzmobile", "99": "Uzmobile", "77": "Uzmobile", "33": "Humans", "98": "Perfectum", "20": "OQ",
}


def norm_phone(v: str) -> str | None:
    """'+998 90 123-45-67', '998901234567', '901234567' -> '+998901234567'; boshqasi None."""
    if not isinstance(v, str) or len(v) > 24 or re.search(r"[^\d+()\s.\-]", v):
        return None
    d = re.sub(r"\D", "", v)
    if len(d) == 9:
        d = "998" + d
    return f"+{d}" if len(d) == 12 and d.startswith("998") and d[3:5] in OPERATORS else None


def norm_any(v: str) -> str | None:
    """Telegram uchun: O'zbekiston raqami yoki + bilan yozilgan istalgan davlat raqami (E.164)."""
    if p := norm_phone(v):
        return p
    if not isinstance(v, str) or len(v) > 24 or not re.fullmatch(r"\s*\+[\d()\s.\-]+", v):
        return None
    d = re.sub(r"\D", "", v)
    return f"+{d}" if 8 <= len(d) <= 15 and d[0] != "0" and not d.startswith("998") else None


def mask_code(c: str) -> str:
    return c[0] + "•" * (len(c) - 2) + c[-1]
