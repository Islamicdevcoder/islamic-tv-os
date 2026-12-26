# Islamic TV OS v6.5.0 for desktop

Choose the installer for your system from the [v6.5.0 release](https://github.com/Islamicdevcoder/islamic-tv-os/releases/tag/v6.5.0). Compare the file’s SHA-256 digest with the matching line in `SHA256SUMS.txt` before installation.

| Platform | Installer |
| --- | --- |
| Windows x64 | `Islamic.TV.OS_6.5.0_x64-setup.exe` or `Islamic.TV.OS_6.5.0_x64_en-US.msi` |
| macOS on Apple silicon | `Islamic.TV.OS_6.5.0_aarch64.dmg` |
| Linux x64 | `Islamic.TV.OS_6.5.0_amd64.AppImage` or `Islamic.TV.OS_6.5.0_amd64.deb` |

For distribution through package managers, see the [WinGet manifest guide](../docs/stores/winget/README.md) and [Homebrew cask guide](../docs/stores/homebrew/README.md). Check the published package version before installing.

## OTA update notifications

The [built-in checker](../app/js/ota-check.js) checks GitHub for a newer stable release once a day while the app is running. Choose **Download Update** in the banner to open the matching installer or release page, then run the installer yourself. Dismissing the banner hides it for that release.

The Tauri v2 shell embeds the standalone site and opens `index.html?desktop=1` in the system WebView. Node.js supplies the build CLI only. The installed app needs no Node.js runtime or local server.

## Build

Install Python 3, Node.js 20 with npm, stable Rust and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for the host system. Windows needs the MSVC C++ build tools and WebView2. macOS needs Xcode Command Line Tools. For Ubuntu, the [build workflow](../.github/workflows/release-desktop.yml) lists the native packages.

Replace `<repo-root>` with the absolute path to your checkout. Rebuild the standalone site whenever the frontend changes. The icons are already included.

Windows Command Prompt

```bat
cd /d "<repo-root>"
python tools/build_desktop.py
cd /d "<repo-root>\desktop-app"
npm ci
npx tauri build
```

macOS or Linux

```sh
cd "<repo-root>"
python3 tools/build_desktop.py
cd "<repo-root>/desktop-app"
npm ci
npx tauri build
```

Local bundles appear under `src-tauri/target/release/bundle/`. Builds with an explicit target put its triple between `target/` and `release/`. The workflow builds Windows x64 NSIS and MSI installers, an Apple Silicon DMG, and Linux x64 AppImage and Debian packages. Signing and notarization are not configured.

## Use

- Close the window to leave the app running in the tray. Click its icon, choose **Open Islamic TV OS**, or launch the app again to restore it. Choose **Quit** to exit.
- Press **F11** or use **Fullscreen Ambient** in the tray menu to toggle fullscreen.
- **Launch at Startup** registers the app with the OS and passes `--minimized` at login. The window stays hidden until opened.
- On Windows the app can show the live wallpaper behind the desktop icons by itself: **Show the live wallpaper** in the wallpaper settings (top bar or tray menu), in Settings, or in the tray menu. It is off by default, needs no other program, never takes clicks from the icons, and rests while a full-screen program covers it or battery saver is on. It runs in its own small process (`--wallpaper-host`, see `src-tauri/src/backdrop.rs`) that ends with the app.
- While only [Lively Wallpaper](https://www.rocksdanister.com/lively/) shows the Islamic TV OS wallpaper, the same in-app panel changes the one in Lively. Keep Lively’s **Wallpaper input** off, or it takes the mouse from the desktop icons.
- `python tools/qa_native_wallpaper.py <test build> --id <its identifier> --part new|old|faults|crash|open` checks the real program on a hidden Windows desktop.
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
| `forget_saved_tv` | `{ host }` | Removes the saved LAN address and MAC, even when the TV is offline |
| `open_tv_studio` | `{ ip, title? }` | Opens or focuses a Studio window restricted to that TV’s HTTP origin on port 8085 |
| `wallpaper_state` | None | `{ supported, on, lively, status }` of the live wallpaper |
| `show_wallpaper` | `{ on }` | Turns the app’s own live wallpaper on or off (Windows) |
| `wallpaper_home` | `{ times }` | The app’s language, city and prayer calculation, which the wallpaper follows while its city is Automatic |
| `take_wallpaper_request` | None | Consumes a tray request to open the settings panel in the main app |
| `wallpaper_values` | None | Reads the current wallpaper choices and their source |
| `set_wallpaper_value` | `{ name, value, lively }` | Saves a validated choice if the same wallpaper is still active |
| `wake_tv` | `{ host, mac?, broadcastIp? }` | Returns wake and reachability status |

Omit `broadcastIp` for automatic routing. Wake-on-LAN uses the limited broadcast and, when available, the local interface’s subnet broadcast. A supplied destination must match one of those addresses.

Subscribe with `window.__TAURI__.event.listen("desktop:tray-hidden", handler)`. The handler receives `event.payload` as `true` when hidden and `false` when restored. The shell also reports visibility when the page finishes loading so a minimized launch reaches the listener.

## Release workflow

Pushing a `v*` tag or running **Build and release Islamic TV OS** manually produces workflow artifacts. Tag builds publish release assets. For a manual run, set `release_tag` to attach the packages, `SHA256SUMS.txt` and `update-manifest.json` to that release. Matching assets are replaced. Leave the field empty to skip the upload.

Set the Actions repository variable `ANDROID_SIGNING_CERT_SHA256` to the production Android certificate fingerprint (hex, with or without colons) before using preuploaded APKs or attaching a DMG in a macOS-only run. A fresh Android build can derive the pin from its signing keystore. Both APKs must match the pin. If the checksum file changes, publish a new Minisign signature after the upload.
