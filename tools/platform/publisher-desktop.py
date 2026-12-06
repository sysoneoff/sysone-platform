"""Local trusted-operator UI for free, signed Windows distributions."""
from pathlib import Path
import os
import re
import shutil
import subprocess
import threading
import queue
import json

ROOT = Path(__file__).resolve().parents[2]
CLI = ROOT / "tools" / "platform" / "distribution-publish.mjs"
ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,95}")
VERSION = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,63}")
REPO = re.compile(r"[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9_.-]{1,100}")

def inside(child, parent):
    return child == parent or parent in child.parents

def plan(values):
    product, version = values["product"].strip(), values["version"].strip()
    if not ID.fullmatch(product) or not VERSION.fullmatch(version):
        raise ValueError("Mahsulot ID yoki versiya yaroqsiz.")
    repos = [s.strip() for s in values["repos"].split(",") if s.strip()]
    if not 1 <= len(repos) <= 4 or any(not REPO.fullmatch(s) for s in repos) or len({s.lower() for s in repos}) != len(repos):
        raise ValueError("1–4 ta takrorlanmagan OWNER/REPO kiriting.")
    for field in ("source", "entry", "output", "key"):
        if not values[field].strip():
            raise ValueError("Barcha fayl va papka maydonlarini to‘ldiring.")
    src = Path(values["source"]).expanduser().resolve(strict=True)
    entry = Path(values["entry"]).expanduser().resolve(strict=True)
    key = Path(values["key"]).expanduser().resolve(strict=True)
    output = Path(values["output"]).expanduser().resolve()
    if not src.is_dir() or not entry.is_file() or not key.is_file():
        raise ValueError("Manba, EXE yoki imzolash kaliti topilmadi.")
    if not inside(entry, src) or entry.suffix != ".exe":
        raise ValueError("EXE eksport papkasi ichida bo‘lishi kerak.")
    if inside(key, src) or inside(output, src) or inside(src, output) or inside(key, output):
        raise ValueError("Kalit, eksport va chiqish papkalarini alohida saqlang.")
    if output.exists() or not output.parent.is_dir():
        raise ValueError("Mavjud ota papka ichida yangi chiqish papkasini belgilang.")
    for folder, dirs, files in os.walk(src, followlinks=False):
        for name in dirs + files:
            p = Path(folder) / name
            if p.is_symlink() or getattr(p, "is_junction", lambda: False)():
                raise ValueError("Eksportda symlink yoki junction mavjud.")
            if name.lower() == ".git" or name.lower() == ".env" or name.lower().startswith(".env.") or p.suffix.lower() in {".pem", ".key", ".pfx", ".p12"}:
                raise ValueError("Eksportda maxfiy bo‘lishi mumkin bo‘lgan fayl mavjud: " + name)
    return [product, version, entry.relative_to(src).as_posix(), str(src), str(output), str(key), *repos]

def command(action, args):
    node = shutil.which("node")
    if not node:
        raise ValueError("Node.js 24.22.3 o‘rnatilishi kerak.")
    if not CLI.is_file():
        raise ValueError("SYSONE repository to‘liq yuklanmagan.")
    return [node, str(CLI), action, *args]

def main():
    import tkinter as tk
    from tkinter import ttk, filedialog, messagebox
    root = tk.Tk()
    root.title("SYSONE · Distribution Publisher")
    root.geometry("830x680")
    root.minsize(650, 560)
    frame = ttk.Frame(root, padding=20)
    frame.pack(fill="both", expand=True)
    frame.columnconfigure(1, weight=1)
    ttk.Label(frame, text="SYSONE · Product Publisher", font=("Segoe UI", 20, "bold")).grid(row=0, column=0, columnspan=3, sticky="w", pady=(0, 8))
    ttk.Label(frame, text="Bepul Windows mahsuloti · Ishonchli operator uchun", wraplength=700).grid(row=1, column=0, columnspan=3, sticky="w")
    fields = {
        "product": "Mahsulot ID", "version": "Versiya", "source": "Eksport papkasi",
        "entry": "Asosiy EXE", "output": "Yangi chiqish papkasi",
        "key": "Mahalliy RSA kaliti", "repos": "GitHub OWNER/REPO (vergul bilan)"
    }
    variables = {name: tk.StringVar(value="1.0.0" if name == "version" else "") for name in fields}
    controls = []
    def choose(name):
        if name == "source":
            result = filedialog.askdirectory()
        elif name == "output":
            result = filedialog.asksaveasfilename(title="Yangi chiqish papkasi nomi")
        else:
            result = filedialog.askopenfilename(filetypes=[("EXE", "*.exe")] if name == "entry" else [("RSA PEM", "*.pem"), ("All files", "*")])
        if result:
            variables[name].set(result)
    for row, (name, label) in enumerate(fields.items(), start=2):
        ttk.Label(frame, text=label).grid(row=row, column=0, sticky="w", padx=(0, 12), pady=4)
        widget = ttk.Entry(frame, textvariable=variables[name])
        widget.grid(row=row, column=1, sticky="ew", pady=4)
        controls.append(widget)
        if name in {"source", "entry", "output", "key"}:
            button = ttk.Button(frame, text="Tanlash", command=lambda n=name: choose(n))
            button.grid(row=row, column=2, padx=(8, 0))
            controls.append(button)
    ttk.Label(frame, text="Faqat tarqatishga ruxsat berilgan eksport fayllarini tanlang. GitHub relizlari ochiq. Maxfiy kalitni hech kimga yubormang.", wraplength=720).grid(row=9, column=0, columnspan=3, sticky="w", pady=8)
    actions = ttk.Frame(frame)
    actions.grid(row=10, column=0, columnspan=3, sticky="ew")
    log = tk.Text(frame, height=9, wrap="word", state="disabled")
    log.grid(row=11, column=0, columnspan=3, sticky="nsew", pady=10)
    frame.rowconfigure(11, weight=1)
    events = queue.Queue()
    state = {"busy": False, "prepared": None, "uploaded": False}
    status = tk.StringVar(value="Tayyorlash uchun maydonlarni to‘ldiring.")
    ttk.Label(frame, textvariable=status, wraplength=720).grid(row=12, column=0, columnspan=3, sticky="w")
    def append(line):
        log.configure(state="normal")
        log.insert("end", line + "\n")
        log.see("end")
        log.configure(state="disabled")
    def refresh():
        for control in controls:
            control.configure(state="disabled" if state["busy"] or state["prepared"] else "normal")
        prepare.configure(state="disabled" if state["busy"] or state["prepared"] else "normal")
        upload.configure(state="normal" if state["prepared"] and not state["busy"] and not state["uploaded"] else "disabled")
        copy.configure(state="normal" if state["uploaded"] and not state["busy"] else "disabled")
        reset.configure(state="disabled" if state["busy"] else "normal")
    def start(action, args):
        cmd = command(action, args)
        if action == "upload" and not shutil.which("gh"):
            raise ValueError("GitHub CLI (gh) kerak.")
        state["busy"] = True
        refresh()
        status.set("Paket tayyorlanmoqda…" if action == "prepare" else "GitHub’ga yuklanmoqda…")
        def work():
            try:
                # No shell, no credentials in process arguments except a local key path.
                p = subprocess.Popen(cmd, cwd=ROOT, stdin=subprocess.DEVNULL,
                                     stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                     text=True, encoding="utf-8", errors="replace",
                                     creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
                for line in p.stdout:
                    events.put(("log", line.rstrip()))
                events.put(("done", action, p.wait(), args))
            except Exception as exc:
                events.put(("log", str(exc)))
                events.put(("done", action, -1, args))
        threading.Thread(target=work, daemon=True).start()
    def prepare_click():
        try:
            args = plan({k:v.get() for k,v in variables.items()})
            if messagebox.askyesno("Imzolash", "Faqat tekshirilgan va tarqatishga ruxsat berilgan mahsulotni imzolaysizmi?"):
                start("prepare", args)
        except Exception as exc:
            messagebox.showerror("Xatolik", str(exc))
    def upload_click():
        try:
            args = state["prepared"]
            if messagebox.askyesno("Ochiq reliz", "Paket GitHub’da ochiq nashr qilinadi. Davom etilsinmi?"):
                start("upload", [args[4], args[5]])
        except Exception as exc:
            messagebox.showerror("Xatolik", str(exc))
    def copy_click():
        envelope = Path(state["prepared"][4]) / "envelope.json"
        root.clipboard_clear()
        root.clipboard_append(str(envelope))
        status.set("Manifest manzili nusxalandi. Admin Center → Product Publisher → Tarqatish.")
    def reset_click():
        state.update(prepared=None, uploaded=False)
        status.set("Yangi paket uchun maydonlarni tahrirlang.")
        refresh()
    prepare = ttk.Button(actions, text="1. Paketlash va imzolash", command=prepare_click)
    upload = ttk.Button(actions, text="2. GitHub’ga yuklash", command=upload_click)
    copy = ttk.Button(actions, text="3. Manifest manzilini nusxalash", command=copy_click)
    reset = ttk.Button(actions, text="Yangi paket", command=reset_click)
    for button in (prepare, upload, copy, reset):
        button.pack(side="left", padx=(0, 6))
    def poll():
        while True:
            try:
                event = events.get_nowait()
            except queue.Empty:
                break
            if event[0] == "log":
                append(event[1])
                continue
            _, action, code, args = event
            state["busy"] = False
            if code == 0 and action == "prepare" and (Path(args[4]) / "envelope.json").is_file():
                state["prepared"] = args
                status.set("Paket tayyor. GitHub’ga yuklash mumkin.")
            elif code == 0 and action == "upload":
                state["uploaded"] = True
                status.set("Relizlar nashr qilindi. Faqat envelope.json faylini Admin Center’da biriktiring.")
            else:
                status.set("Jarayon muvaffaqiyatsiz. Jurnalni tekshiring; qisman yaratilgan fayl yoki relizlarni qo‘lda tekshiring.")
            refresh()
        root.after(100, poll)
    def close_window():
        if state["busy"]:
            messagebox.showinfo("Jarayon", "Joriy jarayon tugamaguncha oynani yopmang.")
        else:
            root.destroy()
    root.protocol("WM_DELETE_WINDOW", close_window)
    refresh()
    root.after(100, poll)
    root.mainloop()

if __name__ == "__main__":
    main()
