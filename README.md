# MIZAN AI Devs

Tasdiqlash kodlarini Telegram orqali yuborish xizmati: ochiq API, foydalanuvchi paneli va admin panel.

## Ishga tushirish
1. Hostingda shu repodan servis oching (Dockerfile, port 8080, sogʻliq manzili `/health`, disk `/data`) va PostgreSQL 16 qoʻshing.
2. Oʻzgaruvchilarni kiriting: [.env.example](.env.example). Majburiylari: `DATABASE_URL`, `ADMIN_PHONE`, `ADMIN_PASSWORD`.
3. Birinchi ishga tushishda jadvallar va admin hisob oʻzi yaratiladi. `/kirish` dan kiring.
4. Telegram Gateway kabinetida (gateway.telegram.org) `TELEGRAM_GATEWAY_TOKEN` ni oling. Holat manzilini har soʻrovda oʻzimiz beramiz.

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
