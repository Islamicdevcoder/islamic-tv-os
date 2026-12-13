use std::io::{Read, Write};
use std::net::{IpAddr, Ipv4Addr, SocketAddr, TcpStream, UdpSocket};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;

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
}

fn detect_local_ipv4() -> Option<Ipv4Addr> {
    let sock = UdpSocket::bind("0.0.0.0:0").ok()?;
    if sock.connect("8.8.8.8:80").is_err() && sock.connect("192.168.1.1:80").is_err() {
        return None;
    }
    match sock.local_addr().ok()?.ip() {
        IpAddr::V4(v4) if !v4.is_loopback() => Some(v4),
        _ => None,
    }
}

fn probe_tv(ip: Ipv4Addr) -> Option<DiscoveredTv> {
    let addr = SocketAddr::new(IpAddr::V4(ip), 8085);
    let mut stream = TcpStream::connect_timeout(&addr, Duration::from_millis(220)).ok()?;
    let _ = stream.set_read_timeout(Some(Duration::from_millis(450)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(300)));
    let req = format!(
        "GET /api/health HTTP/1.1\r\nHost: {ip}:8085\r\nConnection: close\r\n\r\n"
    );
    stream.write_all(req.as_bytes()).ok()?;
    let mut buf = [0u8; 8192];
    let mut total = 0;
    while total < buf.len() {
        match stream.read(&mut buf[total..]) {
            Ok(0) => break,
            Ok(n) => total += n,
            Err(_) => break,
        }
    }
    let resp = std::str::from_utf8(&buf[..total]).ok()?;
    let (_, body) = resp.split_once("\r\n\r\n")?;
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
    })
}

#[tauri::command]
async fn discover_lan_tvs() -> Result<Vec<DiscoveredTv>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let local = detect_local_ipv4().unwrap_or(Ipv4Addr::new(192, 168, 1, 100));
        let [a, b, c, _] = local.octets();
        let found: Mutex<Vec<DiscoveredTv>> = Mutex::new(Vec::new());
        let hosts: Vec<Ipv4Addr> = (1u8..=254u8)
            .map(|d| Ipv4Addr::new(a, b, c, d))
            .collect();
        std::thread::scope(|scope| {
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
async fn open_tv_studio(app: AppHandle, ip: String, title: String) -> Result<bool, String> {
    let host = ip
        .trim()
        .trim_start_matches("http://")
        .trim_start_matches("https://")
        .split('/')
        .next()
        .unwrap_or("")
        .split(':')
        .next()
        .unwrap_or("");
    let parsed_ip: Ipv4Addr = host
        .parse()
        .map_err(|_| "Enter a valid local IPv4 address".to_string())?;
    if !(parsed_ip.is_private() || parsed_ip.is_loopback()) {
        return Err("Only local LAN IPv4 addresses are allowed".to_string());
    }
    let url_str = format!("http://{parsed_ip}:8085/customize");
    let url = Url::parse(&url_str).map_err(|e| e.to_string())?;
    if let Some(existing) = app.get_webview_window("tv-studio") {
        let _ = existing.navigate(url);
        let _ = existing.show();
        let _ = existing.unminimize();
        let _ = existing.set_focus();
        return Ok(true);
    }
    let win_title = if title.trim().is_empty() {
        format!("LG TV Remote — {parsed_ip}")
    } else {
        title.trim().to_string()
    };
    WebviewWindowBuilder::new(&app, "tv-studio", WebviewUrl::External(url))
        .title(win_title)
        .inner_size(460.0, 840.0)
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
            discover_lan_tvs,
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
