# ruff: noqa: ASYNC240 (kichik fayl amallari, tez)
"""Bazaning kunlik nusxasi: BACKUP_DIR (doimiy disk) berilgan bo'lsa. Oxirgi 14 kun saqlanadi.
Murojaatga biriktirilgan fayllar nusxaga kirmaydi (katta va vaqtinchalik), cheklar kiradi.

Tiklash: pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" fayl.dump"""

import asyncio
import datetime as dt
import logging
from pathlib import Path

from ..core.config import config
from . import messages, worker

log = logging.getLogger("devs.backup")
KEEP = 14


async def step() -> None:
    if not config().backup_dir or dt.datetime.now(dt.UTC).hour < 21 and any(Path(config().backup_dir).glob("devs-*.dump")):
        return  # har kuni Toshkent vaqti bilan 02:00 dan keyin; birinchisi darhol
    await run()


async def run() -> Path | None:
    d = Path(config().backup_dir)
    d.mkdir(parents=True, exist_ok=True)
    f, tmp = d / f"devs-{messages.today()}.dump", d / "yarim.tmp"
    if f.exists():
        return f
    p = await asyncio.create_subprocess_exec("pg_dump", "-Fc", "--no-owner", "--exclude-table-data=files", "-f", str(tmp), "-d", config().dsn, stderr=asyncio.subprocess.PIPE)
    try:
        _, err = await asyncio.wait_for(p.communicate(), 900)
    except (TimeoutError, asyncio.CancelledError):
        p.kill()
        raise
    if p.returncode:
        worker.alerts["backup"] = "Zaxira nusxa olinmadi"
        log.error("pg_dump: %s", err.decode(errors="replace")[-300:])
        return None
    tmp.chmod(0o600)
    tmp.rename(f)
    worker.alerts.pop("backup", None)
    for old in sorted(d.glob("devs-*.dump"))[:-KEEP]:
        old.unlink()
    log.info("Zaxira: %s", f.name)
    return f
