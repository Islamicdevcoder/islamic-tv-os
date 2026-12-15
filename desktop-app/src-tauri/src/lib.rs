use std::io::{Read, Write};
use std::net::{IpAddr, Ipv4Addr, SocketAddr, TcpStream, UdpSocket};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{
    image::Image,
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::PageLoadEvent,
    AppHandle, Emitter, Manager, State, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    WindowEvent, Wry,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_notification::NotificationExt;

const TRAY_ID: &str = "main-tray";
const TRAY_HIDDEN: &str = "desktop:tray-hidden";
static QUITTING: AtomicBool = AtomicBool::new(false);
static DISCOVERY: Mutex<()> = Mutex::new(());

struct TrayState {
    next_prayer: MenuItem<Wry>,
    autostart: CheckMenuItem<Wry>,
}

fn main_window(app: &AppHandle) -> Result<WebviewWindow, String> {
    app.get_webview_window("main")
        .ok_or_else(|| "Main window unavailable".to_string())
}

fn show_main(app: &AppHandle) -> Result<(), String> {
    let window = main_window(app)?;
    window.show().map_err(|e| e.to_string())?;
    window.unminimize().map_err(|e| e.to_string())?;
    app.emit(TRAY_HIDDEN, false).map_err(|e| e.to_string())?;
    window.set_focus().map_err(|e| e.to_string())
}

#[tauri::command]
fn hide_to_tray(app: AppHandle) -> Result<(), String> {
    main_window(&app)?.hide().map_err(|e| e.to_string())?;
    app.emit(TRAY_HIDDEN, true).map_err(|e| e.to_string())
}

#[tauri::command]
fn toggle_fullscreen(app: AppHandle) -> Result<bool, String> {
    let window = main_window(&app)?;
    let fullscreen = !window.is_fullscreen().map_err(|e| e.to_string())?;
    window
        .set_fullscreen(fullscreen)
        .map_err(|e| e.to_string())?;
    Ok(fullscreen)
}

#[tauri::command]
fn send_prayer_notification(app: AppHandle, title: String, body: String) -> Result<(), String> {
    app.notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn update_tray_status(
    app: AppHandle,
    state: State<'_, TrayState>,
    next_prayer: String,
) -> Result<(), String> {
    state
        .next_prayer
        .set_text(&next_prayer)
        .map_err(|e| e.to_string())?;
    app.tray_by_id(TRAY_ID)
        .ok_or("Tray icon unavailable")?
        .set_tooltip(Some(format!("Islamic TV OS — {next_prayer}")))
        .map_err(|e| e.to_string())
}

#[derive(Clone, Serialize)]
struct DiscoveredTv {
    ip: String,
    name: String,
    version: String,
    model: String,
}

fn detect_local_ipv4() -> Option<Ipv4Addr> {
    // UDP connect selects a route locally. No packets are sent.
    for target in [
        Ipv4Addr::new(10, 0, 0, 1),
        Ipv4Addr::new(172, 16, 0, 1),
        Ipv4Addr::new(192, 168, 0, 1),
    ] {
        let sock = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)).ok()?;
        if sock.connect((target, 8085)).is_ok() {
            if let IpAddr::V4(local) = sock.local_addr().ok()?.ip() {
                if local.is_private() {
                    return Some(local);
                }
            }
        }
    }
    None
}

fn probe_tv(ip: Ipv4Addr) -> Option<DiscoveredTv> {
    let addr = SocketAddr::new(IpAddr::V4(ip), 8085);
    let deadline = Instant::now() + Duration::from_millis(800);
    let left = || deadline.checked_duration_since(Instant::now());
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
    let name = val
        .get("roomName")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| format!("LG TV ({ip})"));
    let version = val
        .get("version")
        .or_else(|| val.get("uiVersion"))
        .and_then(|v| v.as_str())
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
    })
}

#[tauri::command]
async fn discover_tvs(window: WebviewWindow) -> Result<Vec<DiscoveredTv>, String> {
    if window.label() != "main" {
        return Err("Discovery requires the main window".into());
    }
    tauri::async_runtime::spawn_blocking(|| {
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
                        if let Some(tv) = probe_tv(ip) {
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
        list
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
async fn discover_lan_tvs(window: WebviewWindow) -> Result<Vec<DiscoveredTv>, String> {
    discover_tvs(window).await
}

fn wake_packet(mac: &str) -> Result<[u8; 102], String> {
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
    let mut packet = [0xff; 102];
    for chunk in packet[6..].chunks_exact_mut(6) {
        chunk.copy_from_slice(&bytes);
    }
    Ok(packet)
}

#[cfg(test)]
mod tests {
    use super::wake_packet;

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
            "02-ab-01-02-03:04",
            "02-ab-01-02-03-gg",
            "02-ab-01-02-03-04-05",
        ] {
            assert!(wake_packet(invalid).is_err());
        }
    }
}

#[tauri::command]
fn wake_tv(
    window: WebviewWindow,
    mac: String,
    broadcast_ip: Option<String>,
) -> Result<String, String> {
    if window.label() != "main" {
        return Err("Wake-on-LAN requires the main window".into());
    }
    let packet = wake_packet(&mac)?;
    let mut targets = vec![(Ipv4Addr::BROADCAST, 9u16), (Ipv4Addr::BROADCAST, 7)];
    if let Some(address) = broadcast_ip {
        let ip = address
            .parse::<Ipv4Addr>()
            .ok()
            .filter(Ipv4Addr::is_private)
            .ok_or("Enter a private IPv4 broadcast address")?;
        targets.push((ip, 9));
    }
    let socket = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)).map_err(|e| e.to_string())?;
    socket.set_broadcast(true).map_err(|e| e.to_string())?;
    let mut sent = 0;
    for target in targets {
        if matches!(socket.send_to(&packet, target), Ok(102)) {
            sent += 1;
        }
    }
    if sent == 0 {
        return Err("Could not send Wake-on-LAN packets".into());
    }
    Ok(format!("Sent {sent} Wake-on-LAN packets"))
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
        .unwrap_or_else(|| format!("LG TV Studio — {parsed_ip}"));
    let url = Url::parse(&format!("http://{parsed_ip}:8085/customize"))
        .map_err(|e| e.to_string())?;
    if let Some(existing) = app.get_webview_window("tv-studio") {
        existing.navigate(url).map_err(|e| e.to_string())?;
        existing.set_title(&win_title).map_err(|e| e.to_string())?;
        existing.show().map_err(|e| e.to_string())?;
        existing.unminimize().map_err(|e| e.to_string())?;
        existing.set_focus().map_err(|e| e.to_string())?;
        return Ok(true);
    }
    WebviewWindowBuilder::new(&app, "tv-studio", WebviewUrl::External(url))
        .title(win_title)
        .inner_size(1120.0, 760.0)
        .min_inner_size(360.0, 620.0)
        .center()
        .build()
        .map_err(|e| e.to_string())?;
    Ok(true)
}

#[tauri::command]
fn get_autostart(app: AppHandle) -> Result<bool, String> {
    app.autolaunch().is_enabled().map_err(|e| e.to_string())
}

#[tauri::command]
fn set_autostart(
    app: AppHandle,
    state: State<'_, TrayState>,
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

fn handle_menu(app: &AppHandle, id: &str) -> Result<(), String> {
    match id {
        "show" => show_main(app)?,
        "fullscreen" => {
            show_main(app)?;
            toggle_fullscreen(app.clone())?;
        }
        "autostart" => {
            let state = app.state::<TrayState>();
            let enabled = state.autostart.is_checked().map_err(|e| e.to_string())?;
            set_autostart(app.clone(), state, enabled)?;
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
    let next_prayer = MenuItem::with_id(
        app,
        "next_prayer",
        "Next prayer: syncing...",
        false,
        None::<&str>,
    )?;
    let show = MenuItem::with_id(app, "show", "Open Islamic TV OS", true, None::<&str>)?;
    let fullscreen = MenuItem::with_id(
        app,
        "fullscreen",
        "Fullscreen Ambient (F11)",
        true,
        None::<&str>,
    )?;
    let autostart = CheckMenuItem::with_id(
        app,
        "autostart",
        "Launch at Startup",
        true,
        app.autolaunch().is_enabled().unwrap_or(false),
        None::<&str>,
    )?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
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
    app.manage(TrayState {
        next_prayer,
        autostart,
    });
    TrayIconBuilder::with_id(TRAY_ID)
        .icon(Image::from_bytes(include_bytes!("../icons/32x32.png"))?)
        .tooltip("Islamic TV OS")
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
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            report(show_main(app))
        }))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--minimized"]),
        ))
        .setup(|app| {
            setup_tray(app.handle())?;
            // The window starts invisible to avoid flashing on login.
            if !std::env::args_os().any(|arg| arg == "--minimized") {
                show_main(app.handle())?;
            }
            Ok(())
        })
        .on_page_load(|webview, payload| {
            // The frontend registers its listener at DOMContentLoaded, after setup.
            if webview.label() == "main" && matches!(payload.event(), PageLoadEvent::Finished) {
                if let Ok(visible) = webview.window().is_visible() {
                    report(
                        webview
                            .app_handle()
                            .emit(TRAY_HIDDEN, !visible)
                            .map_err(|e| e.to_string()),
                    );
                }
            }
        })
        .on_window_event(|window, event| {
            if window.label() == "main" && !QUITTING.load(Ordering::SeqCst) {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    report(hide_to_tray(window.app_handle().clone()));
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            send_prayer_notification,
            update_tray_status,
            get_autostart,
            set_autostart,
            toggle_fullscreen,
            hide_to_tray,
            discover_tvs,
            discover_lan_tvs,
            wake_tv,
            open_tv_studio
        ])
        .build(tauri::generate_context!())
        .expect("Failed to build Islamic TV OS")
        .run(|_app, _event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = _event {
                report(show_main(_app));
            }
        });
}
