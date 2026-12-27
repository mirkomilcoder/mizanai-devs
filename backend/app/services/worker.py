"""Fon ishchisi: navbatdagi kodlarni Telegramga yuboradi, webhook yetkazadi, eskisini tozalaydi.

Navbat bazada (FOR UPDATE SKIP LOCKED): server o'chsa ham bironta kod yo'qolmaydi, ikki nusxa birga
ishlasa ham kod ikki marta ketmaydi."""

import asyncio
import datetime as dt
import logging

from ..core import db
from . import gateway, hooks, trace
from .messages import TEST_FAIL, advance, hooks_wake, report, wake

log = logging.getLogger("worker")
alerts: dict[str, str] = {}  # admin panelda ko'rinadi: balans tugadi, token xato
NO_TG = ("PHONE_NUMBER_NOT_FOUND", "PHONE_NUMBER_NOT_AVAILABLE", "PHONE_NUMBER_INVALID", "PHONE_NOT")
_tasks: list[asyncio.Task] = []
_slots = asyncio.Semaphore(40)


async def _wait(ev: asyncio.Event, sec: float) -> None:
    try:
        await asyncio.wait_for(ev.wait(), sec)
    except TimeoutError:
        pass
    ev.clear()


async def _send(m) -> None:
    async with _slots:
        mid = m["id"]
        try:
            if m["mode"] == "test":
                if m["phone"] == TEST_FAIL:
                    await advance(mid, "failed", error="test")
                else:
                    await advance(mid, "sent")
                    await advance(mid, "delivered")
                return
            try:
                r = await gateway.send(m["phone"], m["code"], m["ttl"], mid)
            except gateway.GatewayError as e:
                if e.retry and m["attempts"] < 4:
                    await db.pool().execute(
                        "UPDATE messages SET status='queued', next_at=now()+make_interval(secs => $2) WHERE id=$1 AND status='sending'",
                        mid, 2.0 ** m["attempts"],
                    )
                    return
                if e.code.startswith(NO_TG):
                    err = "no_telegram"
                else:
                    err = "provider"
                    alerts["telegram"] = e.code
                    log.error("Telegram Gateway: %s (%s)", e.code, mid)
                await advance(mid, "failed", error=err)
                return
            alerts.pop("telegram", None)
            if r.get("remaining_balance") is not None:
                alerts["telegram_balance"] = str(r["remaining_balance"])
            await db.pool().execute(
                "UPDATE messages SET provider_id=$2, provider_cost=$4, next_at=now()+make_interval(secs => $3) WHERE id=$1",
                mid, r["request_id"], m["ttl"] + 15.0, r.get("request_cost"),
            )
            await advance(mid, "sent")
            await report(r)
        except Exception:
            log.exception("yuborishda xato: %s", mid)


async def step_messages() -> int:
    p = db.pool()
    rows = await p.fetch(
        """UPDATE messages SET status='sending', attempts=attempts+1, next_at=now()+interval '60 seconds'
           WHERE id IN (SELECT id FROM messages WHERE status='queued' AND next_at<=now() ORDER BY next_at LIMIT 100 FOR UPDATE SKIP LOCKED)
           RETURNING *"""
    )
    await asyncio.gather(*(_send(m) for m in rows))
    return len(rows)


async def step_stuck() -> None:
    p = db.pool()
    # Yuborish paytida server o'chgan: ketgan-ketmagani noma'lum, qayta yubormaymiz, pulni qaytaramiz
    for r in await p.fetch("SELECT id FROM messages WHERE status='sending' AND next_at<now() LIMIT 100"):
        await advance(r["id"], "failed", error="provider")
    # Hisobot kelmagan bo'lsa muddati o'tgach o'zimiz so'raymiz
    for r in await p.fetch(
        """UPDATE messages SET next_at=now()+interval '10 minutes', attempts=attempts+1 WHERE id IN (
             SELECT id FROM messages WHERE status='sent' AND next_at<now() AND provider_id IS NOT NULL ORDER BY next_at LIMIT 50 FOR UPDATE SKIP LOCKED)
           RETURNING id, provider_id, attempts, created_at"""
    ):
        try:
            await report(await gateway.status(r["provider_id"]))
        except gateway.GatewayError as e:
            log.warning("holat olinmadi %s: %s", r["id"], e.code)
        if r["created_at"] < dt.datetime.now(dt.UTC) - dt.timedelta(hours=6):
            await p.execute("UPDATE messages SET next_at='infinity' WHERE id=$1 AND status='sent'", r["id"])


async def step_hooks() -> int:
    p = db.pool()
    rows = await p.fetch(
        """UPDATE webhook_deliveries w SET attempts=w.attempts+1, next_at=now()+interval '60 seconds' FROM projects p
           WHERE p.id=w.project_id AND w.id IN (SELECT id FROM webhook_deliveries WHERE status='pending' AND next_at<=now()
             ORDER BY next_at LIMIT 30 FOR UPDATE SKIP LOCKED)
           RETURNING w.id, w.event, w.payload, w.attempts, p.webhook_url, p.webhook_secret"""
    )

    async def one(r) -> None:
        code, err, ms = await hooks.post(r["webhook_url"], r["webhook_secret"], r["event"], r["payload"])
        last = r["attempts"] > len(hooks.RETRY)
        st = "ok" if not err else "failed" if last else "pending"
        wait = 0 if st != "pending" else hooks.RETRY[r["attempts"] - 1]
        await p.execute(
            "UPDATE webhook_deliveries SET status=$2, http_status=$3, error=$4, ms=$5, next_at=now()+make_interval(secs => $6) WHERE id=$1",
            r["id"], st, code, err, ms, float(wait),
        )

    await asyncio.gather(*(one(r) for r in rows))
    return len(rows)


async def step_clean() -> None:
    p = db.pool()
    from . import payments

    await payments.step_expire()
    await p.execute("DELETE FROM sessions WHERE expires_at<now()")
    await p.execute("DELETE FROM phone_codes WHERE expires_at<now()-interval '1 day'")
    await p.execute("DELETE FROM files WHERE (ticket_id IS NULL AND NOT verify AND created_at<now()-interval '1 day') OR created_at<now()-interval '1 year'")
    await p.execute("DELETE FROM access WHERE last_at<now()-interval '1 year'")
    await p.execute("DELETE FROM request_logs WHERE created_at<now()-interval '30 days'", timeout=60)
    await p.execute("DELETE FROM webhook_deliveries WHERE created_at<now()-interval '30 days'", timeout=60)


async def _loop(name: str, step, ev: asyncio.Event | None, sec: float) -> None:
    while True:
        try:
            n = await step()
            if n and n >= 30:
                continue
        except asyncio.CancelledError:
            raise
        except Exception:
            log.exception("ishchi xatosi: %s", name)
            await asyncio.sleep(2)
        await (_wait(ev, sec) if ev else asyncio.sleep(sec))


async def step_backup() -> None:
    from . import backup

    await backup.step()


def start() -> None:
    _tasks.extend(
        asyncio.create_task(_loop(*a)) for a in (
            ("kodlar", step_messages, wake, 1.0), ("holat", step_stuck, None, 15.0),
            ("webhook", step_hooks, hooks_wake, 5.0), ("tozalash", step_clean, None, 3600.0), ("zaxira", step_backup, None, 1800.0), ("iz", trace.flush, None, 5.0),
        )
    )


async def stop() -> None:
    for t in _tasks:
        t.cancel()
    await asyncio.gather(*_tasks, return_exceptions=True)
    _tasks.clear()
