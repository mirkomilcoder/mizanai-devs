"""Bitta xato shakli: {"error": "kod", "message": "odam tushunadigan matn"}."""

ERRORS: dict[str, tuple[int, str]] = {
    "phone_invalid": (400, "Raqam toʻliq emas. +998 bilan, jami 12 ta raqam boʻlsin."),
    "code_invalid": (400, "Kod 4 tadan 8 tagacha raqam boʻlsin."),
    "ttl_invalid": (400, "ttl 30 dan 3600 soniyagacha boʻladi."),
    "body_invalid": (400, "Soʻrov notoʻgʻri tuzilgan."),
    "key_invalid": (401, "Kalit notoʻgʻri yoki oʻchirilgan."),
    "login_required": (401, "Avval hisobingizga kiring."),
    "balance_low": (402, "Balans yetmadi. Bu soʻrov uchun pul yechilmadi."),
    "not_verified": (403, "Jonli yuborish uchun hisobni tasdiqlang. Test kaliti hozir ham ishlaydi."),
    "blocked": (403, "Hisob vaqtincha toʻxtatilgan. Yordamga yozing."),
    "forbidden": (403, "Bunga ruxsat yoʻq."),
    "device_blocked": (403, "Qurilmangiz xavfli deb topildi. Iltimos, adminga bogʻlaning."),
    "project_info": (403, "Avval loyihangiz nima qilishini yozing: Profil, Loyihalar. Test kaliti hozir ham ishlaydi."),
    "vpn_blocked": (403, "VPN yoki proksi bilan kirib boʻlmaydi. Oʻchirib, qayta urinib koʻring."),
    "region_blocked": (403, "Xizmat faqat Oʻzbekistonda ochiq. VPN yoqilgan boʻlsa, oʻchirib qayta urinib koʻring."),
    "limit_reached": (403, "Kunlik limit tugadi. Ertaga 00:00 da yangilanadi."),
    "not_found": (404, "Topilmadi."),
    "conflict": (409, "Bunday amal allaqachon bajarilgan."),
    "idempotency_mismatch": (409, "Bu Idempotency-Key boshqa soʻrov uchun ishlatilgan."),
    "too_many": (429, "Juda tez-tez soʻrov. Bir oz kutib, qayta yuboring."),
    "recipient_limit": (429, "Bu raqamga ketma-ket koʻp kod yuborildi. Bir oz kutib turing."),
    "server_error": (500, "Bizda nosozlik. Birozdan keyin qayta urinib koʻring."),
    "channel_off": (503, "Telegram yuborish hozircha yoqilmagan."),
}


class ApiError(Exception):
    def __init__(self, code: str, message: str = "", *, status: int = 0, field: str = "", retry_after: int = 0):
        st, msg = ERRORS.get(code, (400, code))
        self.code, self.message, self.status = code, message or msg, status or st
        self.field, self.retry_after = field, retry_after
        super().__init__(code)

    def body(self) -> dict:
        b = {"error": self.code, "message": self.message}
        if self.field:
            b["field"] = self.field
        return b
