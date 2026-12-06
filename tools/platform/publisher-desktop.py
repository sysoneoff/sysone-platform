"""Local trusted-operator UI for free, signed Windows distributions."""
from pathlib import Path
import os
import re
import shutil
import subprocess
import threading
import queue
import json
import tempfile
import time
import webbrowser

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

def config_path():
    if os.name == "nt":
        base = Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local")
    else:
        base = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config")
    return base / "SysOne" / "publisher.json"

def load_settings(path=None):
    try:
        data = json.loads((path or config_path()).read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            return {}
        return {k: v for k, v in data.items() if k in {"key", "repos"} and isinstance(v, str) and len(v) <= 4096}
    except (OSError, ValueError):
        return {}

def save_settings(values, path=None):
    target = path or config_path()
    target.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    # Store paths/repository names only, never key contents or auth tokens.
    data = {k: values[k] for k in ("key", "repos") if isinstance(values.get(k), str)}
    fd, tmp = tempfile.mkstemp(prefix=".publisher-", dir=target.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as file:
            json.dump(data, file, ensure_ascii=False)
        os.replace(tmp, target)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)

def configured_key(saved="", environ=None):
    env = os.environ if environ is None else environ
    # Only an explicitly configured path; never scan arbitrary private keys.
    for value in (saved, env.get("SYSONE_PUBLISHER_KEY_FILE", "")):
        if value:
            p = Path(value).expanduser()
            if p.is_file() and not p.is_symlink():
                return str(p.resolve())
    return ""

def upload_progress(line):
    if not line.startswith("SYSONE_UPLOAD "):
        return None
    try:
        d = json.loads(line[len("SYSONE_UPLOAD "):])
        done, total, elapsed = (d[k] for k in ("completedBytes", "totalBytes", "elapsedMs"))
        if not all(type(v) is int for v in (done, total, elapsed)) or not 0 <= done <= total or total <= 0 or elapsed <= 0:
            return None
        return done / total * 100, done, total, done * 1000 / elapsed
    except (ValueError, KeyError, TypeError):
        return None

def suggest_repository(source, policy):
    src = Path(source).expanduser().resolve(strict=True)
    p = Path(policy).expanduser().resolve(strict=True)
    if not src.is_dir() or not p.is_file() or p.stat().st_size > 131072:
        raise ValueError("Eksport papkasi yoki policy JSON yaroqsiz.")
    result = subprocess.run(command("plan", [str(src), str(p)]), cwd=ROOT,
                            stdin=subprocess.DEVNULL, capture_output=True, text=True,
                            encoding="utf-8", errors="replace", timeout=120,
                            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if result.returncode:
        raise ValueError("Policy yoki eksport tekshiruvi bajarilmadi: " + result.stderr[-500:])
    data = json.loads(result.stdout)
    if not data.get("repository"):
        raise ValueError("Mos server topilmadi. Distribution Server Manager’da yangi sig‘im belgilang.")
    if not REPO.fullmatch(data["repository"]):
        raise ValueError("Repository nomi yaroqsiz.")
    return data

def suggested_entry(source):
    try:
        files = sorted(p for p in Path(source).iterdir() if p.is_file() and not p.is_symlink() and p.suffix == ".exe")
        return str(files[0]) if len(files) == 1 else ""
    except OSError:
        return ""

def main():
    import tkinter as tk
    from tkinter import ttk, filedialog, messagebox
    root = tk.Tk()
    root.title("SYSONE · Distribution Publisher V4")
    root.geometry("1020x790")
    root.minsize(800, 660)
    root.configure(bg="#0c1019")
    root.option_add("*Font", "TkDefaultFont 10")
    style = ttk.Style(root)
    style.theme_use("clam")
    bg, panel, fg, muted, accent = "#0c1019", "#161e2d", "#eef2f9", "#a1aec1", "#346cdd"
    style.configure(".", background=bg, foreground=fg, bordercolor="#27344a", darkcolor=panel, lightcolor=panel)
    style.configure("TFrame", background=bg)
    style.configure("TLabel", background=bg, foreground=fg)
    style.configure("Muted.TLabel", foreground=muted)
    style.configure("TEntry", fieldbackground=panel, foreground=fg, insertcolor=fg, padding=7)
    style.map("TEntry", fieldbackground=[("disabled", "#101622")], foreground=[("disabled", muted)])
    style.configure("TButton", background=panel, foreground=fg, padding=(12, 8), relief="flat")
    style.map("TButton", background=[("active", "#25344d")], foreground=[("disabled", "#657085")])
    style.configure("Primary.TButton", background=accent, foreground="#ffffff", padding=(16, 9))
    style.map("Primary.TButton", background=[("active", "#447cee"), ("disabled", panel)], foreground=[("disabled", muted)])
    style.configure("Horizontal.TProgressbar", background=accent, troughcolor=panel, bordercolor=bg)
    frame = ttk.Frame(root, padding=24)
    frame.pack(fill="both", expand=True)
    frame.columnconfigure(1, weight=1)
    ttk.Label(frame, text="SYSONE · Product Publisher", font=("Segoe UI", 20, "bold")).grid(row=0, column=0, columnspan=3, sticky="w", pady=(0, 8))
    ttk.Label(frame, text="ABYSS / DISTRIBUTION  ·  Bepul Windows mahsuloti", style="Muted.TLabel", wraplength=700).grid(row=1, column=0, columnspan=3, sticky="w")
    fields = {
        "product": "Mahsulot ID", "version": "Versiya", "source": "Eksport papkasi",
        "entry": "Asosiy EXE", "output": "Yangi chiqish papkasi",
        "key": "Mahalliy RSA kaliti", "repos": "GitHub OWNER/REPO (vergul bilan)"
    }
    saved = load_settings()
    variables = {name: tk.StringVar(value=saved.get(name, "1.0.0" if name == "version" else "")) for name in fields}
    variables["key"].set(configured_key(saved.get("key", "")))
    def suggest_output(*_):
        product, version, source = (variables[k].get().strip() for k in ("product", "version", "source"))
        if source and ID.fullmatch(product) and VERSION.fullmatch(version) and not variables["output"].get():
            variables["output"].set(str(Path(source).expanduser().parent / (product + "-" + version + "-sysone")))
    for key in ("product", "version"):
        variables[key].trace_add("write", suggest_output)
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
            if name == "source":
                variables["entry"].set(suggested_entry(result))
                suggest_output()
    for row, (name, label) in enumerate(fields.items(), start=2):
        ttk.Label(frame, text=label).grid(row=row, column=0, sticky="w", padx=(0, 12), pady=4)
        widget = ttk.Entry(frame, textvariable=variables[name])
        widget.grid(row=row, column=1, sticky="ew", pady=4)
        controls.append(widget)
        if name in {"source", "entry", "output", "key"}:
            button = ttk.Button(frame, text="Tanlash", command=lambda n=name: choose(n))
            button.grid(row=row, column=2, padx=(8, 0))
            controls.append(button)
    policy_actions = ttk.Frame(frame)
    policy_actions.grid(row=9, column=0, columnspan=3, sticky="ew", pady=(6, 0))
    ttk.Label(frame, text="Faqat tarqatishga ruxsat berilgan eksport fayllarini tanlang. GitHub relizlari ochiq. Maxfiy kalitni hech kimga yubormang.", wraplength=850).grid(row=10, column=0, columnspan=3, sticky="w", pady=8)
    actions = ttk.Frame(frame)
    actions.grid(row=11, column=0, columnspan=3, sticky="ew")
    progress = ttk.Progressbar(frame, mode="determinate", value=0)
    progress.grid(row=12, column=0, columnspan=3, sticky="ew", pady=(12, 0))
    log = tk.Text(frame, height=8, wrap="word", state="disabled", bg=panel, fg=fg, insertbackground=fg, relief="flat", padx=12, pady=10)
    log.grid(row=13, column=0, columnspan=3, sticky="nsew", pady=10)
    frame.rowconfigure(13, weight=1)
    events = queue.Queue()
    state = {"busy": False, "prepared": None, "uploaded": False, "auto": False, "started": 0.0, "transfer": None}
    status = tk.StringVar(value="Tayyorlash uchun maydonlarni to‘ldiring.")
    ttk.Label(frame, textvariable=status, wraplength=820).grid(row=14, column=0, columnspan=3, sticky="w")
    elapsed = tk.StringVar(value="")
    ttk.Label(frame, textvariable=elapsed, style="Muted.TLabel").grid(row=15, column=0, columnspan=3, sticky="w")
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
        automatic.configure(state="disabled" if state["busy"] or state["prepared"] else "normal")
        remember.configure(state="disabled" if state["busy"] else "normal")
        choose_policy.configure(state="disabled" if state["busy"] or state["prepared"] else "normal")
    def start(action, args):
        cmd = command(action, args)
        if action == "upload" and not shutil.which("gh"):
            raise ValueError("GitHub CLI (gh) kerak.")
        state["busy"] = True
        state["started"] = time.monotonic()
        state["transfer"] = None
        progress.configure(mode="indeterminate")
        progress.start(15)
        refresh()
        status.set("1/2 · Paketlash va imzolash…" if action == "prepare" else "2/2 · GitHub’ga yuklash va tekshirish…")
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
    def policy_click():
        if not variables["source"].get().strip():
            messagebox.showerror("Xatolik", "Avval eksport papkasini tanlang.")
            return
        policy = filedialog.askopenfilename(title="Distribution Server Manager’dan eksport qilingan policy", filetypes=[("JSON", "*.json")])
        if not policy:
            return
        source = variables["source"].get()
        state["busy"] = True
        state["started"] = time.monotonic()
        state["transfer"] = None
        progress.configure(mode="indeterminate")
        progress.start(15)
        status.set("Eksport hajmi va server siyosati tekshirilmoqda…")
        refresh()
        def work():
            try:
                events.put(("policy", suggest_repository(source, policy), None))
            except Exception as exc:
                events.put(("policy", None, str(exc)))
        threading.Thread(target=work, daemon=True).start()
    def remember_click():
        try:
            save_settings({k: variables[k].get() for k in ("key", "repos")})
            status.set("Faqat kalit manzili va repository nomlari mahalliy saqlandi.")
        except OSError as exc:
            messagebox.showerror("Xatolik", str(exc))
    def automatic_click():
        try:
            args = plan({k:v.get() for k,v in variables.items()})
            if not shutil.which("gh"):
                raise ValueError("GitHub CLI (gh) kerak.")
            if messagebox.askyesno("Paketlash va yuklash", "Tasdiqlangan eksportni imzolash va GitHub’da ochiq relizlar yaratishga rozimisiz?"):
                state["auto"] = True
                start("prepare", args)
        except Exception as exc:
            state["auto"] = False
            messagebox.showerror("Xatolik", str(exc))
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
        try:
            if envelope.stat().st_size > 1500000:
                raise ValueError("Manifest hajmi limitdan oshdi.")
            data = json.loads(envelope.read_text(encoding="utf-8"))
            if set(data) != {"manifest", "signature"} or not all(isinstance(v, str) for v in data.values()):
                raise ValueError("Faqat ochiq imzolangan envelope.json uzatiladi.")
            root.clipboard_clear()
            root.clipboard_append(json.dumps(data, separators=(",", ":")))
            root.update_idletasks()
            status.set("Manifest nusxalandi. Product Publisher → Manifestni import qilish. Ushbu oynani ochiq qoldiring.")
            webbrowser.open("https://sysone.top/project-one/platform/?view=owner&section=publisher")
        except (OSError, ValueError) as exc:
            messagebox.showerror("Xatolik", str(exc))
    def reset_click():
        state.update(prepared=None, uploaded=False, auto=False, transfer=None)
        variables["output"].set("")
        elapsed.set("")
        progress.stop()
        progress.configure(mode="determinate", value=0)
        status.set("Yangi paket uchun maydonlarni tahrirlang.")
        refresh()
    prepare = ttk.Button(actions, text="1. Paketlash va imzolash", command=prepare_click)
    upload = ttk.Button(actions, text="2. GitHub’ga yuklash", command=upload_click)
    copy = ttk.Button(actions, text="3. SysOne’ga uzatish", command=copy_click)
    reset = ttk.Button(actions, text="Yangi paket", command=reset_click)
    automatic = ttk.Button(actions, text="Paketlash + yuklash", command=automatic_click, style="Primary.TButton")
    remember = ttk.Button(frame, text="Sozlamalarni saqlash", command=remember_click)
    remember.grid(row=8, column=2, padx=(8, 0))
    choose_policy = ttk.Button(policy_actions, text="Policy JSON → server tanlash", command=policy_click)
    choose_policy.pack(side="left")
    ttk.Label(policy_actions, text="  Sig‘im operator ma’lumoti; joy band qilinmaydi.", style="Muted.TLabel").pack(side="left")
    for button in (automatic, prepare, upload, copy, reset):
        button.pack(side="left", padx=(0, 6))
    def poll():
        if state["busy"] and state["transfer"] is None:
            elapsed.set("Bosqich vaqti: " + str(int(time.monotonic() - state["started"])) + " s")
        while True:
            try:
                event = events.get_nowait()
            except queue.Empty:
                break
            if event[0] == "policy":
                state["busy"] = False
                progress.stop()
                progress.configure(mode="determinate", value=0)
                _, result, error = event
                if error:
                    status.set(error)
                else:
                    variables["repos"].set(result["repository"])
                    status.set(f'Tavsiya: {result["repository"]} · eksport {result["bytes"]/1024**3:.2f} GiB · qoladigan reja {result["remainingBytes"]/1024**3:.2f} GiB')
                refresh()
                continue
            if event[0] == "log":
                metric = upload_progress(event[1])
                if metric is not None:
                    pct, done, total, speed = metric
                    state["transfer"] = metric
                    progress.stop()
                    progress.configure(mode="determinate", value=pct)
                    elapsed.set(f"Yuklangan: {done/1024**2:.1f}/{total/1024**2:.1f} MiB · {pct:.1f}% · o‘rtacha {speed/1024**2:.2f} MiB/s")
                    if pct >= 100:
                        status.set("Fayllar yuklandi. Relizlar tekshirilmoqda va nashr qilinmoqda…")
                else:
                    append(event[1])
                continue
            _, action, code, args = event
            state["busy"] = False
            progress.stop()
            progress.configure(mode="determinate", value=0)
            if code == 0 and action == "prepare" and (Path(args[4]) / "envelope.json").is_file():
                state["prepared"] = args
                progress.configure(value=50)
                status.set("1/2 · Paket tayyor. GitHub’ga yuklash mumkin.")
                if state["auto"]:
                    state["auto"] = False
                    try:
                        start("upload", [args[4], args[5]])
                    except Exception as exc:
                        status.set("Yuklash boshlanmadi: " + str(exc))
            elif code == 0 and action == "upload":
                state["uploaded"] = True
                progress.configure(value=100)
                status.set("2/2 · Relizlar nashr qilindi. SysOne’ga uzatish tugmasini bosing.")
            else:
                state["auto"] = False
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
