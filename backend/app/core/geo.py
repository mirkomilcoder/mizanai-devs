"""So'rov O'zbekistondanmi. Ro'yxat: ip-location-db geo-whois-asn-country (CC BY 4.0, NRO), uz.txt.
vpn.txt: O'zbekistondagi hosting tarmoqlari va mashhur VPN xizmatlari, WARP (ip-location-db asn bo'yicha)."""

import bisect
import ipaddress
from functools import lru_cache
from pathlib import Path

CLOUDFLARE = [ipaddress.ip_network(i) for i in (  # cloudflare.com/ips
    "173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22", "141.101.64.0/18", "108.162.192.0/18", "190.93.240.0/20",
    "188.114.96.0/20", "197.234.240.0/22", "198.41.128.0/17", "162.158.0.0/15", "104.16.0.0/13", "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22",
    "2400:cb00::/32", "2606:4700::/32", "2803:f800::/32", "2405:b500::/32", "2405:8100::/32", "2a06:98c0::/29", "2c0f:f248::/32")]


class _Set:
    def __init__(self, nets):
        self.r = {v: sorted((int(n.network_address), int(n.broadcast_address)) for n in nets if n.version == v) for v in (4, 6)}
        self.lo = {v: [a for a, _ in x] for v, x in self.r.items()}

    def has(self, a) -> bool:
        i = bisect.bisect_right(self.lo[a.version], int(a)) - 1
        return i >= 0 and int(a) <= self.r[a.version][i][1]


def _read(name: str) -> _Set:
    return _Set([ipaddress.ip_network(x) for x in Path(__file__).with_name(name).read_text().split()])


UZ, SERVERS, CF = _read("uz.txt"), _read("vpn.txt"), _Set(CLOUDFLARE)


@lru_cache(20_000)
def wall(ip: str, country: str = "") -> str:
    """"" = ochiq, "abroad" = chet eldan, "vpn" = O'zbekistonda, lekin uy yoki mobil internet emas: server, VPN, WARP.
    Ikki manbadan (Cloudflare, ro'yxat) biri O'zbekiston desa, kiritamiz: o'zimiznikilar xato bilan bloklanmasin."""
    try:
        a = ipaddress.ip_network(ip).network_address
    except ValueError:
        return ""
    if not a.is_global:
        return ""
    if SERVERS.has(a):
        return "vpn"
    return "" if country == "UZ" or UZ.has(a) else "abroad"


_PAGE = """<!doctype html><html lang="uz"><head><meta charset="utf-8"><title>MIZAN Devs</title><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<style>:root{color-scheme:dark light;--b:#080A0D;--t:#F2EFE8;--d:#A5A8AE;--g:#D9B36A;--i:#17130A}@media(prefers-color-scheme:light){:root{--b:#F2EFE8;--t:#14161A;--d:#565A61;--g:#8A6420;--i:#fff}}
body{margin:0;min-height:100svh;display:grid;align-items:center;background:var(--b);color:var(--t);font:400 1.0625rem/1.55 system-ui,-apple-system,"Segoe UI",sans-serif}main{max-width:29rem;margin:auto;padding:2rem 1.5rem}
b{font-weight:650}h1{font-size:1.75rem;line-height:1.2;font-weight:650;letter-spacing:-.02em;margin:2.5rem 0 .75rem;text-wrap:balance}p{margin:0 0 1rem;color:var(--d)}a{display:inline-block;margin:.75rem 0 2.5rem;padding:.8rem 1.4rem;border-radius:.75rem;background:var(--g);color:var(--i);font-weight:600;text-decoration:none}a:focus-visible{outline:2px solid var(--t);outline-offset:3px}</style></head>
<body><main><b>MIZAN Devs</b><h1>%s</h1><p>%s</p><p>%s</p><a href="">Qayta tekshirish</a><p lang="en">This service is available only in Uzbekistan.</p></main></body></html>"""
TEXT = {
    "abroad": ("Xizmat faqat Oʻzbekistonda ochiq", "Siz boshqa davlat internetidan kiryapsiz, shuning uchun kirish yopilgan.", "Oʻzbekistonda boʻlsangiz, VPN ni oʻchirib, qayta urinib koʻring."),
    "vpn": ("VPN bilan kirib boʻlmaydi", "Siz VPN yoki proksi orqali kiryapsiz, shuning uchun kirish yopilgan.", "VPN ni oʻchirib, oddiy uy yoki mobil internetdan qayta urinib koʻring."),
}


def page(kind: str) -> str:
    x = _PAGE
    for i in TEXT[kind]:
        x = x.replace("%s", i, 1)
    return x
