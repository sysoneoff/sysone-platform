# AURA Windows parity / Showroom
Observed live 1363×936 guest web on 2026-12-29:
- Authentication: left 420px form, large crystal behind; login/register toggle, provider buttons, privacy links. Guest entry works. A literal "null" text was visible in web auth and is a separate defect.
- Home: fixed 64px header; 46px footer; selected destination heading/action ABOVE 3 system cards (approx. 189×164 at 1363px). Only owned usable products appear, not public catalog. Left edge cue opens transparent fading dock; the open dock overlays content, not permanently resizes it.
- Store: category controls and featured art/real product data; catalog filters; portrait cards; product page contains separate minimum and recommended specs. New reference calls for poster art with hover depth and blurred dynamic background; no fictional products or borrowed media.
- F8: bottom icon rail, contextual summaries, full viewport blur, available on product route. 
- Settings: search and vertical categories, content on right; web has 18 sections. Native has only functional native sections; do not present unsupported toggles as real.
- Profile: guest opens sign-in. Authenticated profile could not be visually inspected in this guest session. Current native profile dialog remains a known difference.
- User's 1.1.238 screenshot revealed tiny cards, obscured first card and wrong top-bar/hero order. Native rebuild uses fixed chrome, larger responsive card slots, hero above rail, fade dock, guest rail restricted, vertical settings navigation, poster-style Store and banner preview, icon-based F8.
- Windows remains native WinUI; device-specific install/update/account security stays intact. Hosted CI and source contracts are not a pixel-level physical-device test. Require fresh Windows screenshots and acceptance, do not reuse 1.1.238 approval.
- Remaining: native/web signed-in profile and settings feature parity, authentic per-product foreground cutouts (publisher media must provide an independent transparent layer), native full-scene blur effect on Store preview, device accessibility/low-end GPU and visual tests. No unsigned public release or stable activation.
