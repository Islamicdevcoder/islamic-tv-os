#!/usr/bin/env python3
"""Exercise same-version build reuse without touching the developer's dist folder."""
import contextlib
import io
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import build_standalone as standalone


class ReuseTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name)
        self.app = self.base / "app"
        self.out = self.base / "dist" / "standalone"
        (self.app / "assets/img").mkdir(parents=True)
        (self.app / "js").mkdir()
        self.script = self.app / "js/player.js"
        self.script.write_text("play(1)", encoding="utf-8")
        (self.app / "index.html").write_text("<html><head></head><body></body></html>", encoding="utf-8")
        mock = patch.multiple(standalone, APP_DIR=str(self.app), OUT_DIR=str(self.out),
                              DIST_DIR=str(self.out.parent))
        mock.start()
        self.addCleanup(mock.stop)
        with contextlib.redirect_stdout(io.StringIO()):
            standalone.build()

    def test_unchanged_files_reuse_without_rewriting(self):
        self.script.touch()
        with patch.object(standalone, "build", side_effect=AssertionError("unexpected rebuild")):
            standalone.ensure_standalone(True)
        self.assertEqual((self.out / "js/player.js").read_bytes(), self.script.read_bytes())

    def test_same_version_same_size_source_replacement(self):
        self.script.write_text("play(2)", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "Rebuild"):
            standalone.ensure_standalone(True)

    def test_added_and_removed_source_files(self):
        extra = self.app / "js/new.js"
        extra.write_bytes(b"new")
        with self.assertRaisesRegex(ValueError, "Rebuild"):
            standalone.ensure_standalone(True)
        extra.unlink()
        self.script.unlink()
        with self.assertRaisesRegex(ValueError, "Rebuild"):
            standalone.ensure_standalone(True)

    def test_modified_or_incomplete_output(self):
        bundle = self.out / "js/player.js"
        bundle.write_text("play(2)", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "Rebuild"):
            standalone.ensure_standalone(True)
        bundle.unlink()
        with self.assertRaisesRegex(ValueError, "Rebuild"):
            standalone.ensure_standalone(True)

    def test_unexpected_output_does_not_leak_into_other_packages(self):
        (self.out / "unwanted.txt").write_bytes(b"local")
        with self.assertRaisesRegex(ValueError, "Rebuild"):
            standalone.ensure_standalone(True)


if __name__ == "__main__":
    unittest.main(verbosity=2)
