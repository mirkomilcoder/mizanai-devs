"""Sozlamalar: hammasi muhit o'zgaruvchilaridan. Maxfiy qiymat kodda yo'q."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Config(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str
    redis_url: str = ""  # bo'sh bo'lsa hisoblagichlar shu jarayon xotirasida (bitta nusxa uchun yetarli)
    public_url: str = "https://devs.mizanai.uz"
    telegram_gateway_token: str = ""
    telegram_gateway_url: str = "https://gatewayapi.telegram.org"
    # DevSMS: faqat bizning hisoblarni tasdiqlash uchun (hisob ochish, parolni tiklash)
    devsms_token: str = ""
    devsms_url: str = "https://devsms.uz/api"
    # To'lovlar: kaliti kiritilgani panelda o'zi yoqiladi
    geo_off: bool = False  # favqulodda: davlat cheklovini hosting oʻzgaruvchisidan oʻchirish
    payme_merchant_id: str = ""
    payme_key: str = ""
    payme_test: bool = False
    click_service_id: str = ""
    click_merchant_id: str = ""
    click_secret_key: str = ""
    # Birinchi admin: ishga tushganda yaratiladi yoki shu raqamga admin huquqi beriladi
    admin_phone: str = ""
    admin_password: str = ""
    environment: str = "production"  # development: cookie http da ham ishlaydi
    trusted_proxies: int = 1  # oldimizdagi proksilar soni (X-Forwarded-For uchun)
    db_pool: int = 15
    backup_dir: str = ""  # masalan /data: bazaning kunlik nusxasi
    static_dir: str = "../frontend/dist"

    @property
    def dev(self) -> bool:
        return self.environment != "production"

    @property
    def dsn(self) -> str:
        return self.database_url.replace("postgresql+asyncpg://", "postgresql://").replace("postgres://", "postgresql://", 1)


@lru_cache
def config() -> Config:
    return Config()  # type: ignore[call-arg]
