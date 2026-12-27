"""Tezlik cheklovlari. Redis bo'lsa umumiy, bo'lmasa shu jarayon xotirasida."""

import logging
import time

import redis.asyncio as aioredis

from .config import config
from .errors import ApiError

log = logging.getLogger("limits")
_redis: aioredis.Redis | None = None
_swept = 0.0
_mem: dict[str, tuple[int, float]] = {}


async def connect() -> None:
    global _redis
    if config().redis_url:
        _redis = aioredis.from_url(config().redis_url, socket_timeout=0.5, socket_connect_timeout=1, max_connections=30)
        try:
            await _redis.ping()
        except Exception:
            log.exception("Redis ulanmadi, xotira ishlatiladi")


async def disconnect() -> None:
    global _redis
    if _redis is not None:
        await _redis.aclose()
        _redis = None


def _mem_hit(key: str, window: int) -> tuple[int, int]:
    now = time.monotonic()
    n, end = _mem.get(key, (0, 0.0))
    if end <= now:
        n, end = 0, now + window
    _mem[key] = (n + 1, end)
    global _swept
    if len(_mem) > 50_000 and now - _swept > 10:  # har so'rovda emas: hujum paytida ham tez qoladi
        _swept = now
        for k in [k for k, (_, e) in _mem.items() if e <= now]:
            del _mem[k]
        for k in list(_mem)[: max(0, len(_mem) - 200_000)]:
            del _mem[k]
    return n + 1, max(1, int(end - now))


async def hit(key: str, limit: int, window: int, code: str = "too_many", message: str = "") -> None:
    """`window` soniyada `limit` tadan oshsa ApiError. Redis yiqilsa yuborish to'xtamaydi, xotiraga o'tadi."""
    n, left = 0, 0
    if _redis is not None:
        try:
            async with _redis.pipeline(transaction=True) as p:
                k = f"rl:{key}"
                p.set(k, 0, ex=window, nx=True)
                p.incr(k)
                p.ttl(k)
                _, n, left = await p.execute()
        except Exception:
            log.warning("Redis javob bermadi, xotira ishlatildi")
            n, left = _mem_hit(key, window)
    else:
        n, left = _mem_hit(key, window)
    if n > limit:
        raise ApiError(code, message, retry_after=max(1, left))


async def clear(key: str) -> None:
    """To'g'ri parol yozilganda oldingi xato urinishlar unutiladi."""
    _mem.pop(key, None)
    if _redis is not None:
        try:
            await _redis.delete(f"rl:{key}")
        except Exception:
            log.warning("Redis javob bermadi")


def reset() -> None:
    _mem.clear()
