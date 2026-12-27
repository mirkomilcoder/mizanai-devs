"""Admin paneldan o'zgaradigan sozlamalar. 10 soniya xotirada turadi."""

import time

from ..core import db

DEFAULTS: dict[str, int | bool] = {
    "price_telegram": 160,        # bitta kod, soʻm (Telegram bizdan $0.01 oladi)
    "daily_limit": 100,           # tasdiqlangan hisob uchun kunlik jonli kod
    "require_verify": True,       # jonli yuborish uchun tasdiqlash shart
    "welcome_bonus": 0,           # tasdiqlanganda sovgʻa, soʻm
    "signup_open": True,
}
_cache: tuple[float, dict] | None = None


async def get() -> dict:
    global _cache
    if _cache and _cache[0] > time.monotonic():
        return _cache[1]
    rows = await db.pool().fetch("SELECT key, value FROM settings")
    v = {**DEFAULTS, **{r["key"]: r["value"] for r in rows if r["key"] in DEFAULTS}}
    _cache = (time.monotonic() + 10, v)
    return v


async def put(c, values: dict) -> None:
    for k, v in values.items():
        await c.execute(
            "INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()", k, v
        )


def drop() -> None:
    global _cache
    _cache = None
