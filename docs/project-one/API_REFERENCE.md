# Dizayn API

Barcha manzillar `/api/project-one` ostida.

| Usul va manzil | Kirish | Natija |
|---|---|---|
| `GET /edition` | Ommaviy | Joriy revision, design, server belgilagan owner, faol profil |
| `POST /edition` | Owner | `{base,design}` qabul qiladi, muvaffaqiyatda 201 va yangi revision |
| `GET /history` | Owner | Oxirgi 40 ta versiya va vaqti |
| `GET /history/{revision}` | Owner | Tanlangan versiyaning to‘liq dizayni |
| `POST /media` | Owner | Tasvir, video yoki audio tanasi uchun `media:<sha256>` qaytaradi |
| `GET/HEAD /media/{sha256}` | Havolasi bor o‘quvchi | O‘zgarmas fayl, MIME turi, bayt diapazonlari |

`409` tahrirlovchi asos olgan versiya eskirganini bildiradi. Studio’da eksport qilib, **Joriy nashrni yuklash** orqali yangi versiyadan davom etish mumkin. `403` Owner ruxsati yoki so‘rov manbasiga tegishli. `400`, `413`, `415` so‘ralgan tuzilma, hajm yoki fayl turi talabga javob bermaganini bildiradi.

Rasm 10 MB, video 40 MB, audio 8 MB gacha. Brauzer SVG rasmini xavfsiz pikselli variantga o‘tkazadi. Dizayn API media baytlarini saqlagandan keyin havola turi va mavjudligini tekshiradi. Standart media `asset:symbol`, `asset:sample`, `asset:arc` kabi ichki nomlar bilan ishlaydi.

`POST /owner-session` faqat mahalliy serverda mavjud. Terminaldagi bir martalik kalitni HttpOnly seansga aylantiradi. Web integratsiyasi allaqachon mavjud SysOne ID cookie orqali ishlaydi.
