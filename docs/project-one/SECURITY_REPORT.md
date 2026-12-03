# Tekshirilgan chegaralar

- Oddiy tashrifchi dizaynni o‘qiydi. Nashr, tarix va upload serverdagi Owner tekshiruvidan o‘tadi. Mavjud foydalanuvchi sessiyasi orqali ruxsat lokal Next/D1 integratsiyasida sinaldi.
- SQLite Studio bir martalik lokal havolani HttpOnly, SameSite=Strict cookie’ga aylantiradi. Takroriy kirish va boshqa origin orqali yozish sinovda rad etildi. Mahalliy Studio’ni boshlash huquqi Windows foydalanuvchi hisobiga bog‘liq.
- Sahifa konstruktori matn, rasm va oldindan ma’lum bo‘limlarga o‘tishni saqlaydi. Brauzer matnni escape qiladi. Tashqi skript bajarish maydoni mavjud emas.
- Media hajmi va turiga cheklov qo‘yildi. MIME va fayl imzosi solishtiriladi, SHA-256 identifikatori hosil qilinadi. O‘qishda `nosniff` va HTTP Range qo‘llanadi. Ko‘rsatilgan usullar faylning semantik tarkibini to‘liq xavfsizlik ekspertizasidan o‘tkazmaydi.
- Windows shell host obyektlarini o‘chiradi, tashqi oynalarni yopadi va native xabarlarning kelgan manzilini tekshiradi. Native bridge faqat ishchi ikon, oyna rejimi va chiqish amalini oladi.
- Diskdagi lokal dizayn va shaxsiy HTML eksport OS foydalanuvchisiga tegishli. Global platformaga nashr haqiqiy server roli orqali amalga oshadi.

Mustaqil pentest, production IAM auditi, Windows kod imzosi va native o‘yin litsenziya protokoli keyingi bosqichga kiradi.
