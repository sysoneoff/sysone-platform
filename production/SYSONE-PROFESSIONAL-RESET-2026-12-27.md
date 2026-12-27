# SYSONE Platform — professional qayta loyihalash: audit va master reja
**Sana:** 27.12.2026. **Yo‘nalish:** PS5/konsol uslubi endi maqsad emas. SysOne mustaqil, professional, Web + Windows + Android mahsulot tarqatish platformasi bo‘ladi. MILLION PIECES amaliy sinovi alohida, keyin davom etadi.

## 1. Audit: tekshirilgan holat
| Soha | Amaldagi dalil | Kamchilik va ta’sir | Ustuvorlik |
|---|---|---|---|
| Asosiy domen | `/` barcha tashrif buyuruvchilarni `/project-one/platform/` ga redirect qiladi; `app/page.tsx` | Mustaqil ommaviy platforma yo‘q. Dastur ichidagi console uy sahifasi sayt o‘rnini egallagan. | P0 |
| Navigatsiya | products, games, marketplace, support, login, docs, status va boshqa Next sahifalar oddiy redirect. | Katalog, yordam, brend va account mustaqil sahifa emas. URL navigatsiya va SEO cheklangan. | P0 |
| Windows UI | Owner yuborgan 1280×675 skrinshot: ulkan fon, fokusli carousel, pastda ikonlar, „Staging account“ dialogi. Native App.cs/LibraryPanel.cs tasdiqlaydi. | Ish stoli uchun oddiy sodda nav yo‘q; sahifa brend va aktiv vazifa o‘rniga dekoratsiyaga tayangan. Skrinshotdan barcha ekranni baholab bo‘lmaydi. | P0/P1 |
| Login | Production `/api/v1/me` HTTP200, `mail:false`, `password:false`, `oauth:[epic,google]`, `localStaging:false`. | WinUI eski staging-only dialogi chiqarardi; production bo‘lsa ham staging deyilgan. Alohida hotfix eeb6b165… push qilingan, Windows CI hali alohida tasdiqlanishi kerak. | P0 |
| Katalog | Production `/api/v1/catalog`: MILLION PIECES Technical Preview revision 9, bepul Windows EXE. | A13 nashr qilinmagan. Mahsulot versiyasi va platforma savdo holatini odam aniq ajrata olmaydi. Soxta mahsulot qo‘shilmasin. | P0 |
| Server | `/api/health`: D1 connected, KV true; assets/downloads false. | R2 talabli imkoniyatlar to‘liq emas/tekshirilmagan; qaysi account production ekanini tasdiqlash kerak. | P0 |
| Windows relizi | 1.1.207 CI (52136242619) hammasi PASS, installer SHA-256 va original trust tasdiqlangan; real login qabul qilinmagan. | Windows actual smoke, sign-in va product launch zarur. Authenticode yo‘q. | P0 |
| Ommaviy yuklama | Production stable.json 1.0.4; 21-dekabrda eskirgan. | Tugma bloklangan; imzolangan manual Early Access kanali 53791ce1… CI PASS, production deploy qilinmagan. | P0 |
| Kengaytirilgan modullar | REQUIREMENTS_MATRIX va ACCEPTANCE: 25 modulning ko‘pi test/candidate; OAuth, product keys, signed distribution, admin, library, saves, settings, SDK, security mavjud kodda. | Barcha modullar live/qabul qilingan deb ko‘rsatish mumkin emas. Katta relizga shoshish emas, real ishlaydigan qismlarni bosqichma-bosqich chiqarish. | P1–P2 |
| Platformalar | Android CI PASS, release approval/deployment va qurilma sinovi alohida. | Bir xil account/katalog/entitlement, ammo platforma capabilities farq qiladi. | P1 |

**Dalil chegaralari:** User skrinshoti va real ommaviy API/remote CI/kod auditi. Login, to‘lov, private library, Windows apparat va ekran o‘quvchi bilan yangi amaliy sinov bu auditda bajarilmagan. Oldingi CI fizik foydalanishga teng emas. Hammasi tuzatildi yoki tayyor deyish noto‘g‘ri.

## 2. Yangi mahsulot konsepsiyasi
SysOne — mahsulotlarni topish, olish, o‘rnatish, ishlatish, yangilash va nashr qilish uchun yagona hisobga asoslangan platforma. Public Web odatiy professional sayt; Windows ilova native boshqaruv va o‘rnatish; Android mobil uchun mos funksiyalar. Bir xil design tokenlar, brend, xizmatlar, ma’lumotlar va terminologiya; platformaga mos UI.

**Design qoidalari:** PS5 fokusli carousel, katta wallpaper, pastdagi controller dock va majburiy intro yo‘q. Desktop chap sidebar + top search/account; Web public top navbar; mobil compact navigation. Real katalogda responsive grid/list, details, filtrlar. Neutral graphite/dark va light, bitta SysOne accent, 8–12px radius, 8px spacing grid, o‘qiladigan tipografiya (14–16px body), kam, maqsadli 120–180ms motion, reduced motion va focus. Loading/empty/error/offline/permission denial holatlari har ekran uchun. Fake UI/placeholder actions yo‘q. Logo saqlanadi. Uzbek default, RU/EN tarjima to‘liq, til switcher keyin audit.

## 3. Yangi axborot arxitekturasi
**Public Internet** `/`: brand + real featured products, catalogue, supported platforms, download, help, status, privacy/terms. Katalog (Games, Apps, Themes faqat real item bo‘lsa), qidiruv, filter/sort; `/products/:id` haqiqiy mahsulot details, media, versiya, platforma, requirements, litsenziya, supported action. Download Center: Windows/Android signed release, checksum, channel, OS requirements, changelog. Katalogni ko‘rish uchun majburiy signin yo‘q.

**Account workspace** Overview, Store, Library, Downloads, Activity/Notifications, Account & Security, Settings, Support. Sign-in: Google/Epic faqat server advertised bo‘lsa; email OTP/password sozlangan bo‘lsagina; staging alohida. Library: owned vs installed vs update, real capacity/progress, pause/resume/verify/repair/uninstall, chosen storage, no unsupported action. Cloud saves va achievements faqat tayyor va ruxsat berilgan productlarda. Mahsulot alohida native oyna; account va product state shared, Web Windows EXE ishga tushgandek ko‘rsatmaydi.

**Owner/Admin:** monitoring dashboard, products/catalog, media, release/versions, distribution and licenses/product keys, users/roles, security/audit, finance, support, backup/restore (permission-filtered). Product draft → package → integrity → device QA → approve → publish → verify → rollback. Admin scoped access; Owner secrets/offline keys local. Product Publisher / developer SDK mustaqil tool bo‘lib qoladi.

**Android:** mobile catalogue, account, library, verified APK, constrained device installs and clear browser/native limitations. No forced PC feature parity.

## 4. Bosqichli amalga oshirish (yangi roadmap)
| Phase | Natija | Qabul shartlari |
|---|---|---|
| P0.1 Stabilizatsiya | Inventory of live deployment, catalog, providers, domain, R2/KV/D1; freeze stable and backup, exact SHA map | Correct account, no secrets leaked; isolated staging and rollback ready |
| P0.2 Identity/release | Stable login provider handoff, account labels, download feed renewal/Early Access separated, package provenance | Windows actual Google/Epic login + account parity; signed exact binary; no old saves damaged |
| P1.1 Design system/public web | Professional responsive landing + actual public catalog/search/filter/download, route design | 360/768/1366/1920 screenshots, keyboard/focus, loading/error/empty, no fake cards; preview then approval |
| P1.2 Product detail/Store | real details, versions, assets/license, free ownership and key transaction | permission and no duplicate grants; actual media and available platform; paid checkout disabled until contract |
| P1.3 Native workspace | replace carousel, shared sidebar, Store/Library/Downloads/Profile/Settings, accessible responsive layout | Windows UI smoke at exact SHA, owner approved visual, real account and same library as web |
| P1.4 Account/Owner | navigation, security/device, support/owner product publishing, grants audit | auth/IDOR, MFA/scopes, revoked admin denied, no private draft leak |
| P1.5 Runtime/release | signed install, open, save, updates, verify/repair, rollback; signed game publish independently | real game launch and save across restart, tamper denied, interruption recovery, public asset hashes |
| P2.1 Android | validated mobile UX and APK lifecycle, library parity | actual Android devices API 28+, account differentiation, signed APK; no debug production |
| P2.2 Expanded services | cloud save sync, achievements, family, subscriptions, social, capture and analytics | individual acceptance per feature; disabled until backed by real service, consent, storage and security |
| P2.3 Commerce | UZS prices, merchant-validated payment, fees/refunds/accounting | real merchant contract, sandbox, idempotent callbacks, reconciliation, legal/tax and receipt process |
| P3 Launch | performance, accessibility, recovery, operational monitoring, staged customer release | physical PC + mobile acceptance, signed manifests, actual production verification, rollback drills |

## 5. Engineering gates
- Preserve existing backend/data, account IDs, ownership/licenses, save folders and release trust. Do not alter main or production before isolated test and approval. No new paid services by default.
- Separate source/candidate/production and publish one immutable artifact. Each task records SHA, test outputs, screenshots, signed digest, deployment and rollback. No fake named features. Tests include functional, negative, performance and mobile. Manual device result separate.
- CI always includes platform regression, typecheck, build, Windows native and Godot fixtures where applicable; add browser smoke, accessibility keyboard and Windows actual login path. Stable release cannot use staging credentials/fixtures. Pin keys unchanged.
- Initial performance on actual i7-9700/UHD630 target: ≤3s cold start goal, stable responsive 60fps when suitable, low idle CPU/RAM, no heavy background graphics. Measure not promise.
- Release priority: real public storefront + auth + library + install/update + support; advanced media, social, click and ecosystem enhancements after core.

**Next step:** Review/approve this roadmap and a professional landing preview. Build workspace screens incrementally, deploy only validated release. Existing console remains accessible as legacy until replaced; existing end-user data untouched.
