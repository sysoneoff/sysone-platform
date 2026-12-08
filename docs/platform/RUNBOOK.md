# SysOne Project One | Staging qo‘llanmasi

## Windows’da birinchi ishga tushirish

Windows x64 arxividagi **SysOne-Staging-Setup-x64.exe** faylini oching. Qurilmada Microsoft Edge WebView2 Runtime va .NET Framework 4.8 kerak. Installer foydalanuvchi papkasiga o‘rnatiladi. Setup nusxasi Authenticode bilan imzolanmagan. Yig‘ma versiya lokal staging backend va Node.js 24.22.3 x64 bilan keladi.

1. Start menyusidan **SysOne Staging → Project One** ni oching. **Mahalliy sinov** yozuvi lokal serverga ulanganingizni bildiradi. Birinchi akkauntdagi SB balansi nol. Do‘kon faqat Owner nashrlaridan to‘ladi.
2. **Hisobga kirish** ni bosing va email bilan profil nomini kiriting. Mahalliy staging xatni `%LOCALAPPDATA%\SysOne\ProjectOne\Staging\Mailbox` ichidagi JSON fayliga yozadi. Eng yangi xatning `code` qiymatini kiriting. Kod 10 daqiqa amal qiladi va bir marta ishlatiladi. Tarmoqdagi akkauntlar uchun pochta provayderi alohida sozlanadi.
3. **Sozlamalar** orqali parol, til, ovoz, kontrast, bulut roziligi va profil qidiruvini boshqaring. **Ctrl+K** boshqaruv markazini ochadi. Birinchi ekranda **Mehmon sifatida kirish** ochiq katalogni ko‘rsatadi.
4. Profil menyusidan akkaunt ID sini oling. Lokal kompyuter operatori Owner yoki Admin uchun MFA’ni quyidagi tartibda ulaydi. Bir martalik autentifikator URI faylini boshqa odamga bermang.
5. Web va Launcher bitta backend manziliga ulanganida bir xil akkaunt, balans va litsenziyalarni o‘qiydi. Lokal Windows staging alohida bazadan foydalanadi. `SysOne.exe --online` rasmiy `https://sysone.top/project-one/platform/index.html` nashrini kutadi. Ushbu ish doirasida domen yoki production bazasiga nashr qilinmadi.

```powershell
$Install = "$env:LOCALAPPDATA\Programs\SysOne\ProjectOne-Staging"
$Stage = "$env:LOCALAPPDATA\SysOne\ProjectOne\Staging"
Set-Location $Install
.\runtime\node.exe tools/platform/provision.mjs $Stage VERIFIED_ACCOUNT_ID "$Stage\my-otp.uri" --owner
```

Autentifikatorga URI ni import qiling. Keyingi kirishda **Ctrl+K → Owner Center** orqali 6 raqamli kodni kiriting. Adminlarda avval alohida akkaunt tasdiqlanadi. Operator ularga `provision.mjs` ni `--owner` parametrini qo‘shmasdan bajaradi. Owner shu akkauntga kerakli vakolatni beradi. Bu buyruq faqat xizmat operatorining kompyuterida bajariladi. `my-otp.uri` doimiy autentifikator siri saqlaydigan fayl, himoyalangan joyda saqlanadi.

## Haqiqiy mahsulot nashri

1. Owner Center’da **Katalog va paketlar → Qoralama yaratish** orqali ID, nom, tavsif va SB narxini saqlang.
2. Mahalliy staging uchun operator imzo juftligini alohida tayyorlaydi. Production imzo kalitlari ushbu paketga kiritilmagan. Buyruqdagi `D:\Keys` oldindan mavjud, operator kira oladigan himoyalangan papka bo‘lishi kerak.

```powershell
.\runtime\node.exe tools/platform/init-issuer.mjs $Stage "D:\Keys\sysone-staging-private.pem"
```

3. Lokal serverni qayta oching. Yopiq signing mashinasida haqiqiy mahsulot katalogidan bir paket yarating. `web/1` HTML/JS ilova, `native.canvas/1` tizimning native GDI+ canvas adapteridir. Brauzerdagi Web Runtime hozir bitta self-contained HTML faylini, 8 MiB gacha, qabul qiladi. Windows WebView2 ko‘p faylli Web paketni ochadi. Native adapter WPF, Godot yoki Unity uchun universal yuklovchi vazifasini bajarmaydi.

```powershell
.\runtime\node.exe tools/platform/sign-package.mjs mahsulot-id 1.0 web/1 index.html "D:\Product\Web" "D:\Product\Signed" "D:\Keys\sysone-staging-private.pem"
```

4. Qoralama ID paketdagi `product` bilan mos bo‘lishi kerak. **Imzolangan paket papkasini qo‘shish** orqali `Signed` ni tanlang. Server bo‘laklarni tekshiradi. Keyin tahrirda **Nashr qilish** ni tanlang. Admin uchun `catalog.write` va yangi MFA tasdig‘i talab qilinadi.
5. Foydalanuvchi Do‘konda xaridni tasdiqlaydi. Paket diskini Windows **Sozlamalar** bo‘limida tanlash mumkin. Kutubxonada **O‘rnatish / yangilash → Ishga tushirish** ni bosing. **Ctrl+K** mahsulot overlay’ini ochadi. Native canvas ichida sichqoncha chizadi va Ctrl+Z qaytaradi. **Saqlash**, **Bulutga nusxa**, mahsulot yuzasi skrinshoti va ovozsiz MJPEG AVI yozuvi host ichida amalga oshiriladi. Bulutga yuborish uchun akkaunt roziligi va tasdiqlangan kvota kerak.
6. Lokal fayllar `%LOCALAPPDATA%\SysOne\ProjectOne\StagingAccounts` ichida yoki tanlangan diskdagi `SysOneLibrary` ichida saqlanadi. Mahsulotni o‘chirish saqlanma va xarid yozuvlarini saqlaydi. Birlamchi formatlarda bo‘lgan paketlar, bulut hajmlari va shaxsiy saqlanmalar hajm cheklovlariga ega. Windows qurilmasidagi to‘liq oqimning qabul holati alohida hisobotda berilgan.

## Web va lokal backend

Node.js 24.22.3. Kod arxivini chiqarib uning `sysone-platform` papkasida ishlang. `npm ci` web build va testlar uchun kerak. SQLite staging serveri Node’ning standart modullaridan foydalanadi va `npm ci` siz ham ishlaydi.

```bash
export SYSONE_LOCAL_DATA="$PWD/../sysone-staging-data"
export SYSONE_LOCAL_MAIL_DIR="$SYSONE_LOCAL_DATA/Mailbox"
node tools/platform/local.mjs
```

Terminaldagi `http://127.0.0.1:47831/project-one/platform/index.html` manzilini oching. Bir xil ma’lumot papkasidan bir vaqtda bitta staging xizmatini foydalaning. Papkada SQLite WAL, shaxsiy object store va shifrlash kalitlari bor. Zaxira va operator fayllari public papkaga ko‘chirilmaydi.

## CI va Windows build

```bash
npm ci
npm run platform:test
node tests/platform/d1.mjs
npm run typecheck
npx --no-install opennextjs-cloudflare build
node tools/platform/staging-config.mjs --local
node tests/platform/worker-http.mjs
dotnet run --project tests/runtime/PackageTests.csproj -c Release
CHROMIUM_EXECUTABLE=/path/to/chrome node tests/platform/browser.mjs
CHROMIUM_EXECUTABLE=/path/to/chrome node tests/platform/web-runtime.mjs
CHROMIUM_EXECUTABLE=/path/to/chrome node tests/platform/voice.mjs
```

Windows x64’da Node.js 24.22.3, .NET SDK 10, WebView2 Runtime va NSIS bilan `desktop\ProjectOne\build.ps1` ni ishga tushiring. Alohida `tests/windows/WindowsConformance.csproj` sinov binari faqat QA yig‘masida loopback fixture’ga ulanadi. GitHub Actions fayli `.github/workflows/project-one-windows.yml` manual dispatch uchun mo‘ljallangan. Windows sinovini mahalliy bajarish:

```powershell
dotnet build tests/windows/WindowsConformance.csproj -c Release -o desktop/conformance
node tests/windows/fixture.mjs "$PWD/desktop/conformance/SysOne.WindowsConformance.exe" "$PWD/desktop/dist/evidence"
```

Bu sinov vaqtinchalik RSA kaliti, ikki haqiqiy paket va alohida bazani yaratadi. Haqiqiy ikki monitor, Narrator, gamepad, iGPU, ovoz qurilmasi, yuqori DPI va quvvat uzilishi uchun qurilma sinovlari ham talab qilinadi.

## Cloudflare sinov muhiti va migratsiya

Asosiy `wrangler.jsonc` amaldagi xizmatga tegishli. Staging uchun alohida ID va bucketlar tanlanadi. `node tools/platform/staging-config.mjs --local` lokal konfiguratsiya yaratadi. Bloklangan production rolloutdan oldin xavfsiz staging konfiguratsiyasi `SYSONE_STAGING_WORKER`, `SYSONE_STAGING_D1_ID`, `SYSONE_STAGING_KV_ID` bilan yaratiladi. Worker, D1, KV va R2 resurs nomlari bitta staging prefiksiga ega bo‘lishi kerak. Folder mapping, media MIME va Range xizmatlari mavjud Next/OpenNext bindinglarini saqlaydi.

Yangi baza uchun `database/schema.sql`, eski servis talab qilsa `database/stage2b1.sql`, undan keyin `project_one_design.sql` va `project_one_platform.sql`. Mavjud bazada avval eksport va tiklash sinovi, keyin faqat qo‘shimcha jadvallar migratsiyasi bajariladi. Mavjud akkaunt va entitlement qatorlarini original ID orqali tekshiring. Yangi Store’da eski mahsulotga yangi narx va imzolangan nashrni Owner bog‘laydi. Oldingi huquqlar Library’da saqlanadi.

Rollback uchun avval Worker/Launcher’ning oldingi versiyasini qaytaring. Qo‘shilgan jadvallarni qoldiring. Moliyaviy yozuvlarni o‘chirish yoki eski foydalanuvchi backupini rasmiy balansga qo‘shish mumkin emas. Mahsulot listingi va dizayni oldingi qiymatlarni yangi revision sifatida nashr qilish orqali qaytariladi.

## To‘lov va maxfiy parametrlar

Haqiqiy to‘lov faollashtirilmagan. Testda sintetik imzolangan Prepare/Complete to‘plami va mustaqil tasdiq chegarasi qo‘llangan. `SYSONE_CLICK_MODE=sandbox`, `SYSONE_CLICK_SERVICE`, `SYSONE_CLICK_USER`, `SYSONE_CLICK_SECRET` va provayder bergan `SYSONE_CLICK_SANDBOX_API` bo‘lmasa top-up yopiq. Rasmiy sandbox raqami, summa, status, Buyurtma ID, callback retry va fiskal jarayon end-to-end tekshirilishi kerak. Telegram xabari pul yozuvini yaratmaydi. Mijozdan kelgan «paid» mavjud to‘lov dalili sifatida qabul qilinmaydi.

`SYSONE_FACTOR_KEY` va `SYSONE_CLOUD_KEY` alohida 32-bayt kalitlar, hex formatida. `SYSONE_PACKAGE_KEY` — release imzolovchisining ochiq RSA parametrlari. `SYSONE_MAIL_TOKEN` va `SYSONE_MAIL_FROM` tasdiqlangan email servisi uchun. OAuth eski `GOOGLE_CLIENT_ID/SECRET` va `TELEGRAM_CLIENT_ID/SECRET` sozlamalarini ishlatadi. `SYSONE_PARTY_SIZE` o‘rnatilsa chat/party siyosati ishga tushadi. Lokal sinov qiymati 4, internet RTC uchun TURN infratuzilmasi hali tasdiqlanmagan. Yangi tijoriy kurs, narx, kvota va XP qiymatlari avtomatik berilmaydi.

## Zaxira va tiklash

Operator uchun alohida 32 baytli binar kalit yarating va undan faqat backup operatsiyasida foydalaning. Quyidagi buyruqlar yangi manzil talab qiladi. SQLite, litsenziya va ledger nusxalari, shifrlangan save, biriktirilgan imzolangan bo‘laklar va design media bitta backup tarkibida tekshiriladi. Snapshot R2/D1 production disaster recovery o‘rnida sertifikatlanmagan.

```bash
node -e "require('fs').writeFileSync(process.argv[1],require('crypto').randomBytes(32),{flag:'wx',mode:0o600})" /secure/sysone-recovery.key
node tools/platform/recovery.mjs backup /data/sysone /backups/new-backup /secure/sysone-recovery.key
node tools/platform/recovery.mjs restore /backups/new-backup /restore/new-dir /secure/sysone-recovery.key
```

Haqiqiy qayta ishga tushirishdan avval staging nusxada akkauntlar, balanslar, entitlement, media va saqlanmalarning o‘qilishini tekshiring. Shikastlangan arxiv yoki boshqa kalit aniqlansa faol baza joyida qoladi. Huquqiy muddatlar, RPO/RTO, production monitoring va merchant faollashtirish uchun Owner tasdig‘i talab etiladi.

## V17.3 — D1 encrypted export and isolated verification
Use the configured staging database only; export is read-only. Store the SQL temporarily in a mode-0700 directory outside the repository, with umask 077, and remove it after verification. The separate 32-byte recovery key must be backed up securely outside the archive and repository. The D1 archive authenticates the complete SQL using AES-256-GCM; the same SQL is replayed into an in-memory SQLite database before archiving and after decrypting. It validates required tables, SQLite integrity, foreign keys and basic ledger reconciliation; it does not log rows or secrets. Maximum SQL size 128 MiB; requires Node SQLite authorizer support. Run only on trusted Wrangler exports. No overwrite, remote import or Worker deploy. A successful local replay is not proof of a Cloudflare D1 re-import. KV, Worker secrets, signing keys, external product releases and external storage are outside the archive; keep independent secure backups of those components. Restore to a separate D1 database and perform a full application-level acceptance before any traffic switch; never import over an active database. Schedule and RPO/RTO remain operator decisions. Recovered sessions and temporary auth grants must be revoked before a real recovery goes online. No production restore performed.

## D1 catalog view correction
The real schema stores revisions in the so_editions table and exposes the current live catalog via the so_catalog view. Verify both the table and the queryable view, never treat the view as a table or silently skip missing schema. Existing authenticated V1 archives are compatible: rerun verify with the corrected tool and existing local key, without another remote export. Rename an unverified archive only after successful replay; preserve failures for diagnosis. No live database mutation.
