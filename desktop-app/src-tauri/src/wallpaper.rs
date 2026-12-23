//! Settings of the Islamic TV OS live wallpaper while Lively Wallpaper shows it (Windows only).
//! Values are read from the file Lively keeps for the wallpaper, and changed through Lively's own command line.

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
use std::time::{Duration, SystemTime};

use serde_json::{Map, Value};
use tauri::{webview::NewWindowResponse, AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

const LABEL: &str = "wallpaper-settings";
const NAMES: [&str; 10] = [
    "style", "icons", "panels", "sky", "show", "every", "theme", "language", "city", "nightDim",
];
static CHANGE: Mutex<Option<PathBuf>> = Mutex::new(None); // Lively's path; also keeps changes one at a time

fn read_json(path: &Path) -> Option<Value> {
    let bytes = fs::read(path).ok()?;
    serde_json::from_slice(bytes.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(&bytes)).ok()
}

/// Lively's data folders: the Microsoft Store edition keeps its own, the installer edition uses the plain one.
fn data_folders(local: &Path) -> Vec<PathBuf> {
    let mut found = vec![local.join("Lively Wallpaper")];
    for entry in fs::read_dir(local.join("Packages")).into_iter().flatten().flatten() {
        if entry.file_name().to_string_lossy().contains("LivelyWallpaper") {
            found.push(entry.path().join("LocalCache/Local/Lively Wallpaper"));
        }
    }
    found
}

/// The saved settings file of our wallpaper, if it is the one on screen and new enough to have styles.
fn settings_file(local: &Path) -> Option<PathBuf> {
    let mut best: Option<(SystemTime, PathBuf)> = None;
    for base in data_folders(local) {
        let layout = read_json(&base.join("WallpaperLayout.json"));
        for screen in layout.as_ref().and_then(Value::as_array).into_iter().flatten() {
            let Some(shown) = screen["LivelyInfoPath"].as_str().map(Path::new) else { continue };
            let Some(name) = shown.file_name() else { continue };
            // The Store edition records the plain folder although its files live in the package's own.
            let libraries = [Some(base.join("Library")), shown.parent().and_then(Path::parent).map(Path::to_path_buf)];
            for library in libraries.into_iter().flatten() {
                let ours = read_json(&library.join("wallpapers").join(name).join("LivelyInfo.json"))
                    .is_some_and(|i| i["Title"].as_str().is_some_and(|t| t.starts_with("Islamic TV OS")));
                if !ours {
                    continue;
                }
                let saved = library.join("SaveData/wpdata").join(name);
                for entry in fs::read_dir(saved).into_iter().flatten().flatten() {
                    let file = entry.path().join("LivelyProperties.json");
                    let Ok(time) = fs::metadata(&file).and_then(|m| m.modified()) else { continue };
                    let newer = best.as_ref().is_none_or(|(t, _)| time > *t);
                    if newer && read_json(&file).is_some_and(|p| p.get("style").is_some()) {
                        best = Some((time, file));
                    }
                }
            }
        }
    }
    best.map(|(_, file)| file)
}

fn current_file() -> Option<PathBuf> {
    if !cfg!(target_os = "windows") {
        return None;
    }
    settings_file(Path::new(&std::env::var_os("LOCALAPPDATA")?))
}

fn values(file: &Path) -> Option<Map<String, Value>> {
    let all = read_json(file)?;
    Some(
        NAMES
            .iter()
            .filter_map(|n| Some((n.to_string(), all.get(n)?.get("value")?.clone())))
            .collect(),
    )
}

/// The command-line form of a value, only if it fits the control the wallpaper declares.
fn argument(all: &Value, name: &str, value: &Value) -> Result<String, String> {
    let control = NAMES.contains(&name).then(|| &all[name]).ok_or("Unknown wallpaper setting")?;
    let text = match control["type"].as_str() {
        Some("dropdown") => value
            .as_u64()
            .filter(|i| (*i as usize) < control["items"].as_array().map_or(0, Vec::len))
            .map(|i| i.to_string()),
        Some("checkbox") => value.as_bool().map(|b| b.to_string()),
        Some("textbox") => value
            .as_str()
            .filter(|s| !s.is_empty() && s.len() <= 40 && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_'))
            .map(str::to_owned),
        _ => None,
    };
    text.map(|t| format!("{name}={t}")).ok_or_else(|| "Invalid wallpaper setting".into())
}

fn hidden(program: impl AsRef<std::ffi::OsStr>) -> Command {
    #[allow(unused_mut)]
    let mut command = Command::new(program);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    command
}

fn running_lively() -> Result<PathBuf, String> {
    let output = hidden("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-Command", "[Console]::OutputEncoding=[Text.Encoding]::UTF8; (Get-Process Lively -ErrorAction SilentlyContinue | Select-Object -First 1).Path"])
        .output()
        .map_err(|e| e.to_string())?;
    let path = PathBuf::from(String::from_utf8_lossy(&output.stdout).trim());
    let named = path.file_name().is_some_and(|n| n.eq_ignore_ascii_case("Lively.exe"));
    if named && path.is_absolute() { Ok(path) } else { Err("Lively Wallpaper is not running".into()) }
}

/// Lively accepts one command at a time and can drop one that follows another closely, so each is confirmed.
fn change(name: &str, value: &Value) -> Result<(), String> {
    let mut lively = CHANGE.lock().map_err(|_| "Wallpaper settings unavailable")?;
    let file = current_file().ok_or("The live wallpaper is not on screen")?;
    let all = read_json(&file).ok_or("Could not read the wallpaper settings")?;
    let argument = argument(&all, name, value)?;
    for _ in 0..4 {
        if lively.as_ref().is_none_or(|p| !p.exists()) {
            *lively = Some(running_lively()?);
        }
        let sent = hidden(lively.as_ref().unwrap()).args(["setprop", "--property", &argument]).status();
        if !sent.is_ok_and(|s| s.success()) {
            *lively = None; // Lively was updated or closed: look for it again
        }
        for _ in 0..12 {
            std::thread::sleep(Duration::from_millis(100));
            if values(&file).is_some_and(|v| v.get(name) == Some(value)) {
                return Ok(());
            }
        }
    }
    Err("Lively Wallpaper did not accept the change".into())
}

pub fn ready() -> bool {
    current_file().is_some()
}

/// Must run off the main thread: creating a window from a menu or a synchronous command deadlocks WebView2.
pub fn open(app: &AppHandle, title: &str) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(LABEL) {
        window.unminimize().map_err(|e| e.to_string())?;
        return window.set_focus().map_err(|e| e.to_string());
    }
    // The page runs the wallpaper's own code, so it keeps separate storage and never touches the main app's settings.
    let storage = app.path().app_local_data_dir().map_err(|e| e.to_string())?.join(LABEL);
    WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("wallpaper-settings.html".into()))
        .data_directory(storage)
        .incognito(true)
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .title(title)
        .inner_size(1000.0, 790.0)
        .min_inner_size(640.0, 520.0)
        .background_color(tauri::window::Color(8, 18, 38, 255))
        .center()
        .build()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn wallpaper_ready(window: WebviewWindow) -> bool {
    window.label() == "main" && ready()
}

#[tauri::command]
pub async fn open_wallpaper_settings(window: WebviewWindow, app: AppHandle, title: String) -> Result<(), String> {
    if window.label() != "main" {
        return Err("forbidden".into());
    }
    open(&app, title.trim())
}

#[tauri::command]
pub fn wallpaper_values(window: WebviewWindow) -> Result<Map<String, Value>, String> {
    if window.label() != LABEL {
        return Err("forbidden".into());
    }
    current_file().and_then(|f| values(&f)).ok_or_else(|| "The live wallpaper is not on screen".into())
}

#[tauri::command]
pub async fn set_wallpaper_value(window: WebviewWindow, name: String, value: Value) -> Result<(), String> {
    if window.label() != LABEL {
        return Err("forbidden".into());
    }
    tauri::async_runtime::spawn_blocking(move || change(&name, &value))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn close_wallpaper_settings(window: WebviewWindow) -> Result<(), String> {
    if window.label() != LABEL {
        return Err("forbidden".into());
    }
    window.close().map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn put(path: &Path, value: Value) {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, format!("\u{feff}{value}")).unwrap();
    }

    #[test]
    fn finds_only_our_wallpaper_on_screen() {
        let local = std::env::temp_dir().join(format!("itv-lively-{}", std::process::id()));
        let _ = fs::remove_dir_all(&local);
        let base = local.join("Packages/123.LivelyWallpaper_x/LocalCache/Local/Lively Wallpaper");
        assert_eq!(settings_file(&local), None);
        let plain = |name: &str| json!([{ "LivelyInfoPath": local.join("Lively Wallpaper/Library/wallpapers").join(name) }]);
        for (name, title) in [("a.a", "Fluids"), ("b.b", "Islamic TV OS — Live Prayer & Ayah Wallpaper"), ("c.c", "Islamic TV OS")] {
            put(&base.join("Library/wallpapers").join(name).join("LivelyInfo.json"), json!({ "Title": title }));
        }
        let saved = |name: &str| base.join("Library/SaveData/wpdata").join(name).join("1/LivelyProperties.json");
        put(&saved("a.a"), json!({ "style": { "value": 0 } }));
        put(&saved("b.b"), json!({ "style": { "value": 1 }, "city": { "value": "auto" }, "other": { "value": 3 } }));
        put(&saved("c.c"), json!({ "theme": { "value": 1 } })); // a wallpaper from before the two styles
        for (shown, expected) in [("a.a", None), ("b.b", Some(saved("b.b"))), ("c.c", None)] {
            put(&base.join("WallpaperLayout.json"), plain(shown));
            assert_eq!(settings_file(&local), expected, "{shown}");
        }
        let read = values(&saved("b.b")).unwrap();
        assert_eq!(Value::Object(read), json!({ "style": 1, "city": "auto" }));
        fs::remove_dir_all(&local).unwrap();
    }

    #[test]
    fn sends_only_values_the_control_allows() {
        let all = json!({ "style": { "type": "dropdown", "items": ["a", "b"] }, "panels": { "type": "checkbox" }, "city": { "type": "textbox" }, "evil": { "type": "checkbox" } });
        assert_eq!(argument(&all, "style", &json!(1)).unwrap(), "style=1");
        assert_eq!(argument(&all, "panels", &json!(false)).unwrap(), "panels=false");
        assert_eq!(argument(&all, "city", &json!("new-york")).unwrap(), "city=new-york");
        for (name, value) in [("style", json!(2)), ("style", json!(-1)), ("style", json!("1")), ("panels", json!(1)), ("city", json!("a b")), ("city", json!("x\" --y")), ("city", json!("")), ("evil", json!(true)), ("theme", json!(0))] {
            assert!(argument(&all, name, &value).is_err(), "{name} {value}");
        }
    }
}
