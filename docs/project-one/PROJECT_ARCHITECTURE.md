# Arxitektura

| Qism | Mas’uliyati |
|---|---|
| `public/project-one/model.mjs` | Dizayn sxemasi, ruxsat etilgan qiymatlar, media havolalari va standart katalog |
| `main.mjs`, `studio.mjs` | Bir umumiy shell, Owner muharriri, klaviatura va gamepad bilan navigatsiya |
| `persistence.mjs` | Qoralama, lokal versiyalar, server bilan ishlash, JSON import va eksport |
| `tools/project-one/service.mjs` | Owner tekshiruvi, media qabul qilish, versiyalash, nashr va rollback |
| `local.mjs` | Loopback HTTP, SQLite, diskdagi media, bir martalik kirish, Windows uchun oflayn nashr |
| `app/api/project-one/[...path]/route.ts` | Mavjud SysOne ID orqali Owner tanish, D1 va R2 adapterlari |
| `desktop/ProjectOne` | Bitta WinForms oynasi, WebView2, native ikon va fullscreen boshqaruvi |

**Versiyalash.** Muharrir o‘qigan versiya raqami bilan yozadi. Ikki muharrir bir versiyadan yozganda faqat bittasi yangi nashr yaratadi. Tiklash tanlangan eski holatni yangi versiya sifatida yozadi. Mahalliy server SQLite yozuvlari bilan birga Windows uchun mustaqil HTML tayyorlaydi. Server ishga tushganda nusxani SQLite’dagi oxirgi versiyadan qayta tuzadi.

**Mavjud loyihaga moslash.** Audit bazasi `sysoneoff/sysone-platform`, commit `d5f9158b296ea78384e5a59bbdc2946f3946742c`. Next.js App Router, OpenNext, SysOne ID sessiyalari, Google/Telegram OAuth, Account, aktivatsiya/litsenziya va private download server kodlari mavjud. Wrangler konfiguratsiyasida D1, alohida media va yuklash R2 bucketlari, KV hamda aktivatsiya rate limiterlari bor. Yangi dizayn adapteri mavjud foydalanuvchi sessiyasi, D1 va media R2 bindinglaridan foydalanadi. Katalog muqovalari va asosiy kompozitsiya V3 bilan solishtirildi. Eski WPF prototipidagi ko‘rinish va lokal katalog oqimi ham ko‘rib chiqildi.

**Windows tanlovi.** Mavjud WPF tajribasini hisobga olib, ushbu bosqichda .NET Framework 4.8 WinForms va WebView2 tanlandi. Bu yechim bir xil HTML shellni Windows va brauzerda ishlatadi. Native o‘yin render-surface integratsiyasi alohida PoC talab qiladi. Starterda Electron ishlatilmaydi.
