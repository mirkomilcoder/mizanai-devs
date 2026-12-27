"""Admin paneldan o'zgaradigan sozlamalar. 10 soniya xotirada turadi."""

import time

from ..core import db

DEFAULTS: dict[str, int | bool] = {
    "price_telegram": 160,        # bitta kod, soʻm (Telegram bizdan $0.01 oladi)
    "hourly_limit": 50,           # tasdiqlangan hisob uchun jonli kod: soatiga
    "daily_limit": 100,           # kuniga
    "monthly_limit": 2000,        # oyiga
    "basic_daily": 10,            # tasdiqlanmagan hisob: kuniga (soatiga yarmi, oyiga 5 barobari)
    "require_verify": False,      # yoqilsa, tasdiqlanmagan hisob umuman jonli yubora olmaydi
    "welcome_bonus": 0,           # tasdiqlanganda sovgʻa, soʻm
    "signup_open": True,
    "only_uz": True,              # sayt va panelga faqat O'zbekistondan kiriladi. API kalit bilan ishlaydigan serverga tegmaydi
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


def limits_of(cfg: dict, own: int | None, verified: bool = True) -> dict[str, int]:
    """Hisobning limiti. Admin bitta odamga faqat kunlikni beradi, soatlik va oylik umumiy nisbatda o'sadi."""
    d = int(cfg["daily_limit"])
    if own is None and not verified:
        b = min(int(cfg["basic_daily"]), d)
        return {"hour": (b + 1) // 2, "day": b, "month": b * 5}
    if own is None:
        return {"hour": int(cfg["hourly_limit"]), "day": d, "month": int(cfg["monthly_limit"])}
    k = own / d if d else 0
    return {"hour": min(own, max(1, round(cfg["hourly_limit"] * k))) if own else 0, "day": own, "month": max(own, round(cfg["monthly_limit"] * k))}
