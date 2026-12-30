# Islamic TV OS v6.7.1 for desktop

Choose the installer for your system from the [v6.7.1 release](https://github.com/Islamicdevcoder/islamic-tv-os/releases/tag/v6.7.1). Check that the file is listed for this version. The macOS disk image may arrive later. Compare the file’s SHA-256 digest with the matching line in `SHA256SUMS.txt` before installation.

| Platform | Installer |
| --- | --- |
| Windows x64 | `Islamic.TV.OS_6.7.1_x64-setup.exe` or `Islamic.TV.OS_6.7.1_x64_en-US.msi` |
| macOS on Apple silicon | `Islamic.TV.OS_6.7.1_aarch64.dmg` |
| Linux x64 | `Islamic.TV.OS_6.7.1_amd64.AppImage` or `Islamic.TV.OS_6.7.1_amd64.deb` |

For distribution through package managers, see the [WinGet manifest guide](../docs/stores/winget/README.md) and [Homebrew cask guide](../docs/stores/homebrew/README.md). Check the published package version before installing.

## Updates

The [built-in checker](../app/js/ota-check.js) normally checks for a stable release once a day while the app runs. You can also choose **Check for updates** in Settings.

- On supported Windows installations, macOS app bundles and Linux AppImages, choose **Update now** to download a matching update. The app verifies its signature and waits for an active Adhan to finish before installation. Follow any prompts from your operating system.
- The Debian package and unrecognized installations use a download link. If the app offers a link, download the matching package and install it yourself.

The Tauri v2 shell embeds the [desktop build](../tools/build_desktop.py) and opens `index.html?desktop=1` in the system WebView. Node.js supplies the build CLI only. The installed app needs no Node.js runtime or local server.

## Build

Install Python 3, Node.js 20 with npm, stable Rust and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for the host system. Windows needs the MSVC C++ build tools and WebView2. macOS needs Xcode Command Line Tools. For Ubuntu, the [build workflow](../.github/workflows/release-desktop.yml) lists the native packages.

Replace each example path with the absolute path to the corresponding directory in your checkout. Rebuild the desktop web files whenever the frontend changes. The icons are already included.

Windows Command Prompt

```bat
cd /d "C:\Projects\islamic-tv-os"
python tools/build_desktop.py
cd /d "C:\Projects\islamic-tv-os\desktop-app"
npm ci
npx tauri build
```

macOS or Linux

```sh
cd "/work/islamic-tv-os"
python3 tools/build_desktop.py
cd "/work/islamic-tv-os/desktop-app"
npm ci
npx tauri build
```

Local bundles appear under `src-tauri/target/release/bundle/`. Builds with an explicit target put its triple between `target/` and `release/`. The workflow builds Windows x64 NSIS and MSI installers, an Apple Silicon DMG, and Linux x64 AppImage and Debian packages. The release workflow signs desktop updater artifacts. That signature is separate from Windows publisher signing or macOS notarization.

## Use

- By default, closing the window leaves the app in the tray. Click its icon, choose **Show**, or launch the app again to restore it. Choose **Quit** to exit.
- Press **F11** or choose **Toggle fullscreen (F11)** in the tray menu.
- **Launch on Startup** registers the app with the OS and passes `--minimized` at login. The window stays hidden until opened.
- Allow notifications in the OS settings if you want prayer reminders. Linux needs a StatusNotifier host for tray interaction. System sleep and WebView timer throttling can delay reminders.

### TV Remote

Connect the computer and a compatible LG TV running the companion to the same trusted home network. The TV serves its Remote over local HTTP. Select the **TV** button in the top bar (**TV Remote**). Choose a TV from the list or enter its local address. If it asks to pair, check the device name on the TV and choose **Allow**, or enter the code shown on the TV when prompted.

The TV supplies its own controls inside the main app window. In the header, select **Back** to return to the app or **Choose a TV** to switch sets. On Linux, the Remote now has its own storage. You may need to pair again once after upgrading. If the TV is offline, turn it on and retry. Wake-on-LAN depends on the TV and network.

In the New Tab extension, select the **TV** button (**TV Remote**) on Home. Enter the TV’s local IP address and choose **Save & Open**. The extension requests no API or host permissions. It opens the selected TV’s own Remote in a regular browser tab. Close that tab to return. If only one TV is saved, Home opens its Remote directly. Use **Settings → TV Remote** to add or remove TVs.

### Live wallpaper on Windows

- Select **Wallpaper settings** in the top bar, Settings or the tray menu. All three open the same panel in the main app. Press **Esc** to go back one level or use the close button to dismiss the panel.
- Choose **Show the live wallpaper** to put it behind your icons. It is off by default and needs no extra program. The [wallpaper host](src-tauri/src/backdrop.rs) runs separately, pauses for fullscreen apps or battery saver and exits with the app.
- If [Lively Wallpaper](https://www.rocksdanister.com/lively/) displays this wallpaper and the built-in wallpaper is off, the same panel edits Lively’s copy. Keep Lively’s **Wallpaper input** off so you can still click desktop icons.
- The [native wallpaper checks](../tools/qa_native_wallpaper.py) use a test build on a hidden Windows desktop.

## Frontend contract

The local main window uses `window.__TAURI__.core.invoke(command, args)`. The TV’s page runs in a separate child WebView without the Tauri bridge. The following commands return promises and reject with an error string on failure.

| Command | JavaScript arguments | Resolved value |
| --- | --- | --- |
| `send_prayer_notification` | `{ title, body }` | No value |
| `update_tray_status` | `{ nextPrayer }` | No value |
| `get_autostart` | None | Current boolean |
| `set_autostart` | `{ enabled }` | OS setting after the change |
| `toggle_fullscreen` | None | New fullscreen boolean |
| `hide_to_tray` | None | No value |
| `forget_saved_tv` | `{ host }` | Removes the saved LAN address and MAC, even when the TV is offline |
| `open_tv_studio` | `{ ip, mac?, id }` | Accepts a request to load the chosen TV’s Remote on port 8085. Track readiness with `desktop:tv-remote` and the request ID. |
| `show_tv_studio` | `{ id }` | Shows the loaded Remote below the app’s header |
| `close_tv_studio` | `{ id }` | Dismisses the matching Remote |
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

The [release workflow](../.github/workflows/release-desktop.yml) builds artifacts on a version tag or manual run. Tag builds publish release assets after validation. For a manual run, `release_tag` selects an existing tag for publication. Matching assets are replaced. Leave it empty for a build only. A macOS-only attachment requires a tag.

Release metadata includes `SHA256SUMS.txt`, the signed TV manifest (`update-manifest.json` and `update-manifest.json.sig`) and desktop updater metadata (`latest.json`).

Set the Actions repository variable `ANDROID_SIGNING_CERT_SHA256` to the production Android certificate fingerprint (hex, with or without colons) before using preuploaded APKs or attaching a DMG in a macOS-only run. A fresh Android build can derive the pin from its signing keystore. Both APKs must match the pin. If the checksum file changes, publish a new Minisign signature after the upload.
