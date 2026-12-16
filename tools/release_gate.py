#!/usr/bin/env python3
"""Run the fast local/CI checks, or the complete release matrix with --full."""
import argparse
import os
from pathlib import Path
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
TOOLS = ROOT / "tools"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--full", action="store_true", help="Capture every release view")
    parser.add_argument("--out", type=Path, default=ROOT / ".qa/release-gate")
    parser.add_argument("--tag", help="Require a matching release tag")
    args = parser.parse_args()
    preset = "full" if args.full else "ci"
    env = dict(os.environ, PYTHONUTF8="1")
    rows = []

    def run(name, *commands):
        started = time.monotonic()
        passed = True
        print(f"\n--- {name} ---", flush=True)
        for command in commands:
            try:
                if subprocess.run(command, cwd=ROOT, env=env).returncode:
                    passed = False
            except OSError as error:
                print(error, file=sys.stderr)
                passed = False
                break
        rows.append((name, passed, time.monotonic() - started))

    def python(script, *options):
        return [sys.executable, TOOLS / (script + ".py"), *options]

    run("Versions", python("check_versions", *(["--tag", args.tag] if args.tag else [])))
    scripts = sorted((ROOT / "app/js").rglob("*.js"))
    scripts.extend(ROOT / p for p in ("android-app/studio-storage.js", "android-tv-app/tv-input.js"))
    run("JavaScript syntax", *(["node", "--check", path] for path in scripts))
    run("Contrast", python("qa_contrast"))
    run("Theme literals", python("qa_theme_lint"))
    run("Translations", python("qa_i18n_coverage"))
    run("Platform bridges", python("qa_platform_smoke"))
    if (TOOLS / "qa_e2e_smoke.py").is_file():
        run("End-to-end smoke", python("qa_e2e_smoke"))
    run("Matrix " + preset, python("qa_full_matrix", "--preset", preset, "--offline",
        "--out", args.out.resolve(), "--fail-on", "console,exception,broken-image,missing-episode-thumbnail"))

    ok = all(passed for _, passed, _ in rows)
    print("\nCheck                   Result    Time")
    for name, passed, seconds in rows:
        print(f"{name:23} {'PASS' if passed else 'FAIL'}  {seconds:6.1f}s")
    print(f"{'Release gate':23} {'PASS' if ok else 'FAIL'}")
    return int(not ok)


if __name__ == "__main__":
    raise SystemExit(main())
