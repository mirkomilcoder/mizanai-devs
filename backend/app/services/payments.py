"""Click (SHOP API) va Payme (Merchant API) orqali balansni to'ldirish.

"To'landi" degan gapni faqat to'lov tizimining imzolangan so'rovi aytadi: Payme Basic auth kaliti, Click MD5 imzosi.
Pul ledger'ga o'sha tranzaksiyada, bir marta tushadi. Kabinetga yoziladigan manzillar:
Payme: /hooks/payme (hisob maydoni: invoice), Click: /hooks/click/prepare va /hooks/click/complete."""

import base64
import hashlib
import hmac
import logging
import time
from decimal import Decimal, InvalidOperation
from urllib.parse import urlencode

from ..core import db
from ..core.config import config
from ..core.errors import ApiError
from . import ledger

log = logging.getLogger("devs.pay")
MIN, MAX = 10_000, 10_000_000
HOLD_MS = 43_200_000  # Payme: ochilib, to'lanmagan tranzaksiya 12 soatdan keyin bekor
OPEN = "created_at > now() - interval '24 hours'"


def ready(provider: str) -> bool:
    c = config()
    return bool(c.payme_merchant_id and c.payme_key) if provider == "payme" else bool(c.click_service_id and c.click_merchant_id and c.click_secret_key)


def providers() -> list[str]:
    return [p for p in ("click", "payme") if ready(p)]


def now_ms() -> int:
    return int(time.time() * 1000)


async def create(user_id: int, provider: str, amount: int) -> dict:
    if not ready(provider):
        raise ApiError("channel_off", "Bu toʻlov usuli hozircha yoqilmagan.")
    if not MIN <= amount <= MAX:
        raise ApiError("body_invalid", "Summa 10 000 dan 10 000 000 soʻmgacha boʻlsin.", field="amount")
    pid = await db.pool().fetchval("INSERT INTO payments (user_id,provider,amount) VALUES ($1,$2,$3) RETURNING id", user_id, provider, amount)
    return {"id": pid, "url": url(pid, provider, amount)}


def url(pid: int, provider: str, amount: int) -> str:
    c, back = config(), f"{config().public_url.rstrip('/')}/balans?tolov={pid}"
    if provider == "payme":
        raw = f"m={c.payme_merchant_id};ac.invoice={pid};a={amount * 100};l=uz;c={back}"
        return f"https://{'test' if c.payme_test else 'checkout'}.paycom.uz/{base64.b64encode(raw.encode()).decode()}"
    return "https://my.click.uz/services/pay?" + urlencode({
        "service_id": c.click_service_id, "merchant_id": c.click_merchant_id, "amount": f"{amount}.00", "transaction_param": pid, "return_url": back})


async def _paid(c, p) -> None:
    """Chaqiruvchi qatorni qulflagan. idem_key ikkinchi himoya: bitta hisobdan pul ikki marta tushmaydi."""
    await c.execute("UPDATE payments SET status='paid', state=2, perform_ms=$2, paid_at=now() WHERE id=$1", p["id"], now_ms())
    await ledger.move(c, p["user_id"], p["amount"], "topup", note=p["provider"].capitalize(), idem_key=f"pay:{p['id']}")
    log.info("Toʻlov: %s, hisob %s, %s soʻm", p["provider"], p["id"], p["amount"])


async def _cancel(c, p, reason: int) -> None:
    await c.execute("UPDATE payments SET status='cancelled', state=CASE WHEN state=2 THEN -2 ELSE -1 END, cancel_ms=$2, reason=$3 WHERE id=$1", p["id"], now_ms(), reason)


async def _find(c, provider: str, pid: object):
    s = str(pid)
    if not (s.isascii() and s.isdigit() and len(s) < 16):
        return None
    return await c.fetchrow(f"SELECT *, {OPEN} AS fresh FROM payments WHERE id=$1 AND provider=$2 FOR UPDATE", int(s), provider)  # noqa: S608 (o'zgarmas)


async def step_expire() -> None:
    """Ochiq qolgan hisoblar yopiladi (soatiga bir marta)."""
    p = db.pool()
    await p.execute("UPDATE payments SET status='expired' WHERE status='pending' AND created_at < now()-interval '24 hours'")
    await p.execute("UPDATE payments SET status='cancelled', state=-1, cancel_ms=$1, reason=4 WHERE status='processing' AND create_ms < $2", now_ms(), now_ms() - HOLD_MS)


# ---------------------------------------------------------------- Payme (JSON-RPC)
TEXT = {
    -32504: ("Ruxsat yoʻq", "Недостаточно привилегий", "Insufficient privileges"),
    -32600: ("Soʻrov notoʻgʻri", "Неверный запрос", "Invalid request"),
    -32601: ("Metod topilmadi", "Метод не найден", "Method not found"),
    -31001: ("Summa notoʻgʻri", "Неверная сумма", "Incorrect amount"),
    -31003: ("Tranzaksiya topilmadi", "Транзакция не найдена", "Transaction not found"),
    -31007: ("Bekor qilib boʻlmaydi", "Невозможно отменить", "Unable to cancel"),
    -31008: ("Bajarib boʻlmaydi", "Невозможно выполнить", "Unable to perform"),
    -31050: ("Hisob topilmadi", "Счёт не найден", "Invoice not found"),
    -31051: ("Hisob band yoki toʻlangan", "Счёт занят или оплачен", "Invoice busy or paid"),
    -31052: ("Hisob muddati oʻtdi", "Срок счёта истёк", "Invoice expired"),
}


def _int(v: object) -> bool:
    return isinstance(v, int) and not isinstance(v, bool)


def payme_error(rid: object, code: int) -> dict:
    uz, ru, en = TEXT[code]
    e: dict = {"code": code, "message": {"uz": uz, "ru": ru, "en": en}}
    if -31099 <= code <= -31050:
        e["data"] = "invoice"
    return {"jsonrpc": "2.0", "id": rid, "error": e}


def payme_authorized(header: str) -> bool:
    if not ready("payme") or not header.startswith("Basic "):
        return False
    try:
        login, _, pw = base64.b64decode(header[6:].strip(), validate=True).decode().partition(":")
    except ValueError:
        return False
    return login == "Paycom" and hmac.compare_digest(pw.encode(), config().payme_key.encode())


def _refuse(p, amount: object) -> int | None:
    if p is None:
        return -31050
    if not _int(amount) or amount != p["amount"] * 100:
        return -31001
    if p["status"] == "expired" or (p["status"] == "pending" and not p["fresh"]):
        return -31052
    return None if p["status"] == "pending" else -31051


async def payme(body: object) -> dict:
    rid = body.get("id") if isinstance(body, dict) else None
    m, a = (body.get("method"), body.get("params")) if isinstance(body, dict) else (None, None)
    if not isinstance(m, str) or not isinstance(a, dict):
        return payme_error(rid, -32600)
    async with db.pool().acquire() as c, c.transaction():
        r = await _payme(c, m, a)
    return payme_error(rid, r) if isinstance(r, int) else {"jsonrpc": "2.0", "id": rid, "result": r}


async def _payme(c, m: str, a: dict) -> dict | int:
    if m == "GetStatement":
        if not _int(a.get("from")) or not _int(a.get("to")):
            return -32600
        x = await c.fetch("SELECT * FROM payments WHERE provider='payme' AND txn IS NOT NULL AND create_ms BETWEEN $1 AND $2 ORDER BY create_ms", a["from"], a["to"])
        return {"transactions": [{"id": p["txn"], "time": p["create_ms"], "amount": p["amount"] * 100, "account": {"invoice": str(p["id"])}, **_info(p)} for p in x]}
    acc = a.get("account")
    inv = acc.get("invoice") if isinstance(acc, dict) else None
    if m == "CheckPerformTransaction":
        return _refuse(await _find(c, "payme", inv), a.get("amount")) or {"allow": True}
    if m not in ("CreateTransaction", "PerformTransaction", "CancelTransaction", "CheckTransaction"):
        return -32601
    txn = a.get("id")
    if not isinstance(txn, str) or not 0 < len(txn) <= 64:
        return -32600
    p = await c.fetchrow("SELECT * FROM payments WHERE provider='payme' AND txn=$1 FOR UPDATE", txn)
    if p and p["state"] == 1 and m in ("CreateTransaction", "PerformTransaction") and now_ms() - p["create_ms"] > HOLD_MS:
        await _cancel(c, p, 4)
        return -31008
    if m == "CreateTransaction":
        if p is None:
            p = await _find(c, "payme", inv)
            if code := _refuse(p, a.get("amount")):
                return code
            t = a["time"] if _int(a.get("time")) else now_ms()
            await c.execute("UPDATE payments SET status='processing', state=1, txn=$2, create_ms=$3 WHERE id=$1", p["id"], txn, t)
            return {"create_time": t, "transaction": str(p["id"]), "state": 1}
        return {"create_time": p["create_ms"], "transaction": str(p["id"]), "state": 1} if p["state"] == 1 else -31008
    if p is None:
        return -31003
    if m == "PerformTransaction":
        if p["state"] == 1:
            await _paid(c, p)
        elif p["state"] != 2:
            return -31008
    elif m == "CancelTransaction" and p["state"] > 0:
        if p["state"] == 2:  # to'lov qaytarilyapti: pul hali sarflanmagan bo'lsagina
            try:
                await ledger.move(c, p["user_id"], -p["amount"], "topup", note="Payme", idem_key=f"payback:{p['id']}")
            except ApiError:
                return -31007
        await _cancel(c, p, a["reason"] if _int(a.get("reason")) else 0)
    p = await c.fetchrow("SELECT * FROM payments WHERE id=$1", p["id"])
    i = _info(p)
    keys = {"PerformTransaction": ("transaction", "perform_time", "state"), "CancelTransaction": ("transaction", "cancel_time", "state")}.get(m, tuple(i))
    return {k: i[k] for k in keys}


def _info(p) -> dict:
    return {"create_time": p["create_ms"], "perform_time": p["perform_ms"], "cancel_time": p["cancel_ms"], "transaction": str(p["id"]), "state": p["state"], "reason": p["reason"]}


# ---------------------------------------------------------------- Click (SHOP API)
def click_sign(f: dict[str, str], complete: bool) -> str:
    k = ("click_trans_id", "service_id", "", "merchant_trans_id", *(("merchant_prepare_id",) if complete else ()), "amount", "action", "sign_time")
    return hashlib.md5("".join(f.get(i, "") if i else config().click_secret_key for i in k).encode()).hexdigest()  # noqa: S324 (Click talabi)


async def click(f: dict[str, str], complete: bool) -> dict:
    def out(error: int, note: str, **x) -> dict:
        return {"click_trans_id": f.get("click_trans_id", ""), "merchant_trans_id": f.get("merchant_trans_id", ""), **x, "error": error, "error_note": note}

    if not ready("click") or f.get("service_id") != config().click_service_id or not hmac.compare_digest(f.get("sign_string", "").lower().encode(), click_sign(f, complete).encode()):
        return out(-1, "SIGN CHECK FAILED")
    if f.get("action") != ("1" if complete else "0"):
        return out(-3, "Action not found")
    txn = f.get("click_trans_id", "")[:64]
    async with db.pool().acquire() as c, c.transaction():
        p = await _find(c, "click", f.get("merchant_trans_id"))
        if p is None:
            return out(-5, "Invoice not found")
        try:
            same = Decimal(f.get("amount", "")) == p["amount"]
        except InvalidOperation:
            same = False
        if not same:
            return out(-2, "Incorrect amount")
        if p["status"] == "paid":
            return out(-4, "Already paid", **({"merchant_confirm_id": p["id"]} if complete else {}))
        if not complete:
            # Odam sahifani yopib qayta ochsa, yangi urinish eskisining o'rniga o'tadi: baribir faqat bittasi to'lanadi
            if p["status"] not in ("pending", "processing") or not p["fresh"]:
                return out(-9, "Transaction cancelled")
            if not txn or await c.fetchval("SELECT 1 FROM payments WHERE provider='click' AND txn=$1 AND id<>$2", txn, p["id"]):
                return out(-8, "Error in request from click")
            await c.execute("UPDATE payments SET status='processing', state=1, txn=$2, create_ms=$3 WHERE id=$1", p["id"], txn, now_ms())
            return out(0, "Success", merchant_prepare_id=p["id"])
        if f.get("merchant_prepare_id") != str(p["id"]) or p["txn"] != txn:
            return out(-6, "Transaction does not exist")
        if p["status"] != "processing":
            return out(-9, "Transaction cancelled")
        try:
            err = int(f.get("error") or 0)
        except ValueError:
            return out(-8, "Error in request from click")
        if err < 0:  # Click tomonida pul yechilmadi
            await _cancel(c, p, err)
            return out(-9, "Transaction cancelled")
        await _paid(c, p)
        return out(0, "Success", merchant_confirm_id=p["id"])
