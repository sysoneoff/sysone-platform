using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace SysOne.ProjectOne
{
    internal sealed partial class Launcher
    {
        static void NoStorageReparse(string path)
        {
            for (var directory = new DirectoryInfo(Path.GetFullPath(path)); directory != null; directory = directory.Parent)
                if (directory.Exists && (directory.Attributes & FileAttributes.ReparsePoint) != 0)
                    throw new IOException("Kutubxona yo‘lida yo‘naltirish mavjud.");
        }

        static string InstallRoot(string folder)
        {
            NoStorageReparse(folder);
            var pointer = Path.Combine(folder, "install-root.txt");
            if (!File.Exists(pointer))
            {
                var local = Path.Combine(folder, "Library");
                NoStorageReparse(local);
                return local;
            }
            if (new FileInfo(pointer).Length > 1024 ||
                (File.GetAttributes(pointer) & FileAttributes.ReparsePoint) != 0)
                throw new IOException("Kutubxona ko‘rsatkichi yaroqsiz.");
            var declared = File.ReadAllText(pointer);
            if (
                !Path.IsPathRooted(declared)
                || declared.StartsWith(@"\\")
                || !File.Exists(Path.Combine(declared, ".sysone-owner"))
            )
                throw new IOException("Tanlangan disk ulanmagan.");
            NoStorageReparse(declared);
            var drive = new DriveInfo(Path.GetPathRoot(declared));
            var marker = Path.Combine(declared, ".sysone-owner");
            if (!drive.IsReady || !(drive.DriveType == DriveType.Fixed || drive.DriveType == DriveType.Removable) ||
                (File.GetAttributes(marker) & FileAttributes.ReparsePoint) != 0)
                throw new IOException("Kutubxona diski yoki egasi yaroqsiz.");
            if (
                File.ReadAllText(marker)
                != Path.GetFileName(folder)
            )
                throw new IOException("Disk akkauntga mos kelmadi.");
            return declared;
        }

        static void WriteAtomic(string target, string data)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(target));
            var pending = target + "." + Guid.NewGuid().ToString("N") + ".part";
            File.WriteAllText(pending, data);
            if (File.Exists(target))
                File.Replace(pending, target, target + ".bak");
            else
                File.Move(pending, target);
        }

        async Task ChangeStorage()
        {
            if (productBusy || productPanel != null || queuePumping)
                throw new InvalidOperationException("Diskni o‘zgartirishdan oldin faol yuklamani pauza qiling.");
            productBusy = true;
            try
            {
                var json = new JavaScriptSerializer();
                var me =
                    json.DeserializeObject(
                        Encoding.UTF8.GetString(await PrivateGet("/api/v1/me", 32768))
                    ) as Dictionary<string, object>;
                if (
                    me == null
                    || !(me["profile"] is Dictionary<string, object> person)
                    || !(person["id"] is string account)
                )
                    throw new InvalidOperationException("Avval hisobga kiring.");
                var folder = DataFolder(account);
                Directory.CreateDirectory(folder);
                var old = InstallRoot(folder);
                using (
                    var picker = new FolderBrowserDialog
                    {
                        Description =
                            "SysOne mahalliy paketlari uchun SSD yoki HDD papkasini tanlang",
                    }
                )
                {
                    if (picker.ShowDialog(this) != DialogResult.OK)
                        return;
                    var selected = Path.GetFullPath(picker.SelectedPath);
                    NoStorageReparse(selected);
                    var drive = new DriveInfo(Path.GetPathRoot(selected));
                    if (
                        selected.StartsWith(@"\\")
                        || !(
                            drive.DriveType == DriveType.Fixed
                            || drive.DriveType == DriveType.Removable
                        )
                    )
                        throw new IOException("Mahalliy disk tanlang.");
                    var target = Path.Combine(selected, "SysOneLibrary", Path.GetFileName(folder));
                    NoStorageReparse(target);
                    if (string.Equals(old, target, StringComparison.OrdinalIgnoreCase))
                        return;
                    if (
                        target.StartsWith(
                            old + Path.DirectorySeparatorChar,
                            StringComparison.OrdinalIgnoreCase
                        )
                        || old.StartsWith(
                            target + Path.DirectorySeparatorChar,
                            StringComparison.OrdinalIgnoreCase
                        )
                    )
                        throw new IOException("Ichma-ich kutubxona papkasi yaroqsiz.");
                    if (
                        Directory.Exists(target)
                        && Directory.EnumerateFileSystemEntries(target).Any()
                        && (
                            !File.Exists(Path.Combine(target, ".sysone-owner"))
                            || File.ReadAllText(Path.Combine(target, ".sysone-owner"))
                                != Path.GetFileName(folder)
                        )
                    )
                        throw new IOException("Boshqa kutubxona yoki fayllar mavjud.");
                    if (File.Exists(Path.Combine(target, ".sysone-owner")) &&
                        (File.GetAttributes(Path.Combine(target, ".sysone-owner")) & FileAttributes.ReparsePoint) != 0)
                        throw new IOException("Kutubxona egasi yo‘naltirilgan.");
                    Directory.CreateDirectory(target);
                    WriteAtomic(Path.Combine(target, ".sysone-owner"), Path.GetFileName(folder));
                    var oldProducts = Directory.Exists(old)
                        ? Directory
                            .GetDirectories(old)
                            .Where(f => File.Exists(Path.Combine(f, "active")))
                            .ToArray()
                        : new string[0];
                    PackageStore source = null;
                    if (oldProducts.Length > 0)
                    {
                        var trust = privateStaging
                            ? Path.Combine(
                                Environment.GetFolderPath(
                                    Environment.SpecialFolder.LocalApplicationData
                                ),
                                "SysOne",
                                "ProjectOne",
                                "Staging",
                                "product-key.json"
                            )
                            : Path.Combine(
                                AppDomain.CurrentDomain.BaseDirectory,
                                "product-key.json"
                            );
                        var key = PackageFormat.Parse<PublicKey>(File.ReadAllBytes(trust));
                        source = new PackageStore(old, key);
                        await source.CopyInstalledTo(new PackageStore(target, key));
                    }
                    WriteAtomic(Path.Combine(folder, "install-root.txt"), target);
                    foreach (var product in oldProducts)
                        source.Uninstall(Path.GetFileName(product));
                    MessageBox.Show("Paket papkasi almashtirildi.\n" + target, "SysOne");
                    if(queueAccount==account)PublishQueue();
                }
            }
            finally
            {
                productBusy = false;
            }
        }

        async Task SyncNative()
        {
            if (native == null)
                return;
            var permit = await AuthorizeProduct(activeProduct);
            if (permit.account != activeAccount)
                throw new InvalidOperationException("Akkaunt o‘zgardi.");
            SaveNative();
            var directory = Path.Combine(userFolder, "Saves");
            var file = Path.Combine(directory, activeProduct + ".json");
            var baseFile = file + ".cloud";
            var data = File.ReadAllBytes(file);
            if (data.Length > 262144)
                throw new IOException("Bulut saqlanmasi 256 KiB dan katta.");
            string parent = File.Exists(baseFile) ? File.ReadAllText(baseFile) : null,
                checksum = PackageFormat.Digest(data);
            var json = new JavaScriptSerializer { MaxJsonLength = 500000 };
            var body = new Dictionary<string, object>
            {
                { "product", activeProduct },
                { "slot", "main" },
                { "base", parent },
                { "digest", checksum },
                { "data", Convert.ToBase64String(data) },
                {
                    "key",
                    PackageFormat.Digest(
                        Encoding.UTF8.GetBytes(activeProduct + "/" + parent + "/" + checksum)
                    )
                },
            };
            var result = json.Deserialize<Dictionary<string, object>>(
                Encoding.UTF8.GetString(
                    await PrivateGet("/api/v1/cloud/commit", 20000, json.Serialize(body))
                )
            );
            if (Convert.ToInt32(result["conflict"]) == 0)
                WriteAtomic(baseFile, (string)result["id"]);
            else
                MessageBox.Show(
                    "Ikkinchi qurilmadagi holat saqlandi. Ikkala nusxa ham Saqlanmalar bo‘limida mavjud.",
                    "SysOne"
                );
        }
    }
}
