"""Webhook yetkazish. Manzil faqat ochiq internetdagi https: ichki tarmoqqa (SSRF) so'rov ketmaydi."""

import asyncio
import hashlib
import hmac
import ipaddress
import json
import socket
import time
from urllib.parse import urlsplit

import httpx

from ..core.errors import ApiError

RETRY = [60, 600]  # 1-urinishdan 1 daqiqa, 2-sidan 10 daqiqa keyin; jami 3 urinish


def check_url(u: str) -> str:
    u = u.strip()
    try:
        p = urlsplit(u)
        port = p.port or 443
    except ValueError:
        p, port = None, 0
    if not p or p.scheme != "https" or not p.hostname or "." not in p.hostname or p.username or len(u) > 500 or port != 443:
        raise ApiError("body_invalid", "Manzil https:// bilan boshlanishi kerak, masalan https://sayt.uz/webhook", field="url")
    return u


async def _public_ip(host: str) -> str:
    info = await asyncio.get_running_loop().getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    ips = [ipaddress.ip_address(i[4][0]) for i in info]
    if not ips or any(not ip.is_global or ip.is_multicast for ip in ips):
        raise ValueError("private")
    return str(next((ip for ip in ips if ip.version == 4), ips[0]))


def sign(secret: str, body: bytes, ts: int) -> str:
    return f"t={ts},v1={hmac.new(secret.encode(), f'{ts}.'.encode() + body, hashlib.sha256).hexdigest()}"


async def post(url: str, secret: str, event: str, payload: dict) -> tuple[int | None, str, float]:
    """(http holati, xato matni, ms). 2xx: yetdi."""
    t = time.perf_counter()
    code, err = None, ""
    try:
        p = urlsplit(check_url(url))
        async with asyncio.timeout(10):
            ip = await _public_ip(p.hostname)
            netloc = f"[{ip}]" if ":" in ip else ip
            body = json.dumps(payload, ensure_ascii=False).encode()
            # Tekshirilgan IP ga ulanamiz: DNS keyin o'zgarib ichki manzilga olib borolmaydi
            async with httpx.AsyncClient(follow_redirects=False, trust_env=False) as h, h.stream(
                "POST", p._replace(netloc=netloc).geturl(), content=body, extensions={"sni_hostname": p.hostname},
                headers={"Host": p.hostname, "Content-Type": "application/json", "User-Agent": "MIZAN-Devs/1.0",
                         "Mizan-Event": event, "Mizan-Signature": sign(secret, body, int(time.time()))},
            ) as r:
                code = r.status_code
        if not 200 <= code < 300:
            err = f"Sayt {code} qaytardi"
    except TimeoutError:
        err = "Sayt 10 soniyada javob bermadi"
    except (ValueError, ApiError):
        err = "Manzil ochiq internetda emas"
    except socket.gaierror:
        err = "Bunday sayt topilmadi"
    except httpx.HTTPError:
        err = "Saytga ulanib boʻlmadi"
    return code, err, round((time.perf_counter() - t) * 1000, 1)
