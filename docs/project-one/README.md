# SysOne Project One · Obsidian

Bu bosqich Windows launcheri, gorizontal katalog va Owner Studio’ni bir xil interfeysga birlashtiradi. Nashr egasi kod yozmasdan tashqi ko‘rinish, navigatsiya, kontent va boshlanish tajribasini boshqaradi.

## Ishga tushirish

1. Windows foydalanuvchisi paketdagi `SysOneSetup.exe` orqali o‘rnatadi. Start menyusidagi **SysOne → Project One** shaxsiy kompyuterdagi so‘nggi nashrni ochadi. Windows 10/11 x64, .NET Framework 4.8 va Microsoft Edge WebView2 Runtime kerak.
2. **SysOne → Owner Studio** tahrirni ochadi. Mahalliy nashriyot uchun Node.js 22.13 yoki yangiroq versiya kerak. Studio terminali ish davomida ochiq turadi. Doimiy nashr **Nashr qilish** bosilganda yaratiladi. Launcher qayta ochilganda shuni o‘qiydi.
3. `SysOne-Obsidian.html` mustaqil dizayn ustaxonasi. Uni zamonaviy brauzerda ochish kifoya. O‘ng yuqoridagi slayderlar belgisi yoki **C → Owner Studio** muharrirni ochadi. **Shu qurilmaga qo‘llash** brauzer profilida saqlaydi. **Nashr → JSON eksport** dizaynni boshqa nusxaga ko‘chiradi.
4. Windows dasturida **C → Oyna rejimi** va **Launcherdan chiqish** tizim amallarini bajaradi. **Esc** introni o‘tkazadi yoki ochiq oynani yopadi.

## Manba bilan ishlash

Mahalliy nashriyot uchun faqat Node.js kerak. Loyihaning yuqori papkasida bajaring.

```sh
node tools/project-one/local.mjs --open
```

Terminal ikkita manzil chiqaradi. Birinchi manzil tomoshabin rejimini ochadi. Ikkinchisi shu seans uchun bir martalik Owner kirishini beradi. Boshqa brauzer profilida birinchi manzilni ochib nashr natijasini solishtirish mumkin.

```sh
node --test tests/project-one/service.test.mjs
node tools/project-one/export.mjs dist/SysOne-Obsidian.html
node tools/project-one/export.mjs dist/index.html --reader
node tools/project-one/brand-kit.mjs dist/brand-kit
```

**Manba arxivi** ichidagi yangi modullar mustaqil lokal rejimda ishlaydi. Next.js va Cloudflare integratsiyasi uchun `sysoneoff/sysone-platform` bazasi va arxivdagi o‘zgarishlar kerak. Aniq commit hamda qo‘llash usuli arxiv ildizidagi `BOSHLASH.md` da berilgan.

## Mahsulotlar

Katalogda MILLION PIECES, MIZON, NIZOM, BilimUZ va SysOne TestLab mavjud. MILLION PIECES tafsilotlari ichidagi **Mozaika eskizini sinash** to‘qqiz bo‘lakli mahalliy mashqni ishga tushiradi. Bosh ekran rejalashtirilgan platformani alohida belgilaydi. Narx, o‘yin vaqti, yutuqlar va o‘rnatish hajmi uchun taxminiy raqamlar kiritilmagan.
