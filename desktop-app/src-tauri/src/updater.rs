//! Signed in-app updates via `tauri-plugin-updater` v2.
//!
//! MSI installs only ever fetch `windows-<arch>-msi`, NSIS installs only `windows-<arch>-nsis`,
//! macOS `.app` bundles fetch `darwin-<arch>`, and Linux AppImages fetch `linux-<arch>-appimage`.
//! `.deb` packages and unknown/portable installs report `supported = false` and keep the external download link.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::utils::config::BundleType;
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};
use tauri_plugin_updater::{Error as UpdaterError, Update, UpdaterExt};

const RELAUNCH_STATE: &str = "relaunch-state.json";
const PROGRESS_EVENT: &str = "desktop:update-progress";
const RELAUNCH_MAX_AGE_MS: u64 = 10 * 60 * 1000;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum InstallKind {
    Msi,
    Nsis,
    MacApp,
    AppImage,
    Deb,
    Unknown,
}

impl InstallKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Msi => "msi",
            Self::Nsis => "nsis",
            Self::MacApp => "app",
            Self::AppImage => "appimage",
            Self::Deb => "deb",
            Self::Unknown => "unknown",
        }
    }

    pub fn target_for_arch(self, arch: &str) -> Option<String> {
        let mapped = match arch {
            "x86_64" => "x86_64",
            "aarch64" => "aarch64",
            "x86" => "i686",
            _ => return None,
        };
        match self {
            Self::Msi => Some(format!("windows-{mapped}-msi")),
            Self::Nsis => Some(format!("windows-{mapped}-nsis")),
            Self::MacApp => Some(format!("darwin-{mapped}")),
            Self::AppImage => Some(format!("linux-{mapped}-appimage")),
            Self::Deb | Self::Unknown => None,
        }
    }
}

#[derive(Default)]
pub struct UpdaterManager {
    pending: Mutex<Option<Update>>,
    ready: Mutex<Option<(Update, Vec<u8>)>>,
    installing: AtomicBool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub version: String,
    pub supported: bool,
    pub installer_kind: String,
    pub target: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub supported: bool,
    pub installer_kind: String,
    pub current_version: String,
    pub available: bool,
    pub version: Option<String>,
    pub notes: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateProgress {
    stage: &'static str,
    downloaded: u64,
    total: Option<u64>,
    percent: Option<u8>,
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Eq, Serialize)]
#[serde(default, rename_all = "camelCase")]
struct RelaunchState {
    minimized: bool,
    saved_at_ms: u64,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

fn relaunch_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_config_dir()
        .map_err(|e| e.to_string())?
        .join(RELAUNCH_STATE))
}

fn save_relaunch_state(app: &AppHandle, minimized: bool) {
    let state = RelaunchState {
        minimized,
        saved_at_ms: now_ms(),
    };
    let _ = crate::write_config(app, RELAUNCH_STATE, &state);
}

fn clear_relaunch_state(app: &AppHandle) {
    if let Ok(path) = relaunch_path(app) {
        let _ = fs::remove_file(path);
    }
}

/// One-shot state written just before an in-app update installs, so the updated app reopens in the
/// same window/tray state even when the installer relaunches with stale startup arguments.
pub fn consume_relaunch_state(app: &AppHandle) -> Option<bool> {
    let path = relaunch_path(app).ok()?;
    let bytes = fs::read(&path).ok()?;
    let _ = fs::remove_file(&path);
    parse_relaunch_state(&bytes, now_ms())
}

fn parse_relaunch_state(bytes: &[u8], now: u64) -> Option<bool> {
    let state: RelaunchState = serde_json::from_slice(bytes).ok()?;
    if now.saturating_sub(state.saved_at_ms) <= RELAUNCH_MAX_AGE_MS {
        Some(state.minimized)
    } else {
        None
    }
}

fn classify_bundle_type(bundle: Option<BundleType>, has_appimage_env: bool) -> Option<InstallKind> {
    match bundle? {
        BundleType::Msi => Some(InstallKind::Msi),
        BundleType::Nsis => Some(InstallKind::Nsis),
        BundleType::App => Some(InstallKind::MacApp),
        BundleType::AppImage => Some(if has_appimage_env {
            InstallKind::AppImage
        } else {
            InstallKind::Unknown
        }),
        BundleType::Deb | BundleType::Rpm | BundleType::Pacman => Some(InstallKind::Deb),
        _ => None,
    }
}

#[cfg(target_os = "windows")]
fn normalize_win_dir(path: &str) -> String {
    path.trim()
        .trim_matches('"')
        .trim_end_matches(['\\', '/'])
        .to_ascii_lowercase()
}

#[cfg(target_os = "windows")]
fn has_msi_uninstall_entry(exe_dir: &Path, product_name: &str) -> bool {
    use windows::core::PCWSTR;
    use windows::Win32::System::Registry::{
        RegCloseKey, RegEnumKeyExW, RegOpenKeyExW, RegQueryValueExW, HKEY, HKEY_CURRENT_USER,
        HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_32KEY, KEY_WOW64_64KEY, REG_EXPAND_SZ, REG_SZ,
    };

    fn to_wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    unsafe fn read_reg_string(key: HKEY, name: &str) -> Option<String> {
        let wname = to_wide(name);
        let mut reg_type = windows::Win32::System::Registry::REG_VALUE_TYPE(0);
        let mut size = 0u32;
        if RegQueryValueExW(
            key,
            PCWSTR(wname.as_ptr()),
            None,
            Some(&mut reg_type),
            None,
            Some(&mut size),
        )
        .is_err()
            || size < 2
            || (reg_type != REG_SZ && reg_type != REG_EXPAND_SZ)
        {
            return None;
        }
        let mut buf = vec![0u16; (size as usize).div_ceil(2)];
        if RegQueryValueExW(
            key,
            PCWSTR(wname.as_ptr()),
            None,
            None,
            Some(buf.as_mut_ptr() as *mut u8),
            Some(&mut size),
        )
        .is_err()
        {
            return None;
        }
        let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
        Some(String::from_utf16_lossy(&buf[..len]))
    }

    let target_dir = normalize_win_dir(&exe_dir.to_string_lossy());
    let in_program_files = target_dir.contains("\\program files");
    let subkey = to_wide("Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall");

    for root in [HKEY_LOCAL_MACHINE, HKEY_CURRENT_USER] {
        for view in [KEY_READ | KEY_WOW64_64KEY, KEY_READ | KEY_WOW64_32KEY] {
            let mut hkey = HKEY::default();
            if unsafe { RegOpenKeyExW(root, PCWSTR(subkey.as_ptr()), Some(0), view, &mut hkey) }
                .is_err()
            {
                continue;
            }
            let mut index = 0u32;
            let mut matched = false;
            loop {
                let mut name_buf = [0u16; 256];
                let mut name_len = name_buf.len() as u32;
                let res = unsafe {
                    RegEnumKeyExW(
                        hkey,
                        index,
                        Some(windows::core::PWSTR(name_buf.as_mut_ptr())),
                        &mut name_len,
                        None,
                        None,
                        None,
                        None,
                    )
                };
                if res.is_err() {
                    break;
                }
                index += 1;
                let mut child = HKEY::default();
                if unsafe {
                    RegOpenKeyExW(hkey, PCWSTR(name_buf.as_ptr()), Some(0), view, &mut child)
                }
                .is_err()
                {
                    continue;
                }
                let uninstall = unsafe { read_reg_string(child, "UninstallString") }
                    .unwrap_or_default()
                    .to_ascii_lowercase();
                if uninstall.contains("msiexec") {
                    let install_loc = unsafe { read_reg_string(child, "InstallLocation") }
                        .map(|v| normalize_win_dir(&v))
                        .unwrap_or_default();
                    let display_name = unsafe { read_reg_string(child, "DisplayName") }
                        .unwrap_or_default();
                    if (!install_loc.is_empty() && install_loc == target_dir)
                        || (in_program_files && display_name.eq_ignore_ascii_case(product_name))
                    {
                        matched = true;
                    }
                }
                unsafe {
                    let _ = RegCloseKey(child);
                }
                if matched {
                    break;
                }
            }
            unsafe {
                let _ = RegCloseKey(hkey);
            }
            if matched {
                return true;
            }
        }
    }
    false
}

pub fn detect_install_kind(app: &AppHandle) -> InstallKind {
    let has_appimage = std::env::var_os("APPIMAGE").is_some();
    if let Some(kind) = classify_bundle_type(tauri::utils::platform::bundle_type(), has_appimage) {
        #[cfg(target_os = "macos")]
        if kind == InstallKind::MacApp {
            let inside_bundle = std::env::current_exe()
                .ok()
                .and_then(|p| p.to_str().map(|s| s.contains(".app/Contents/MacOS/")))
                .unwrap_or(false);
            return if inside_bundle {
                InstallKind::MacApp
            } else {
                InstallKind::Unknown
            };
        }
        return kind;
    }

    #[cfg(target_os = "windows")]
    {
        if let Ok(exe) = std::env::current_exe() {
            if let Some(dir) = exe.parent() {
                if dir.join("uninstall.exe").is_file() {
                    return InstallKind::Nsis;
                }
                if has_msi_uninstall_entry(dir, &app.package_info().name) {
                    return InstallKind::Msi;
                }
            }
        }
        InstallKind::Unknown
    }

    #[cfg(target_os = "linux")]
    {
        let _ = app;
        if has_appimage {
            InstallKind::AppImage
        } else {
            InstallKind::Unknown
        }
    }

    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
    {
        let _ = app;
        InstallKind::Unknown
    }
}

fn current_info(app: &AppHandle) -> UpdateInfo {
    let kind = detect_install_kind(app);
    let target = kind.target_for_arch(std::env::consts::ARCH);
    UpdateInfo {
        version: app.package_info().version.to_string(),
        supported: target.is_some(),
        installer_kind: kind.as_str().into(),
        target,
    }
}

fn classify_error(err: &UpdaterError) -> String {
    match err {
        UpdaterError::Minisign(_)
        | UpdaterError::Base64(_)
        | UpdaterError::SignatureUtf8(_)
        | UpdaterError::MissingSignedVersion
        | UpdaterError::SignedVersionMismatch { .. }
        | UpdaterError::InvalidUpdaterFormat
        | UpdaterError::BinaryNotFoundInArchive => format!("signature:{err}"),
        UpdaterError::Reqwest(e) => {
            if e.status().is_some() {
                format!("server:{err}")
            } else {
                format!("network:{err}")
            }
        }
        UpdaterError::Network(msg) => {
            if msg.contains("status:") {
                format!("server:{msg}")
            } else {
                format!("network:{msg}")
            }
        }
        UpdaterError::ReleaseNotFound
        | UpdaterError::TargetNotFound(_)
        | UpdaterError::TargetsNotFound(_) => format!("server:{err}"),
        UpdaterError::Io(e) => {
            if e.raw_os_error() == Some(1223) || e.to_string().to_ascii_lowercase().contains("cancel")
            {
                format!("cancelled:{err}")
            } else {
                format!("install:{err}")
            }
        }
        _ => format!("install:{err}"),
    }
}

/// The wallpaper runs from the same file, which the installer cannot replace while it is in use.
#[cfg(target_os = "windows")]
fn stop_wallpaper_and_wait() -> Result<(), String> {
    use windows::core::PWSTR;
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_FORMAT,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };

    fn sibling_running(self_pid: u32, self_exe: &str) -> bool {
        unsafe {
            let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
                return true; // unknown is not gone
            };
            let mut entry = PROCESSENTRY32W {
                dwSize: size_of::<PROCESSENTRY32W>() as u32,
                ..Default::default()
            };
            let mut found = true;
            if Process32FirstW(snap, &mut entry).is_ok() {
                found = false;
                loop {
                    if entry.th32ProcessID != self_pid && entry.th32ProcessID != 0 {
                        if let Ok(handle) =
                            OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, entry.th32ProcessID)
                        {
                            let mut buf = [0u16; 1024];
                            let mut len = buf.len() as u32;
                            if QueryFullProcessImageNameW(
                                handle,
                                PROCESS_NAME_FORMAT(0),
                                PWSTR(buf.as_mut_ptr()),
                                &mut len,
                            )
                            .is_ok()
                            {
                                let path = String::from_utf16_lossy(&buf[..len as usize]);
                                if path.eq_ignore_ascii_case(self_exe) {
                                    found = true;
                                }
                            }
                            let _ = CloseHandle(handle);
                            if found {
                                break;
                            }
                        }
                    }
                    if Process32NextW(snap, &mut entry).is_err() {
                        break;
                    }
                }
            }
            let _ = CloseHandle(snap);
            found
        }
    }

    crate::backdrop::stop();
    let exe = std::env::current_exe().map_err(|e| format!("install:{e}"))?;
    let self_pid = std::process::id();
    let self_exe = exe.to_string_lossy().to_string();
    let deadline = Instant::now() + Duration::from_secs(8);
    while Instant::now() < deadline {
        if !sibling_running(self_pid, &self_exe) {
            return Ok(());
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    Err("install:The live wallpaper is still running".into())
}

#[cfg(not(target_os = "windows"))]
fn stop_wallpaper_and_wait() -> Result<(), String> {
    Ok(())
}

/// Starts the installer and leaves the app as it is; the caller ends the app only when this worked. (The plugin's own
/// install() takes the tray icon away first.) Windows asks for approval after the app has closed, so cmd waits for the
/// installer and opens the app again when it was refused or failed.
#[cfg(target_os = "windows")]
fn launch_installer(app: &AppHandle, bytes: &[u8]) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    let fail = |e: std::io::Error| format!("install:{e}");
    let msi = match detect_install_kind(app) {
        InstallKind::Msi => true,
        InstallKind::Nsis => false,
        _ => return Err("unsupported:Unknown installation".into()),
    };
    let quiet = app.config().plugins.0.get("updater").is_some_and(|u| u["windows"]["installMode"] == "quiet");
    let exe = std::env::current_exe().map_err(fail)?;
    let system = PathBuf::from(std::env::var_os("SystemRoot").unwrap_or_else(|| r"C:\Windows".into())).join("System32");
    let dir = std::env::temp_dir();
    let file = dir.join(format!("islamic-tv-os-update-{}.{}", now_ms(), if msi { "msi" } else { "exe" }));
    fs::write(&file, bytes)
        .and_then(|()| {
            std::process::Command::new(system.join("cmd.exe"))
                .raw_arg(installer_command(msi, quiet))
                .env("ITV_MSIEXEC", system.join("msiexec.exe"))
                .env("ITV_SETUP", &file)
                .env("ITV_APP", &exe)
                .current_dir(&dir)
                .creation_flags(0x0800_0000) // no console window
                .spawn()
                .map(drop)
        })
        .map_err(|e| {
            let _ = fs::remove_file(&file);
            fail(e)
        })
}

/// The paths come from the environment with delayed expansion (!NAME!), so no character in them means anything to cmd.
/// 1641 and 3010 are Windows Installer's "done, restart needed".
#[cfg(target_os = "windows")]
fn installer_command(msi: bool, quiet: bool) -> String {
    let run = match (msi, quiet) {
        (true, true) => r#""!ITV_MSIEXEC!" /i "!ITV_SETUP!" /quiet /promptrestart AUTOLAUNCHAPP=True"#,
        (true, false) => r#""!ITV_MSIEXEC!" /i "!ITV_SETUP!" /passive /promptrestart AUTOLAUNCHAPP=True"#,
        (false, true) => r#""!ITV_SETUP!" /S /R /UPDATE"#,
        (false, false) => r#""!ITV_SETUP!" /P /R /UPDATE"#,
    };
    format!(
        r#"/d /v:on /s /c "start "" /wait {run} & (if not !errorlevel!==0 if not !errorlevel!==1641 if not !errorlevel!==3010 start "" "!ITV_APP!") & del "!ITV_SETUP!" ""#
    )
}

fn build_updater(app: &AppHandle, target: &str) -> Result<tauri_plugin_updater::Updater, String> {
    app.updater_builder()
        .target(target.to_string())
        .timeout(Duration::from_secs(20))
        // Only offer newer stable releases (skip prereleases).
        .version_comparator(|current, release| {
            release.version.pre.is_empty() && release.version > current
        })
        .build()
        .map_err(|e| classify_error(&e))
}

#[tauri::command]
pub fn desktop_update_info(window: WebviewWindow, app: AppHandle) -> Result<UpdateInfo, String> {
    if window.label() != "main" {
        return Err("forbidden".into());
    }
    Ok(current_info(&app))
}

#[tauri::command]
pub async fn check_app_update(
    window: WebviewWindow,
    app: AppHandle,
    state: State<'_, UpdaterManager>,
) -> Result<UpdateCheckResult, String> {
    if window.label() != "main" {
        return Err("forbidden".into());
    }
    let info = current_info(&app);
    let Some(target) = info.target.as_deref() else {
        return Ok(UpdateCheckResult {
            supported: false,
            installer_kind: info.installer_kind,
            current_version: info.version,
            available: false,
            version: None,
            notes: None,
        });
    };

    let updater = build_updater(&app, target)?;
    let found = updater.check().await.map_err(|e| classify_error(&e))?;
    match found {
        Some(update) => {
            let version = update.version.clone();
            let notes = update.body.clone();
            if let Ok(mut slot) = state.pending.lock() {
                *slot = Some(update);
            }
            Ok(UpdateCheckResult {
                supported: true,
                installer_kind: info.installer_kind,
                current_version: info.version,
                available: true,
                version: Some(version),
                notes,
            })
        }
        None => {
            if let Ok(mut slot) = state.pending.lock() {
                *slot = None;
            }
            Ok(UpdateCheckResult {
                supported: true,
                installer_kind: info.installer_kind,
                current_version: info.version,
                available: false,
                version: None,
                notes: None,
            })
        }
    }
}

#[tauri::command]
pub async fn download_app_update(
    window: WebviewWindow,
    app: AppHandle,
    state: State<'_, UpdaterManager>,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("forbidden".into());
    }
    if state.ready.lock().is_ok_and(|slot| slot.is_some()) {
        return Ok(()); // the page was loaded again after the download
    }
    if state.installing.swap(true, Ordering::SeqCst) {
        return Err("busy:Update already in progress".into());
    }

    struct Guard<'a>(&'a AtomicBool);
    impl Drop for Guard<'_> {
        fn drop(&mut self) {
            self.0.store(false, Ordering::SeqCst);
        }
    }
    let guard = Guard(&state.installing);

    let info = current_info(&app);
    let Some(target) = info.target.as_deref() else {
        return Err("unsupported:In-app updates are not supported for this install type".into());
    };

    let mut update = match state.pending.lock().ok().and_then(|mut s| s.take()) {
        Some(u) => u,
        None => {
            let updater = build_updater(&app, target)?;
            updater
                .check()
                .await
                .map_err(|e| classify_error(&e))?
                .ok_or_else(|| "no_update:Already on the latest version".to_string())?
        }
    };
    update.timeout = Some(Duration::from_secs(900)); // the whole download, also on a slow line

    let emit_progress = |stage: &'static str, downloaded: u64, total: Option<u64>| {
        let percent = total
            .filter(|&t| t > 0)
            .map(|t| ((downloaded.saturating_mul(100)) / t).min(100) as u8);
        let _ = app.emit_to(
            "main",
            PROGRESS_EVENT,
            UpdateProgress {
                stage,
                downloaded,
                total,
                percent,
            },
        );
    };

    emit_progress("downloading", 0, None);
    let downloaded = Arc::new(Mutex::new((0u64, Instant::now() - Duration::from_secs(1))));
    let total_seen = Arc::new(Mutex::new(None::<u64>));
    let dl_ref = Arc::clone(&downloaded);
    let tot_ref = Arc::clone(&total_seen);
    let app_chunk = app.clone();
    let app_done = app.clone();
    let dl_done = Arc::clone(&downloaded);
    let tot_done = Arc::clone(&total_seen);

    let bytes = match update
        .download(
            move |chunk, content_len| {
                if let Some(len) = content_len {
                    if let Ok(mut t) = tot_ref.lock() {
                        *t = Some(len);
                    }
                }
                if let Ok(mut guard) = dl_ref.lock() {
                    guard.0 = guard.0.saturating_add(chunk as u64);
                    let now = Instant::now();
                    if now.duration_since(guard.1) >= Duration::from_millis(80)
                        || content_len.is_some_and(|t| guard.0 >= t)
                    {
                        guard.1 = now;
                        let percent = content_len
                            .filter(|&t| t > 0)
                            .map(|t| ((guard.0.saturating_mul(100)) / t).min(100) as u8);
                        let _ = app_chunk.emit_to(
                            "main",
                            PROGRESS_EVENT,
                            UpdateProgress {
                                stage: "downloading",
                                downloaded: guard.0,
                                total: content_len,
                                percent,
                            },
                        );
                    }
                }
            },
            move || {
                let dl = dl_done.lock().map(|g| g.0).unwrap_or(0);
                let tot = tot_done.lock().ok().and_then(|t| *t).or(Some(dl));
                let _ = app_done.emit_to(
                    "main",
                    PROGRESS_EVENT,
                    UpdateProgress {
                        stage: "verifying",
                        downloaded: dl,
                        total: tot,
                        percent: Some(100),
                    },
                );
            },
        )
        .await
    {
        Ok(bytes) => bytes,
        Err(err) => {
            if let Ok(mut slot) = state.pending.lock() {
                *slot = Some(update);
            }
            return Err(classify_error(&err));
        }
    };

    if let Ok(mut slot) = state.ready.lock() {
        *slot = Some((update, bytes));
        std::mem::forget(guard); // still busy until install_app_update() ends
    }
    Ok(())
}

/// Second step, so that the page can wait for an adhan between the download and the restart.
#[tauri::command]
pub async fn install_app_update(
    window: WebviewWindow,
    app: AppHandle,
    state: State<'_, UpdaterManager>,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("forbidden".into());
    }
    let Some((update, bytes)) = state.ready.lock().ok().and_then(|mut slot| slot.take()) else {
        return Err("install:Nothing was downloaded".into());
    };
    let minimized =
        !window.is_visible().unwrap_or(true) || window.is_minimized().unwrap_or(false);
    save_relaunch_state(&app, minimized);

    let (handle, install) = (app.clone(), update.clone());
    let result = tauri::async_runtime::spawn_blocking(move || {
        stop_wallpaper_and_wait()?;
        #[cfg(target_os = "windows")]
        {
            let _ = install;
            launch_installer(&handle, &bytes)
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = handle;
            install.install(&bytes).map_err(|e| classify_error(&e))
        }
    })
    .await
    .unwrap_or_else(|e| Err(format!("install:{e}")));

    if let Err(err) = result {
        clear_relaunch_state(&app);
        if crate::current_prefs(&app.state::<crate::TrayState>()).is_ok_and(|p| p.wallpaper) {
            crate::wallpaper::resume(&app);
        }
        if let Ok(mut slot) = state.pending.lock() {
            *slot = Some(update);
        }
        state.installing.store(false, Ordering::SeqCst);
        return Err(err);
    }

    crate::QUITTING.store(true, Ordering::SeqCst);
    #[cfg(target_os = "windows")]
    {
        app.cleanup_before_exit();
        std::process::exit(0)
    }
    // macOS and AppImage: the app was replaced in place.
    #[cfg(not(target_os = "windows"))]
    app.restart()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn targets_keep_msi_and_nsis_separate_and_reject_deb_or_unknown() {
        assert_eq!(
            InstallKind::Msi.target_for_arch("x86_64").as_deref(),
            Some("windows-x86_64-msi")
        );
        assert_eq!(
            InstallKind::Nsis.target_for_arch("x86_64").as_deref(),
            Some("windows-x86_64-nsis")
        );
        assert_eq!(
            InstallKind::MacApp.target_for_arch("aarch64").as_deref(),
            Some("darwin-aarch64")
        );
        assert_eq!(
            InstallKind::AppImage.target_for_arch("x86_64").as_deref(),
            Some("linux-x86_64-appimage")
        );
        assert_eq!(InstallKind::Deb.target_for_arch("x86_64"), None);
        assert_eq!(InstallKind::Unknown.target_for_arch("x86_64"), None);
    }

    #[test]
    fn bundle_type_classification_never_mixes_installers() {
        assert_eq!(classify_bundle_type(Some(BundleType::Msi), false), Some(InstallKind::Msi));
        assert_eq!(classify_bundle_type(Some(BundleType::Nsis), false), Some(InstallKind::Nsis));
        assert_eq!(classify_bundle_type(Some(BundleType::Deb), false), Some(InstallKind::Deb));
        assert_eq!(classify_bundle_type(Some(BundleType::AppImage), true), Some(InstallKind::AppImage));
        assert_eq!(classify_bundle_type(Some(BundleType::AppImage), false), Some(InstallKind::Unknown));
        assert_eq!(classify_bundle_type(Some(BundleType::App), false), Some(InstallKind::MacApp));
        assert_eq!(classify_bundle_type(None, false), None);
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn the_app_opens_again_when_the_installer_fails() {
        let end = r#" & (if not !errorlevel!==0 if not !errorlevel!==1641 if not !errorlevel!==3010 start "" "!ITV_APP!") & del "!ITV_SETUP!" ""#;
        for (msi, run) in [
            (true, r#""!ITV_MSIEXEC!" /i "!ITV_SETUP!" /passive /promptrestart AUTOLAUNCHAPP=True"#),
            (false, r#""!ITV_SETUP!" /P /R /UPDATE"#),
        ] {
            assert_eq!(installer_command(msi, false), format!(r#"/d /v:on /s /c "start "" /wait {run}{end}"#));
        }
    }

    #[test]
    fn relaunch_state_is_fresh_only_within_window() {
        let fresh = serde_json::to_vec(&RelaunchState {
            minimized: true,
            saved_at_ms: 1_000_000,
        })
        .unwrap();
        assert_eq!(parse_relaunch_state(&fresh, 1_050_000), Some(true));
        assert_eq!(
            parse_relaunch_state(&fresh, 1_000_000 + RELAUNCH_MAX_AGE_MS + 1),
            None
        );
    }

    #[test]
    fn classifies_signature_and_network_errors() {
        assert!(classify_error(&UpdaterError::InvalidUpdaterFormat).starts_with("signature:"));
        assert!(classify_error(&UpdaterError::MissingSignedVersion).starts_with("signature:"));
        assert!(classify_error(&UpdaterError::ReleaseNotFound).starts_with("server:"));
        assert!(classify_error(&UpdaterError::Network("connection reset".into())).starts_with("network:"));
        assert!(classify_error(&UpdaterError::Network("Download request failed with status: 500".into())).starts_with("server:"));
    }
}
