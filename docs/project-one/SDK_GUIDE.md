# Integratsiya chegarasi

Mavjud vertikal kesimda browser shell bilan Windows host o‘rtasida kichik xabar shartnomasi bor.

| Xabar | Ma’lumot | Natija |
|---|---|---|
| `brand-icon` | 64×64 PNG data URL | Ishchi oynaning ikoni yangilanadi |
| `window-mode` | Qo‘shimcha ma’lumot talab etilmaydi | To‘liq ekran va oyna orasida o‘tish |
| `close-window` | Qo‘shimcha ma’lumot talab etilmaydi | Joriy launcher yopiladi |

Desktop host origin va xabar hajmini tekshiradi. Mozaika eskizi shell modulidagi mustaqil o‘yin holatidan foydalanadi. Bu API’lar kelajakdagi mahsulot litsenziyasi, o‘yin sessiyasi yoki Godot SDK’si vazifasini bajarmaydi.

Keyingi SDK PoC bitta haqiqiy native mahsulot bilan bitta oyna, fokusni qaytarish, pause/resume va runtime handshake’ni sinashi kerak.

## Windows product SDK v1

See [Windows SDK](../../sdk/windows/README.md) for the implemented per-launch loopback protocol and Python reference. The runtime already verifies authorization and package signatures; the new protocol exposes only read-only product context. Godot adapter and cloud services are not implemented by this phase.
