# Saqlash va migratsiya

| Jadval | Ustunlar |
|---|---|
| `project_one_design` | `revision` birlamchi kalit, `design` tekshirilgan JSON, `author`, `created_at` UTC |
| `project_one_media` | `digest` SHA-256 birlamchi kalit, `mime`, `bytes` |

Boshlang‘ich ko‘rinish versiya 0 bo‘lib, kod tarkibidagi standartdan olinadi. Birinchi nashr versiya 1 yaratadi. Fayllar lokal Studio’da diskda, Cloudflare adapterida R2’da saqlanadi. Oflayn HTML ustaxonasi o‘z brauzeridagi IndexedDB’da oxirgi 12 ta nashrni saqlaydi.

**Mavjud ma’lumotlar.** `database/migrations/project_one_design.sql` faqat ikki yangi jadval yaratadi. Akkaunt, xarid va litsenziya jadvallari alohida qoladi. Lokal D1’da avval amaldagi schema, keyin yangi migratsiya qo‘llanib, sessiya va nashr oqimi tekshirildi. Real saytdagi ma’lumotlar nusxasi bu tekshiruvga kiritilmagan.

**Stagingga o‘tish.** Alohida staging D1 nusxasi va media bucketi tayyorlanadi. Avval tiklanishi tekshirilgan eksport olinadi. Migratsiyadan oldin va keyin mavjud jadvallarning qator sonlari hamda tashqi kalitlar solishtiriladi. Keyin Owner, oddiy foydalanuvchi va mehmon sessiyalari bilan sinov o‘tkaziladi.
