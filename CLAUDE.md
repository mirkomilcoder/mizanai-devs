# MIZAN AI Devs

Tasdiqlash kodi yuborish xizmati: devs.mizanai.uz. MIZAN (restoran tizimi) dan alohida repo va alohida hosting; MIZAN birinchi mijoz.

## Mahsulot qarorlari (egasi aytgan, oʻzgartirishdan oldin soʻra)
- Hozir mijozlar uchun faqat **Telegram** kodi ishlaydi. SMS, WhatsApp, Email, toʻlovlar "Tez orada".
- **Raqamlar:** Telegram kodi istalgan davlatga ketadi. SMS (hozir hisob ochish, keyin mijozlar uchun ham) va hisobning oʻzi faqat Oʻzbekiston raqamiga.
- Hisob: faqat telefon raqami va parol. Hisob ochish va parolni tiklash kodi **DevSMS** orqali SMS boʻlib boradi (tayyor shablon 3 va 2).
- **Mijozlar uchun SMS ochilganda tayyor shablonlar SHART.** SMS faqat operator tasdiqlagan shablon bilan ketadi: 4 ta tayyor shablon (amaliyotni tasdiqlash, parolni tiklash, roʻyxatdan oʻtish, tizimga kirish), mijoz faqat xizmat nomi va kodni beradi. Shablonsiz erkin matn yuborilmasin: u reklama hisoblanadi va ancha qimmat (2026-yil: xizmat SMS 214, reklama 428 soʻm). Mijoz oʻz shablonini yaratsa, 250 000 soʻm.
- **Sayt va panel faqat Oʻzbekistondan** ochiladi (`only_uz`). `/api/v1`, `/hooks` ochiq: mijoz serveri chet elda boʻlishi mumkin. Aniqlash buzilsa: `GEO_OFF=true`.
- **Limitlar** (jonli kod, soat/kun/oy): oddiy hisob (faqat telefon raqami, OneID soʻralmaydi) 100/300/3000; tasdiqlangan 500/2000/30000; shaxsiy limitni admin beradi. Bitta qurilmadagi oddiy hisoblar bitta limitni boʻlishadi, bitta IP da 5 barobar. SMS va WhatsApp ochilganda ham alohida limit bilan ochilsin.
- **Karta orqali toʻldirish:** chek rasmi, ism va Telegram nomi shart, telefon raqami hisobdan olinadi. Aynan yozilgan summa yuboriladi, kam yoki koʻpi qaytarilmaydi (egasi qarori, ogohlantirish formada). Admin “Toʻlovlar”da tasdiqlaydi.
- **Loyihalar soni:** faqat raqam 1, tasdiqlangan shaxs 3, YATT 5, MChJ 10 (admin oʻzgartiradi). Kod limiti foydalanuvchiga bitta, hamma loyihasi shundan sarflaydi.
- **Fayllar** (`services/files.py`): faqat JPEG (brauzer har rasmni qayta chizib JPEG qiladi), PDF, UTF-8 matn; turi ichidan aniqlanadi. Server ularni ochmaydi, qayta ishlamaydi, diskka yozmaydi. Admin faqat ichki koʻruvchida koʻradi (PDF canvasga chiziladi). Yangi tur qoʻshishdan oldin soʻra.
- **Himoya:** VPN, WARP va server tarmoqlaridan sayt yopiq (`core/vpn.txt`). Har kirish va API soʻrovining IP, davlat, qurilmasi `access` jadvalida 1 yil. Hisob bloklansa, qurilmasi ham bloklanadi; bitta qurilmada koʻpi bilan 3 hisob. Jonli yuborishdan oldin loyiha tavsifi shart. Qoidalar: `frontend/public/qoidalar.html`, saqlash muddati yoki yigʻiladigan maʼlumot oʻzgarsa, uni ham yangila.
- Bitta Telegram kodi 160 soʻm (admin panelda oʻzgaradi). Yetmasa pul qaytadi. Balansni admin toʻldiradi; Click va Payme kodi tayyor, kalit kiritilsa yoqiladi; Alif keyin (API hujjati shartnoma bilan keladi).
- Hisobni tasdiqlash hozir: foydalanuvchi izoh yozadi, admin tasdiqlaydi. Keyin: OneID yoki pasport rasmi va yuz videosi.
- Tezlik va telefondagi koʻrinish birinchi oʻrinda. Dizayn tasdiqlangan: `frontend/src/brand` va logotip qayta chizilmaydi.

## Kod
- `backend/`: FastAPI, asyncpg (ORM yoʻq), `migrations/*.sql` ketma-ket. Navbat PostgreSQL ichida, worker shu jarayonda. Redis ixtiyoriy.
- Pul faqat `ledger.move` orqali; daftar va jurnal yozuvi oʻzgarmaydi. Natijasi nomaʼlum yuborish hech qachon qayta yuborilmaydi.
- `frontend/`: React, TypeScript, Vite; router va soʻrovlar oʻzimizniki (`src/lib`). Matnlar oʻzbekcha, sodda.
- Maxfiy qiymatlar faqat hosting oʻzgaruvchilarida.

## Tekshirish
`cd backend && uv run ruff check . && uv run pytest -q` (PostgreSQL kerak: `DATABASE_URL`), `cd frontend && npm run build`.
