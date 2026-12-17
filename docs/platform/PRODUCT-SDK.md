# SysOne mahsulot SDK | 1-versiya

| Format | Shartnoma | Qurilmadagi holat |
|---|---|---|
| `web/1`, brauzer | Ichki iframe va hostning MessageChannel kanali. Bitta self-contained UTF-8 HTML, 8 MiB gacha. | Chromium’da imzolangan mahsulot bilan xarid, ochish, saqlash, qayta yuklash va yopish sinaldi. |
| `web/1`, Launcher | Alohida WebView2 profilidagi mahalliy fayllar. Tashqi navigatsiya va yuklab olish hostda tekshiriladi. | Windows x64 uchun yig‘ilgan. Qurilmadagi konformans testi ochiq. |
| `native.canvas/1` | WinForms control, GDI+ sath va host ro‘yxatga olgan `INativeProduct`. Kirish fayli JSON. | Binar yig‘ilgan. Haqiqiy Windows sichqoncha, DPI, overlay va qayta ishga tushirish tekshiruvi talab qilinadi. |

## Veb mahsulot

Mahsulot brauzerda `sysone:ready` dan keyin qisqa slot nomi orqali shu hisob va mahsulotga tegishli matnni o‘qiydi yoki saqlaydi. Quyidagi funksiyani mahsulotning o‘zidagi Saqlash tugmasidan chaqirish mumkin.

```js
window.addEventListener('sysone:ready', async () => {
  const slot = 'preferences';
  const saved = await window.SysOne.load(slot);
  if (saved !== null) restorePreferences(JSON.parse(saved));
  saveButton.onclick = async () => {
    await window.SysOne.save(slot, JSON.stringify(currentPreferences()));
  };
  exitButton.onclick = () => window.SysOne.close();
});
```

`restorePreferences`, `currentPreferences` hamda ikkala tugma mahsulotga tegishli. Slot nomi 1–40 lotin harfi, raqam, defis yoki pastki chiziqdan tuziladi. Bitta save qiymati 256 KiB gacha. Yozuv kvotaga sig‘masa Promise rad etiladi. Ctrl+K overlay’ni ochadi, qaytishda host `sysone:resume` hodisasini yuboradi. Imzolangan faylni o‘zgartirish yangi manifest va reliz talab qiladi. Ota sessiyasi, kartalar, hamyon yoki ma’muriy amallar uchun mahsulotga bridge berilmaydi.

## Native adapter

`desktop/ProjectOne/NativeCanvas.cs` ichidagi `INativeProduct` a’zolari `Surface`, `Save()`, `Suspend(bool)`, `Capture()` va `Dispose()`. Host faol mahsulot yuzasini asosiy forma ichiga qo‘shadi. Canvas kirish fayli `{"title":"Daftar","strokes":[]}` kabi strukturaga ega. Har bir chiziq x va y juftliklaridan iborat. Koordinatalar 0–10000, hisobotdagi yuqori chegaralar va imzo tekshiruvi qo‘llanadi. Erkin native kod, kutubxonadan DLL yuklash yoki tashqi EXE ishlatish imkoniyati berilmagan. Godot va Unity uchun alohida tasdiqlangan adapter ishlab chiqilishi kerak.

## Paket shartnomasi

`tools/platform/sign-package.mjs` manifest va 1 MiB gacha bo‘laklar chiqaradi. Standart Base64 kodlangan manifest hamda RSA-SHA256 imzo `owner/package` ga yuboriladi. Har bir bo‘lak nomi va mazmuni bir xil SHA-256 ga ega bo‘lishi kerak. Server imzoni nashrdan avval, Launcher esa diskka faollashtirishdan avval tekshiradi. HTTP yo‘llari va sxemalari `openapi.json` da. Alohida sinov mahsulotlari `tests/platform/web-runtime.mjs` va `tests/windows/fixture.mjs` orqali vaqtinchalik papkada yaratiladi. Ushbu misollar yangi foydalanuvchining katalogiga qo‘shilmaydi.

## Windows EXE SDK v1

The signed `windows.exe/1` runtime now exposes the bounded local SDK protocol described in [sdk/windows/README.md](../../sdk/windows/README.md). Existing Web and Canvas SDK contracts remain separate. The EXE bridge is read-only; Godot, achievements and cloud saves are subsequent modules. Windows runtime testing remains required.

## Godot SDK v1

See [Godot addon and headless tests](../../sdk/godot/README.md). The addon consumes the read-only Windows product bridge with a separate opt-in editor mode. No new cloud services or database migration. Native Windows and individual game integration remain pending.


## Browser cooperative screenshot (optional)
After `sysone:ready`, register `SysOne.onScreenshot(() => new Promise((resolve, reject) => gameCanvas.toBlob(b => b ? resolve(b) : reject(Error('capture failed')), 'image/png')))` where `gameCanvas` belongs to the product. The host requests a single PNG only when the player clicks **Screenshot saqlash** in the product toolbar. The host checks live account, entitlement, request correlation, PNG bounds and local Gallery quota. No unsolicited writes, desktop capture, microphone, server upload or external-frame capture. Call `SysOne.onScreenshot(null)` to unregister. Product code must supply its own rendered image; a returned PNG is not proof of actual viewport provenance. Installed Windows web/1 has a separate SDK contract.
