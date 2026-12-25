#[cfg(target_os = "windows")]
mod backdrop;
mod updater;
mod wallpaper;

use std::fs;
use std::io::{ErrorKind, Read, Write};
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr, TcpStream, UdpSocket};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::{de::DeserializeOwned, Deserialize, Serialize};
use tauri::{
    image::Image,
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::{NewWindowResponse, PageLoadEvent},
    AppHandle, Emitter, Manager, State, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    WindowEvent, Wry,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_notification::NotificationExt;

const TRAY_ID: &str = "main-tray";
const TRAY_HIDDEN: &str = "desktop:tray-hidden";
static QUITTING: AtomicBool = AtomicBool::new(false);
static MAIN_HIDDEN: AtomicBool = AtomicBool::new(false);
static DISCOVERY: Mutex<()> = Mutex::new(());
static TV_FILE: Mutex<()> = Mutex::new(());
const SAVED_TVS: &str = "saved-tvs.json";
const PREFS: &str = "desktop-prefs.json";

fn read_config<T: DeserializeOwned + Default>(app: &AppHandle, file: &str) -> Result<T, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    match fs::read(dir.join(file)) {
        Ok(bytes) => serde_json::from_slice(&bytes).map_err(|e| e.to_string()),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(T::default()),
        Err(e) => Err(e.to_string()),
    }
}

// Callers serialize writes per file. Replace only after the entire JSON was written.
fn write_config(app: &AppHandle, file: &str, value: &impl Serialize) -> Result<(), String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let tmp = dir.join(format!("{file}.tmp"));
    let bytes = serde_json::to_vec(value).map_err(|e| e.to_string())?;
    fs::write(&tmp, bytes).map_err(|e| e.to_string())?;
    fs::rename(tmp, dir.join(file)).map_err(|e| e.to_string())
}

#[derive(Clone, Deserialize, PartialEq, Serialize)]
#[serde(default, rename_all = "camelCase")]
struct DesktopPrefs {
    close_to_tray: bool,
    autostart: bool,
    lang: String,
    seen_close_hint: bool,
    wallpaper: bool,
}

impl Default for DesktopPrefs {
    fn default() -> Self {
        Self {
            close_to_tray: true,
            autostart: false,
            lang: "en".into(),
            seen_close_hint: false,
            wallpaper: false,
        }
    }
}

struct TrayState {
    prefs: Mutex<DesktopPrefs>,
    next_prayer: MenuItem<Wry>,
    show: MenuItem<Wry>,
    fullscreen: MenuItem<Wry>,
    autostart: CheckMenuItem<Wry>,
    wallpaper: MenuItem<Wry>,
    wallpaper_shown: CheckMenuItem<Wry>,
    quit: MenuItem<Wry>,
}

/// WebView2 answers "in use" (0x800700AA) while the last browser process of the same storage is still closing, for
/// example when the program restarts after an update, and 0x8007139F when that one had other browser arguments.
/// Without another try the whole program would end there. On a busy computer the old one needs more than ten seconds.
fn create_window(make: impl Fn() -> tauri::Result<WebviewWindow>) -> Result<WebviewWindow, String> {
    for _ in 0..120 {
        match make().map_err(|e| e.to_string()) {
            Err(e) if e.contains("0x800700AA") || e.contains("0x8007139F") => std::thread::sleep(Duration::from_millis(250)),
            result => return result,
        }
    }
    make().map_err(|e| e.to_string())
}

fn main_window(app: &AppHandle) -> Result<WebviewWindow, String> {
    app.get_webview_window("main")
        .ok_or_else(|| "Main window unavailable".to_string())
}

fn apply_main_webview_hidden(window: &WebviewWindow, hidden: bool) {
    #[cfg(target_os = "windows")]
    {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
        };
        use windows::core::Interface;
        let _ = window.with_webview(move |view| unsafe {
            let controller = view.controller();
            let _ = controller.SetIsVisible(!hidden);
            if let Ok(page) = controller.CoreWebView2().and_then(|p| p.cast::<ICoreWebView2_19>()) {
                let level = if hidden {
                    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
                } else {
                    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
                };
                let _ = page.SetMemoryUsageTargetLevel(level);
            }
        });
    }
    #[cfg(not(target_os = "windows"))]
    let _ = (window, hidden);
}

fn set_main_hidden(app: &AppHandle, window: &WebviewWindow, hidden: bool, force: bool) {
    let prev = MAIN_HIDDEN.swap(hidden, Ordering::SeqCst);
    if force || prev != hidden {
        apply_main_webview_hidden(window, hidden);
        report(app.emit(TRAY_HIDDEN, hidden).map_err(|e| e.to_string()));
    }
}

fn show_main(app: &AppHandle) -> Result<(), String> {
    let window = main_window(app)?;
    set_main_hidden(app, &window, false, true);
    window.show().map_err(|e| e.to_string())?;
    window.unminimize().map_err(|e| e.to_string())?;
    window.set_focus().map_err(|e| e.to_string())
}

fn do_hide_to_tray(app: &AppHandle) -> Result<(), String> {
    let window = main_window(app)?;
    window.hide().map_err(|e| e.to_string())?;
    set_main_hidden(app, &window, true, true);
    Ok(())
}

#[tauri::command]
fn hide_to_tray(window: WebviewWindow, app: AppHandle) -> Result<(), String> {
    if window.label() != "main" {
        return Err("forbidden".into());
    }
    do_hide_to_tray(&app)
}

fn do_toggle_fullscreen(app: &AppHandle) -> Result<bool, String> {
    let window = main_window(app)?;
    let fullscreen = !window.is_fullscreen().map_err(|e| e.to_string())?;
    window
        .set_fullscreen(fullscreen)
        .map_err(|e| e.to_string())?;
    Ok(fullscreen)
}

#[tauri::command]
fn toggle_fullscreen(window: WebviewWindow, app: AppHandle) -> Result<bool, String> {
    if window.label() != "main" {
        return Err("forbidden".into());
    }
    do_toggle_fullscreen(&app)
}

#[tauri::command]
fn send_prayer_notification(
    window: WebviewWindow,
    app: AppHandle,
    title: String,
    body: String,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("forbidden".into());
    }
    app.notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn update_tray_status(
    window: WebviewWindow,
    app: AppHandle,
    state: State<'_, TrayState>,
    next_prayer: String,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("forbidden".into());
    }
    state
        .next_prayer
        .set_text(&next_prayer)
        .map_err(|e| e.to_string())?;
    let product = tray_labels(&current_prefs(&state)?.lang).product;
    app.tray_by_id(TRAY_ID)
        .ok_or("Tray icon unavailable")?
        .set_tooltip(Some(format!("{product} — {next_prayer}")))
        .map_err(|e| e.to_string())
}

#[derive(Clone, Serialize)]
struct DiscoveredTv {
    ip: String,
    name: String,
    version: String,
    model: String,
    mac: String,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct SavedTv {
    host: String,
    name: String,
    mac: String,
    last_seen: u64,
}

fn private_host(host: &str) -> Result<Ipv4Addr, String> {
    let host = host.trim();
    host.strip_suffix(":8085")
        .unwrap_or(host)
        .parse::<Ipv4Addr>()
        .ok()
        .filter(Ipv4Addr::is_private)
        .ok_or_else(|| "Enter a private LAN IPv4 address".into())
}

fn normalize_mac(mac: &str) -> Result<String, String> {
    let mac = mac.trim().to_ascii_uppercase().replace('-', ":");
    let mac = if mac.len() == 12 && mac.bytes().all(|b| b.is_ascii_hexdigit()) {
        (0..6)
            .map(|i| &mac[2 * i..2 * i + 2])
            .collect::<Vec<_>>()
            .join(":")
    } else {
        mac
    };
    let bytes = mac_octets(&mac)?;
    if bytes == [0; 6] || bytes == [0xff; 6] {
        return Err("Invalid TV MAC address".into());
    }
    Ok(mac)
}

fn remember_tv(list: &mut Vec<SavedTv>, host: String, name: &str, mac: String) -> SavedTv {
    // A health check can temporarily omit the MAC. Keep the last known value.
    let previous = list.iter().find(|tv| tv.host == host);
    let mac = if mac.is_empty() {
        previous.map(|tv| tv.mac.clone()).unwrap_or_default()
    } else {
        mac
    };
    let name = if name.trim().is_empty() {
        previous
            .map(|tv| tv.name.clone())
            .unwrap_or_else(|| format!("LG TV ({host})"))
    } else {
        name.trim().chars().take(100).collect()
    };
    // A DHCP lease change should move the TV, not leave an obsolete wake target.
    list.retain(|tv| tv.host != host && (mac.is_empty() || tv.mac != mac));
    let saved = SavedTv {
        host,
        name,
        mac,
        last_seen: SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64,
    };
    list.insert(0, saved.clone());
    list.truncate(64);
    saved
}

fn cache_discovery(app: &AppHandle, found: &mut [DiscoveredTv]) -> Result<(), String> {
    if found.is_empty() {
        return Ok(());
    }
    let _guard = TV_FILE.lock().map_err(|_| "TV cache unavailable")?;
    let mut list: Vec<SavedTv> = read_config(app, SAVED_TVS)?;
    for tv in found {
        let mac = normalize_mac(&tv.mac).unwrap_or_default();
        // A scan (or wake) can complete after removal. Only refresh existing
        // entries here. The main window saves newly accepted TVs via save_tv_mac.
        if list
            .iter()
            .any(|saved| saved.host == tv.ip || (!mac.is_empty() && saved.mac == mac))
        {
            tv.mac = remember_tv(&mut list, tv.ip.clone(), &tv.name, mac).mac;
        }
    }
    write_config(app, SAVED_TVS, &list)
}

#[tauri::command]
fn get_saved_tvs(window: WebviewWindow, app: AppHandle) -> Result<Vec<SavedTv>, String> {
    if window.label() != "main" {
        return Err("forbidden".into());
    }
    let _guard = TV_FILE.lock().map_err(|_| "TV cache unavailable")?;
    read_config(&app, SAVED_TVS)
}

#[tauri::command]
fn forget_saved_tv(window: WebviewWindow, app: AppHandle, host: String) -> Result<(), String> {
    if window.label() != "main" {
        return Err("forbidden".into());
    }
    let host = private_host(&host)?.to_string();
    let _guard = TV_FILE.lock().map_err(|_| "TV cache unavailable")?;
    let mut list: Vec<SavedTv> = read_config(&app, SAVED_TVS)?;
    list.retain(|tv| tv.host != host);
    write_config(&app, SAVED_TVS, &list)
}

#[tauri::command]
fn save_tv_mac(
    window: WebviewWindow,
    app: AppHandle,
    host: String,
    name: Option<String>,
    mac: String,
) -> Result<SavedTv, String> {
    if window.label() != "main" {
        return Err("forbidden".into());
    }
    let host = private_host(&host)?.to_string();
    let mac = normalize_mac(&mac)?;
    let _guard = TV_FILE.lock().map_err(|_| "TV cache unavailable")?;
    let mut list: Vec<SavedTv> = read_config(&app, SAVED_TVS)?;
    let tv = remember_tv(&mut list, host, name.as_deref().unwrap_or_default(), mac);
    write_config(&app, SAVED_TVS, &list)?;
    Ok(tv)
}

fn detect_local_ipv4() -> Option<Ipv4Addr> {
    // UDP connect selects a route locally. No packets are sent.
    // Probe public routes first so the OS default gateway picks the real LAN adapter
    // instead of WSL2/Docker/Hyper-V virtual subnets (172.x / 10.x).
    for (target, port) in [
        (Ipv4Addr::new(1, 1, 1, 1), 80),
        (Ipv4Addr::new(8, 8, 8, 8), 80),
        (Ipv4Addr::new(192, 168, 0, 1), 80),
        (Ipv4Addr::new(10, 0, 0, 1), 80),
        (Ipv4Addr::new(172, 16, 0, 1), 80),
    ] {
        let sock = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)).ok()?;
        if sock.connect((target, port)).is_ok() {
            if let IpAddr::V4(local) = sock.local_addr().ok()?.ip() {
                if local.is_private() {
                    return Some(local);
                }
            }
        }
    }
    None
}

fn probe_tv(ip: Ipv4Addr, deadline: Instant) -> Option<DiscoveredTv> {
    let addr = SocketAddr::new(IpAddr::V4(ip), 8085);
    let deadline = deadline.min(Instant::now() + Duration::from_millis(800));
    let left = || {
        deadline
            .checked_duration_since(Instant::now())
            .filter(|d| !d.is_zero())
    };
    let mut stream = TcpStream::connect_timeout(&addr, left()?).ok()?;
    stream.set_write_timeout(Some(left()?)).ok()?;
    let req = format!("GET /api/health HTTP/1.0\r\nHost: {ip}:8085\r\nConnection: close\r\n\r\n");
    stream.write_all(req.as_bytes()).ok()?;
    let mut buf = [0u8; 8192];
    let mut total = 0;
    while total < buf.len() {
        stream.set_read_timeout(Some(left()?)).ok()?;
        match stream.read(&mut buf[total..]).ok()? {
            0 => break,
            n => total += n,
        }
    }
    let resp = std::str::from_utf8(&buf[..total]).ok()?;
    let (headers, body) = resp.split_once("\r\n\r\n")?;
    if headers.lines().next()?.split_whitespace().nth(1)? != "200" {
        return None;
    }
    let val: serde_json::Value = serde_json::from_str(body.trim()).ok()?;
    if val.get("ok").and_then(|v| v.as_bool()) != Some(true) {
        return None;
    }
    let is_companion = val.get("audioBackend").is_some()
        || val.get("uiVersion").is_some()
        || val.get("roomName").is_some();
    if !is_companion {
        return None;
    }
    let name = ["roomName", "name"]
        .iter()
        .filter_map(|key| val.get(key)?.as_str())
        .map(str::trim)
        .find(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| format!("LG TV ({ip})"));
    let version = val
        .get("version")
        .or_else(|| val.get("uiVersion"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let mac = val
        .get("mac")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("")
        .to_string();
    Some(DiscoveredTv {
        ip: ip.to_string(),
        name,
        version,
        model: val
            .get("model")
            .or_else(|| val.get("modelName"))
            .and_then(|v| v.as_str())
            .unwrap_or_default()
            .to_string(),
        mac,
    })
}

#[tauri::command]
async fn discover_tvs(window: WebviewWindow) -> Result<Vec<DiscoveredTv>, String> {
    if window.label() != "main" {
        return Err("Discovery requires the main window".into());
    }
    let app = window.app_handle().clone();
    tauri::async_runtime::spawn_blocking(move || {
        // An overlapping refresh must not create another pool of probing threads.
        let Ok(_guard) = DISCOVERY.try_lock() else {
            return Vec::new();
        };
        let Some(local) = detect_local_ipv4() else {
            return Vec::new();
        };
        let [a, b, c, _] = local.octets();
        let found: Mutex<Vec<DiscoveredTv>> = Mutex::new(Vec::new());
        let hosts: Vec<Ipv4Addr> = (1u8..=254u8)
            .map(|d| Ipv4Addr::new(a, b, c, d))
            .filter(|ip| *ip != local)
            .collect();
        std::thread::scope(|scope| {
            // At most 32 workers for the 253 other hosts on this /24.
            for chunk in hosts.chunks(8) {
                let found_ref = &found;
                scope.spawn(move || {
                    for &ip in chunk {
                        let deadline = Instant::now() + Duration::from_millis(800);
                        if let Some(tv) = probe_tv(ip, deadline) {
                            if let Ok(mut guard) = found_ref.lock() {
                                guard.push(tv);
                            }
                        }
                    }
                });
            }
        });
        let mut list = found.into_inner().unwrap_or_default();
        list.sort_by(|x, y| x.ip.cmp(&y.ip));
        report(cache_discovery(&app, &mut list));
        list
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
async fn discover_lan_tvs(window: WebviewWindow) -> Result<Vec<DiscoveredTv>, String> {
    discover_tvs(window).await
}

fn mac_octets(mac: &str) -> Result<[u8; 6], String> {
    let invalid = "Enter six hexadecimal MAC bytes separated by colons or hyphens";
    let separator = match mac.as_bytes().get(2) {
        Some(b':') => ':',
        Some(b'-') => '-',
        _ => return Err(invalid.into()),
    };
    let mut bytes = [0u8; 6];
    let mut parts = mac.split(separator);
    for byte in &mut bytes {
        let part = parts.next().ok_or(invalid)?;
        if part.len() != 2 || !part.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err(invalid.into());
        }
        *byte = u8::from_str_radix(part, 16).map_err(|_| invalid)?;
    }
    if parts.next().is_some() {
        return Err(invalid.into());
    }
    Ok(bytes)
}

fn wake_packet(mac: &str) -> Result<[u8; 102], String> {
    let bytes = mac_octets(mac)?;
    let mut packet = [0xff; 102];
    for chunk in packet[6..].chunks_exact_mut(6) {
        chunk.copy_from_slice(&bytes);
    }
    Ok(packet)
}

fn is_disallowed_ipv4(ip: Ipv4Addr) -> bool {
    let o = ip.octets();
    o[0] == 0
        || ip.is_private()
        || ip.is_loopback()
        || ip.is_link_local()
        || ip.is_broadcast()
        || ip.is_unspecified()
        || ip.is_multicast()
        || (o[0] == 100 && (o[1] & 0xc0) == 64)
}

fn is_disallowed_ipv6(ip: Ipv6Addr) -> bool {
    let seg0 = ip.segments()[0];
    if ip.is_loopback()
        || ip.is_unspecified()
        || ip.is_multicast()
        || (seg0 & 0xfe00) == 0xfc00
        || (seg0 & 0xffc0) == 0xfe80
    {
        return true;
    }
    ip.to_ipv4_mapped().is_some_and(is_disallowed_ipv4)
        || ip.to_ipv4().is_some_and(is_disallowed_ipv4)
}

fn validate_external_url(url: &str) -> Result<(), String> {
    if !url.starts_with("https://") || url.len() > 2048 {
        return Err("Only HTTPS URLs up to 2048 bytes are allowed".into());
    }
    if url.chars().any(|c| {
        c.is_whitespace()
            || c.is_control()
            // '&' is allowed: query strings need it, and the URL is passed as one argv entry, never through a shell.
            || matches!(c, '"' | '\'' | '`' | '$' | '|' | ';' | '<' | '>')
    }) {
        return Err("URL contains disallowed characters".into());
    }
    let parsed = Url::parse(url).map_err(|_| "Invalid URL".to_string())?;
    if parsed.scheme() != "https" || !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("Only plain HTTPS URLs are allowed".into());
    }
    let host = parsed
        .host_str()
        .filter(|h| !h.is_empty())
        .ok_or("URL host missing")?
        .to_ascii_lowercase();
    let trimmed_host = host.trim_end_matches('.');
    if trimmed_host == "localhost"
        || trimmed_host.ends_with(".localhost")
        || trimmed_host.ends_with(".local")
    {
        return Err("Local network hosts are not allowed".into());
    }
    if let Ok(v4) = trimmed_host.parse::<Ipv4Addr>() {
        if is_disallowed_ipv4(v4) {
            return Err("LAN and loopback IP addresses are not allowed".into());
        }
    } else if trimmed_host.starts_with('[') && trimmed_host.ends_with(']') {
        let inner = &trimmed_host[1..trimmed_host.len() - 1];
        let v6 = inner
            .parse::<Ipv6Addr>()
            .map_err(|_| "Invalid IPv6 host".to_string())?;
        if is_disallowed_ipv6(v6) {
            return Err("LAN and loopback IPv6 addresses are not allowed".into());
        }
    } else if !trimmed_host.contains('.') {
        return Err("Single-label hosts are not allowed".into());
    }
    Ok(())
}

#[tauri::command]
fn open_external_url(window: WebviewWindow, url: String) -> Result<(), String> {
    if window.label() != "main" {
        return Err("forbidden".into());
    }
    validate_external_url(&url)?;
    #[cfg(target_os = "windows")]
    let spawn_res = Command::new("rundll32")
        .args(["url.dll,FileProtocolHandler", &url])
        .spawn();
    #[cfg(target_os = "macos")]
    let spawn_res = Command::new("open").arg(&url).spawn();
    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    let spawn_res = Command::new("xdg-open").arg(&url).spawn();
    spawn_res
        .map(|_| ())
        .map_err(|e| format!("Failed to launch browser: {e}"))
}

#[cfg(test)]
mod tests {
    use std::net::Ipv4Addr;

    use super::{
        first_supported_lang, initial_lang, normalize_lang, normalize_mac, private_host,
        remember_tv, tray_labels, validate_external_url, wake_packet, DesktopPrefs, SavedTv,
        WakeStatus, TRAY_LANGS,
    };

    #[test]
    fn saved_tv_survives_missing_mac_restart_and_changed_lease() {
        let parts = ["02", "AB", "01", "02", "03", "04"];
        let mac = normalize_mac(&parts.concat()).unwrap();
        assert_eq!(mac, parts.join(":"));
        assert_eq!(normalize_mac(&parts.join("-").to_lowercase()).unwrap(), mac);
        for invalid in [["00"; 6], ["FF"; 6]] {
            assert!(normalize_mac(&invalid.join(":")).is_err());
        }
        assert!(private_host("localhost").is_err());
        assert!(private_host("203.0.113.1").is_err());
        let address = Ipv4Addr::new(10, 0, 0, 2);
        let host = private_host(&format!("{address}:8085")).unwrap().to_string();
        let mut list = Vec::new();
        remember_tv(&mut list, host.clone(), "Room", mac.clone());
        let json = serde_json::to_value(list).unwrap();
        assert!(json[0]["lastSeen"].is_u64());
        let mut restored: Vec<SavedTv> = serde_json::from_value(json).unwrap();
        let tv = remember_tv(&mut restored, host, "", String::new());
        assert_eq!(tv.name, "Room");
        assert_eq!(tv.mac, mac);
        let changed = Ipv4Addr::new(10, 0, 0, 3).to_string();
        remember_tv(&mut restored, changed.clone(), "Room", mac);
        assert_eq!(restored.len(), 1);
        assert_eq!(restored[0].host, changed);
    }

    #[test]
    fn desktop_contract_uses_camel_case_and_safe_defaults() {
        let prefs: DesktopPrefs = serde_json::from_str("{}").unwrap();
        assert!(prefs.close_to_tray && !prefs.seen_close_hint && !prefs.wallpaper);
        assert_ne!(tray_labels("ar"), tray_labels("en"));
        let json = serde_json::to_value(prefs).unwrap();
        assert_eq!(json["closeToTray"], true);
        assert_eq!(json["seenCloseHint"], false);
        let timeout = WakeStatus {
            woken: false,
            reachable: false,
            timed_out: true,
            error: Some("timeout".into()),
        };
        assert_eq!(serde_json::to_value(timeout).unwrap()["timedOut"], true);
    }

    #[test]
    fn tray_supports_all_15_languages_and_resolves_first_run_language() {
        assert_eq!(TRAY_LANGS.len(), 15);
        for &code in &TRAY_LANGS {
            let labels = tray_labels(code);
            for text in [
                labels.product,
                labels.show,
                labels.fullscreen,
                labels.startup,
                labels.quit,
                labels.syncing,
                labels.wallpaper,
                labels.wallpaper_shown,
                labels.close_hint,
            ] {
                assert!(!text.is_empty(), "empty label for {code}");
            }
            if code == "ar" {
                assert_eq!(labels.product, "الواجهة الإسلامية");
                assert!(labels.close_hint.contains("الواجهة الإسلامية"));
            } else {
                assert_eq!(labels.product, "Islamic TV OS");
                assert!(labels.close_hint.contains("Islamic TV OS"));
                if code != "en" {
                    assert_ne!(labels, tray_labels("en"), "{code} fell back to English");
                }
            }
        }
        assert_eq!(normalize_lang("ar-EG"), Some("ar"));
        assert_eq!(normalize_lang("FR_ca"), Some("fr"));
        assert_eq!(normalize_lang("zh-Hans-CN"), Some("zh"));
        assert_eq!(normalize_lang("ja-JP"), None);
        assert_eq!(first_supported_lang(["ja-JP", "ar-SA", "en-US"]), Some("ar"));
        assert_eq!(first_supported_lang(["ja-JP", "pt-BR"]), None);
        assert_eq!(initial_lang(Some("tr"), Some("ar"), Some("en-US")), "tr");
        assert_eq!(initial_lang(None, Some("ar"), Some("en-US")), "ar");
        assert_eq!(initial_lang(Some(""), Some("fr"), Some("de-DE")), "fr");
        assert_eq!(initial_lang(None, None, Some("ar-EG")), "ar");
        assert_eq!(initial_lang(None, None, Some("ja-JP")), "en");
        assert_eq!(initial_lang(None, None, None), "en");
        let _ = super::system_language();
    }

    #[test]
    fn validates_and_repeats_mac_without_network_access() {
        let parts = ["02", "aB", "01", "02", "03", "04"];
        for separator in [":", "-"] {
            let packet = wake_packet(&parts.join(separator)).unwrap();
            assert_eq!(&packet[..6], &[0xff; 6]);
            for chunk in packet[6..].chunks_exact(6) {
                assert_eq!(chunk, &[2, 0xab, 1, 2, 3, 4]);
            }
        }
        for invalid in [
            "",
            "02-ab",
            &format!("{}:04", parts[..5].join("-")),
            "02-ab-01-02-03-gg",
            &format!("{}-05", parts.join("-")),
        ] {
            assert!(wake_packet(invalid).is_err());
        }
    }

    #[test]
    fn studio_only_accepts_the_selected_companion_origin() {
        let host = Ipv4Addr::new(10, 0, 0, 2);
        let companion = super::Url::parse(&format!("http://{host}:8085/customize")).unwrap();
        let allowed = |path: &str| {
            super::studio_navigation_allowed(&companion, &companion.join(path).unwrap())
        };
        assert!(allowed("/settings?tab=home#status"));
        assert!(!allowed("http://localhost:8085/"));
        assert!(!allowed("https://example.com/"));
        assert!(!allowed(&format!("https://{host}:8085/")));
        assert!(!allowed(&format!("http://{host}:8086/")));
        assert!(!allowed(&format!("http://{}:8085/", Ipv4Addr::new(10, 0, 0, 3))));
        assert!(!allowed(&format!("http://user@{host}:8085/")));
        assert!(!allowed(&format!("blob:http://{host}:8085/id")));
    }

    #[test]
    fn broadcast_uses_interface_prefix_and_local_subnet_only() {
        let local = Ipv4Addr::new(10, 0, 2, 4);
        let tv = Ipv4Addr::new(10, 0, 2, 8);
        let directed = super::subnet_broadcast(local, 23, Some(tv));
        assert_eq!(directed, Some(Ipv4Addr::new(10, 0, 3, 255)));
        assert!(super::valid_broadcast(directed.unwrap(), directed));
        assert!(super::valid_broadcast(Ipv4Addr::BROADCAST, None));
        assert!(!super::valid_broadcast(tv, directed));
        assert!(!super::valid_broadcast(Ipv4Addr::new(10, 0, 2, 255), directed));
        assert_eq!(
            super::subnet_broadcast(local, 26, Some(tv)),
            Some(Ipv4Addr::new(10, 0, 2, 63))
        );
        assert_eq!(super::subnet_broadcast(local, 30, Some(tv)), None);
        for prefix in [0, 31, 32, 33] {
            assert_eq!(super::subnet_broadcast(local, prefix, None), None);
        }
    }

    #[test]
    fn validates_external_urls_strictly() {
        let local = Ipv4Addr::new(192, 168, 1, 20);
        assert!(validate_external_url("https://github.com/Islamicdevcoder/islamic-tv-os/releases").is_ok());
        assert!(validate_external_url("https://www.youtube.com/watch?v=dQw4w9WgXcQ").is_ok());
        assert!(validate_external_url("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123&index=2").is_ok());
        for bad in [
            "http://example.com",
            "file:///C:/Windows/System32/calc.exe",
            "javascript:alert(1)",
            "https://127.0.0.1/test",
            &format!("https://{local}:8085/customize"),
            &format!("https://{}/admin", Ipv4Addr::new(10, 0, 0, 1)),
            &format!("https://{}/", Ipv4Addr::new(172, 16, 0, 5)),
            "https://localhost/test",
            "https://my-tv.local/",
            "https://[::1]/",
            "https://[::ffff:127.0.0.1]/",
            &format!("https://[::ffff:{local}]/"),
            "https://[fe80::1]/",
            "https://example.com/a$b",
            "https://example.com/a|calc",
            "https://example.com/a;calc",
            "https://example.com/a b",
            "https://example.com/a\"b",
            "https://user:pass@example.com/",
        ] {
            assert!(validate_external_url(bad).is_err(), "expected err for {bad}");
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WakeStatus {
    woken: bool,
    reachable: bool,
    timed_out: bool,
    error: Option<String>,
}

// Read the prefix for the route-selected interface. A guessed /24 can
// deliver a magic packet to a unicast host on networks with a wider mask.
#[cfg(target_os = "windows")]
fn interface_prefix(local: Ipv4Addr) -> Option<u8> {
    use std::os::windows::process::CommandExt;
    let output = Command::new("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-Command"])
        .arg(format!("(Get-NetIPAddress -AddressFamily IPv4 -IPAddress '{local}').PrefixLength"))
        .creation_flags(0x08000000) // CREATE_NO_WINDOW
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    String::from_utf8(output.stdout).ok()?.trim().parse().ok()
}

#[cfg(target_os = "macos")]
fn interface_prefix(local: Ipv4Addr) -> Option<u8> {
    let output = Command::new("/sbin/ifconfig").arg("-a").output().ok()?;
    let text = String::from_utf8(output.stdout).ok()?;
    text.lines().find_map(|line| {
        let mut fields = line.split_whitespace();
        if fields.next()? != "inet" || fields.next()?.parse::<Ipv4Addr>().ok()? != local
            || fields.next()? != "netmask" {
            return None;
        }
        let mask = u32::from_str_radix(fields.next()?.strip_prefix("0x")?, 16).ok()?;
        Some(mask.leading_ones() as u8)
    })
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
fn interface_prefix(local: Ipv4Addr) -> Option<u8> {
    let output = Command::new("ip").args(["-o", "-4", "addr", "show"]).output().ok()?;
    let text = String::from_utf8(output.stdout).ok()?;
    text.lines().find_map(|line| {
        let (ip, prefix) = line.split_whitespace().nth(3)?.split_once('/')?;
        if ip.parse::<Ipv4Addr>().ok()? != local {
            return None;
        }
        prefix.parse().ok()
    })
}

fn subnet_broadcast(local: Ipv4Addr, prefix: u8, host: Option<Ipv4Addr>) -> Option<Ipv4Addr> {
    if !local.is_private() || !(1..=30).contains(&prefix) {
        return None;
    }
    let mask = u32::MAX << (32 - prefix);
    let network = u32::from(local) & mask;
    if host.is_some_and(|ip| u32::from(ip) & mask != network) {
        return None;
    }
    let broadcast = Ipv4Addr::from(network | !mask);
    broadcast.is_private().then_some(broadcast)
}

fn wake_broadcast(host: Option<Ipv4Addr>) -> Option<Ipv4Addr> {
    let local = if let Some(ip) = host {
        let socket = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)).ok()?;
        socket.connect((ip, 9)).ok()?;
        match socket.local_addr().ok()?.ip() {
            IpAddr::V4(local) => local,
            _ => return None,
        }
    } else {
        detect_local_ipv4()?
    };
    subnet_broadcast(local, interface_prefix(local)?, host)
}

fn valid_broadcast(ip: Ipv4Addr, directed: Option<Ipv4Addr>) -> bool {
    ip == Ipv4Addr::BROADCAST || Some(ip) == directed
}

fn send_wake(mac: &str, host: Option<Ipv4Addr>, broadcast_ip: Option<String>) -> Result<(), String> {
    let packet = wake_packet(mac)?;
    let mut targets = vec![(Ipv4Addr::BROADCAST, 9u16), (Ipv4Addr::BROADCAST, 7)];
    let directed = wake_broadcast(host);
    if let Some(address) = broadcast_ip {
        let ip = address.parse::<Ipv4Addr>().map_err(|_| "Invalid broadcast address")?;
        if !valid_broadcast(ip, directed) {
            return Err("Use the local subnet broadcast or the limited broadcast".into());
        }
    }
    if let Some(ip) = directed {
        targets.push((ip, 9));
    }
    let socket = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)).map_err(|e| e.to_string())?;
    socket.set_broadcast(true).map_err(|e| e.to_string())?;
    socket.set_nonblocking(true).map_err(|e| e.to_string())?;
    let mut sent = 0;
    for target in targets {
        if matches!(socket.send_to(&packet, target), Ok(102)) {
            sent += 1;
        }
    }
    if sent == 0 {
        return Err("Could not send Wake-on-LAN packets".into());
    }
    Ok(())
}

fn wake_and_wait(
    app: &AppHandle,
    host: Option<String>,
    mac: Option<String>,
    broadcast_ip: Option<String>,
) -> Result<WakeStatus, String> {
    let deadline = Instant::now() + Duration::from_secs(20);
    let mut host = host.as_deref().map(private_host).transpose()?;
    let mut mac = mac
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(normalize_mac)
        .transpose()?;
    if host.is_none() || mac.is_none() {
        let _guard = TV_FILE.lock().map_err(|_| "TV cache unavailable")?;
        let list: Vec<SavedTv> = read_config(app, SAVED_TVS)?;
        if let Some(ip) = host {
            let address = ip.to_string();
            if let Some(tv) = list.iter().find(|tv| tv.host == address && !tv.mac.is_empty()) {
                mac = Some(normalize_mac(&tv.mac)?);
            }
        } else if let Some(ref address) = mac {
            if let Some(tv) = list.iter().find(|tv| &tv.mac == address) {
                host = Some(private_host(&tv.host)?);
            }
        }
    }
    let mac = mac.ok_or("No saved MAC address. Discover the TV while it is on.")?;
    let Some(ip) = host else {
        // Preserve legacy MAC-only calls without claiming the TV responded.
        send_wake(&mac, None, broadcast_ip)?;
        return Err("Wake signal sent, but no TV host was available to verify it".into());
    };
    let mut sent = false;
    while Instant::now() < deadline {
        if let Some(mut tv) = probe_tv(ip, deadline) {
            if let Ok(actual) = normalize_mac(&tv.mac) {
                if actual != mac {
                    return Err("Another TV is using this address. Discover TVs again.".into());
                }
            } else {
                tv.mac = mac.clone();
            }
            report(cache_discovery(app, std::slice::from_mut(&mut tv)));
            return Ok(WakeStatus {
                woken: sent,
                reachable: true,
                timed_out: false,
                error: None,
            });
        }
        if !sent {
            send_wake(&mac, Some(ip), broadcast_ip.clone())?;
            sent = true;
        }
        let left = deadline.saturating_duration_since(Instant::now());
        std::thread::sleep(left.min(Duration::from_secs(1)));
    }
    Ok(WakeStatus {
        woken: false,
        reachable: false,
        timed_out: true,
        error: Some("TV did not respond within 20 seconds. Check Mobile TV On and retry.".into()),
    })
}

#[tauri::command]
async fn wake_tv(
    window: WebviewWindow,
    app: AppHandle,
    host: Option<String>,
    mac: Option<String>,
    broadcast_ip: Option<String>,
) -> Result<WakeStatus, String> {
    if window.label() != "main" {
        return Err("Wake-on-LAN requires the main window".into());
    }
    let result = tauri::async_runtime::spawn_blocking(move || {
        wake_and_wait(&app, host, mac, broadcast_ip)
    })
    .await
    .map_err(|e| e.to_string())?;
    Ok(result.unwrap_or_else(|error| WakeStatus {
        woken: false,
        reachable: false,
        timed_out: false,
        error: Some(error),
    }))
}

fn studio_navigation_allowed(companion: &Url, next: &Url) -> bool {
    next.scheme() == "http"
        && next.origin() == companion.origin()
        && next.username().is_empty()
        && next.password().is_none()
}

#[tauri::command]
async fn open_tv_studio(
    app: AppHandle,
    window: WebviewWindow,
    ip: String,
    title: Option<String>,
) -> Result<bool, String> {
    if window.label() != "main" {
        return Err("Studio requires the main window".into());
    }
    let parsed_ip: Ipv4Addr = ip
        .trim()
        .parse()
        .map_err(|_| "Enter a valid local IPv4 address".to_string())?;
    if !parsed_ip.is_private() {
        return Err("Only private LAN IPv4 addresses are allowed".into());
    }
    let win_title = title
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
        .unwrap_or_else(|| format!("TV Remote — {parsed_ip}"));
    let url = Url::parse(&format!("http://{parsed_ip}:8085/customize"))
        .map_err(|e| e.to_string())?;
    // A window's navigation policy stays bound to its TV for its entire lifetime.
    let label = format!("tv-studio-{}", u32::from(parsed_ip));
    if let Some(existing) = app.get_webview_window(&label) {
        existing.navigate(url).map_err(|e| e.to_string())?;
        existing.set_title(&win_title).map_err(|e| e.to_string())?;
        existing.show().map_err(|e| e.to_string())?;
        existing.unminimize().map_err(|e| e.to_string())?;
        existing.set_focus().map_err(|e| e.to_string())?;
        return Ok(true);
    }
    let companion = url.clone();
    // WebView2 refuses a second window that shares the main window's storage but not its browser arguments (0x8007139F).
    let arguments = app.config().app.windows.first().and_then(|w| w.additional_browser_args.clone());
    WebviewWindowBuilder::new(&app, label, WebviewUrl::External(url))
        .additional_browser_args(arguments.as_deref().unwrap_or_default())
        .on_navigation(move |next| studio_navigation_allowed(&companion, next))
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .title(win_title)
        .inner_size(1120.0, 760.0)
        .min_inner_size(360.0, 620.0)
        .background_color(tauri::window::Color(8, 17, 31, 255))
        .center()
        .build()
        .map_err(|e| e.to_string())?;
    Ok(true)
}

#[tauri::command]
fn get_autostart(window: WebviewWindow, app: AppHandle) -> Result<bool, String> {
    if window.label() != "main" {
        return Err("forbidden".into());
    }
    app.autolaunch().is_enabled().map_err(|e| e.to_string())
}

fn set_os_autostart(
    app: &AppHandle,
    state: &TrayState,
    enabled: bool,
) -> Result<bool, String> {
    let manager = app.autolaunch();
    let change = if enabled {
        manager.enable()
    } else {
        manager.disable()
    };
    // Native check items toggle before the callback. Restore the OS value even on failure.
    let actual = manager.is_enabled().map_err(|e| e.to_string())?;
    state
        .autostart
        .set_checked(actual)
        .map_err(|e| e.to_string())?;
    change.map_err(|e| e.to_string())?;
    Ok(actual)
}

const TRAY_LANGS: [&str; 15] = [
    "ar", "en", "fr", "tr", "ur", "id", "bn", "ms", "ru", "de", "zh", "es", "fa", "hi", "sw",
];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct TrayLabels {
    product: &'static str,
    show: &'static str,
    fullscreen: &'static str,
    startup: &'static str,
    quit: &'static str,
    syncing: &'static str,
    wallpaper: &'static str,
    wallpaper_shown: &'static str,
    close_hint: &'static str,
}

fn normalize_lang(raw: &str) -> Option<&'static str> {
    let primary = raw
        .trim()
        .split(['-', '_', '.', '@'])
        .next()
        .unwrap_or("");
    TRAY_LANGS
        .iter()
        .copied()
        .find(|code| primary.eq_ignore_ascii_case(code))
}

fn first_supported_lang<'a>(tags: impl IntoIterator<Item = &'a str>) -> Option<&'static str> {
    tags.into_iter().find_map(normalize_lang)
}

#[cfg(target_os = "windows")]
fn system_language() -> Option<&'static str> {
    const MUI_LANGUAGE_NAME: u32 = 0x8;
    extern "system" {
        fn GetUserPreferredUILanguages(
            flags: u32,
            num_languages: *mut u32,
            buffer: *mut u16,
            buffer_len: *mut u32,
        ) -> i32;
    }
    unsafe {
        let mut count = 0u32;
        let mut len = 0u32;
        if GetUserPreferredUILanguages(
            MUI_LANGUAGE_NAME,
            &mut count,
            std::ptr::null_mut(),
            &mut len,
        ) == 0
            || len == 0
        {
            return None;
        }
        let mut buf = vec![0u16; len as usize];
        if GetUserPreferredUILanguages(MUI_LANGUAGE_NAME, &mut count, buf.as_mut_ptr(), &mut len)
            == 0
        {
            return None;
        }
        let tags: Vec<String> = buf
            .split(|&c| c == 0)
            .filter(|s| !s.is_empty())
            .map(String::from_utf16_lossy)
            .collect();
        first_supported_lang(tags.iter().map(String::as_str))
    }
}

#[cfg(not(target_os = "windows"))]
fn system_language() -> Option<&'static str> {
    for var in ["LC_ALL", "LC_MESSAGES", "LANG", "LANGUAGE"] {
        if let Ok(val) = std::env::var(var) {
            if let Some(code) = first_supported_lang(val.split(':')) {
                return Some(code);
            }
        }
    }
    None
}

fn saved_lang_field(app: &AppHandle, file: &str) -> Option<String> {
    let dir = app.path().app_config_dir().ok()?;
    let bytes = fs::read(dir.join(file)).ok()?;
    let val: serde_json::Value = serde_json::from_slice(&bytes).ok()?;
    val.get("lang")?.as_str().map(str::to_owned)
}

fn initial_lang(
    saved_prefs: Option<&str>,
    saved_home: Option<&str>,
    os_lang: Option<&str>,
) -> String {
    saved_prefs
        .and_then(normalize_lang)
        .or_else(|| saved_home.and_then(normalize_lang))
        .or_else(|| os_lang.and_then(normalize_lang))
        .unwrap_or("en")
        .to_string()
}

// Wording aligned with app/js/i18n.js (sl.show, dtFull, dtStartup, dtWallpaper, dtTray,
// pn.nextPrayer, wizWelcome) and tools/wallpaper/wallpaper-words.js across all 15 languages.
fn tray_labels(lang: &str) -> TrayLabels {
    match normalize_lang(lang).unwrap_or("en") {
        "ar" => TrayLabels {
            product: "الواجهة الإسلامية",
            show: "إظهار",
            fullscreen: "تبديل ملء الشاشة (F11)",
            startup: "التشغيل عند بدء النظام",
            quit: "خروج",
            syncing: "جارٍ تحديد الصلاة القادمة…",
            wallpaper: "إعدادات الخلفية",
            wallpaper_shown: "عرض الخلفية الحية",
            close_hint: "تستمر الواجهة الإسلامية في العمل في شريط النظام. اضغط على أيقونتها لإظهارها أو اختر «خروج» من قائمتها لإغلاقها.",
        },
        "fr" => TrayLabels {
            product: "Islamic TV OS",
            show: "Afficher",
            fullscreen: "Basculer en plein écran (F11)",
            startup: "Lancer au démarrage",
            quit: "Quitter",
            syncing: "Prochaine prière : synchronisation…",
            wallpaper: "Réglages du fond d’écran",
            wallpaper_shown: "Afficher le fond d’écran animé",
            close_hint: "Islamic TV OS reste actif dans la zone de notification. Cliquez sur son icône pour le rouvrir ou choisissez Quitter dans son menu.",
        },
        "tr" => TrayLabels {
            product: "Islamic TV OS",
            show: "Göster",
            fullscreen: "Tam ekranı aç veya kapat (F11)",
            startup: "Başlangıçta çalıştır",
            quit: "Çıkış",
            syncing: "Sıradaki namaz: eşitleniyor…",
            wallpaper: "Duvar kâğıdı ayarları",
            wallpaper_shown: "Canlı duvar kâğıdını göster",
            close_hint: "Islamic TV OS sistem tepsisinde çalışmaya devam ediyor. Yeniden açmak için simgesine tıklayın veya menüsünden Çıkış’ı seçin.",
        },
        "ur" => TrayLabels {
            product: "Islamic TV OS",
            show: "دکھائیں",
            fullscreen: "فل اسکرین موڈ بدلیں (F11)",
            startup: "سسٹم شروع ہوتے ہی چلائیں",
            quit: "باہر نکلیں",
            syncing: "اگلی نماز: ہم آہنگ ہو رہا ہے…",
            wallpaper: "وال پیپر کی ترتیبات",
            wallpaper_shown: "لائیو وال پیپر دکھائیں",
            close_hint: "Islamic TV OS اب بھی سسٹم ٹرے میں چل رہا ہے۔ دوبارہ کھولنے کے لیے آئیکن پر کلک کریں یا مینو سے «باہر نکلیں» منتخب کریں۔",
        },
        "id" => TrayLabels {
            product: "Islamic TV OS",
            show: "Tampilkan",
            fullscreen: "Alihkan mode layar penuh (F11)",
            startup: "Jalankan saat komputer menyala",
            quit: "Keluar",
            syncing: "Salat berikutnya: menyinkronkan…",
            wallpaper: "Pengaturan wallpaper",
            wallpaper_shown: "Tampilkan wallpaper hidup",
            close_hint: "Islamic TV OS masih berjalan di baki sistem. Klik ikonnya untuk membuka kembali, atau pilih Keluar dari menunya.",
        },
        "bn" => TrayLabels {
            product: "Islamic TV OS",
            show: "দেখান",
            fullscreen: "পূর্ণ স্ক্রিন চালু বা বন্ধ করুন (F11)",
            startup: "কম্পিউটার চালু হলে খুলুন",
            quit: "প্রস্থান",
            syncing: "পরবর্তী নামাজ: সিঙ্ক হচ্ছে…",
            wallpaper: "ওয়ালপেপার সেটিংস",
            wallpaper_shown: "লাইভ ওয়ালপেপার দেখান",
            close_hint: "Islamic TV OS এখনও সিস্টেম ট্রেতে চলছে। আবার খুলতে আইকনে ক্লিক করুন অথবা মেনু থেকে প্রস্থান বেছে নিন।",
        },
        "ms" => TrayLabels {
            product: "Islamic TV OS",
            show: "Papar",
            fullscreen: "Tukar mod skrin penuh (F11)",
            startup: "Lancarkan semasa komputer dimulakan",
            quit: "Keluar",
            syncing: "Solat seterusnya: menyegerakkan…",
            wallpaper: "Tetapan kertas dinding",
            wallpaper_shown: "Paparkan kertas dinding hidup",
            close_hint: "Islamic TV OS masih berjalan dalam dulang sistem. Klik ikonnya untuk membuka semula, atau pilih Keluar daripada menunya.",
        },
        "ru" => TrayLabels {
            product: "Islamic TV OS",
            show: "Показать",
            fullscreen: "Переключить полноэкранный режим (F11)",
            startup: "Запускать при входе в систему",
            quit: "Выход",
            syncing: "Следующий намаз: синхронизация…",
            wallpaper: "Настройки обоев",
            wallpaper_shown: "Показывать живые обои",
            close_hint: "Islamic TV OS продолжает работать в трее. Нажмите на значок, чтобы открыть окно, или выберите «Выход» в меню.",
        },
        "de" => TrayLabels {
            product: "Islamic TV OS",
            show: "Einblenden",
            fullscreen: "Vollbild umschalten (F11)",
            startup: "Beim Systemstart öffnen",
            quit: "Beenden",
            syncing: "Nächstes Gebet: wird synchronisiert…",
            wallpaper: "Hintergrund-Einstellungen",
            wallpaper_shown: "Live-Hintergrund anzeigen",
            close_hint: "Islamic TV OS läuft im Infobereich weiter. Klicken Sie auf das Symbol zum Öffnen oder wählen Sie „Beenden“ im Menü.",
        },
        "zh" => TrayLabels {
            product: "Islamic TV OS",
            show: "显示",
            fullscreen: "切换全屏 (F11)",
            startup: "开机时启动",
            quit: "退出",
            syncing: "下一次礼拜：正在同步…",
            wallpaper: "壁纸设置",
            wallpaper_shown: "显示动态壁纸",
            close_hint: "Islamic TV OS 仍在系统托盘中运行。点击图标重新打开，或在菜单中选择“退出”以关闭。",
        },
        "es" => TrayLabels {
            product: "Islamic TV OS",
            show: "Mostrar",
            fullscreen: "Alternar pantalla completa (F11)",
            startup: "Abrir al iniciar el sistema",
            quit: "Salir",
            syncing: "Próxima oración: sincronizando…",
            wallpaper: "Ajustes del fondo",
            wallpaper_shown: "Mostrar el fondo animado",
            close_hint: "Islamic TV OS sigue activo en la bandeja del sistema. Haz clic en su icono para reabrirlo o elige Salir en su menú.",
        },
        "fa" => TrayLabels {
            product: "Islamic TV OS",
            show: "نمایش",
            fullscreen: "تغییر حالت تمام‌صفحه (F11)",
            startup: "اجرا هنگام راه‌اندازی سیستم",
            quit: "خروج",
            syncing: "نماز بعدی: در حال همگام‌سازی…",
            wallpaper: "تنظیمات تصویر زمینه",
            wallpaper_shown: "نمایش تصویر زمینهٔ زنده",
            close_hint: "Islamic TV OS همچنان در سینی سیستم در حال اجراست. برای باز کردن روی نماد آن کلیک کنید یا از منو «خروج» را بزنید.",
        },
        "hi" => TrayLabels {
            product: "Islamic TV OS",
            show: "दिखाएँ",
            fullscreen: "फ़ुल स्क्रीन चालू या बंद करें (F11)",
            startup: "सिस्टम शुरू होने पर खोलें",
            quit: "बाहर निकलें",
            syncing: "अगली नमाज़: सिंक हो रहा है…",
            wallpaper: "वॉलपेपर सेटिंग",
            wallpaper_shown: "लाइव वॉलपेपर दिखाएँ",
            close_hint: "Islamic TV OS अभी भी सिस्टम ट्रे में चल रहा है। फिर से खोलने के लिए आइकन पर क्लिक करें या मेनू से बाहर निकलें चुनें।",
        },
        "sw" => TrayLabels {
            product: "Islamic TV OS",
            show: "Onyesha",
            fullscreen: "Washa au zima skrini nzima (F11)",
            startup: "Fungua kompyuta inapoanza",
            quit: "Toka",
            syncing: "Swala ijayo: inasawazisha…",
            wallpaper: "Mipangilio ya mandhari",
            wallpaper_shown: "Onyesha mandhari hai",
            close_hint: "Islamic TV OS bado inaendelea katika eneo la arifa. Bofya ikoni yake ili kufungua tena, au chagua Toka kwenye menyu yake.",
        },
        _ => TrayLabels {
            product: "Islamic TV OS",
            show: "Show",
            fullscreen: "Toggle fullscreen (F11)",
            startup: "Launch on Startup",
            quit: "Quit",
            syncing: "Next prayer: syncing…",
            wallpaper: "Wallpaper settings",
            wallpaper_shown: "Show the live wallpaper",
            close_hint: "Islamic TV OS is still running in the tray. Click its icon to reopen, or choose Quit from its menu to exit.",
        },
    }
}

fn current_prefs(state: &TrayState) -> Result<DesktopPrefs, String> {
    state
        .prefs
        .lock()
        .map(|p| p.clone())
        .map_err(|_| "Desktop preferences unavailable".into())
}

fn change_prefs(
    app: &AppHandle,
    state: &TrayState,
    close_to_tray: Option<bool>,
    autostart: Option<bool>,
    lang: Option<String>,
) -> Result<DesktopPrefs, String> {
    // Native menu calls may dispatch to the UI thread. Never hold the prefs lock across them.
    let actual = match autostart {
        Some(enabled) => Some(set_os_autostart(app, state, enabled)?),
        None => app.autolaunch().is_enabled().ok(),
    };
    let prefs = {
        let mut stored = state.prefs.lock().map_err(|_| "Desktop preferences unavailable")?;
        let mut next = stored.clone();
        next.autostart = actual.unwrap_or(next.autostart);
        if let Some(close) = close_to_tray {
            next.close_to_tray = close;
        }
        if let Some(lang) = lang {
            next.lang = normalize_lang(&lang).unwrap_or("en").into();
        }
        if next == *stored {
            return Ok(next);
        }
        write_config(app, PREFS, &next)?;
        *stored = next.clone();
        next
    };
    let labels = tray_labels(&prefs.lang);
    state.wallpaper.set_text(labels.wallpaper).map_err(|e| e.to_string())?;
    state.wallpaper_shown.set_text(labels.wallpaper_shown).map_err(|e| e.to_string())?;
    state.show.set_text(labels.show).map_err(|e| e.to_string())?;
    state.fullscreen.set_text(labels.fullscreen).map_err(|e| e.to_string())?;
    state.autostart.set_text(labels.startup).map_err(|e| e.to_string())?;
    state.quit.set_text(labels.quit).map_err(|e| e.to_string())?;
    let status = state.next_prayer.text().map_err(|e| e.to_string())?;
    let is_syncing = TRAY_LANGS.iter().any(|code| status == tray_labels(code).syncing);
    if is_syncing {
        state.next_prayer.set_text(labels.syncing).map_err(|e| e.to_string())?;
    }
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let tooltip = if is_syncing {
            labels.product.to_string()
        } else {
            format!("{} — {status}", labels.product)
        };
        let _ = tray.set_tooltip(Some(tooltip));
    }
    app.emit_to("main", "desktop:prefs-changed", &prefs).map_err(|e| e.to_string())?;
    Ok(prefs)
}

/// Must run off the main thread: menu items and events go through it.
fn save_wallpaper_shown(app: &AppHandle, on: bool) -> Result<(), String> {
    let state = app.state::<TrayState>();
    let saved = (|| {
        let mut stored = state.prefs.lock().map_err(|_| "Desktop preferences unavailable")?;
        let next = DesktopPrefs { wallpaper: on, ..stored.clone() };
        write_config(app, PREFS, &next)?;
        *stored = next.clone();
        Ok::<_, String>(next)
    })();
    // Native check items toggle before the callback, so they are set even when saving failed.
    let shown = current_prefs(&state)?.wallpaper;
    state.wallpaper_shown.set_checked(shown).map_err(|e| e.to_string())?;
    app.emit_to("main", "desktop:prefs-changed", &saved?).map_err(|e| e.to_string())
}

#[tauri::command]
fn get_desktop_prefs(
    window: WebviewWindow,
    app: AppHandle,
    state: State<'_, TrayState>,
) -> Result<DesktopPrefs, String> {
    if window.label() != "main" {
        return Err("forbidden".into());
    }
    let mut prefs = current_prefs(&state)?;
    prefs.autostart = app.autolaunch().is_enabled().unwrap_or(prefs.autostart);
    Ok(prefs)
}

#[tauri::command]
fn set_desktop_prefs(
    window: WebviewWindow,
    app: AppHandle,
    state: State<'_, TrayState>,
    close_to_tray: Option<bool>,
    autostart: Option<bool>,
    lang: Option<String>,
) -> Result<DesktopPrefs, String> {
    if window.label() != "main" {
        return Err("forbidden".into());
    }
    change_prefs(&app, &state, close_to_tray, autostart, lang)
}

#[tauri::command]
fn set_tray_language(
    window: WebviewWindow,
    app: AppHandle,
    state: State<'_, TrayState>,
    lang: String,
) -> Result<DesktopPrefs, String> {
    set_desktop_prefs(window, app, state, None, None, Some(lang))
}

fn close_main(app: &AppHandle) -> Result<(), String> {
    let state = app.state::<TrayState>();
    let prefs = current_prefs(&state)?;
    if !prefs.close_to_tray {
        QUITTING.store(true, Ordering::SeqCst);
        app.exit(0);
        return Ok(());
    }
    do_hide_to_tray(app)?;
    if !prefs.seen_close_hint {
        let labels = tray_labels(&prefs.lang);
        let body = labels.close_hint;
        let hint = app.emit_to("main", "desktop:minimized-to-tray", body);
        let notification = app.notification().builder().title(labels.product).body(body).show();
        if hint.is_err() && notification.is_err() {
            return Err("Could not show the tray hint".into());
        }
        let mut stored = state.prefs.lock().map_err(|_| "Desktop preferences unavailable")?;
        stored.seen_close_hint = true;
        write_config(app, PREFS, &*stored)?;
    }
    Ok(())
}

#[tauri::command]
fn set_autostart(
    window: WebviewWindow,
    app: AppHandle,
    state: State<'_, TrayState>,
    enabled: bool,
) -> Result<bool, String> {
    if window.label() != "main" {
        return Err("forbidden".into());
    }
    change_prefs(&app, &state, None, Some(enabled), None).map(|p| p.autostart)
}

fn handle_menu(app: &AppHandle, id: &str) -> Result<(), String> {
    match id {
        "show" => show_main(app)?,
        "fullscreen" => {
            show_main(app)?;
            do_toggle_fullscreen(app)?;
        }
        "autostart" => {
            let state = app.state::<TrayState>();
            let enabled = state.autostart.is_checked().map_err(|e| e.to_string())?;
            change_prefs(app, &state, None, Some(enabled), None)?;
        }
        "wallpaper" => {
            let prefs = current_prefs(&app.state::<TrayState>())?;
            let (app, title) = (app.clone(), tray_labels(&prefs.lang).wallpaper);
            tauri::async_runtime::spawn(async move { report(wallpaper::open(&app, title)) });
        }
        "wallpaper_shown" => {
            let on = !current_prefs(&app.state::<TrayState>())?.wallpaper;
            let app = app.clone();
            std::thread::spawn(move || report(wallpaper::show(&app, on)));
        }
        "quit" => {
            QUITTING.store(true, Ordering::SeqCst);
            app.exit(0);
        }
        _ => {}
    }
    Ok(())
}

fn report(result: Result<(), String>) {
    if let Err(error) = result {
        eprintln!("Desktop action failed: {error}");
    }
}

fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let mut prefs: DesktopPrefs = read_config(app, PREFS).unwrap_or_default();
    prefs.lang = initial_lang(
        saved_lang_field(app, PREFS).as_deref(),
        saved_lang_field(app, "wallpaper-home.json").as_deref(),
        system_language(),
    );
    prefs.autostart = app.autolaunch().is_enabled().unwrap_or(prefs.autostart);
    let labels = tray_labels(&prefs.lang);
    let wallpaper_shown = CheckMenuItem::with_id(
        app,
        "wallpaper_shown",
        labels.wallpaper_shown,
        true,
        prefs.wallpaper,
        None::<&str>,
    )?;
    let wallpaper = MenuItem::with_id(app, "wallpaper", labels.wallpaper, true, None::<&str>)?;
    let next_prayer = MenuItem::with_id(app, "next_prayer", labels.syncing, false, None::<&str>)?;
    let show = MenuItem::with_id(app, "show", labels.show, true, None::<&str>)?;
    let fullscreen = MenuItem::with_id(app, "fullscreen", labels.fullscreen, true, None::<&str>)?;
    let autostart = CheckMenuItem::with_id(
        app,
        "autostart",
        labels.startup,
        true,
        prefs.autostart,
        None::<&str>,
    )?;
    let quit = MenuItem::with_id(app, "quit", labels.quit, true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[
            &next_prayer,
            &PredefinedMenuItem::separator(app)?,
            &show,
            &fullscreen,
            &autostart,
            &PredefinedMenuItem::separator(app)?,
            &quit,
        ],
    )?;
    if cfg!(target_os = "windows") {
        menu.insert_items(&[&wallpaper_shown, &wallpaper], 4)?;
    }
    app.manage(TrayState {
        prefs: Mutex::new(prefs),
        next_prayer,
        show,
        fullscreen,
        autostart,
        wallpaper,
        wallpaper_shown,
        quit,
    });
    TrayIconBuilder::with_id(TRAY_ID)
        .icon(Image::from_bytes(include_bytes!("../icons/32x32.png"))?)
        .tooltip(labels.product)
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| report(handle_menu(app, event.id().as_ref())))
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                report(show_main(tray.app_handle()));
            }
        })
        .build(app)?;
    Ok(())
}

pub fn run() {
    let context = tauri::generate_context!();
    #[cfg(target_os = "windows")]
    if std::env::args_os().nth(1).is_some_and(|arg| arg == backdrop::FLAG) {
        return backdrop::host(context);
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            report(show_main(app))
        }))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--minimized"]),
        ))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(updater::UpdaterManager::default())
        .setup(|app| {
            setup_tray(app.handle())?;
            let main = app.config().app.windows.first().cloned().ok_or("Main window missing")?;
            let minimized = updater::consume_relaunch_state(app.handle())
                .unwrap_or_else(|| std::env::args_os().any(|arg| arg == "--minimized"));
            // Even a hidden window would take the keyboard from the program in use, for example at login.
            let window = create_window(|| WebviewWindowBuilder::from_config(app.handle(), &main)?.focused(!minimized).build())?;
            // The window starts invisible to avoid flashing on login.
            if minimized {
                set_main_hidden(app.handle(), &window, true, true);
            } else {
                show_main(app.handle())?;
            }
            if current_prefs(&app.state::<TrayState>())?.wallpaper {
                wallpaper::resume(app.handle());
            }
            Ok(())
        })
        .on_page_load(|webview, payload| {
            // The frontend registers its listener at DOMContentLoaded, after setup.
            if webview.label() == "main" && matches!(payload.event(), PageLoadEvent::Finished) {
                let win = webview.window();
                let hidden = !win.is_visible().unwrap_or(false) || win.is_minimized().unwrap_or(false);
                report(
                    webview
                        .app_handle()
                        .emit(TRAY_HIDDEN, hidden)
                        .map_err(|e| e.to_string()),
                );
            }
        })
        .on_window_event(|window, event| {
            if window.label() == "main" && !QUITTING.load(Ordering::SeqCst) {
                match event {
                    WindowEvent::CloseRequested { api, .. } => {
                        api.prevent_close();
                        report(close_main(window.app_handle()));
                    }
                    WindowEvent::Resized(_) => {
                        if let Ok(main) = main_window(window.app_handle()) {
                            let hidden = main.is_minimized().unwrap_or(false) || !main.is_visible().unwrap_or(true);
                            set_main_hidden(window.app_handle(), &main, hidden, false);
                        }
                    }
                    _ => {}
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            send_prayer_notification,
            update_tray_status,
            get_autostart,
            set_autostart,
            get_desktop_prefs,
            set_desktop_prefs,
            set_tray_language,
            toggle_fullscreen,
            hide_to_tray,
            discover_tvs,
            discover_lan_tvs,
            get_saved_tvs,
            forget_saved_tv,
            save_tv_mac,
            wake_tv,
            open_tv_studio,
            open_external_url,
            updater::desktop_update_info,
            updater::check_app_update,
            updater::download_app_update,
            updater::install_app_update,
            wallpaper::wallpaper_state,
            wallpaper::wallpaper_home,
            wallpaper::show_wallpaper,
            wallpaper::open_wallpaper_settings,
            wallpaper::wallpaper_values,
            wallpaper::set_wallpaper_value,
            wallpaper::close_wallpaper_settings
        ])
        .build(context)
        .expect("Failed to build Islamic TV OS")
        .run(|_app, _event| {
            #[cfg(target_os = "windows")]
            if let tauri::RunEvent::Exit = _event {
                backdrop::stop();
            }
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = _event {
                report(show_main(_app));
            }
        });
}
