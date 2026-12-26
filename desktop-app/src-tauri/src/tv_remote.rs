//! The TV supplies its own remote UI. Keep it in a separate, unprivileged webview
//! below the main app's Back button. It gets neither Tauri commands nor access
//! to the app's DOM. Keeping the main page alive also keeps its prayer timers.
use super::{normalize_mac, private_host, probe_tv, studio_navigation_allowed};
use std::cell::RefCell;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, Url, WebviewWindow};
use wry::{WebView, WebViewBuilder};

// Keep this strip free even during a resize, while the TV's page is focused.
const HEADER: u32 = 64;
const EVENT: &str = "desktop:tv-remote";
static CURRENT: AtomicU64 = AtomicU64::new(0);

struct Pane {
    id: u64,
    view: WebView,
    #[cfg(target_os = "linux")]
    container: gtk::Box,
}

// The native renderer belongs to the GUI thread. Tauri still manages the only
// application webview, so tray, updater, wallpaper and notifications keep working.
thread_local! {
    static PANE: RefCell<Option<Pane>> = const { RefCell::new(None) };
    // Keep origin storage between opens, without sharing the main WebKit
    // process or giving two data managers concurrent access to its database.
    #[cfg(target_os = "linux")]
    static REMOTE_CONTEXT: RefCell<Option<wry::WebContext>> = const { RefCell::new(None) };
}

fn current(id: u64) -> bool {
    id != 0 && id == CURRENT.load(Ordering::SeqCst)
}

fn tell(app: &AppHandle, id: u64, state: &str) {
    let _ = app.emit_to("main", EVENT, serde_json::json!({"id": id, "state": state}));
}

#[cfg(target_os = "linux")]
impl Drop for Pane {
    fn drop(&mut self) {
        use gtk::prelude::*;
        if let Some(parent) = self
            .container
            .parent()
            .and_then(|w| w.downcast::<gtk::Overlay>().ok())
        {
            parent.remove(&self.container);
        }
    }
}

fn discard(id: u64) -> bool {
    let removed = PANE.with(|slot| slot.borrow_mut().take_if(|pane| pane.id == id));
    // Release the RefCell borrow before native destruction can dispatch callbacks.
    removed.is_some()
}

fn finish(app: &AppHandle, id: u64, state: &str) {
    if id != 0
        && CURRENT
            .compare_exchange(id, 0, Ordering::SeqCst, Ordering::SeqCst)
            .is_ok()
    {
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || {
            if discard(id) && CURRENT.load(Ordering::SeqCst) == 0 {
                if let Some(main) = handle.get_webview_window("main") {
                    if main.is_focused().unwrap_or(false) && main.is_visible().unwrap_or(false) {
                        let webview: &tauri::Webview = main.as_ref();
                        let _ = webview.set_focus();
                    }
                }
            }
        });
        tell(app, id, state);
    }
}

pub fn dismiss(app: &AppHandle) {
    finish(app, CURRENT.load(Ordering::SeqCst), "back");
}

#[cfg(not(target_os = "linux"))]
fn bounds(window: &WebviewWindow) -> Result<wry::Rect, String> {
    let size = window.inner_size().map_err(|e| e.to_string())?;
    let scale = window.scale_factor().map_err(|e| e.to_string())?;
    let top = (HEADER as f64 * scale).round() as i32;
    Ok(wry::Rect {
        position: wry::dpi::PhysicalPosition::new(0, top).into(),
        size: wry::dpi::PhysicalSize::new(
            size.width.max(1),
            size.height.saturating_sub(top as u32).max(1),
        )
        .into(),
    })
}

pub fn resize(_window: &WebviewWindow) {
    #[cfg(not(target_os = "linux"))]
    if CURRENT.load(Ordering::SeqCst) != 0 {
        if let Ok(rect) = bounds(_window) {
            PANE.with(|slot| {
                if let Ok(pane) = slot.try_borrow() {
                    if let Some(pane) = pane.as_ref() {
                        let _ = pane.view.set_bounds(rect);
                    }
                }
            });
        }
    }
}

// These two messages are the entire interface exposed to the TV. In particular,
// the address, native commands, and saved devices cannot be set by the guest.
const EVENTS: &str = r#"
if (window === window.top) {
  document.addEventListener('DOMContentLoaded', function () {
    if (document.getElementById('p-remote')) window.ipc.postMessage('ready');
  }, {once:true});
  window.addEventListener('keydown', function (e) {
    if (e.defaultPrevented || e.repeat || e.isComposing || e.keyCode === 229 ||
        !document.body || document.body.classList.contains('locked')) return;
    if (e.key === 'Escape' || e.key === 'BrowserBack' || (e.key === 'ArrowLeft' && e.altKey)) {
      e.preventDefault();
      window.ipc.postMessage('back');
    }
  }, false); // Let the companion handle Escape in an input or sheet first.
}
"#;

fn mount(
    window: &WebviewWindow,
    main: tauri::webview::PlatformWebview,
    id: u64,
    url: Url,
) -> Result<Pane, String> {
    #[cfg(target_os = "linux")]
    return REMOTE_CONTEXT.with(|slot| {
        let path = window
            .app_handle()
            .path()
            .app_local_data_dir()
            .map_err(|e| e.to_string())?
            .join("tv-remote");
        std::fs::create_dir_all(&path).map_err(|e| e.to_string())?;
        let mut guard = slot.borrow_mut();
        let context = guard.get_or_insert_with(|| wry::WebContext::new(Some(path)));
        attach(
            window,
            main,
            id,
            url,
            WebViewBuilder::new_with_web_context(context),
        )
    });
    #[cfg(not(target_os = "linux"))]
    attach(window, main, id, url, WebViewBuilder::new())
}

fn attach(
    window: &WebviewWindow,
    _main: tauri::webview::PlatformWebview,
    id: u64,
    url: Url,
    builder: WebViewBuilder<'_>,
) -> Result<Pane, String> {
    let app = window.app_handle().clone();
    let origin = url.clone();
    let builder = builder
        .with_url(url.as_str())
        .with_initialization_script(EVENTS)
        .with_ipc_handler(move |message| {
            if !current(id) {
                return;
            }
            match message.body().as_str() {
                "ready" => tell(&app, id, "ready"),
                "back" => tell(&app, id, "back"),
                _ => {}
            }
        })
        .with_navigation_handler(move |next| {
            Url::parse(&next).is_ok_and(|next| studio_navigation_allowed(&origin, &next))
        })
        .with_new_window_req_handler(|_, _| wry::NewWindowResponse::Deny)
        .with_devtools(false)
        .with_visible(false)
        .with_focused(false);
    #[cfg(target_os = "windows")]
    let builder = {
        use wry::WebViewBuilderExtWindows;
        // Reuse the exact WebView2 environment and the existing per-TV pairing.
        builder.with_environment(_main.environment())
    };
    #[cfg(not(target_os = "linux"))]
    let view = builder
        .with_bounds(bounds(window)?)
        .build_as_child(window)
        .map_err(|e| e.to_string())?;
    #[cfg(target_os = "linux")]
    let (view, container) = {
        use gtk::prelude::*;
        use wry::WebViewBuilderExtUnix;
        let main = _main.inner();
        let parent = main.parent().ok_or("missing main view")?;
        let overlay = if let Some(existing) = parent.downcast_ref::<gtk::Overlay>() {
            existing.clone()
        } else {
            let root = parent
                .downcast::<gtk::Box>()
                .map_err(|_| "missing main container")?;
            let overlay = gtk::Overlay::new();
            root.remove(&main);
            overlay.add(&main);
            root.pack_start(&overlay, true, true, 0);
            overlay.show();
            overlay
        };
        let box_ = gtk::Box::new(gtk::Orientation::Vertical, 0);
        box_.set_margin_top(HEADER as i32);
        let view = builder.build_gtk(&box_).map_err(|e| e.to_string())?;
        overlay.add_overlay(&box_);
        box_.show();
        (view, box_)
    };
    Ok(Pane {
        id,
        view,
        #[cfg(target_os = "linux")]
        container,
    })
}

fn matching_tv(expected: &str, reported: &str) -> bool {
    // Older companions may not have a MAC. A known mismatch is never OK.
    expected.is_empty() || normalize_mac(reported).map_or(true, |mac| mac == expected)
}

#[tauri::command]
pub fn open_tv_studio(
    window: WebviewWindow,
    ip: String,
    mac: Option<String>,
    id: u64,
) -> Result<bool, String> {
    if window.label() != "main" || id == 0 {
        return Err("Studio requires the main window".into());
    }
    let ip = private_host(&ip)?;
    let expected = mac
        .filter(|s| !s.is_empty())
        .as_deref()
        .map(normalize_mac)
        .transpose()?
        .unwrap_or_default();
    let url =
        Url::parse(&format!("http://{ip}:8085/customize#tab=remote")).map_err(|e| e.to_string())?;
    let app = window.app_handle().clone();
    let old = CURRENT.swap(id, Ordering::SeqCst);
    if old != 0 {
        let _ = app.run_on_main_thread(move || {
            discard(old);
        });
    }
    tauri::async_runtime::spawn_blocking(move || {
        // Check only the address selected by the user. A stale lease should
        // never open the controls for the TV now occupying the old address.
        let deadline = Instant::now() + Duration::from_secs(3);
        let health = probe_tv(ip, deadline)
            .or_else(|| current(id).then(|| probe_tv(ip, deadline)).flatten());
        let Some(tv) = health else {
            return finish(&app, id, "offline");
        };
        if !matching_tv(&expected, &tv.mac) {
            return finish(&app, id, "moved");
        }
        if !current(id) {
            return;
        }
        let host = window.clone();
        let result = window.with_webview(move |main| {
            if !current(id) {
                return;
            }
            match mount(&host, main, id, url) {
                Ok(pane) if current(id) => drop(PANE.with(|slot| slot.replace(Some(pane)))),
                Ok(_) => {}
                Err(_) => finish(host.app_handle(), id, "failed"),
            }
        });
        if result.is_err() {
            finish(&app, id, "failed");
        }
    });
    Ok(true)
}

#[tauri::command]
pub fn show_tv_studio(window: WebviewWindow, id: u64) -> Result<(), String> {
    if window.label() != "main" || !current(id) {
        return Err("No active remote".into());
    }
    let app = window.app_handle().clone();
    window
        .run_on_main_thread(move || {
            if !current(id) {
                return;
            }
            let ok = PANE.with(|slot| {
                let slot = slot.borrow();
                let Some(pane) = slot.as_ref().filter(|pane| pane.id == id) else {
                    return false;
                };
                if pane.view.set_visible(true).is_err() {
                    return false;
                }
                let _ = pane.view.focus();
                true
            });
            if !ok {
                finish(&app, id, "failed");
            }
        })
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn close_tv_studio(window: WebviewWindow, id: u64) -> Result<(), String> {
    if window.label() != "main" {
        return Err("forbidden".into());
    }
    finish(window.app_handle(), id, "closed");
    Ok(())
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_moved_tv_cannot_open_a_different_remote() {
        let a = ["02", "AB", "CD", "EF", "01", "02"].join(":");
        let b = ["02", "AB", "CD", "EF", "01", "03"].join(":");
        assert!(super::matching_tv(&a, &a.replace(':', "-").to_lowercase()));
        assert!(!super::matching_tv(&a, &b));
        assert!(super::matching_tv("", &a));
        assert!(super::matching_tv(&a, ""));
    }
}
