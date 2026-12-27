import itertools
import json
import os
import time

os.environ.setdefault("DATABASE_URL", "postgresql://postgres@127.0.0.1:5544/devs_test")
os.environ |= {"TELEGRAM_GATEWAY_TOKEN": "tok-test", "ENVIRONMENT": "development", "ADMIN_PHONE": "+998901112233", "ADMIN_PASSWORD": "admin-parol-1", "REDIS_URL": os.environ.get("TEST_REDIS_URL", ""), "TRUSTED_PROXIES": "0"}

import asyncio

import asyncpg
import httpx
import pytest
import pytest_asyncio
import redis

from app.core import db, limits
from app.core.config import config
from app.main import app, life
from app.services import gateway, sms

H = {"x-panel": "1"}
_mem_reset = limits.reset


def _reset() -> None:
    _mem_reset()
    if config().redis_url:
        redis.Redis.from_url(config().redis_url).flushdb()


limits.reset = _reset


_rid = itertools.count(1)


class FakeTelegram:
    """Telegram Gateway o'rnida: so'rovlarni eslab qoladi, xohlagan xatoni qaytaradi."""

    def __init__(self):
        self.sent, self.error, self.raise_, self.n, self.final = [], None, None, 0, {}

    def code(self, phone: str) -> str:
        return next(b["code"] for b in reversed(self.sent) if b["phone_number"] == phone)

    def __call__(self, q: httpx.Request) -> httpx.Response:
        b = json.loads(q.content)
        assert q.headers["authorization"] == "Bearer tok-test"
        if q.url.path == "/checkVerificationStatus":
            return httpx.Response(200, json={"ok": True, "result": {"request_id": b["request_id"], "delivery_status": {"status": self.final.get(b["request_id"], "sent"), "updated_at": int(time.time())}}})
        if self.raise_:
            raise self.raise_
        if self.error:
            return httpx.Response(200, json={"ok": False, "error": self.error})
        self.n += 1
        self.sent.append(b)
        return httpx.Response(200, json={"ok": True, "result": {"request_id": f"r{next(_rid)}", "phone_number": b["phone_number"], "request_cost": 0.01, "remaining_balance": 9.5, "payload": b.get("payload")}})


@pytest_asyncio.fixture(scope="session", autouse=True)
async def server():
    c = await asyncpg.connect(config().dsn.rsplit("/", 1)[0] + "/postgres")
    await c.execute("DROP DATABASE IF EXISTS devs_test WITH (FORCE)")
    await c.execute("CREATE DATABASE devs_test")
    await c.close()
    async with life(app):
        yield


@pytest.fixture(autouse=True)
def tg():
    f = FakeTelegram()
    gateway._http = httpx.AsyncClient(transport=httpx.MockTransport(f), base_url="https://gw")
    limits.reset()
    return f


class FakeSms:
    """DevSMS o'rnida."""

    def __init__(self):
        self.sent, self.reply, self.raise_ = [], (200, {"success": True, "data": {"sms_id": 1, "status": "sent", "balance": 4600}}), None

    def __call__(self, q: httpx.Request) -> httpx.Response:
        assert q.headers["authorization"] == "Bearer sms-test" and q.url.path == "/api/sms/send"
        self.sent.append(json.loads(q.content))
        if self.raise_:
            raise self.raise_
        return httpx.Response(self.reply[0], json=self.reply[1])


@pytest.fixture
def devsms(monkeypatch):
    f = FakeSms()
    monkeypatch.setattr(config(), "devsms_token", "sms-test")
    monkeypatch.setattr(sms, "_http", httpx.AsyncClient(transport=httpx.MockTransport(f)))
    return f


def client() -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t", headers=H)


_n = 0


class User:
    pass


async def make(tg, verified=True, balance=10_000) -> User:
    global _n
    _n += 1
    u = User()
    u.phone, u.c = f"+99893{5_000_000 + _n}", client()
    cid = (await u.c.post("/api/auth/code", json={"phone": u.phone, "purpose": "signup"})).json()["id"]
    assert (await u.c.post("/api/auth/code/check", json={"id": cid, "code": tg.code(u.phone)})).json() == {"ok": True}
    r = await u.c.post("/api/auth/signup", json={"phone": u.phone, "password": "parol1234", "name": "Ali", "surname": "Valiyev", "age": 25, "purpose": "Sinov", "code_id": cid})
    assert r.status_code == 200, r.text
    me = (await u.c.get("/api/panel/me")).json()
    u.id, u.project = me["user"]["id"], me["projects"][0]["id"]
    u.c.headers["x-project"] = str(u.project)
    assert (await u.c.put("/api/panel/project", json={"name": "Birinchi loyiha", "about": "Onlayn doʻkon, kirish kodi"})).status_code == 200
    a = await boss()
    if verified:
        assert (await a.post(f"/api/admin/users/{u.id}/verify", json={"ok": True})).status_code == 200
    if balance:
        assert (await a.post(f"/api/admin/users/{u.id}/balance", json={"amount": balance, "note": "sinov puli", "key": f"key-{u.id}-start"})).json()["balance"] == balance
    u.live = (await u.c.post("/api/panel/keys", json={"name": "Jonli", "mode": "live"})).json()["key"]
    u.test = (await u.c.post("/api/panel/keys", json={"name": "Sinov", "mode": "test"})).json()["key"]
    tg.sent.clear()
    return u


async def boss() -> httpx.AsyncClient:
    a = client()
    assert (await a.post("/api/auth/login", json={"phone": "901112233", "password": "admin-parol-1"})).status_code == 200
    return a


async def bal(uid: int) -> int:
    b = await db.pool().fetchval("SELECT balance FROM users WHERE id=$1", uid)
    assert b == await db.pool().fetchval("SELECT COALESCE(sum(amount),0)::bigint FROM ledger WHERE user_id=$1", uid), "daftar va balans mos emas"
    return b


async def until(mid: str, *st: str) -> dict:
    for _ in range(100):
        m = await db.pool().fetchrow("SELECT * FROM messages WHERE id=$1", mid)
        if m["status"] in st:
            return dict(m)
        await asyncio.sleep(0.03)
    raise AssertionError(f"{mid}: {m['status']} {m['error']}")
