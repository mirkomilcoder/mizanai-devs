"""Kim qayerdan kirgani. So'rov paytida xotiraga, bir necha soniyada bir marta bazaga: tezlikka ta'sir qilmaydi."""

import datetime as dt

from ..core import db

_buf: dict[tuple, list] = {}


def note(user_id: int, kind: str, ip: str, device: str, country: str, agent: str, tz: str) -> None:
    k = (user_id, kind, ip, device)
    x = _buf.get(k)
    if x is None:
        if len(_buf) > 20_000:
            return
        x = _buf[k] = [0, "", "", "", None]
    x[0] += 1
    x[1], x[2], x[3], x[4] = country or x[1], agent[:200] or x[2], tz[:40] or x[3], dt.datetime.now(dt.UTC)


async def flush() -> None:
    if not _buf:
        return
    got = dict(_buf)
    _buf.clear()
    await db.pool().executemany(
        """INSERT INTO access (user_id,kind,ip,device,hits,country,agent,tz,first_at,last_at) SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,$9 WHERE EXISTS (SELECT 1 FROM users WHERE id=$1)
           ON CONFLICT (user_id,kind,ip,device) DO UPDATE SET hits=access.hits+excluded.hits, last_at=excluded.last_at,
             country=COALESCE(NULLIF(excluded.country,''),access.country), agent=COALESCE(NULLIF(excluded.agent,''),access.agent), tz=COALESCE(NULLIF(excluded.tz,''),access.tz)""",
        [(*k, *v) for k, v in got.items()],
    )
