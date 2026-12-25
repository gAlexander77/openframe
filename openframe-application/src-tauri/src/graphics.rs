//! Which graphics chip the window draws on (ADR-180). WebView2 takes that as
//! an argument when the window is made, so the choice is a file read before
//! the page exists, and a change counts from the next start.

use std::path::{Path, PathBuf};
use tauri::Manager;

/// In the window's arguments (tauri.conf.json): the fast chip, where there
/// are two.
const FAST: &str = "--force_high_performance_gpu";

fn marker(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    Ok(dir.join("save-battery"))
}

/// Whether the person chose battery over speed.
#[tauri::command]
pub fn graphics_saves(app: tauri::AppHandle) -> bool {
    marker(&app).is_ok_and(|m| m.exists())
}

#[tauri::command]
pub fn graphics_save(app: tauri::AppHandle, on: bool) -> Result<(), String> {
    let file = marker(&app)?;
    let done = if on {
        std::fs::create_dir_all(file.parent().unwrap_or(&file))
            .and_then(|()| std::fs::write(&file, ""))
    } else {
        std::fs::remove_file(&file)
    };
    match done {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
        _ => Ok(()),
    }
}

fn arguments(all: &str, save: bool) -> String {
    let kept = all.split_whitespace().filter(|a| !save || *a != FAST);
    kept.collect::<Vec<_>>().join(" ")
}

/// Whether this run saves battery: what was chosen, or what an OpenFrame that
/// is already open (a second window, a `--render`) started with. WebView2
/// refuses to run with two sets of arguments on the same data, for good in that
/// process, so there is no trying one and then the other.
fn saves_here(chosen: bool, data: &Path) -> bool {
    let used = data.join("graphics-in-use");
    let started_with = || std::fs::read(&used).is_ok_and(|b| b == b"save-battery");
    // Its browser holds this file while it runs, and lets go a moment after the
    // last window has closed: worth a wait for whoever switches and restarts.
    let lock = data.join("EBWebView").join("lockfile");
    const SHARING_VIOLATION: i32 = 32;
    let running = || {
        let open = std::fs::File::options().write(true).open(&lock);
        open.is_err_and(|e| e.raw_os_error() == Some(SHARING_VIOLATION))
    };
    for _ in 0..20 {
        if !running() {
            let _ = std::fs::create_dir_all(data);
            let word: &[u8] = if chosen { b"save-battery" } else { b"fast" };
            let _ = std::fs::write(&used, word);
            return chosen;
        }
        if started_with() == chosen {
            return chosen;
        }
        std::thread::sleep(std::time::Duration::from_millis(100));
    }
    started_with()
}

/// Make the main window as the config describes it, on the chosen chip. The
/// config leaves it to this ("create": false); one that does not has it.
pub fn open_window(app: &tauri::App) -> tauri::Result<()> {
    let config = app.config().app.windows.iter().find(|w| w.label == "main");
    let Some(mut config) = config.cloned() else {
        return Ok(());
    };
    if app.get_webview_window("main").is_some() {
        return Ok(());
    }
    let chosen = graphics_saves(app.handle().clone());
    let save = saves_here(chosen, &app.path().app_local_data_dir()?);
    config.additional_browser_args = config
        .additional_browser_args
        .map(|all| arguments(&all, save));
    tauri::WebviewWindowBuilder::from_config(app.handle(), &config)?.build()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_fast_chip_is_given_up_to_save_battery() {
        let conf: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let window = &conf["app"]["windows"][0];
        assert_eq!(window["create"], false);
        let all = window["additionalBrowserArgs"].as_str().unwrap();
        assert_eq!(arguments(all, false), all);
        let saving = arguments(all, true);
        assert!(all.contains(FAST) && !saving.contains(FAST));
        let count = |s: &str| s.split_whitespace().count();
        assert_eq!(count(&saving), count(all) - 1);
    }

    #[cfg(windows)]
    #[test]
    fn a_second_openframe_runs_as_the_first_was_started() {
        use std::os::windows::fs::OpenOptionsExt;
        let data = std::env::temp_dir().join(format!("openframe-graphics-{}", std::process::id()));
        std::fs::create_dir_all(data.join("EBWebView")).unwrap();
        // Nothing runs: the choice counts.
        assert!(saves_here(true, &data));
        assert!(!saves_here(false, &data));
        // As the browser holds it.
        let mut hold = std::fs::File::options();
        hold.write(true).create(true).share_mode(0);
        let first = hold.open(data.join("EBWebView/lockfile")).unwrap();
        assert!(!saves_here(true, &data));
        assert!(!saves_here(false, &data));
        drop(first);
        assert!(saves_here(true, &data));
        std::fs::remove_dir_all(&data).unwrap();
    }
}
