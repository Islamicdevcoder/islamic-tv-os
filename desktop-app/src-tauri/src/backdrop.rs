//! The live wallpaper behind the desktop icons (Windows only).
//!
//! It runs in its own small process of this program (`--wallpaper-host`). A window placed inside Explorer's desktop shares
//! Explorer's input queue, so a freeze on one side would freeze the other; the app itself must never be that side.
//! The app writes the settings to the process's standard input, one JSON line each. When that pipe closes (turned off,
//! quit or crashed) the process ends and Windows removes its windows, which leaves the person's normal desktop.

use std::io::{BufRead, BufReader, Write};
use std::os::windows::process::CommandExt;
use std::process::{ChildStdin, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::{
    webview::{NewWindowResponse, PageLoadEvent},
    AppHandle, Context, Manager, RunEvent, WebviewUrl, WebviewWindow, WebviewWindowBuilder, Wry,
};
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2Controller3, ICoreWebView2_19, ICoreWebView2_3,
    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_PROCESS_FAILED_KIND,
    COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED, COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED,
};
use webview2_com::{ProcessFailedEventHandler, TrySuspendCompletedHandler};
use windows::core::{w, Interface, BOOL};
use windows::Win32::Foundation::{HWND, LPARAM, POINT, RECT, WPARAM};
use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
use windows::Win32::Graphics::Gdi::{
    EnumDisplayMonitors, GetMonitorInfoW, InvalidateRect, ScreenToClient, HDC, HMONITOR, MONITORINFO,
};
use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
use windows::Win32::System::Threading::{GetCurrentProcess, TerminateProcess};
use windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
use windows::Win32::UI::WindowsAndMessaging::*;

pub const FLAG: &str = "--wallpaper-host";
const PANE: &str = "backdrop-";
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/* ── In the app: start, stop and restart the wallpaper's process ── */

struct Link {
    generation: u64,
    pipe: Option<ChildStdin>,
    values: String,
    status: String,
}

static LINK: Mutex<Link> = Mutex::new(Link { generation: 0, pipe: None, values: String::new(), status: String::new() });

fn link() -> std::sync::MutexGuard<'static, Link> {
    LINK.lock().unwrap_or_else(|e| e.into_inner())
}

/// "" (off), "starting", "waiting" (no desktop yet), "shown", "covered", "saver" or "failed".
pub fn status() -> String {
    link().status.clone()
}

pub fn start(values: String) {
    let mut link = link();
    if !matches!(link.status.as_str(), "" | "failed") {
        drop(link);
        return send(values);
    }
    link.generation += 1;
    link.values = values;
    link.status = "starting".into();
    let generation = link.generation;
    std::thread::spawn(move || supervise(generation));
}

pub fn send(values: String) {
    let mut link = link();
    link.values = values;
    let line = format!("{}\n", link.values);
    if let Some(pipe) = link.pipe.as_mut() {
        let _ = pipe.write_all(line.as_bytes()); // a process that just died is started again with these values
    }
}

pub fn stop() {
    let mut link = link();
    link.generation += 1;
    link.pipe = None;
    link.status.clear();
}

/// How long to wait before starting again; None after five short lives in a row.
fn pause(short_lives: u32) -> Option<Duration> {
    (short_lives < 5).then(|| Duration::from_secs(1 << short_lives))
}

fn supervise(generation: u64) {
    let mut short_lives = 0;
    loop {
        let (started, mut planned) = (Instant::now(), false);
        let child = std::env::current_exe().and_then(|exe| {
            Command::new(exe)
                .arg(FLAG)
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .stderr(Stdio::null())
                .creation_flags(CREATE_NO_WINDOW)
                .spawn()
        });
        if let Ok(mut child) = child {
            {
                let mut link = link();
                if link.generation != generation {
                    return; // turned off meanwhile; dropping the child closes its pipe
                }
                link.pipe = child.stdin.take();
                let line = format!("{}\n", link.values);
                if let Some(pipe) = link.pipe.as_mut() {
                    let _ = pipe.write_all(line.as_bytes());
                }
            }
            for line in child.stdout.take().into_iter().flat_map(|out| BufReader::new(out).lines()).map_while(Result::ok) {
                let mut link = link();
                if link.generation == generation {
                    link.status = line;
                }
            }
            planned = child.wait().is_ok_and(|s| s.success()); // Explorer restarted, which is not a fault of ours
        }
        short_lives = if planned || started.elapsed() > Duration::from_secs(60) { 0 } else { short_lives + 1 };
        let wait = pause(short_lives);
        {
            let mut link = link();
            if link.generation != generation {
                return;
            }
            link.pipe = None;
            link.status = if wait.is_some() { "starting" } else { "failed" }.into();
        }
        let Some(wait) = wait else { return };
        std::thread::sleep(wait);
        if link().generation != generation {
            return;
        }
    }
}

/* ── In the wallpaper's process ── */

static VALUES: Mutex<String> = Mutex::new(String::new());
static DRAWN: Mutex<Vec<String>> = Mutex::new(Vec::new());

/// The page's only command: everything is on it, so its window can be shown without a flash.
#[tauri::command]
fn backdrop_drawn(window: WebviewWindow) {
    if window.label().starts_with(PANE) {
        if let Ok(mut drawn) = DRAWN.lock() {
            drawn.push(window.label().to_owned());
        }
    }
}

fn script() -> String {
    // The app only sends JSON it serialized itself, and JSON is valid JavaScript.
    let values = VALUES.lock().map(|v| v.clone()).unwrap_or_default();
    if values.is_empty() { String::new() } else { format!("window.ItvWallpaper&&ItvWallpaper({values})") }
}

pub fn host(mut context: Context<Wry>) {
    context.config_mut().app.windows.clear();
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![backdrop_drawn])
        .on_page_load(|webview, payload| {
            if matches!(payload.event(), PageLoadEvent::Finished) {
                let _ = webview.eval(script());
            }
        })
        .setup(|app| {
            let (input, watched) = (app.handle().clone(), app.handle().clone());
            std::thread::spawn(move || {
                for line in std::io::stdin().lines().map_while(Result::ok) {
                    if let Ok(mut values) = VALUES.lock() {
                        *values = line;
                    }
                    for window in input.webview_windows().values() {
                        let _ = window.eval(script());
                    }
                }
                end(&input, 0);
            });
            std::thread::spawn(move || watch(&watched));
            Ok(())
        })
        .build(context)
        .expect("Failed to start the live wallpaper")
        .run(|_, event| {
            if let RunEvent::ExitRequested { api, code: None, .. } = event {
                api.prevent_exit(); // no window yet, or Explorer took them down: the watch decides
            }
        });
}

fn end(app: &AppHandle, code: i32) -> ! {
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(2));
        // The window thread may be stuck, and then a polite exit would wait for it forever.
        unsafe {
            let _ = TerminateProcess(GetCurrentProcess(), code as u32);
        }
    });
    let desk = desktop(false);
    for window in app.webview_windows().values() {
        let _ = window.destroy();
    }
    std::thread::sleep(Duration::from_millis(300));
    if let Some(Desk { parent, view: None }) = desk {
        unsafe {
            let _ = InvalidateRect(Some(parent), None, true); // older Windows keeps our last picture otherwise
        }
    }
    std::process::exit(code)
}

fn tell(status: &str, last: &mut String) {
    if last != status {
        *last = status.into();
        let mut out = std::io::stdout();
        let _ = writeln!(out, "{status}").and_then(|_| out.flush());
    }
}

/// Where the wallpaper goes. `view` is set on the newer desktop, where it sits just under the icons inside Progman.
#[derive(Clone, Copy, PartialEq)]
struct Desk {
    parent: HWND,
    view: Option<HWND>,
}

fn child_of(parent: HWND, class: windows::core::PCWSTR) -> Option<HWND> {
    unsafe { FindWindowExW(Some(parent), None, class, None).ok().filter(|h| !h.is_invalid()) }
}

fn style(window: HWND) -> WINDOW_EX_STYLE {
    WINDOW_EX_STYLE(unsafe { GetWindowLongPtrW(window, GWL_EXSTYLE) } as u32)
}

fn desktop(prepare: bool) -> Option<Desk> {
    unsafe {
        let progman = FindWindowW(w!("Progman"), None).ok()?;
        if prepare {
            // Undocumented, used by every live wallpaper: Explorer splits the icons from the picture behind them.
            SendMessageTimeoutW(progman, 0x052C, WPARAM(0xD), LPARAM(1), SMTO_ABORTIFHUNG, 1000, None);
        }
        if style(progman).contains(WS_EX_NOREDIRECTIONBITMAP) {
            return child_of(progman, w!("SHELLDLL_DefView")).map(|view| Desk { parent: progman, view: Some(view) });
        }
        unsafe extern "system" fn holder(window: HWND, found: LPARAM) -> BOOL {
            if child_of(window, w!("SHELLDLL_DefView")).is_none() {
                return true.into();
            }
            unsafe { *(found.0 as *mut Option<HWND>) = Some(window) };
            false.into()
        }
        let mut icons: Option<HWND> = None;
        let _ = EnumWindows(Some(holder), LPARAM(&mut icons as *mut _ as isize));
        let behind = FindWindowExW(None, Some(icons?), w!("WorkerW"), None).ok().filter(|h| !h.is_invalid());
        behind.or_else(|| child_of(progman, w!("WorkerW"))).map(|parent| Desk { parent, view: None })
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct Screen {
    area: RECT,
    work: RECT,
    dpi: u32,
}

fn screens() -> Vec<Screen> {
    unsafe extern "system" fn each(monitor: HMONITOR, _: HDC, _: *mut RECT, list: LPARAM) -> BOOL {
        let mut info = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
        let (mut dpi, mut same) = (96, 96);
        unsafe {
            let _ = GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut dpi, &mut same);
            if GetMonitorInfoW(monitor, &mut info).as_bool() {
                (*(list.0 as *mut Vec<Screen>)).push(Screen { area: info.rcMonitor, work: info.rcWork, dpi });
            }
        }
        true.into()
    }
    let mut list: Vec<Screen> = Vec::new();
    unsafe {
        let _ = EnumDisplayMonitors(None, None, Some(each), LPARAM(&mut list as *mut _ as isize));
    }
    ordered(list)
}

/// Mirrored screens count once, and the order does not depend on how Windows lists them.
fn ordered(mut list: Vec<Screen>) -> Vec<Screen> {
    list.sort_by_key(|s| (s.area.left, s.area.top));
    list.dedup_by_key(|s| s.area);
    list
}

fn covers(window: &RECT, area: &RECT) -> bool {
    window.left <= area.left && window.top <= area.top && window.right >= area.right && window.bottom >= area.bottom
}

/// Windows large enough to hide a whole screen. Overlays (tool, click-through or see-through windows) do not count.
fn full_windows() -> Vec<RECT> {
    unsafe extern "system" fn each(window: HWND, list: LPARAM) -> BOOL {
        unsafe {
            let overlay = WS_EX_TOOLWINDOW | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE | WS_EX_LAYERED;
            if !IsWindowVisible(window).as_bool() || IsIconic(window).as_bool() || (style(window) & overlay).0 != 0 {
                return true.into();
            }
            let mut area = RECT::default();
            if GetWindowRect(window, &mut area).is_err() || area.right - area.left < 640 {
                return true.into();
            }
            let mut cloaked = 0u32;
            let _ = DwmGetWindowAttribute(window, DWMWA_CLOAKED, &mut cloaked as *mut _ as *mut _, 4);
            let mut name = [0u16; 16];
            let length = GetClassNameW(window, &mut name) as usize;
            let desktop = ["Progman", "WorkerW"].contains(&String::from_utf16_lossy(&name[..length]).as_str());
            if cloaked == 0 && !desktop {
                (*(list.0 as *mut Vec<RECT>)).push(area);
            }
        }
        true.into()
    }
    let mut list: Vec<RECT> = Vec::new();
    unsafe {
        let _ = EnumWindows(Some(each), LPARAM(&mut list as *mut _ as isize));
    }
    list
}

fn battery_saver() -> bool {
    let mut power = SYSTEM_POWER_STATUS::default();
    unsafe { GetSystemPowerStatus(&mut power).is_ok() && power.SystemStatusFlag == 1 }
}

struct Pane {
    window: WebviewWindow,
    handle: HWND,
    born: Instant,
    awake: bool,
    shown: bool,
    low_mem: bool,
    rested: Option<Instant>,
    placed: Option<(Desk, Screen)>,
    redraw: u8,
}

/// A hidden wallpaper sleeps at once. Its window is given back only in a long game or film, because making it again takes
/// a few seconds in which the normal Windows picture shows.
const RELEASE_AFTER: Duration = Duration::from_secs(300);

fn should_release(rested_for: Duration) -> bool {
    rested_for >= RELEASE_AFTER
}

/// Must run off the main thread, like every window this program creates.
fn create(app: &AppHandle, number: usize, screen: &Screen) -> Result<Pane, String> {
    // Full size from the first moment: in a small window no verse is readable, and the page would skip through dozens.
    let (width, height) = (screen.area.right - screen.area.left, screen.area.bottom - screen.area.top);
    let scale = f64::from(screen.dpi) / 96.0;
    let storage = app.path().app_local_data_dir().map_err(|e| e.to_string())?.join("wallpaper-live");
    let window = crate::create_window(|| {
        WebviewWindowBuilder::new(app, format!("{PANE}{number}"), WebviewUrl::App("wallpaper-live.html".into()))
            .data_directory(storage.clone())
            .additional_browser_args("--disable-gpu --disable-gpu-compositing") // the picture rarely changes: about 100 MB less
            .incognito(true) // settings come from the app each time; nothing of the app's own storage is touched
            .on_new_window(|_, _| NewWindowResponse::Deny)
            .title("Islamic TV OS")
            .inner_size(f64::from(width) / scale, f64::from(height) / scale)
            .visible(false)
            .focused(false)
            .focusable(false)
            .decorations(false)
            .shadow(false)
            .skip_taskbar(true)
            .background_color(tauri::window::Color(8, 18, 38, 255))
            .build()
    })?;
    let handle = HWND(window.hwnd().map_err(|e| e.to_string())?.0);
    unsafe {
        let _ = SetWindowPos(handle, None, screen.area.left, screen.area.top, width, height, SWP_NOACTIVATE | SWP_NOZORDER);
    }
    let app = app.clone();
    window
        .with_webview(move |view| unsafe {
            let failed = ProcessFailedEventHandler::create(Box::new(move |_, event| {
                let mut kind = COREWEBVIEW2_PROCESS_FAILED_KIND::default();
                if let Some(event) = event {
                    event.ProcessFailedKind(&mut kind)?;
                }
                if kind == COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED
                    || kind == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED
                {
                    let app = app.clone();
                    std::thread::spawn(move || end(&app, 1)); // never an empty window; the app starts us again
                }
                Ok(())
            }));
            let mut token = 0;
            if let Ok(page) = view.controller().CoreWebView2() {
                let _ = page.add_ProcessFailed(&failed, &mut token);
            }
        })
        .map_err(|e| e.to_string())?;
    Ok(Pane { window, handle, born: Instant::now(), awake: true, shown: false, low_mem: false, rested: None, placed: None, redraw: 0 })
}

impl Pane {
    fn drawn(&self) -> bool {
        DRAWN.lock().is_ok_and(|d| d.iter().any(|l| l == self.window.label()))
    }

    fn trim(&mut self) {
        if self.low_mem {
            return;
        }
        self.low_mem = true;
        let _ = self.window.with_webview(move |view| unsafe {
            if let Ok(page) = view.controller().CoreWebView2().and_then(|p| p.cast::<ICoreWebView2_19>()) {
                let _ = page.SetMemoryUsageTargetLevel(COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW);
            }
        });
    }

    fn show(&mut self, on: bool) {
        if self.shown != on {
            self.shown = on;
            unsafe {
                let _ = ShowWindow(self.handle, if on { SW_SHOWNOACTIVATE } else { SW_HIDE });
            }
        }
    }

    /// Asleep, the page draws nothing and its timers stop.
    fn wake(&mut self, on: bool) {
        if self.awake == on {
            return;
        }
        self.awake = on;
        let _ = self.window.with_webview(move |view| unsafe {
            let controller = view.controller();
            let page = controller.CoreWebView2().and_then(|p| p.cast::<ICoreWebView2_3>());
            if on {
                let _ = page.and_then(|p| p.Resume());
                let _ = controller.SetIsVisible(true);
            } else {
                let _ = controller.SetIsVisible(false);
                let done = TrySuspendCompletedHandler::create(Box::new(|_, _| Ok(())));
                let _ = page.and_then(|p| p.TrySuspend(&done));
            }
        });
        if on {
            std::thread::sleep(Duration::from_millis(350)); // draw the present time before being seen
        }
    }

    fn place(&mut self, desk: Desk, screen: Screen) {
        if self.placed == Some((desk, screen)) {
            if self.redraw > 0 {
                self.redraw -= 1; // the page learns the new taskbar size a moment after Windows does
                let _ = self.window.eval("dispatchEvent(new Event('resize'))");
            }
            return;
        }
        let moved = self.placed.is_none_or(|(d, _)| d.parent != desk.parent);
        self.placed = Some((desk, screen));
        self.redraw = 2;
        unsafe {
            if moved {
                SetWindowLongPtrW(self.handle, GWL_STYLE, (WS_CHILD | WS_CLIPSIBLINGS | WS_CLIPCHILDREN).0 as isize);
                let ex = WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW;
                SetWindowLongPtrW(self.handle, GWL_EXSTYLE, ex.0 as isize);
                let _ = SetLayeredWindowAttributes(self.handle, Default::default(), 255, LWA_ALPHA);
                if SetParent(self.handle, Some(desk.parent)).is_err() {
                    self.placed = None;
                    return;
                }
            }
            let mut corner = POINT { x: screen.area.left, y: screen.area.top };
            let _ = ScreenToClient(desk.parent, &mut corner);
            let (width, height) = (screen.area.right - screen.area.left, screen.area.bottom - screen.area.top);
            let _ = SetWindowPos(self.handle, Some(desk.view.unwrap_or(HWND_TOP)), corner.x, corner.y, width, height, SWP_NOACTIVATE | SWP_FRAMECHANGED);
        }
        // A child window is not told about its screen's scale, so the page is.
        let scale = f64::from(screen.dpi) / 96.0;
        let _ = self.window.with_webview(move |view| unsafe {
            if let Ok(controller) = view.controller().cast::<ICoreWebView2Controller3>() {
                let _ = controller.SetShouldDetectMonitorScaleChanges(false);
                let _ = controller.SetRasterizationScale(scale);
            }
        });
    }
}

fn destroy_pane(pane: Pane) {
    let label = pane.window.label().to_owned();
    let _ = pane.window.destroy();
    if let Ok(mut drawn) = DRAWN.lock() {
        drawn.retain(|l| l != &label);
    }
}

/// Lively and Explorer reorder the desktop's windows now and then; ours belong directly under the icons.
fn keep_under_icons(view: HWND, panes: &[&Pane]) {
    unsafe {
        let mut next = view;
        for _ in panes {
            next = GetWindow(next, GW_HWNDNEXT).unwrap_or_default();
            if !panes.iter().any(|p| p.handle == next) {
                for pane in panes {
                    let _ = SetWindowPos(pane.handle, Some(view), 0, 0, 0, 0, SWP_NOACTIVATE | SWP_NOMOVE | SWP_NOSIZE);
                }
                return;
            }
        }
    }
}

/// Once a second, compare what should be on the desktop with what is. This one loop covers new screens, a moved taskbar,
/// Explorer restarts, games and battery saver.
fn watch(app: &AppHandle) -> ! {
    let (mut panes, mut told, mut prepared, mut next_id): (Vec<Option<Pane>>, String, bool, usize) =
        (Vec::new(), String::new(), false, 0);
    loop {
        if panes.iter().flatten().any(|p| unsafe { !IsWindow(Some(p.handle)).as_bool() }) {
            end(app, 0); // Explorer restarted and took our windows along; a fresh process waits for the new desktop
        }
        let (screens, saver) = (screens(), battery_saver());
        let full = full_windows();
        let resting: Vec<bool> = screens.iter().map(|s| saver || full.iter().any(|w| covers(w, &s.area))).collect();
        let desk = desktop(!prepared);
        prepared = desk.is_some();
        if let (Some(desk), false) = (desk, screens.is_empty()) {
            while panes.len() > screens.len() {
                if let Some(pane) = panes.pop().flatten() {
                    destroy_pane(pane);
                }
            }
            while panes.len() < screens.len() {
                panes.push(None);
            }
            for (slot, (screen, rest)) in panes.iter_mut().zip(screens.iter().zip(&resting)) {
                if *rest {
                    if let Some(pane) = slot.as_mut() {
                        pane.show(false);
                        pane.wake(false);
                        if should_release(pane.rested.get_or_insert_with(Instant::now).elapsed()) {
                            if let Some(old) = slot.take() {
                                destroy_pane(old);
                            }
                        }
                    }
                    continue;
                }
                if slot.is_none() {
                    match create(app, next_id, screen) {
                        Ok(pane) => {
                            next_id += 1;
                            *slot = Some(pane);
                        }
                        Err(_) => end(app, 1),
                    }
                }
                if let Some(pane) = slot.as_mut() {
                    pane.rested = None;
                    if !pane.drawn() {
                        if !pane.awake {
                            pane.wake(true); // covered before its first picture: it cannot finish that asleep
                            pane.born = Instant::now();
                        }
                        if pane.born.elapsed() > Duration::from_secs(60) {
                            end(app, 1);
                        }
                        continue;
                    }
                    pane.place(desk, *screen);
                    pane.wake(true);
                    if pane.placed.is_some() {
                        pane.show(true);
                        pane.trim();
                    }
                }
            }
            let placed: Vec<&Pane> = panes.iter().flatten().filter(|p| p.placed.is_some()).collect();
            if let (Some(view), false) = (desk.view, placed.is_empty()) {
                keep_under_icons(view, &placed);
            }
            let status = match () {
                _ if saver => "saver",
                _ if panes.iter().flatten().any(|p| p.shown) => "shown",
                _ if resting.iter().all(|r| *r) => "covered",
                _ => "starting",
            };
            tell(status, &mut told);
        } else {
            tell("waiting", &mut told);
        }
        std::thread::sleep(Duration::from_millis(if panes.iter().flatten().all(Pane::drawn) { 1000 } else { 250 }));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn area(left: i32, top: i32, right: i32, bottom: i32) -> RECT {
        RECT { left, top, right, bottom }
    }

    #[test]
    fn only_a_window_over_the_whole_screen_covers_it() {
        let screen = area(0, 0, 2560, 1600);
        assert!(covers(&screen, &screen));
        assert!(covers(&area(-8, -8, 2568, 1608), &screen));
        assert!(!covers(&area(-13, -13, 2573, 1517), &screen), "maximized, taskbar visible");
        assert!(!covers(&area(0, 0, 2559, 1600), &screen), "NVIDIA's overlay");
        assert!(!covers(&screen, &area(2560, 0, 4480, 1080)), "a game on the other screen");
    }

    #[test]
    fn screens_are_ordered_and_mirrors_count_once() {
        let screen = |a: RECT, dpi| Screen { area: a, work: a, dpi };
        let (main, left) = (screen(area(0, 0, 2560, 1600), 192), screen(area(-1920, 0, 0, 1080), 96));
        assert_eq!(ordered(vec![main, left, main]), vec![left, main]);
    }

    #[test]
    fn restarts_slow_down_and_then_stop() {
        let waits: Vec<_> = (0..6).map(|n| pause(n).map(|d| d.as_secs())).collect();
        assert_eq!(waits, [Some(1), Some(2), Some(4), Some(8), Some(16), None]);
    }

    #[test]
    fn covered_pane_is_released_only_after_sustained_cover() {
        assert!(!should_release(Duration::from_secs(0)));
        assert!(!should_release(RELEASE_AFTER - Duration::from_secs(1)));
        assert!(should_release(RELEASE_AFTER));
    }
}
