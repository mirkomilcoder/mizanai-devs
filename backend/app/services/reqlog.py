"""API so'rovlari jurnali: javobni kutdirmaydi, bir soniyada bir marta to'plam bo'lib yoziladi."""

import asyncio
import logging

from ..core import db

log = logging.getLogger("reqlog")
_buf: list[tuple] = []
_task: asyncio.Task | None = None


def add(row: tuple) -> None:
    if len(_buf) < 20_000:
        _buf.append(row)


async def flush() -> None:
    if not _buf:
        return
    rows, _buf[:] = _buf[:], []
    await db.pool().executemany(
        "INSERT INTO request_logs (id,project_id,mode,key_mask,method,path,status,ms,error,ip,request,response) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)", rows,
    )


async def _run() -> None:
    while True:
        await asyncio.sleep(1)
        try:
            await flush()
        except Exception:
            log.exception("jurnal yozilmadi")


def start() -> None:
    global _task
    _task = asyncio.create_task(_run())


async def stop() -> None:
    if _task:
        _task.cancel()
    await flush()
