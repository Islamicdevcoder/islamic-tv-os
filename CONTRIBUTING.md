# Contributing to Islamic TV OS

Thank you for helping improve Islamic TV OS. Whether you are fixing a bug, refining a translation, or testing a new device, these guidelines keep the project calm, fast, private, and reliable across TVs, desktops, browsers, and phones.

## Local Setup

1. Clone the repository and work on a feature branch from `main`.
2. Core requirements:
   - **Python 3.10+** for build, packaging, and QA scripts in `tools/`.
   - **Node.js 18+** (optional) for local preview (`tools/preview.py`) and companion development (`server/`).
   - **JDK 11+ and Android SDK** (optional) for Android Remote (`tools/build_android_apk.py`) and Android TV (`tools/build_android_tv.py`) builds. Never commit `.keystore.env` or signing keys.
   - **Rust & Tauri v2** (optional) for native desktop builds (`desktop-app/`).

## Development Workflow

- **Preview locally:**
  - Build the standalone bundle: `python tools/build_standalone.py`
  - Serve locally: `python tools/preview.py` (or `python -m http.server 8090 --directory dist/standalone`)
  - Test modes in your browser: `?demo=1&lang=en`, `?demo=1&lang=ar`, `?newtab=1`, and `?wallpaper=1`.
- **Package targets:**
  - Browser extensions: `python tools/build_extension.py`
  - Live desktop wallpaper: `python tools/build_wallpaper.py`
  - The extension, wallpaper and desktop builders can share a fresh standalone
    build with `--reuse-standalone`. Keep the local build record alongside the
    standalone directory and rebuild after changing any input or output file.
- **Contrast verification:**
  - Run `python tools/qa_contrast.py` whenever you touch colors, themes, overlays, or typography.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the module map across `app/`, `server/`, `android-app/`, `android-tv-app/`, `desktop-app/`, and `tools/`.

## Release gate

Every push and pull request runs the fast gate. **Do not tag or release unless
`python tools/release_gate.py --full` passes** from the repository root. Use Python
3.10+, Node.js, Chrome or Chromium (`CHROME` can point to the executable), and
the Python package `websocket-client`. The full gate also uses the JDK 11+ compiler
and runtime for Android playback tests, without an emulator or Android SDK.
The fast command omits `--full`. The full
run covers all five themes, Arabic and English, and computer, phone, LG TV and Android TV layouts.
Inspect `.qa/release-gate/contact-sheet.html` for visual issues. External thumbnail
URLs use offline fixtures, so live service availability requires a separate check.

## Core Guidelines

### Privacy & Zero Tracking
- **No accounts, telemetry, analytics, or ad identifiers.**
- Browser extensions must keep `"permissions": []`, zero host permissions, zero inline scripts, weather disabled by default, and no custom search hijacking (search stays in the browser's native address bar).
- Do not add hidden external network requests, third-party CDN fonts/scripts, or unverified downloads.
- Never commit personal details, credentials, private keystores, or home IP addresses.

### Performance & Accessibility
- **TV-first readability:** Keep layouts crisp at 10-foot viewing distances and support **Simple Mode** (larger text and reduced motion).
- **Zero `backdrop-filter` or `blur()`** in TV CSS (`app/css/*.css`) to preserve smooth 60fps performance on TV SoCs.
- **Full D-Pad & keyboard navigation:** Every interactive control must have a clear `:focus-visible` ring and predictable spatial focus behavior.
- **WCAG contrast:** Verify changes across all 5 themes (`royal-navy`, `madinah-emerald`, `makkah-kiswah`, `andalus-sand`, `damascus-teal`).

### 15-Language i18n Rules
- UI translations live in `app/js/i18n.js` covering all 15 languages (`ar, en, fr, tr, ur, id, bn, ms, ru, de, zh, es, fa, hi, sw`).
- Test both **LTR** (`en`) and **RTL** (`ar`, `ur`, `fa`) layouts so arrows, spacing, icons, and alignment mirror cleanly.
- Documentation covers [README.md](README.md), [README.ar.md](README.ar.md), and the 13 localized files in `docs/i18n/README.*.md`. When updating documentation, preserve language switchers, localized `?demo=1&lang=<code>` links, gallery image paths, and standalone showcase video URLs outside HTML `<div>` blocks.
- Keep documentation grounded in real, verifiable capabilities; avoid hardcoding volatile catalog counts for open/customizable media lists.

## Pull Request Verification

Before opening a pull request:

1. Check syntax on all modified JS, Python, HTML, JSON, and YAML files.
2. Run `python tools/build_standalone.py` and verify zero empty assets.
3. Run `python tools/qa_contrast.py` if styles or themes changed.
4. Test both English (`lang=en`) and Arabic (`lang=ar`) in your browser and on each affected surface (TV, desktop, extension, PWA, or Android).
5. Fill out the pull request checklist clearly and note any user-facing changes for [CHANGELOG.md](CHANGELOG.md).
