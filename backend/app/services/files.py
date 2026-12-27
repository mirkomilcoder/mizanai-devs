"""Foydalanuvchi yuborgan fayllar. Faqat uch xil: JPEG rasm, PDF, oddiy matn. Turi nomiga emas, ichiga qarab aniqlanadi.

Server faylni ochmaydi, qayta ishlamaydi, diskka yozmaydi: baytlar bazada yotadi. Brauzerga faqat zararsiz tur va qum quticha (sandbox) bilan beriladi."""

import re
import unicodedata

from fastapi import Response

from ..core import db
from ..core.errors import ApiError
from ..core.security import new_id

MAX, PER_TICKET = 5 * 1024 * 1024, 3
TEXT = (".txt", ".log", ".json", ".csv")
WRONG = "Bu turdagi fayl qabul qilinmaydi. Rasm, PDF, TXT, LOG, JSON yoki CSV yuboring."


def jpeg_ok(b: bytes) -> bool:
    """Haqiqiy JPEG va o'lchami oqilona: bir necha KB fayl brauzerda gigabaytlab xotira olib qo'ymasin."""
    if not b.startswith(b"\xff\xd8\xff"):
        return False
    i = 2
    while i + 9 <= len(b):
        if b[i] != 0xFF:
            return False
        m = b[i + 1]
        if m == 0xFF:
            i += 1
        elif 0xC0 <= m <= 0xCF and m not in (0xC4, 0xC8, 0xCC):
            h, w = int.from_bytes(b[i + 5:i + 7]), int.from_bytes(b[i + 7:i + 9])
            return 0 < h * w <= 40_000_000
        elif m in (0xD9, 0xDA):
            return False
        else:
            i += 2 + int.from_bytes(b[i + 2:i + 4])
    return False


def kind_of(name: str, b: bytes) -> str:
    """'' = qabul qilinmaydi."""
    if jpeg_ok(b):
        return "image"
    if b.startswith(b"%PDF-"):
        return "pdf"
    if not name.lower().endswith(TEXT) or re.search(rb"[\x00-\x08\x0e-\x1a\x1c-\x1f]", b):
        return ""
    try:
        b.decode("utf-8")
    except UnicodeDecodeError:
        return ""
    return "text"


def clean(name: str) -> str:
    """Yo'l, boshqaruv va yo'nalishni teskari qiladigan belgilar olinadi: "gpj.exe" "exe.jpg" bo'lib ko'rinmasin."""
    n = re.split(r"[\\/]", name)[-1]
    n = "".join(c for c in n if unicodedata.category(c)[0] != "C").strip()
    return n[-80:] or "fayl"


async def save(user_id: int, name: str, b: bytes) -> dict:
    if len(b) > MAX:
        raise ApiError("body_invalid", "Fayl 5 MB dan katta boʻlmasin.", status=413)
    name = clean(name)
    if not b or not (k := kind_of(name, b)):
        raise ApiError("body_invalid", WRONG)
    i = new_id("f")
    await db.pool().execute("INSERT INTO files (id,user_id,kind,name,size,data) VALUES ($1,$2,$3,$4,$5,$6)", i, user_id, k, name, len(b), b)
    return {"id": i, "kind": k, "name": name, "size": len(b)}


async def attach(c, user_id: int, ids: list[str], *, ticket: int | None = None, verify: bool = False) -> None:
    if ids:
        n = await c.fetch("UPDATE files SET ticket_id=$3, verify=$4 WHERE id=ANY($1::text[]) AND user_id=$2 AND ticket_id IS NULL AND NOT verify RETURNING 1", ids, user_id, ticket, verify)
        if len(n) != len(set(ids)):
            raise ApiError("body_invalid", "Fayl topilmadi. Uni qaytadan biriktiring.", field="files")


def serve(kind: str, b: bytes) -> Response:
    """PDF ham "yuklab olish" turida ketadi: uni faqat bizning ko'ruvchi chizadi, brauzer o'zi ochmaydi."""
    t = {"image": "image/jpeg", "text": "text/plain; charset=utf-8"}.get(kind, "application/octet-stream")
    h = {"Content-Security-Policy": "sandbox; default-src 'none'", "Cross-Origin-Resource-Policy": "same-origin"}
    if kind != "image":
        h["Content-Disposition"] = "attachment"
    return Response(b, media_type=t, headers=h)
