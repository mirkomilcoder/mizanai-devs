# MIZAN AI Devs

Tasdiqlash kodlarini Telegram orqali yuborish xizmati: ochiq API, foydalanuvchi paneli va admin panel.

Oʻzbekiston IP roʻyxati (`backend/app/core/uz.txt`): [ip-location-db geo-whois-asn-country](https://github.com/sapics/ip-location-db), CC BY 4.0, [NRO](https://www.nro.net/). VPN va hosting tarmoqlari (`vpn.txt`): shu loyihaning asn bazasi, [RouteViews](https://www.routeviews.org/) va [DB-IP](https://db-ip.com/), CC BY 4.0. Ikkalasi yarim yilda bir yangilanadi.

## Ishga tushirish
1. Hostingda shu repodan servis oching (Dockerfile, port 8080, sogʻliq manzili `/health`, disk `/data`) va PostgreSQL 16 qoʻshing.
2. Oʻzgaruvchilarni kiriting: [.env.example](.env.example). Majburiylari: `DATABASE_URL`, `ADMIN_PHONE`, `ADMIN_PASSWORD`.
3. Birinchi ishga tushishda jadvallar va admin hisob oʻzi yaratiladi. `/kirish` dan kiring.
4. Telegram Gateway kabinetida (gateway.telegram.org) `TELEGRAM_GATEWAY_TOKEN` ni oling. Holat manzilini har soʻrovda oʻzimiz beramiz.

## Toʻlovlar
Kalitlar oʻzgaruvchilarga kiritilsa, panelda toʻlov usuli oʻzi yoqiladi. Kabinetlarga shu manzillar yoziladi:
- Payme Business: `https://devs.mizanai.uz/hooks/payme`, hisob maydoni (account) nomi `invoice`. Sinov uchun `PAYME_TEST=true` va test kalit.
- Click: Prepare `https://devs.mizanai.uz/hooks/click/prepare`, Complete `https://devs.mizanai.uz/hooks/click/complete`.

## Mahalliy ishlash
```
cd backend && uv sync && uv run uvicorn app.main:app --reload
cd frontend && npm ci && npm run dev
```

## API
```
curl -X POST https://devs.mizanai.uz/api/v1/telegram/send \
  -H "Authorization: Bearer $MIZAN_KEY" -H "Content-Type: application/json" \
  -d '{"to":"+998901234567","code":"482913"}'
```
Toʻliq hujjat panel ichida: `/hujjatlar`.
