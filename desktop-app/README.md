# Islamic TV OS 5.1.2 for desktop

[Check the latest release](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest) for available installers. The build targets are Windows x64 (`.exe` or `.msi`), Apple Silicon Macs (`.dmg`) and Linux x64 (`.AppImage` or `.deb`). If your package is missing, follow the build steps below.

The Tauri v2 shell embeds the standalone site and opens `index.html?desktop=1` in the system WebView. Node.js supplies the build CLI only. The installed app needs no Node.js runtime or local server.

## Build

Install Python 3, Node.js 20 with npm, stable Rust and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for the host system. Windows needs the MSVC C++ build tools and WebView2. macOS needs Xcode Command Line Tools. For Ubuntu, the [build workflow](../.github/workflows/release-desktop.yml) lists the native packages.

Replace the example checkout path with your own. Rebuild the standalone site whenever the frontend changes. The icons are already included.

Windows Command Prompt

```bat
cd /d "E:\Projects\Islamic\Islamic TV"
python tools/build_standalone.py
cd /d "E:\Projects\Islamic\Islamic TV\desktop-app"
npm install
npx tauri build
```

macOS or Linux

```sh
cd "/opt/Islamic TV"
python3 tools/build_standalone.py
cd "/opt/Islamic TV/desktop-app"
npm install
npx tauri build
```

Local bundles appear under `src-tauri/target/release/bundle/`. Builds with an explicit target put its triple between `target/` and `release/`. The workflow builds Windows x64 NSIS and MSI installers, an Apple Silicon DMG, and Linux x64 AppImage and Debian packages. Signing and notarization are not configured.

## Use

- Close the window to leave the app running in the tray. Click its icon, choose **Open Islamic TV OS**, or launch the app again to restore it. Choose **Quit** to exit.
- Press **F11** or use **Fullscreen Ambient** in the tray menu to toggle fullscreen.
- **Launch at Startup** registers the app with the OS and passes `--minimized` at login. The window stays hidden until opened.
- Allow notifications in the OS settings. Test Windows notifications with the installed app. Linux needs a StatusNotifier host for tray interaction.
- Hiding keeps the WebView alive and tells the frontend to pause animations. System sleep and WebView timer throttling can delay prayer reminders.

## Frontend contract

The local main window uses `window.__TAURI__.core.invoke(command, args)`. Commands return promises and reject with an error string on failure.

| Command | JavaScript arguments | Resolved value |
| --- | --- | --- |
| `send_prayer_notification` | `{ title, body }` | No value |
| `update_tray_status` | `{ nextPrayer }` | No value |
| `get_autostart` | None | Current boolean |
| `set_autostart` | `{ enabled }` | OS setting after the change |
| `toggle_fullscreen` | None | New fullscreen boolean |
| `hide_to_tray` | None | No value |

Subscribe with `window.__TAURI__.event.listen("desktop:tray-hidden", handler)`. The handler receives `event.payload` as `true` when hidden and `false` when restored. The shell also reports visibility when the page finishes loading so a minimized launch reaches the listener.

## Release workflow

Pushing a `v*` tag or running **Build desktop and web packages** manually produces workflow artifacts. To attach the five installers and three web ZIPs to an existing release, run the workflow manually with its exact `release_tag`. Matching assets are replaced. Leaving that field empty skips the upload.
