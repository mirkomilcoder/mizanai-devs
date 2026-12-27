"""So'rov O'zbekistondanmi. Ro'yxat: ip-location-db geo-whois-asn-country (CC BY 4.0, NRO), uz.txt."""

import bisect
import ipaddress
from functools import lru_cache
from pathlib import Path

_R: dict[int, tuple[list[int], list[int]]] = {4: ([], []), 6: ([], [])}
for _l in (Path(__file__).with_name("uz.txt")).read_text().split():
    _n = ipaddress.ip_network(_l)
    _R[_n.version][0].append(int(_n.network_address))
    _R[_n.version][1].append(int(_n.broadcast_address))


@lru_cache(20_000)
def foreign(ip: str, country: str = "") -> bool:
    """Chet eldan ekani aniq bo'lsa True. Ikki manbadan (Cloudflare, ro'yxat) biri O'zbekiston desa, kiritamiz: o'zimiznikilar xato bilan bloklanmasin."""
    if country == "UZ":
        return False
    try:
        a = ipaddress.ip_network(ip).network_address
    except ValueError:
        return False
    if not a.is_global:
        return False
    lo, hi = _R[a.version]
    i = bisect.bisect_right(lo, int(a)) - 1
    return not (i >= 0 and int(a) <= hi[i])


PAGE = """<!doctype html><html lang="uz"><head><meta charset="utf-8"><title>MIZAN Devs</title><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<style>:root{color-scheme:dark light;--b:#080A0D;--t:#F2EFE8;--d:#A5A8AE;--g:#D9B36A;--i:#17130A}@media(prefers-color-scheme:light){:root{--b:#F2EFE8;--t:#14161A;--d:#565A61;--g:#8A6420;--i:#fff}}
body{margin:0;min-height:100svh;display:grid;align-items:center;background:var(--b);color:var(--t);font:400 1.0625rem/1.55 system-ui,-apple-system,"Segoe UI",sans-serif}main{max-width:29rem;margin:auto;padding:2rem 1.5rem}
b{font-weight:650}h1{font-size:1.75rem;line-height:1.2;font-weight:650;letter-spacing:-.02em;margin:2.5rem 0 .75rem;text-wrap:balance}p{margin:0 0 1rem;color:var(--d)}a{display:inline-block;margin:.75rem 0 2.5rem;padding:.8rem 1.4rem;border-radius:.75rem;background:var(--g);color:var(--i);font-weight:600;text-decoration:none}a:focus-visible{outline:2px solid var(--t);outline-offset:3px}</style></head>
<body><main><b>MIZAN Devs</b><h1>Xizmat faqat Oʻzbekistonda ochiq</h1><p>Siz boshqa davlat internetidan kiryapsiz, shuning uchun kirish yopilgan.</p><p>Oʻzbekistonda boʻlsangiz, VPN ni oʻchirib, qayta urinib koʻring.</p><a href="">Qayta tekshirish</a><p lang="en">This service is available only in Uzbekistan.</p></main></body></html>"""
