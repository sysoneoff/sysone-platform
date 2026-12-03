# SYSONE Project One — 25 modul qabul hisoboti

**2026-yil 4-dekabr · 1.0.1-staging.1 · Reliz qarori: PRODUCTION BLOCKED.**

Ushbu yig‘mada Windows x64 o‘rnatuvchisi, mahalliy backend, Cloudflare uchun Web ilova, Owner Center, Bucks hamyoni va imzolangan mahsulot Runtime’i mavjud. Hozir ishlatish uchun ajratilgan sinov muhitidir. To‘liq production oqimi haqiqiy merchant va haqiqiy Windows qurilmasida yakuniy qabuldan o‘tishi kerak.

Asosiy manba `SYSONE_Work_Mode_Master_Prompt.md` va 38 sahifali konsepsiya PDF’i. `REFERENCE.md` ichida ishga olingan original arxiv a’zolarining SHA-256 qiymatlari berilgan. Eski `main` nuqtasi `d5f9158b296ea78384e5a59bbdc2946f3946742c`. Ishchi branch `staging/project-one-platform-25` avvalgi `8abf95e4c501fd9f6a56745ea0cb51f6aaa9c20d` ustiga qurilgan. Yangi bazaga demo mahsulot, test puli yoki tayyor Owner hisobini qo‘shmaydi. Public deploy yoki production migratsiya bajarilmagan.

## Reliz shartlari

| Shart | Holat | Dalil yoki qolgan ish |
|---|---|---|
| G0 · Manbalar, baseline va migratsiya | TESTED, lokal | Original source va brand ZIP qayta ochildi, eski commit va asset hashlar qayd qilindi. Eski sessiya va entitlement bilan ikki migratsiya sinovi o‘tdi. |
| G1 · Bir oynali native Runtime | BLOCKED | x64 WebView2/GDI+ host va qurilma test dasturi kompilyatsiya qilindi. Windows 10/11’da real DPI, input, resize, audio va iGPU benchmark kutilmoqda. |
| G2 · Ishonch va pul oqimi | BLOCKED | RBAC/MFA, atomar ledger, imzo, promo va parallel xarid tekshirildi. Haqiqiy CLICK sandbox hisob-kitobi va alohida Render Billing Bot parseri kutilmoqda. |
| G3 · Asosiy foydalanuvchi yo‘li | PARTIAL | To‘liq brauzer yo‘li ishladi. Fizik installer yadro sinovi alohida ishladi. Yagona Windows qurilmasidagi xarid → install → run → save → reinstall ochiq. |
| G4 · Qolgan xizmatlar | PARTIAL | Connect, cloud, family, music, subscription, help, recovery va Owner amallari amaliy tekshirildi. Qolgan funksiyalar quyidagi jadvalda. |
| G5 · Production relizi | BLOCKED | Authenticode sertifikati, Windows qurilma dalillari, haqiqiy merchant, tashqi muhitda xizmat sifati va nashr tasdig‘i kutilmoqda. |

## 25 modul bo‘yicha natija

`TRACE.csv` master promptdagi **164 funksional band**ning matni, kod yoki jadval manzili, sinov dalili va alohida holatini o‘z ichiga oladi. `TESTED` faqat yonida ko‘rsatilgan ko‘lamga tegishli. `PARTIAL` bandning bir qismi bajarilganini, `OPEN` qolgan implementatsiyani, `BLOCKED` tashqi shartni bildiradi. Modul ichida bir bandning o‘tishi modulni butunlay tayyor deb belgilamaydi. `017.01` kabi raqam bandning hujjatdagi tartibi. Qo‘shimcha FAM, ACC, ENT, SUB, HLP, REC, OWN, INF va QA tavsiflari tegishli modul qabuliga kiradi.

| Modul | Ishlagan yoki o‘lchangan qism | Qolgan qism |
|---|---|---|
| SYS-001 · Boot & Startup System | 12 kadrli tasdiqlangan GIF, statik yakun, lokal fon va oflayn yuklanish ishladi. | Windows cold/warm start, yuqori DPI va intro oxirida kadrlar oralig‘i o‘lchanmagan. |
| SYS-002 · Welcome, Profile & Authentication | Emailni tasdiqlash, Argon2id, TOTP, sessiyani aylantirish/bekor qilish va eski hisobni tanish sinovdan o‘tdi. | Offline device PIN, ko‘p profilni tez almashtirish, to‘liq register roziligi va avatar oqimi ochiq. |
| SYS-003 · Home, Carousel & Welcome Hub | 1366×768 va 1920×1080 bosh ekran, 100 fokus almashuvi, bo‘sh kutubxona, sotib olingan mahsulot ishladi. | Per-product wallpaper, kengaytirilgan shaxsiy vidjetlar va fizik gamepad sinovi ochiq. |
| SYS-004 · Store, Product Details & Bucks | 0 SB, promo, pullik/bepul egalik, aniq narx revisioni, refund va 12 parallel xaridda yagona debit ishladi. | Haqiqiy CLICK sandbox va alohida Billing Bot parseri, sovg‘a, savat, DLC va fiskal oqim ochiq. |
| SYS-005 · Library, Download & Installation | Haqiqiy fayllarni yuklash, uzilishdan davom etish, hash, yangilash, rollback, disk papkasiga ko‘chirish va saqlanmani qoldirib qayta o‘rnatish sinaldi. | Windows disk to‘lishi, boshqa fizik disk, yuklash jadvali, ustuvor navbat va offline litsenziya ochiq. |
| SYS-006 · Applications, Games & Runtime | Imzolangan Web mahsulot haqiqiy brauzerda ochildi, SDK bilan saqlandi, yopilib qayta o‘qildi. Windows host va native canvas kompilyatsiya bo‘ldi. | Haqiqiy Windows bir oynali qabul, GPU/DPI/input, Godot/Unity adapteri va apparat o‘lchovi ochiq. |
| SYS-007 · Control Center | Ctrl+K, xarid oynasidan xavfsiz navigatsiya, Web Runtime overlay va yopish ishladi. | Windows overlay, ovoz qurilmalari, OS quvvat amallari va barcha kartalar ochiq. |
| SYS-008 · SysOne Connect | Do‘stlik, blok, takrorlanmas DM/guruh xabari, taklif, liderning almashishi va ikkita haqiqiy Chromium o‘rtasidagi audio ishladi. | Sun’iy mikrofon va loopback ishlatilgan. Internet NAT/TURN/SFU, video/share, kengaytirilgan chat va moderatsiya ochiq. |
| SYS-009 · Achievements & Statistics | Serverdagi haqiqiy xarid hodisasi yutuq va XP berdi. Mukofot qayta so‘rovda ko‘paymadi. | O‘yin telemetriyasi, darajalar, mavsumiy reyting, offlayn mukofot va tasdiqlangan qiymatlar ochiq. |
| SYS-010 · Media, Capture & Broadcasting | 16 haqiqiy JPEG kadrdan ikki soniyali MJPEG AVI yaratildi va video dekoder bilan o‘qildi. Faqat mahsulot yuzasini oluvchi Windows kod yig‘ildi. | Haqiqiy Windows capture, apparat encoder, mikrofonli video, broadcast, mobil encoder va remote play ochiq. |
| SYS-011 · Personalization & Theme | Owner original logotip, intro, audio, ikon, rang va joylashuvni revision sifatida tahrirlaydi. Yangi ikonka yuklandi, preview va nashrdan so‘ng qayta yuklanganda ko‘rindi. Rollback serverda sinaldi. | Theme marketplace va personal profillarning barcha dizayn variantlari, to‘liq UX lokalizatsiyasi hamda apparatdagi custom intro ochiq. |
| SYS-012 · System Settings & Device Management | Kontrast, harakat, til va account parametrlari saqlandi. Paketlarning haqiqiy katalogini ko‘chirish ishladi. | HDR, monitor va audio qurilma tanlash, bandwidth cap, GPU va moslashtirilgan power rejimlari ochiq. |
| SYS-013 · Security, Privacy & Account Protection | MFA replay, grantni bekor qilish, zararli origin, begona resurs, imzosiz paket, saqlanma va pul yaxlitligi sinovlari o‘tdi. | Recovery codes, secure device PIN, ma’lumotni yo‘qotmasdan barcha privacy lifecycle va mustaqil xavfsizlik auditi ochiq. |
| SYS-014 · Global Search & Discovery | Ko‘rinishi ruxsat etilgan profil va mahsulot qidirildi. Tur, narx va tartib filtrlari brauzerdan serverga yetdi. | Xato yozuv, sinonimlar, to‘liq matn qidiruvi va offline indeks ochiq. |
| SYS-015 · Notification & Activity | Xarid, oila, xabar va support hodisalari shaxsiy activity’ga tushdi. O‘qilgan holat saqlandi. | Push, tashqi yetkazishni qayta urinish, to‘liq priority va expiry siyosati ochiq. |
| SYS-016 · Saved Data & Cloud Storage | Profil/mahsulot save’ini yozish, qayta o‘qish, shifrlangan soha, kvota, boshqa akkaunt rad etilishi va ikki ziddiyatli nusxa sinaldi. | Ikki fizik kompyuterli offline sync, background queue, data residency va uzoq muddatli retention ochiq. |
| SYS-017 · Family & Parental Control | Vasiy taklifi, bola maxfiyligi, bir martalik xarid va undan alohida muddatli ishga tushirish ruxsati sinaldi. | Yosh tekshiruvi, kundalik ekran vaqti, kontent reytinglari, vasiy almashinuvi va offlayn nazorat ochiq. |
| SYS-018 · Accessibility System | Klaviatura, modalni yopish, fokus, yuqori kontrast, kamaytirilgan harakat va kichik katta viewportlar sinaldi. | Windows Narrator, ko‘rish cheklovi bilan sinov, 200% zoom, captions va haqiqiy controller ochiq. |
| SYS-019 · Music & Entertainment | Shaxsiy WAV ijro etildi, IndexedDB pleylistga yozildi va sahifani qayta ochganda navbatga yuklandi. | Track pozitsiyasini tiklash, crossfade, DRM va litsenziyalangan tashqi media servislar ochiq. |
| SYS-020 · Subscription & Membership | SB bilan a’zolik, foyda, muddat, opt-in, cancel, parallel yangilash hamda narx almashishi/balans yetishmasligi sinaldi. | Haqiqiy staging cron monitoringi, tijoriy tariflar, grace/trial/dunning va to‘liq upgrade/proration ochiq. |
| SYS-021 · Help, Support & Game Guide | Foydalanuvchi murojaati va javobi, ruxsatli operator, begona thread’ni rad etish va mahalliy tilda nashr sinaldi. | Fayl tekshiruvchi attachment, mahsulotga bog‘liq walkthrough va kengaytirilgan billing escalation ochiq. |
| SYS-022 · Recovery & Backup System | Alohida bazani va fayllarni shifrlangan zaxiradan toza papkaga qaytarish, noto‘g‘ri kalit va buzilgan ma’lumotni rad etish sinaldi. | Haqiqiy Windows safe mode/repair/reset hamda masofaviy D1/R2 disaster recovery, RPO/RTO tasdiqlari ochiq. |
| SYS-023 · Owner & Admin Center | Owner MFA, darhol qaytariladigan aniq grantlar, katalog/paket, moliya, support va brend nashri real backend bilan ishladi. | Barcha domenlarning moderatsiya/operatsion boshqaruvi, monitoring va to‘liq tarjimalar ochiq. |
| SYS-024 · Backend & Infrastructure | SQLite va D1 orqali bir xil xizmat, private R2, account migration, huquqlar va concurrent debit amalda tekshirildi. | Production resurslari, queue/outbox qayta yetkazish, monitoring, performance/cost va RPO/RTO ochiq. |
| SYS-025 · Testing & Production Release | Web/API/package/recovery sinovlari, Chrome suratlari, lokal Worker, build va checksum paketlari topshiriladi. | Real Windows, Authenticode, CLICK sandbox, keng accessibility va production rollout gate’lari yopilmagan. |

## Amaliy testlar

Node.js 24.22.3, Next.js 16.4.6, OpenNext 1.20.19, Linux x64, Chromium/Playwright, SQLite, mahalliy Cloudflare D1/R2, .NET SDK bilan Windows x64 cross-build va NSIS ishlatildi. Qayta bajarish uchun `RUNBOOK.md`, Runtime kontrakti uchun `PRODUCT-SDK.md`, 86 ta HTTP amal uchun `openapi.json` mavjud. `screens` papkasidagi yetti rasm amaldagi Web interfeysidan olingan. №7 suratdagi mahsulot faqat vaqtinchalik test nashri. Windows testining rasmi sifatida birorta Web surat ishlatilmagan.

| Dalil fayli | Tekshiruv | Natija |
|---|---|---|
| `regression.log` | `npm run platform:test` | 27 pass, 0 fail. Node hisobiga ichki test guruhlari ham kiradi. Eski profil, OAuth identifikatori, cookie va litsenziya yangi migratsiyani ikki marta o‘tkazganda saqlangan. |
| `browser.log` | `node tests/platform/browser.mjs` | 11 amaliy ssenariy guruhi. Isolated Chromium, real endpoint, fayl va IndexedDB. Bo‘sh Store, 100 fokus almashuvi, shaxsiy sozlamalar, Owner media va nashr, oflayn ochilish. |
| `web-runtime.log` | `node tests/platform/web-runtime.mjs` | Vaqtinchalik issuer bilan imzolangan foydalanuvchi mahsuloti, xarid, Library, iframe, SDK save/load, Ctrl+K, yopish, qayta ochish. |
| `voice.log` | `node tests/platform/voice.mjs` | Ikki alohida Chromium, ikkala tomonda ovoz qabul qilindi. Mikrofonlar sinov drayveridan, aloqa loopback orqali. |
| `package-core.log; recording.json` | `dotnet run --project tests/runtime/PackageTests.csproj -c Release` | Linux .NET hostida 12 tekshiruv. Paket diskka yozildi, uzilishdan qaytdi, rollback va reinstall ishladi. 16 kadrli, 2 s MJPEG video dekodlandi. |
| `windows-build.log; windows-qa-build.log; installer.log; windows-payload.log` | `desktop/ProjectOne/build.ps1 va RUNBOOK.md` | Release va Windows conformance x64 kompilyatsiyasi 0 warning, 0 error. NSIS yuklamasi tekshirildi, uning ichidagi JS backend lokal hostda ishga tushirildi. Windows GUI hali ishga tushirilmagan. |
| `d1-r2.log` | `node tests/platform/d1.mjs` | Lokal D1 da 12 parallel bir xil xarid yagona debit va entitlement yaratdi. Private R2 ga yozib o‘qildi. 100 ta ketma-ket so‘rov vaqti shu logda. |
| `worker-http.log; worker-build.log; worker-dryrun.log` | `npx --no-install opennextjs-cloudflare build va node tests/platform/worker-http.mjs` | OpenNext paketi lokal workerd ichida real HTTP’ga javob berdi. Chromium hosted URL’da oflayn yuklandi. Quruq deploy masofaviy resurslarga yozmaydi. |
| `recovery.log` | `node --test tests/platform/recovery.test.mjs` | Kichik test bazasi va haqiqiy object uchun shifrlangan backup 29 ms, toza papkaga restore 22 ms. Buzuq fayl, noto‘g‘ri kalit va mavjud target rad etildi. Bu xizmatning RPO/RTO ko‘rsatkichi emas. |
| `npm-audit-all.json; npm-audit.json` | `npm audit --json va npm audit --omit=dev --json` | Boshlang‘ich lockfile’da 19 advisory (8 high, 3 critical). Joriy lockfile uchun ikkala tekshiruvda ham 0. |
| `typecheck.log; legacy-verify.log` | `npm run typecheck va npm run verify` | TypeScript tekshiruvi o‘tdi. Mavjud loyiha verifikatori 102 ta TS/TSX faylni tekshirdi. |

## Ochiq tashqi shartlar

1. Real Windows 10/11 kompyuteri yoki GPU’li VM, WebView2, kamida ikkita DPI rejimi, fizik kiritish qurilmalari va kodni imzolash identifikatori.
2. CLICK sandbox merchant hisobidagi Prepare/Complete va alohida Merchant API receipt tasdig‘i. BilimUZ’dagi billing va Telegram webhook kodi ko‘rilgan. Alohida Render Billing Bot parserining source’i olinmagan. Real SB top-up o‘chiq.
3. Izolyatsiyalangan masofaviy D1/R2/KV manzillari, staging domeni, tashqi email, internet ovoz serverlari va operator tasdiqlaydigan retention/RPO/RTO, narx va kvotalar.
4. `TRACE.csv` dagi `OPEN` bandlar tashqi ruxsatlardan mustaqil qolgan muhandislik ishlari hisoblanadi. Yangi modulni productionga chiqarishdan avval ushbu satrlar bo‘yicha test dalili yangilanadi.
