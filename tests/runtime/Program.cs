using System.Linq;
using System;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using SysOne.ProjectOne;

class Suite
{
    static int checks;

    static void Pass(string title)
    {
        checks++;
        Console.WriteLine("PASS " + title);
    }

    static void Check(bool value)
    {
        if (!value)
            throw new Exception("Assertion failed");
    }

    static async Task Reject(Func<Task> body)
    {
        try
        {
            await body();
        }
        catch (InvalidDataException)
        {
            return;
        }
        catch (IOException)
        {
            return;
        }
        throw new Exception("Expected rejection");
    }

    static async Task Main()
    {
        var codecSource = Environment.GetEnvironmentVariable("SYSONE_QA_JPEG");
        var codecTarget = Environment.GetEnvironmentVariable("SYSONE_QA_AVI");
        if (codecSource != null && codecTarget != null)
        {
            using (var avi = new MotionJpeg(codecTarget, 64, 48, 8))
            {
                for (int i = 0; i < 16; i++)
                    avi.Frame(File.ReadAllBytes(codecSource));
            }
            Pass("16 JPEG frames into finalized MJPEG AVI");
        }
        string root = Path.Combine(
            Path.GetTempPath(),
            "sysone-physical-" + Guid.NewGuid().ToString("N")
        );
        try
        {
            using var rsa = RSA.Create(2048);
            var pub = rsa.ExportParameters(false);
            var key = new PublicKey
            {
                modulus = Convert.ToBase64String(pub.Modulus),
                exponent = Convert.ToBase64String(pub.Exponent),
            };
            var store = new PackageStore(root, key);
            var p = "private-fixture";
            Envelope Make(string version, string text, string name = "index.html")
            {
                byte[] a = Encoding.UTF8.GetBytes(text.Substring(0, 2)),
                    b = Encoding.UTF8.GetBytes(text.Substring(2));
                var file = new PackageFile
                {
                    path = name,
                    bytes = a.Length + b.Length,
                    sha256 = PackageFormat.Digest(Encoding.UTF8.GetBytes(text)),
                    chunks = new[]
                    {
                        new Chunk { bytes = a.Length, sha256 = PackageFormat.Digest(a) },
                        new Chunk { bytes = b.Length, sha256 = PackageFormat.Digest(b) },
                    },
                };
                var m = new PackageManifest
                {
                    schema = 1,
                    product = p,
                    version = version,
                    runtime = name.EndsWith(".exe")?"windows.exe/1":"web/1",
                    distribution=name.EndsWith(".exe")?new DistributionSpec{provider="github-releases",repositories=new[]{"sysoneoff/test"}}:null,
                    entry = name,
                    files = new[] { file },
                };
                var raw = PackageFormat.Serialize(m);
                return new Envelope
                {
                    manifest = Convert.ToBase64String(raw),
                    signature = Convert.ToBase64String(
                        rsa.SignData(raw, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1)
                    ),
                };
            }
            var first = Make("1", "abcdef");
            var second = Make("2", "abother");
            byte[] Part(string h)
            {
                foreach (var x in new[] { "ab", "cdef", "other" })
                    if (PackageFormat.Digest(Encoding.UTF8.GetBytes(x)) == h)
                        return Encoding.UTF8.GetBytes(x);
                throw new Exception();
            }
            int requests = 0;
            await Reject(() => store.Install(p, first, h =>
                {
                    if (++requests == 2)
                        throw new IOException("interrupted");
                    return Task.FromResult(Part(h));
                }));
            await Reject(() => Task.Run(() => store.Open(p, out _)));
            Pass("Interrupted install does not activate");
            requests = 0;
            await store.Install(p, first, h =>
            {
                requests++;
                return Task.FromResult(Part(h));
            });
            Check(requests == 1);
            Pass("Resume reuses verified chunks");
            Check(
                store.Open(p, out var files).version == "1"
                    && File.ReadAllText(Path.Combine(files, "index.html")) == "abcdef"
            );
            Pass("Physical install and manifest verification");
            await Reject(() => store.Install(p, second, h => Task.FromResult(new byte[] { 0 })));
            Check(store.Open(p, out _).version == "1");
            Pass("Corrupt update preserves active version");
            await store.Install(p, second, h => Task.FromResult(Part(h)));
            store.Rollback(p);
            Check(store.Open(p, out files).version == "1");
            Pass("Atomic update and rollback");
            var moveFolder = Path.Combine(
                Path.GetTempPath(),
                "sysone-move-" + Guid.NewGuid().ToString("N")
            );
            try
            {
                var moved = new PackageStore(moveFolder, key);
                await store.CopyInstalledTo(moved);
                Check(moved.Open(p, out _).version == "1");
                moved.Rollback(p);
                Check(moved.Open(p, out _).version == "2");
                Pass("Relocated active and rollback versions to another directory");
            }
            finally
            {
                if (Directory.Exists(moveFolder))
                    Directory.Delete(moveFolder, true);
            }
            File.AppendAllText(Path.Combine(files, "index.html"), "x");
            await Reject(() => Task.Run(() => store.Open(p, out _)));
            Pass("Modified installed payload rejected");
            await Reject(() =>
                store.Install(p, Make("3", "abcdef", "../outside.html"), h =>
                    Task.FromResult(Part(h))
                )
            );
            Pass("Invalid signed path rejected");
            var bad = Make("4", "abcdef");
            bad.signature = Convert.ToBase64String(new byte[256]);
            await Reject(() => store.Install(p, bad, h => Task.FromResult(Part(h))));
            Pass("Unknown signature rejected");
            var saves = Path.Combine(root, "Saves");
            Directory.CreateDirectory(saves);
            File.WriteAllText(Path.Combine(saves, "state"), "kept");
            store.Uninstall(p);
            Check(File.ReadAllText(Path.Combine(saves, "state")) == "kept");
            Pass("Uninstall retains separate saves");
            await store.Install(p, first, h => Task.FromResult(Part(h)));
            Check(store.Open(p, out _).version == "1");
            Pass("Reinstall succeeds");
            // Signed direct fixture, with deleted cache and a single changed chunk.
            store.Uninstall(p);
            var direct1=Make("direct1","abcdef","game.exe");var direct2=Make("direct2","abother","game.exe");
            await store.Install(p,direct1,h=>Task.FromResult(Part(h)));
            Directory.Delete(Path.Combine(root,p,"chunks"),true);
            requests=0;long needed=-1,reused=-1;
            await store.Install(p,direct2,h=>{requests++;return Task.FromResult(Part(h));},deltaPlan:(n,r)=>{needed=n;reused=r;});
            Check(requests==1&&needed==5&&reused==2);
            Check(store.Open(p,out files).version=="direct2"&&File.ReadAllText(Path.Combine(files,"game.exe"))=="abother");
            Check(store.InstalledPackages(null).Single().version=="direct2");
            store.Rollback(p);Check(store.Open(p,out _).version=="direct1");
            Pass("Direct delta recovers old signed chunks after cache deletion and preserves rollback");
        }
        finally
        {
            if (Directory.Exists(root))
                Directory.Delete(root, true);
        }
        Console.WriteLine(checks + " checks passed on " + Environment.OSVersion);
    }
}
