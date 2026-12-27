"""Pul. Balans FAQAT shu yerda o'zgaradi: users.balance va ledger yozuvi bitta tranzaksiyada."""

import asyncpg

from ..core.errors import ApiError


async def move(
    c: asyncpg.Connection, user_id: int, amount: int, kind: str, *,
    message_id: str | None = None, admin_id: int | None = None, note: str = "", idem_key: str | None = None,
) -> int:
    """Chaqiruvchi tranzaksiya ochgan bo'lishi shart. Yangi balansni qaytaradi."""
    assert c.is_in_transaction()
    bal = await c.fetchval(
        "UPDATE users SET balance = balance + $2 WHERE id = $1 AND balance + $2 >= 0 RETURNING balance", user_id, amount
    )
    if bal is None:
        raise ApiError("balance_low")
    await c.execute(
        """INSERT INTO ledger (user_id, kind, amount, balance_after, message_id, admin_id, note, idem_key)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)""",
        user_id, kind, amount, bal, message_id, admin_id, note, idem_key,
    )
    return bal
