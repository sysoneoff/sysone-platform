# Yig‘ish va nashr

## Mahalliy

Node.js 22.13+ yoki 24 bilan `node tools/project-one/local.mjs --open` buyrug‘ini bajaring. Server faqat `127.0.0.1` ni tinglaydi. Port standartda 4837. `SYSONE_STUDIO_PORT` va `SYSONE_STUDIO_DATA` mos ravishda port va ma’lumot papkasini belgilaydi.

Windows’da standart saqlash joyi `%USERPROFILE%\.sysone\project-one`. U yerda SQLite, `media` va `viewer/index.html` mavjud. Nashrdan so‘ng oddiy launcherni qayta oching. Tahrir va ommaviy ko‘rinish alohida tekshiriladi. Installer joriy Windows foydalanuvchisiga o‘rnatadi. Windows Settings orqali o‘chirishda shaxsiy Studio nashrlari saqlanadi.

## Windows build

Win x64 uchun .NET SDK, Node.js va NSIS kerak. NuGet WebView2 paketi aniq versiyaga bog‘langan. PowerShell orqali `desktop/ProjectOne/build.ps1` ishga tushiriladi. Skriptga yangi chiqish papkasi berish uchun `-Output` ishlatiladi. NSIS mavjud bo‘lsa `SysOneSetup.exe` yaratiladi. GitHub Actions ish jarayoni qo‘lda ishga tushiriladi va nashrni prodga yubormaydi.

## Web staging

Bazaviy repositoryga o‘zgarishlar qo‘shilgach `npm ci`, `npm run verify`, `npm run typecheck`, `npm run build` bajariladi. Tarmoq adapteri staging D1 va R2’ga bog‘lanadi. Owner uchun foydalanuvchi roli `OWNER` yoki staging konfiguratsiyasidagi `SYSONE_DESIGN_OWNER_ID` mavjud akkaunt ID’si bilan mos bo‘lishi kerak. Oddiy Admin cookie dizayn nashriga ruxsat bermaydi.

Alohida staging konfiguratsiyasida loyiha uchun yangi Worker nomi, staging D1 va R2 bindinglari belgilanadi. Repo bazasidagi `wrangler.jsonc` ishlab turgan muhit identifikatorlarini saqlaydi. Bu topshiriqda faqat lokal resurslarda migratsiya va test ishlatildi.

## Tarqatish

Windows staging binari Authenticode imzosiz. Release buildga rasmiy imzolash sertifikati, Windows qurilmasida installer va real GPU/gamepad tekshiruvi kerak. Dastur ichida ishchi oyna ikoni nashrdan yangilanadi. Windows Explorer’dagi EXE ikoni binar ichiga yig‘ilish vaqtida joylanadi.
