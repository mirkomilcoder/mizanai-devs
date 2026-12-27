"""PostgreSQL ulanishlari va migratsiyalar (migrations/NNN_nomi.sql, tartib bilan, bir martadan)."""

import json
from pathlib import Path

import asyncpg

from .config import config

MIGRATIONS = Path(__file__).resolve().parents[2] / "migrations"
_pool: asyncpg.Pool | None = None


async def _init(c: asyncpg.Connection) -> None:
    await c.set_type_codec("jsonb", encoder=lambda v: json.dumps(v, ensure_ascii=False), decoder=json.loads, schema="pg_catalog")


async def connect() -> asyncpg.Pool:
    global _pool
    if _pool is None:
        _pool = await asyncpg.create_pool(
            config().dsn, min_size=2, max_size=config().db_pool, command_timeout=15, init=_init,
            server_settings={"application_name": "mizan-devs", "timezone": "UTC"},
        )
    return _pool


async def disconnect() -> None:
    global _pool
    if _pool is not None:
        await _pool.close()
        _pool = None


def pool() -> asyncpg.Pool:
    assert _pool is not None, "baza ulanmagan"
    return _pool


async def migrate() -> list[str]:
    done: list[str] = []
    async with pool().acquire() as c:
        # Ikki nusxa birga yonsa ham migratsiya bitta joyda ketadi
        await c.execute("SELECT pg_advisory_lock(720431)", timeout=60)
        try:
            await c.execute("CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now())")
            have = {r["name"] for r in await c.fetch("SELECT name FROM migrations")}
            for f in sorted(MIGRATIONS.glob("*.sql")):
                if f.name in have:
                    continue
                async with c.transaction():
                    await c.execute(f.read_text("utf-8"), timeout=120)
                    await c.execute("INSERT INTO migrations (name) VALUES ($1)", f.name)
                done.append(f.name)
        finally:
            await c.execute("SELECT pg_advisory_unlock(720431)")
    return done
