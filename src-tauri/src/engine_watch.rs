//! Starts the tracker again when the browser engine under it crashes.
//!
//! The windows are drawn by WebView2, which runs in processes of its own and
//! keeps its storage in the tracker's data folder. A USB drive dropping out
//! for a second can take it down: every window went black and stayed black,
//! while this process carried on, serving OBS the last run it was given. The
//! engine can't be brought back in a running process, so the tracker restarts,
//! once its drive is there to start from.
//!
//! The run goes along from memory. What was tracked last may be nowhere else:
//! the engine saves its storage some seconds late, and autosave.json can't be
//! written while the drive is gone.
use std::path::Path;
use std::sync::Mutex;

/// The run as it was last autosaved, whether or not the file could be written.
static RUN: Mutex<Option<String>> = Mutex::new(None);

/// Tells the restarted tracker which file has the run. In the temp folder,
/// which isn't on the drive that dropped out.
const RUN_FILE_VAR: &str = "JAWRYTRACKER_RECOVERED_RUN";

/// Keeps a copy of the run for a restart, from every autosave.
#[tauri::command]
pub fn remember_run(run: String) {
    *RUN.lock().unwrap() = Some(run);
}

/// The run a crash interrupted - once, to the first to ask after the restart.
#[tauri::command]
pub fn take_recovered_run() -> Option<String> {
    let path = std::env::var_os(RUN_FILE_VAR)?;
    std::env::remove_var(RUN_FILE_VAR);
    let run = std::fs::read_to_string(&path).ok()?;
    let _ = std::fs::remove_file(&path);
    *RUN.lock().unwrap() = Some(run.clone());
    Some(run)
}

/// Whether files can be written to a folder, tried with a real one: creating
/// a folder can succeed on a path that still refuses file writes.
pub fn can_write(folder: &Path) -> bool {
    let probe = folder.join(".write-test");
    let written = std::fs::write(&probe, b"").is_ok();
    let _ = std::fs::remove_file(&probe);
    written
}

#[cfg(target_os = "windows")]
pub use windows_engine::init;

#[cfg(target_os = "windows")]
mod windows_engine {
    use super::{can_write, RUN, RUN_FILE_VAR};
    use std::net::TcpStream;
    use std::path::Path;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{Mutex, OnceLock};
    use std::time::{Duration, Instant};
    use tauri::plugin::{Builder, TauriPlugin};
    use tauri::{AppHandle, Manager, Webview, Wry};
    use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        COREWEBVIEW2_PROCESS_FAILED_KIND, COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED,
        COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED,
    };
    use webview2_com::ProcessFailedEventHandler;
    use windows::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows::Win32::System::Memory::{
        VirtualLock, VirtualQuery, MEMORY_BASIC_INFORMATION, MEM_COMMIT, PAGE_GUARD, PAGE_NOACCESS,
    };
    use windows::Win32::System::Threading::{GetCurrentProcess, GetProcessWorkingSetSize, SetProcessWorkingSetSize};

    /// How many times in a row the tracker restarts itself, handed from one to the next.
    const RESTARTS_VAR: &str = "JAWRYTRACKER_RESTARTS";
    const MAX_RESTARTS: u32 = 3;
    /// Running this long, a crash is a new one rather than the last one again.
    const SETTLED: Duration = Duration::from_secs(120);

    static STARTED: OnceLock<Instant> = OnceLock::new();
    static RESTARTING: AtomicBool = AtomicBool::new(false);
    /// When windows were last loaded again after their page crashed.
    static RELOADS: Mutex<Vec<Instant>> = Mutex::new(Vec::new());

    pub fn init() -> TauriPlugin<Wry> {
        Builder::new("engine-watch")
            .setup(|_, _| {
                STARTED.get_or_init(Instant::now);
                std::thread::spawn(hold_program_in_memory);
                Ok(())
            })
            .on_webview_ready(|webview| watch(&webview))
            .build()
    }

    /// Has a window report when the engine under it fails.
    fn watch(webview: &Webview) {
        let app = webview.app_handle().clone();
        let _ = webview.with_webview(move |platform| unsafe {
            let Ok(view) = platform.controller().CoreWebView2() else { return };
            let handler = ProcessFailedEventHandler::create(Box::new(move |view, failure| {
                let mut kind = COREWEBVIEW2_PROCESS_FAILED_KIND::default();
                if let Some(failure) = failure {
                    failure.ProcessFailedKind(&mut kind)?;
                }
                if kind == COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED {
                    restart(&app);
                } else if kind == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED {
                    // Just the page in this window: the engine can load it again.
                    match view {
                        Some(view) if may_reload() => view.Reload()?,
                        _ => restart(&app),
                    }
                }
                // Anything else the engine replaces by itself.
                Ok(())
            }));
            let mut token = 0;
            let _ = view.add_ProcessFailed(&handler, &mut token);
        });
    }

    /// Pages that keep crashing aren't helped by loading them again. Every
    /// window can go at once, so there's room for all of them a few times.
    fn may_reload() -> bool {
        let mut reloads = RELOADS.lock().unwrap();
        reloads.retain(|at| at.elapsed() < Duration::from_secs(60));
        reloads.push(Instant::now());
        reloads.len() <= 24
    }

    /// Starts the tracker again with the run it has, once it can be.
    fn restart(app: &AppHandle) {
        // Every window reports the same crash.
        if RESTARTING.swap(true, Ordering::SeqCst) {
            return;
        }
        let app = app.clone();
        std::thread::spawn(move || {
            let settled = STARTED.get().is_some_and(|started| started.elapsed() > SETTLED);
            let restarts = match std::env::var(RESTARTS_VAR) {
                Ok(count) if !settled => count.parse().unwrap_or(0),
                _ => 0,
            };
            if restarts >= MAX_RESTARTS {
                app.dialog()
                    .message(
                        "The part of Windows that draws JawryTracker's windows (WebView2) keeps crashing, so JawryTracker is closing.\n\n\
                         Your run is saved. If JawryTracker is on an external drive, check its connection before opening it again.",
                    )
                    .title("JawryTracker")
                    .kind(MessageDialogKind::Error)
                    .blocking_show();
                app.exit(1);
                return;
            }

            wait_until_startable(&app);
            if let Some(run) = RUN.lock().unwrap().as_deref() {
                let file = std::env::temp_dir().join(format!("jawrytracker-run-{}.json", std::process::id()));
                if std::fs::write(&file, run).is_ok() {
                    std::env::set_var(RUN_FILE_VAR, file);
                }
            }
            std::env::set_var(RESTARTS_VAR, (restarts + 1).to_string());
            app.restart();
        });
    }

    /// Waits for the drive, however long it takes: started without its data
    /// folder, the tracker would fall back to another one, with none of the
    /// run or settings in it.
    fn wait_until_startable(app: &AppHandle) {
        // Twice in a row, as a loose connection can come and go.
        let mut ready = 0;
        while ready < 2 {
            std::thread::sleep(Duration::from_secs(1));
            ready = if startable(app) { ready + 1 } else { 0 };
        }
    }

    fn startable(app: &AppHandle) -> bool {
        let program = std::env::current_exe().is_ok_and(|path| std::fs::read(path).is_ok());
        let data = std::env::var("JAWRYTRACKER_PORTABLE_DIR").map_or(true, |folder| can_write(Path::new(&folder)));
        // A dev build's pages come from the dev server, which may have gone
        // down with the drive. Without it the window would never show.
        let pages = match &app.config().build.dev_url {
            Some(url) if tauri::is_dev() => {
                TcpStream::connect((url.host_str().unwrap_or("localhost"), url.port_or_known_default().unwrap_or(80))).is_ok()
            }
            _ => true,
        };
        program && data && pages
    }

    /// Keeps the whole program in memory. Windows reads a program's code from
    /// its file as it gets to it, and ends the program when it can't - which
    /// the code above would run into first, as it's only ever needed once the
    /// drive has been gone.
    fn hold_program_in_memory() {
        unsafe {
            let Ok(program) = GetModuleHandleW(None) else { return };
            let mut parts = Vec::new();
            let mut address = program.0 as usize;
            let mut part = MEMORY_BASIC_INFORMATION::default();
            let size = std::mem::size_of::<MEMORY_BASIC_INFORMATION>();
            while VirtualQuery(Some(address as _), &mut part, size) != 0 && part.AllocationBase == program.0 as _ {
                if part.State == MEM_COMMIT && (part.Protect & (PAGE_NOACCESS | PAGE_GUARD)).0 == 0 {
                    parts.push((part.BaseAddress, part.RegionSize));
                }
                address = part.BaseAddress as usize + part.RegionSize;
            }

            // Only as much can be held as the process is guaranteed.
            let total: usize = parts.iter().map(|(_, size)| size).sum();
            let (mut least, mut most) = (0, 0);
            let process = GetCurrentProcess();
            if GetProcessWorkingSetSize(process, &mut least, &mut most).is_ok() {
                let _ = SetProcessWorkingSetSize(process, least + total, most + total);
            }
            for (address, size) in parts {
                let _ = VirtualLock(address, size);
            }
        }
    }
}
