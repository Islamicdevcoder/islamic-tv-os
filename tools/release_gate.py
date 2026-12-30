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
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--full", action="store_true", help="Capture every release view and test Android playback (JDK 11+)")
    parser.add_argument("--out", type=Path, default=ROOT / ".qa/release-gate")
    parser.add_argument("--tag", help="Require a matching release tag")
    args = parser.parse_args()
    preset = "full" if args.full else "ci"
    env = dict(os.environ, PYTHONUTF8="1")
    rows = []
    # A hidden Windows process has no console handles. Pass the captured log through explicitly.
    child = dict(cwd=ROOT, env=env, creationflags=NO_WINDOW, stdout=sys.stdout, stderr=sys.stderr)

    def run(name, *commands, retry_startup=False):
        started = time.monotonic()
        passed = True
        print(f"\n--- {name} ---", flush=True)
        for command in commands:
            try:
                code = subprocess.run(command, **child).returncode
                if retry_startup and code == 2:  # qa_contrast reserves 2 for browser startup errors.
                    print("Retrying Chrome startup once", flush=True)
                    code = subprocess.run(command, **child).returncode
                if code:
                    passed = False
            except OSError as error:
                print(error, file=sys.stderr)
                passed = False
                break
        rows.append((name, passed, time.monotonic() - started))

    def python(script, *options):
        return [sys.executable, TOOLS / (script + ".py"), *options]

    run("Versions", python("check_versions", *(["--tag", args.tag] if args.tag else [])))
    run("Release assets", python("check_release_assets"), python("qa_release_assets"))
    run("Standalone reuse", python("qa_standalone_reuse"))
    run("Privacy", python("check_privacy"))
    scripts = sorted((ROOT / "app/js").rglob("*.js"))
    scripts.extend(ROOT / p for p in ("android-app/studio-storage.js", "android-app/phone.js", "android-app/pair.js", "android-tv-app/tv-input.js"))
    scripts.append(ROOT / "desktop-app/tv-remote.js")
    run("JavaScript syntax", *(["node", "--check", path] for path in scripts))
    run("Companion auth", ["node", TOOLS / "qa_companion_auth.js"])
    run("Prayer, sleep and audio", ["node", "--test", TOOLS / "qa_power.js",
                                    TOOLS / "qa_prayer_continuity.js", TOOLS / "qa_reading_flows.js",
                                    TOOLS / "qa_home_scene.js"])
    run("Playback and navigation", ["node", "--test", "--test-concurrency=2",
                                    TOOLS / "qa_audio_resilience.js", TOOLS / "qa_mushaf_resilience.js",
                                    TOOLS / "qa_focus_recovery.js", TOOLS / "qa_phone_edge.js",
                                    TOOLS / "qa_desktop_edge.js"])
    run("Languages and downloads", ["node", "--test", TOOLS / "qa_i18n_runtime.js",
                                    TOOLS / "qa_download_parity.js"])
    if args.full:
        run("Android playback", python("qa_android_resilience"))
    run("TV search", python("qa_tv_search"))
    run("Contrast", python("qa_contrast"), retry_startup=True)
    run("Theme literals", python("qa_theme_lint"))
    run("Translations", python("qa_i18n_coverage"))
    run("Platform bridges", python("qa_platform_smoke"))
    run("Wallpaper build", python("build_wallpaper"))
    run("Desktop web files", python("build_desktop", "--reuse-standalone"))
    run("Desktop tabs", python("qa_desktop_nav"))
    run("TV selection", python("qa_tv_picker"))
    run("Desktop updater", python("qa_desktop_update"))
    run("Live wallpaper", python("qa_wallpaper"))
    run("End-to-end smoke", python("qa_e2e_smoke"))
    run("Phone shell", python("qa_phone_shell", "--out", (args.out / "phone-shell").resolve(), *([] if args.full else ["--quick"])))
    run("Phone behaviour", python("qa_phone_behaviour", "--out", (args.out / "phone-behaviour").resolve()))
    if args.full:
        run("TV navigation", python("qa_tv_navigation"))
        run("TV remote", python("qa_remote_controls"))
        run("Reading and audio", python("qa_reading_flows", "--out", (args.out / "reading").resolve()))
        run("Scholar navigation", python("qa_scholar_navigation"))
    run("Matrix " + preset, python("qa_full_matrix", "--preset", preset, "--offline",
        "--out", args.out.resolve(), "--fail-on",
        "console,exception,broken-image,missing-episode-thumbnail,missing-portrait,missing-thumbnail,blank-icon,clipped-text"))

    ok = all(passed for _, passed, _ in rows)
    print("\nCheck                   Result    Time")
    for name, passed, seconds in rows:
        print(f"{name:23} {'PASS' if passed else 'FAIL'}  {seconds:6.1f}s")
    print(f"{'Release gate':23} {'PASS' if ok else 'FAIL'}")
    return int(not ok)


if __name__ == "__main__":
    raise SystemExit(main())
