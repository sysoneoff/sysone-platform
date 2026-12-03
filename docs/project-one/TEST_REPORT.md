# Sinovlar · 2026-12-03

| Tekshiruv | Kuzatilgan natija |
|---|---|
| Node/SQLite service | 7 ichki holat va umumiy test guruhi o‘tdi. Owner, mehmon, origin, media, Range, parallel nashr, tarix va qayta ishga tushish tekshirildi |
| Chromium E2E | 13 guruh o‘tdi. Qoralama, mustaqil mehmon, SVG va video upload, ikon, struktura, sahifa, nashr, tiklash, eksport/import, oflayn viewer, sample intro va Gamepad API kirishi |
| Mahalliy Cloudflare integratsiyasi | Amaldagi sessiya orqali Owner tasdiqlandi. Mehmon POST 403, nashr 201, eski revision 409, R2 video diapazoni 206 qaytardi |
| Responsive Home | 1280×720, 1920×1080, 2560×1440, 3840×2160, 390×844, 320×568 va 720×360. Hujjat vertikal scroll qilmadi, CTA va footer ekranga sig‘di |
| Repo va Web build | `npm run verify`, TypeScript va Next.js production build muvaffaqiyatli |
| Windows build | .NET Release, 0 warning va 0 error. Launcher PE32+ x64, to‘plamda WebView2 x64 loader. NSIS installer muvaffaqiyatli yig‘ildi |
| Media | Arc H.264/AAC 1920×1080, 30 fps, 3,60 s. Namuna H.264/AAC 1920×1080, 10,797 s |

Sinov muhiti Linux. Chromium orqali virtual gamepad kirishi tekshirildi. Jismoniy gamepad, haqiqiy Windows 11 desktop, WebView2 o‘rnatilishi, SmartScreen ko‘rinishi va maqsadli Intel UHD 630 kompyuterida CPU, RAM, FPS o‘lchovi kutilmoqda. Screenshot galereyasi sinovdan o‘tgan Home, mozaika, Owner Studio va mobil Home ekranlarini qamrab oladi.
