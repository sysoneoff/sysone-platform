using System;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Text.Json;
using System.Threading;
using SysOne.ProjectOne;

internal static class CatalogFixture
{
    internal static async Task Run()
    {
        if (MotionCurve.Ease(-1) != 0 || MotionCurve.Ease(2) != 1 ||
            Math.Abs(MotionCurve.Ease(0.25) - 0.15625f) > 0.00001f ||
            MotionCurve.Progress(0, 1, 0.5) != 0.5f ||
            MotionCurve.Progress(0.5f, 0, 0) != 0.5f ||
            MotionCurve.Progress(0.5f, 0, 1) != 0)
            throw new Exception("Motion curve or reverse boundary failed");
        for (int i = 1; i <= 100; i++)
            if (MotionCurve.Ease(i / 100.0) < MotionCurve.Ease((i - 1) / 100.0))
                throw new Exception("Motion curve is not monotone");
        var cadence = new CadencePolicy();
        if (cadence.Observe(12, 4) || cadence.Observe(12, 1) || cadence.Observe(12, 4) ||
            !cadence.Observe(12, 4) || !cadence.Reduced)
            throw new Exception("SAPE consecutive slow windows failed");
        for (int i = 0; i < 3; i++) if (cadence.Observe(12, 0)) throw new Exception("SAPE restored too early");
        cadence.Observe(12, 1);
        for (int i = 0; i < 3; i++) if (cadence.Observe(12, 0)) throw new Exception("SAPE interrupted recovery failed");
        if (!cadence.Observe(12, 0) || cadence.Reduced) throw new Exception("SAPE recovery failed");
        var legacyResume = ResumeTicket.Parse("""{"Version":"1.0.0","Slot":"save-1"}"""u8.ToArray(), "1.0.0");
        if (legacyResume?.Slot != "save-1" || legacyResume.SavedAt != null ||
            ResumeTicket.Parse("""{"Version":"1.0.0","Slot":"../bad"}"""u8.ToArray(), "1.0.0") != null ||
            ResumeTicket.Parse("""{"Version":"1.0.0","Slot":"save-1"}"""u8.ToArray(), "2.0.0") != null ||
            ResumeTicket.Parse(new byte[1025], "1.0.0") != null)
            throw new Exception("Resume metadata validation failed");
        var ticket = ResumeTicket.Create("1.0.0", "save-1");
        if (ResumeTicket.Parse(JsonSerializer.SerializeToUtf8Bytes(ticket), "1.0.0") != ticket ||
            ticket == ResumeTicket.Create("1.0.0", "save-1") ||
            ResumeTicket.Parse(JsonSerializer.SerializeToUtf8Bytes(ticket with { Generation = "invalid" }), "1.0.0") != null)
            throw new Exception("Resume generation or serialization failed");
        var data = """
            {"items":[
              {"kind":"THEME"},
              {"product":"g","name":"Game","kind":"GAME","about":"","runtime":"windows.exe/1","price":0,"revision":1},
              {"product":"s","name":"App","kind":"SOFTWARE","about":"","runtime":"external/web","price":47,"priceUzs":13000,"revision":2},
              {"product":"u","name":"Unknown","kind":"GAME","about":"","runtime":null,"price":999,"revision":3}
            ]}
            """u8.ToArray();
        var items = Catalog.Parse(data, default);
        if (items.Length != 3 || items[0].Compatibility != "Windows EXE" ||
            items[1].Compatibility != "Browser" || items[2].Compatibility != "Compatibility unknown")
            throw new Exception("Unexpected catalog projection");
        if (Catalog.Filter(items, 2, "", 1, 0).Length != 1 ||
            Catalog.Filter(items, 2, "app", 2, 0)[0].PriceUzs != 13000 ||
            Catalog.Filter(items, 2, "", 0, 2)[0].ProductId != "s" ||
            Catalog.Filter(items, 2, "", 0, 1)[2].ProductId != "u" ||
            Catalog.Filter(items, 0, "", 1, 0).Length != 2 ||
            items[2].Access != "Product Key") throw new Exception("Invalid Store sorting or key access");
        try
        {
            Catalog.Parse("""{"items":[{"kind":"GAME"}]}"""u8.ToArray(), default);
            throw new Exception("Malformed product accepted");
        }
        catch (JsonException) { }
        try
        {
            Catalog.Parse(data, new CancellationToken(true));
            throw new Exception("Cancellation ignored");
        }
        catch (OperationCanceledException) { }

        const string validArt = "https://raw.githubusercontent.com/sysoneoff/game/0123456789abcdef0123456789abcdef01234567/art/cover.png";
        if (!Catalog.ValidArtwork(validArt) ||
            Catalog.ValidArtwork(validArt.Replace("raw.githubusercontent.com", "example.test")) ||
            Catalog.ValidArtwork(validArt.Replace("0123456789abcdef0123456789abcdef01234567", "main")) ||
            Catalog.ValidArtwork(validArt.Replace("/art/", "/../")) ||
            Catalog.ValidArtwork(validArt + "?token=secret"))
            throw new Exception("Artwork URL boundary failed");
        var mediaData = JsonSerializer.SerializeToUtf8Bytes(new
        {
            items = new[] { new { product = "media", name = "Media", kind = "GAME", about = "",
                media_json = JsonSerializer.Serialize(new { cover = validArt, wallpaper = "https://example.test/private.png",
                    screenshots = new[] { validArt }, minimum = new { ram = "8 GB" }, recommended = new { cpu = "bad\nvalue" },
                    trailer = validArt.Replace("cover.png", "trailer.mp4") }) } }
        });
        var projected = Catalog.Parse(mediaData, default)[0];
        if (projected.CoverUrl != validArt || projected.WallpaperUrl != null ||
            projected.Media?.Screenshots.Length != 1 || projected.Media.Minimum.Single() != "RAM · 8 GB" ||
            projected.Media.Recommended.Length != 0 || !projected.Media.TrailerPublished)
            throw new Exception("Catalog artwork validation failed");

        var badMedia = JsonSerializer.SerializeToUtf8Bytes(new
        {
            items = new[] { new { product = "media", name = "Media", kind = "GAME", about = "",
                media = new { screenshots = new[] { validArt, "https://example.test/image.png" },
                    minimum = new { gpu = new string('x', 241) }, trailer = validArt + "?token=private" } } }
        });
        var rejected = Catalog.Parse(badMedia, default)[0].Media;
        if (rejected == null || rejected.Screenshots.Length != 0 || rejected.Minimum.Length != 0 || rejected.TrailerPublished)
            throw new Exception("Invalid product media accepted");

        var owned = new[] { new OwnedProduct("g", "Game", "windows.exe/1"), new OwnedProduct("s", "App", "web/1") };
        var installed = new[] { "g", "unowned" };
        if (LibraryProjection.Filter(owned, installed, "", 1, 0).Single().Product != "g" ||
            LibraryProjection.Filter(owned, installed, "", 2, 0).Single().Product != "s" ||
            LibraryProjection.Filter(owned, installed, "APP", 0, 0).Single().Product != "s" ||
            LibraryProjection.Filter(owned, installed, "", 0, 0)[0].Product != "s" ||
            LibraryProjection.Filter(owned, installed, "", 0, 1)[0].Product != "g" ||
            LibraryProjection.Filter(owned, installed, "unowned", 0, 0).Length != 0)
            throw new Exception("Library ownership filter boundary failed");

        var layout = SpaceLayout.Default();
        if (!SpaceLayout.Valid(layout) || SpaceLayout.Valid(layout with { Active = "missing" }) ||
            SpaceLayout.Valid(layout with { Spaces = new[] { new HomeSpace("All", "all", new[] { "g", "g" }) } }))
            throw new Exception("Space validation failed");
        var work = HomeRailTile.Build(items, "", 176, layout.Spaces.Single(s => s.Name == "Work"));
        if (work.Length != 4 || work[3].Product?.ProductId != "s")
            throw new Exception("Work space did not filter published apps");
        var pinned = HomeRailTile.Build(items, "", 176, new HomeSpace("Custom", "pins", new[] { "u", "missing", "g" }));
        if (pinned.Length != 5 || pinned[3].Product?.ProductId != "u" || pinned[4].Product?.ProductId != "g")
            throw new Exception("Pinned order or unavailable product filtering failed");
        var rail = HomeRailTile.Build(items, "");
        if (rail.Length != items.Length + 3 || rail[0].Key != "system:store" ||
            rail[1].Key != "system:help" || rail[2].Key != "system:library" ||
            rail.Any(t => t.Key == "system:hub") || rail.Take(3).Any(t => t.Product != null) ||
            HomeRailTile.Build(items, "App").Length != 4 ||
            HomeRailTile.Build(Array.Empty<Product>(), "missing").Length != 3 ||
            HomeRailTile.Build(items, "", 120)[0].Size != 120)
            throw new Exception("Unified Home rail contract failed");
        var gallery = Directory.CreateTempSubdirectory("sysone-gallery-");
        try
        {
            var folder = Directory.CreateDirectory(Path.Combine(gallery.FullName, "g")).FullName;
            var video = Guid.NewGuid().ToString("N") + ".avi";
            using (var writer = new MotionJpeg(Path.Combine(folder, video), 32, 32, 4))
                writer.Frame(new byte[] {255,216,255,217});
            File.WriteAllText(Path.Combine(folder, Guid.NewGuid().ToString("N") + ".avi.partial"), "partial");
            File.WriteAllText(Path.Combine(folder, Guid.NewGuid().ToString("N") + ".png"), "not a PNG");
            var captures = CaptureIndex.Scan(gallery.FullName, owned, default);
            if (captures.Length != 1 || !captures[0].IsVideo || captures[0].FileName != video ||
                CaptureIndex.Resolve(gallery.FullName, captures[0], owned) == null ||
                CaptureIndex.Resolve(gallery.FullName, captures[0], Array.Empty<OwnedProduct>()) != null ||
                CaptureIndex.Resolve(gallery.FullName, captures[0] with { FileName = "../file.avi" }, owned) != null ||
                CaptureIndex.Scan(gallery.FullName, Array.Empty<OwnedProduct>(), default).Length != 0)
                throw new Exception("Capture index ownership or file boundary failed");
            var aviPath = Path.Combine(folder, video);
            var avi = File.ReadAllBytes(aviPath);
            var clip = captures[0];
            if (!(CaptureIndex.ReadVideo(gallery.FullName, clip, owned, default)?.SequenceEqual(avi) ?? false) ||
                CaptureIndex.ReadVideo(gallery.FullName, clip, Array.Empty<OwnedProduct>(), default) != null ||
                CaptureIndex.ReadVideo(gallery.FullName, clip with { FileName = "../file.avi" }, owned, default) != null ||
                CaptureIndex.ReadVideo(gallery.FullName, clip with { Bytes = clip.Bytes + 1 }, owned, default) != null)
                throw new Exception("Video playback input boundary failed");
            try
            {
                CaptureIndex.ReadVideo(gallery.FullName, clip, owned, new CancellationToken(true));
                throw new Exception("Video cancellation ignored");
            }
            catch (OperationCanceledException) { }
            // A real 1x1 PNG; preview reads bytes without decoding them in this platform-neutral fixture.
            var png = Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=");
            var handoffId = Guid.NewGuid().ToString("N");
            var handoff = Path.Combine(folder, ".sysone-capture-" + handoffId + ".png");
            var submission = new SdkRequest { slot = handoffId, size = png.Length, digest = PackageFormat.Digest(png) };
            File.WriteAllBytes(handoff, png);
            if (!(CaptureIndex.ReadSubmittedScreenshot(folder, submission)?.SequenceEqual(png) ?? false))
                throw new Exception("Valid screenshot handoff rejected");
            submission.digest = new string('0', 64);
            if (CaptureIndex.ReadSubmittedScreenshot(folder, submission) != null)
                throw new Exception("Capture digest mismatch accepted");
            submission.slot = "../bad";
            if (CaptureIndex.ReadSubmittedScreenshot(folder, submission) != null || !File.Exists(handoff))
                throw new Exception("Capture handoff path or source preservation failed");
            File.Delete(handoff);
            var screenshot = Path.Combine(folder, Guid.NewGuid().ToString("N") + ".png");
            File.WriteAllBytes(screenshot, png);
            var shot = CaptureIndex.Scan(gallery.FullName, owned, default).Single(e => !e.IsVideo);
            if (!(CaptureIndex.ReadScreenshot(gallery.FullName, shot, owned, default)?.SequenceEqual(png) ?? false) ||
                CaptureIndex.ReadScreenshot(gallery.FullName, shot, Array.Empty<OwnedProduct>(), default) != null ||
                CaptureIndex.ReadScreenshot(gallery.FullName, captures[0], owned, default) != null ||
                CaptureIndex.ReadScreenshot(gallery.FullName, shot with { FileName = "../file.png" }, owned, default) != null ||
                CaptureIndex.ReadScreenshot(gallery.FullName, shot with { Bytes = shot.Bytes + 1 }, owned, default) != null)
                throw new Exception("Screenshot preview boundary failed");
            if (CaptureIndex.ReadVideo(gallery.FullName, shot, owned, default) != null)
                throw new Exception("Screenshot accepted as video");
            var exportFolder = Directory.CreateTempSubdirectory("sysone-media-export-");
            try
            {
                var copied = Path.Combine(exportFolder.FullName, "SysOne-" + shot.FileName);
                if (CaptureIndex.Export(gallery.FullName, shot, Array.Empty<OwnedProduct>(), exportFolder.FullName, default) ||
                    CaptureIndex.Export(gallery.FullName, shot, owned, folder, default) ||
                    !CaptureIndex.Export(gallery.FullName, shot, owned, exportFolder.FullName, default) ||
                    !File.ReadAllBytes(copied).SequenceEqual(png) || !File.Exists(screenshot) ||
                    CaptureIndex.Export(gallery.FullName, shot, owned, exportFolder.FullName, default))
                    throw new Exception("Capture export boundary failed");
                if (!CaptureIndex.Export(gallery.FullName, clip, owned, exportFolder.FullName, default) ||
                    !File.ReadAllBytes(Path.Combine(exportFolder.FullName, "SysOne-" + clip.FileName)).SequenceEqual(avi))
                    throw new Exception("AVI export changed bytes");
                if (CaptureIndex.Delete(gallery.FullName, shot, Array.Empty<OwnedProduct>(), default) ||
                    CaptureIndex.Delete(gallery.FullName, shot with { FileName = "../file.png" }, owned, default) ||
                    CaptureIndex.Delete(gallery.FullName, shot with { Bytes = shot.Bytes + 1 }, owned, default))
                    throw new Exception("Capture deletion boundary failed");
                using (var lease = new FileStream(Path.Combine(folder, ".capture.lock"), FileMode.OpenOrCreate, FileAccess.Write, FileShare.None))
                    if (CaptureIndex.Delete(gallery.FullName, shot, owned, default))
                        throw new Exception("Capture deletion ignored writer lease");
                try
                {
                    CaptureIndex.Delete(gallery.FullName, shot, owned, new CancellationToken(true));
                    throw new Exception("Capture delete cancellation ignored");
                }
                catch (OperationCanceledException) { }
                var another = Path.Combine(folder, Guid.NewGuid().ToString("N") + ".png");
                File.WriteAllBytes(another, png);
                var selectedShot = CaptureIndex.Scan(gallery.FullName, owned, default).Single(e => e.FileName == Path.GetFileName(another));
                if (!CaptureIndex.Delete(gallery.FullName, selectedShot, owned, default) || File.Exists(another) ||
                    !File.Exists(screenshot) || !File.Exists(aviPath) || !File.Exists(copied) ||
                    CaptureIndex.Delete(gallery.FullName, selectedShot, owned, default))
                    throw new Exception("Capture deletion was not limited to the selected file");
            }
            finally { exportFolder.Delete(true); }
            avi[4] ^= 1;
            File.WriteAllBytes(aviPath, avi);
            File.SetLastWriteTimeUtc(aviPath, clip.SavedUtc);
            if (CaptureIndex.ReadVideo(gallery.FullName, clip, owned, default) != null)
                throw new Exception("Invalid AVI length header accepted");
            try
            {
                CaptureIndex.ReadScreenshot(gallery.FullName, shot, owned, new CancellationToken(true));
                throw new Exception("Screenshot cancellation ignored");
            }
            catch (OperationCanceledException) { }
            png[16] = 255; // Invalid width, same length and timestamp.
            File.WriteAllBytes(screenshot, png);
            File.SetLastWriteTimeUtc(screenshot, shot.SavedUtc);
            if (CaptureIndex.ReadScreenshot(gallery.FullName, shot, owned, default) != null)
                throw new Exception("Invalid screenshot dimensions accepted");
        }
        finally { gallery.Delete(true); }
        var root = Directory.CreateTempSubdirectory("sysone-catalog-");
        try
        {
            var cache = new CatalogCache(root.FullName);
            await cache.SaveAsync(items, default);
            await cache.SaveAsync(new[] { items[0] with { CoverUrl = validArt, WallpaperUrl = validArt, Media = projected.Media }, items[1], items[2] }, default);
            var saved = await cache.ReadAsync(default);
            if (saved?.Items.Length != 3 || saved.Items[0] != items[0]) throw new Exception("Offline projection lost");
            var path = Directory.GetFiles(root.FullName)[0];
            if ((await File.ReadAllTextAsync(path)).Contains(validArt, StringComparison.Ordinal))
                throw new Exception("Artwork URL persisted in the offline catalog");
            await File.WriteAllTextAsync(path, JsonSerializer.Serialize(
                new CatalogSnapshot(DateTimeOffset.UtcNow.AddDays(-8), items)));
            if (await cache.ReadAsync(default) != null) throw new Exception("Expired snapshot accepted");
            await File.WriteAllTextAsync(path, "{");
            if (await cache.ReadAsync(default) != null) throw new Exception("Corrupt snapshot accepted");
        }
        finally { root.Delete(true); }
    }
}
