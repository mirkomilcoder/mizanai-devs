"""Admin paneldan o'zgaradigan sozlamalar. 10 soniya xotirada turadi."""

import time

from ..core import db

DEFAULTS: dict[str, int | bool | str] = {
    "price_telegram": 160,        # bitta kod, soʻm (Telegram bizdan $0.01 oladi)
    "basic_hourly": 100,          # oddiy hisob (faqat telefon raqami): jonli kod soatiga
    "basic_daily": 300,           # kuniga
    "basic_monthly": 3000,        # oyiga
    "hourly_limit": 500,          # tasdiqlangan hisob: soatiga
    "daily_limit": 2000,          # kuniga
    "monthly_limit": 30_000,      # oyiga
    "require_verify": False,      # yoqilsa, tasdiqlanmagan hisob umuman jonli yubora olmaydi
    "projects_basic": 1,          # loyihalar soni: faqat telefon raqami
    "projects_person": 3,         # tasdiqlangan shaxs
    "projects_yatt": 5,
    "projects_mchj": 10,
    "welcome_bonus": 0,           # tasdiqlanganda sovgʻa, soʻm
    "signup_open": True,
    "no_vpn": True,               # VPN, server va WARP orqali sayt ochilmaydi
    "support_contact": "",        # bloklangan qurilma egasi kimga yozadi: @nom yoki telefon
    "pay_card": "",               # to'ldirish uchun karta raqami, bo'sh bo'lsa chek bilan to'ldirish yopiq
    "pay_card_name": "",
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
        return {"hour": int(cfg["basic_hourly"]), "day": int(cfg["basic_daily"]), "month": int(cfg["basic_monthly"])}
    if own is None:
        return {"hour": int(cfg["hourly_limit"]), "day": d, "month": int(cfg["monthly_limit"])}
    k = own / d if d else 0
    return {"hour": min(own, max(1, round(cfg["hourly_limit"] * k))) if own else 0, "day": own, "month": max(own, round(cfg["monthly_limit"] * k))}


def projects_of(cfg: dict, verified: bool, kind: str) -> int:
    return int(cfg[f"projects_{kind if verified else 'basic'}"])
