# SysOne xizmat chegaralari va hodisalari

## Vakolatlar

| Vakolat | Amallar | Talab |
|---|---|---|
| User | Shaxsiy hamyonni ko‘rish, xarid va promo, shaxsiy Library, saqlanma, xabar va ticket | Server tanigan sessiya, o‘z resursi, bolalar siyosati |
| `catalog.write` | Qoralama, imzolangan paket va SB narxini nashr qilish, yutuq ta’rifi | Owner uchun MFA; delegatsiya qilingan admin uchun amaldagi grant va sessiya |
| `finance.manage` | Promokod va limit, kompensatsion refund, bulut kvotasi, a’zolik tarifi va top-up taklifi | Grant va MFA |
| `design.publish` | UI, rang, logo, intro, audio, ikonka va assetlar bilan preview, publish va rollback | Grant va MFA |
| `support.manage` | Murojaatlar, javoblar va lokalizatsiyalangan qo‘llanmalar | Grant va MFA |
| `platform.audit` | Operatsion audit jurnalini o‘qish | Grant va MFA |
| Owner | Yuqoridagi sohalar, grant berish va bekor qilish | Serverdagi OWNER roli va MFA |

Admin roli nomining o‘zi katalog vakolati bermaydi. Vakolatlar ma’lumotlar bazasidan har safar o‘qiladi. Eski `SYSONE_DESIGN_OWNER_ID` identifikatori faqat dizayn vakolatiga tatbiq etiladi. Oldingi admin cookie yangi API yoki eski admin mutation endpointlarida moliyaviy vakolat vazifasini bajarmaydi. Shu sababli yangilashdan oldin mavjud operatorning nomlangan akkaunti va ikkinchi faktorini staging’da tasdiqlash zarur. Offline operator tomonidan faktor tayinlash hozir lokal CLI bilan bajariladi.

## Ma’lumot va maxfiylik

- Sessiya cookie’si HttpOnly. HTTPS orqali Secure o‘rnatiladi. Bazada tokenning SHA-256 qiymati saqlanadi. Email challenge muddati 10 daqiqa. Parol Argon2id mavjud runtime’da ishlaydi. TOTP siri AES-GCM bilan saqlanadi, bir xil vaqt qadami qayta qabul qilinmaydi. MFA sessiyaga 10 daqiqa bog‘lanadi.
- Ochiq profil qidiruvi opt-in. Blok va bola siyosati qidiruv, DM, xarid, launch va guruhda qayta tekshiriladi. RTC uchun foydalanuvchi mikrofonni yoqadi. Xonadan chiqish media treklarini to‘xtatadi. Ushbu versiyada RTC tashqi TURN xizmatiga ulanmaydi.
- Native/Web paketlarda shell cookie’lari mahsulotga uzatilmaydi. Windows lokal mahsulot alohida account/product WebView profilida ishlaydi. Brauzer Web SDK qisqa muddatli bir martalik ticket va opaque-origin iframe’dan foydalanadi. SDK kanalida slotga saqlash, o‘qish, overlay va yopish amallari mavjud.
- Shell service worker statik fayllarni SHA-256 bilan qabul qiladi. Akkaunt, hamyon, xabar, paket va saqlanma API javoblari offline shell keshiga kiritilmaydi. Native mahsulotlarda offline litsenziya berish relizdan oldin yakunlanishi kerak.
- Pul ledgerining debet va kreditlari tranzaksiyada yoziladi. SQL triggerlar manfiy qoldiq, tahrir va o‘chirishni to‘sadi. Order nusxasi, ledger va huquq bitta batch ichida yaratiladi. Refund yangi kompensatsion yozuvga ega. Operatorga DB egasi sifatida cheklanmagan kirish berilsa SQL triggerlar mustaqil tashqi audit dalili bo‘la olmaydi.
- Bulut saqlanmalari account/product doirasida AES-GCM bilan shifrlanadi, SHA-256 bilan qayta tekshiriladi. Ziddiyatli branch saqlanadi. Har bir nusxa kvotaga kiradi. Mikrofon media yozuvchiga qo‘shilmaydi. Windows capture faqat mahsulot sathining piksellarini oladi. Musiqa fayllari ixtiyoriy lokal IndexedDB pleylistda saqlanadi.
- Operator retention, voyaga yetmagan foydalanuvchilarning roziligi, qonuniy o‘chirish, incident response, key escrow va tashqi fiskal talablarni tasdiqlashi kerak. Ushbu hujjat amaldagi servisning ichki ma’lumot oqimini tavsiflaydi. To‘lov provayderi tasdig‘i va huquqiy review ochiq.

## Hodisa shartnomasi

`so_events(id,user_id,kind,ref,created)` uchun `id = SHA256(JSON([user_id,kind,ref]))`. `UNIQUE(user_id,kind,ref)` bir hodisani takroriy callbackda qayta yaratishni to‘sadi. Bildirishnoma shu ID bilan bir DB batch ichida yoziladi. Yutuq triggeri faqat server hosil qilgan va Owner oldindan ta’riflagan hodisalarni hisoblaydi. XP moliyaviy ledgerga tegmaydi.

| Hodisa | Reference | Natija |
|---|---|---|
| `product.acquired` | Order ID | Kutubxona huquqi, bildirishnoma, mos yutuq |
| `order.refunded` | Order ID | Kompensatsion yozuv, shu xaridga bog‘liq huquq bekor qilinadi |
| `wallet.credited` | Top-up ID | Tasdiqlangan provayder tranzaksiyasidan keyin SB |
| `promo.redeemed` | Claim ID | Bonus SB va budjetdan foydalanish |
| `membership.started`, `membership.renewed` | Period ID | A’zolik muddati va kvota |
| `renewal.enabled`, `renewal.cancelled`, `renewal.paused` | Qaror yoki davr identifikatori | Yangilash siyosati haqidagi xabar |
| `friend.invited`, `friend.accepted`, `message.received`, `party.invited` | Akkaunt, xabar yoki taklif ID | Qabul qiluvchining shaxsiy faolligi |
| `family.requested` | Approval ID | Vasiyga xarid yoki ochish so‘rovi |
| `save.committed` | Save revision ID | Yangi saqlanma yoki conflict nusxasi |
| `ticket.opened`, `ticket.updated` | Ticket yoki javob ID | Foydalanuvchining murojaat holati |

Xabarlar va activity versiyasi polling orqali yangilanadi. Tashqi push/queue yetkazish, global presence hamda append-only offsite audit hali qabul qilinmagan.

## BilimUZ va CLICK auditi

BilimUZ manbasida `apps/api/billing.ts` dagi `pickUniqueAmount`, muddati cheklangan pending buyurtma va `/auto-webhook` o‘rganildi. `apps/api/tgbot.ts` Telegram bot webhookini ko‘rsatadi. Billing webhook shared secret bilan kelgan summa va raw text orqali pending yozuvga paid holati berishi mumkin. SysOne buyurtmasi uchun bir martalik summa yoki Telegram matni yetarli dalil sifatida ishlatilmaydi. Render’da alohida ishlaydigan parser manbasi ushbu auditga yetib kelmagan. BilimUZ DB, token va to‘lovlar ushbu loyihaga import qilinmadi. [BilimUZ auditi uchun ishlatilgan commit](https://github.com/qobilbekodilov056-source/bilimuz/tree/3d7d0b91b7729129e9a458d2745453e730742e75)

CLICK Shop Prepare/Complete va Merchant status so‘rovi uchun provayder SDK manbasi tekshirildi. Staging adapter secret, summa, buyurtma, tayyorlov identifikatori, takrorlanish va merchant tasdig‘ini tekshiradi. Aniq sandbox hostname, merchant qaytaradigan status va maydonlar, fiskal callback va to‘lov oynasi haqiqiy merchant hisobida verifikatsiya talab qiladi. [CLICK namunaviy SDK](https://github.com/click-llc/click-integration-php/tree/1ca66fe4431153f477462fd7d3caedc388a9361e)

## V17.1 — Privileged access regression
All known privileged scopes reject child accounts even if legacy grants or a step-up record remain. Unknown scope identifiers fail closed. A grant can still be revoked after the target becomes ineligible; grant mutations require an explicit boolean. `me` hides privileged scopes and elevation for children. MFA checks require a six-digit string and recheck session ownership, expiry and child state atomically. Ambiguous duplicate session cookies on the v1 API are rejected. Existing delegated catalog session policy is intentionally preserved. No changes to existing accounts, grants, sessions or balances are applied by deployment; only future checks change. The legacy Next admin routes use the shared access guard, but the duplicate-cookie change is specific to the v1 request parser. This is targeted hardening, not a completed independent penetration test.
