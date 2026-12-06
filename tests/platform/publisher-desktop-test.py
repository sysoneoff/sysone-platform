import importlib.util
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("publisher", Path(__file__).resolve().parents[2] / "tools/platform/publisher-desktop.py")
publisher = importlib.util.module_from_spec(spec)
spec.loader.exec_module(publisher)

class PublisherTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        p = Path(self.tmp.name)
        self.src = p / "export"
        self.src.mkdir()
        (self.src / "Game.exe").write_bytes(b"test")
        key = p / "publisher.pem"
        key.write_text("fixture")
        self.v = dict(product="test-game", version="1.0.0", source=str(self.src), entry=str(self.src / "Game.exe"), output=str(p / "out"), key=str(key), repos="sysoneoff/dist")
    def test_valid(self):
        args = publisher.plan(self.v)
        self.assertEqual(args[:3], ["test-game", "1.0.0", "Game.exe"])
        self.assertEqual(args[-1], "sysoneoff/dist")
    def test_invalid_repository(self):
        with self.assertRaises(ValueError):
            publisher.plan(dict(self.v, repos="repo;command"))
    def test_output_in_export(self):
        with self.assertRaises(ValueError):
            publisher.plan(dict(self.v, output=str(self.src / "out")))
    def test_secret_in_export(self):
        (self.src / ".env").write_text("secret")
        with self.assertRaises(ValueError):
            publisher.plan(self.v)
    def test_existing_output(self):
        Path(self.v["output"]).mkdir()
        with self.assertRaises(ValueError):
            publisher.plan(self.v)
    def test_key_in_export(self):
        key = self.src / "private.pem"
        key.write_text("secret")
        with self.assertRaises(ValueError):
            publisher.plan(dict(self.v, key=str(key)))
    def test_settings_only_store_path_and_repository(self):
        target = Path(self.tmp.name) / "config" / "publisher.json"
        publisher.save_settings(dict(self.v, token="secret"), target)
        self.assertEqual(publisher.load_settings(target), {"key": self.v["key"], "repos": self.v["repos"]})
        target.write_text("invalid json")
        self.assertEqual(publisher.load_settings(target), {})
    def test_suggest_single_exe(self):
        self.assertEqual(publisher.suggested_entry(self.src), str(self.src / "Game.exe"))
        (self.src / "Other.exe").write_bytes(b"test")
        self.assertEqual(publisher.suggested_entry(self.src), "")
    def test_explicit_key_detection(self):
        self.assertEqual(publisher.configured_key("", {"SYSONE_PUBLISHER_KEY_FILE": self.v["key"]}), self.v["key"])
        self.assertEqual(publisher.configured_key("", {}), "")
    def test_upload_progress_counts_completed_bytes(self):
        result = publisher.upload_progress('SYSONE_UPLOAD {"completedBytes":100,"totalBytes":400,"elapsedMs":2000}')
        self.assertEqual(result, (25.0, 100, 400, 50.0))
        self.assertIsNone(publisher.upload_progress('SYSONE_UPLOAD {"completedBytes":500,"totalBytes":400,"elapsedMs":2000}'))
        self.assertIsNone(publisher.upload_progress('SYSONE_UPLOAD invalid'))
    def test_duplicate_targets(self):
        with self.assertRaises(ValueError):
            publisher.plan(dict(self.v, repos="sysoneoff/dist,SysOneOff/Dist"))

if __name__ == "__main__":
    unittest.main()
