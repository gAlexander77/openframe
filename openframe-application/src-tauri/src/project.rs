//! Projects on disk (ADR-011): `<app data>/projects/<id>.json`, the previous
//! save as `<id>.json.bak`, and `<id>.summary.json` for the home screen, so
//! listing projects never parses whole timelines. Every write goes to a
//! temporary file first and is moved into place. Earlier versions (ADR-172)
//! are `backups/<id>/<at>.json`, each with its summary; which ones to keep
//! is the webview's to say (src/lib/backups.ts).

use crate::files;
use std::{
    fs,
    io::{self, Write},
    path::{Path, PathBuf},
};
use tauri::Manager;

fn dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let d = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("projects");
    fs::create_dir_all(&d).map_err(|e| format!("{}: {e}", d.display()))?;
    Ok(d)
}

/// Ids become file names, so they must not be able to name anything else.
fn check_id(id: &str) -> Result<(), String> {
    let ok = !id.is_empty()
        && id.len() <= 64
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-');
    ok.then_some(())
        .ok_or_else(|| format!("not a project id: {id:?}"))
}

/// Write `bytes` to `path` so that a crash leaves either the old file or the
/// new one, never half of either: temp file, flush to disk, then move.
fn write_atomic(path: &Path, bytes: &[u8], keep_previous: bool) -> io::Result<()> {
    let with = |suffix: &str| {
        let mut p = path.as_os_str().to_owned();
        p.push(suffix);
        PathBuf::from(p)
    };
    let tmp = with(".tmp");
    {
        let mut f = fs::File::create(&tmp)?;
        f.write_all(bytes)?;
        f.sync_all()?;
    } // closed before the move, or Windows answers os error 32
    if keep_previous && path.exists() {
        fs::copy(path, with(".bak"))?;
    }
    files::replace(&tmp, path)
}

pub fn save(dir: &Path, id: &str, project: &str, summary: &str) -> Result<(), String> {
    check_id(id)?;
    let shown = |p: &Path, e: io::Error| format!("{}: {e}", p.display());
    let main = dir.join(format!("{id}.json"));
    write_atomic(&main, project.as_bytes(), true).map_err(|e| shown(&main, e))?;
    let sum = dir.join(format!("{id}.summary.json"));
    write_atomic(&sum, summary.as_bytes(), false).map_err(|e| shown(&sum, e))
}

pub fn load(dir: &Path, id: &str) -> Result<String, String> {
    check_id(id)?;
    let p = dir.join(format!("{id}.json"));
    fs::read_to_string(&p).map_err(|e| format!("{}: {e}", p.display()))
}

/// Every summary, newest first. A summary that does not parse (a write cut
/// short before this code existed, a hand edit) is skipped, not fatal.
pub fn list(dir: &Path) -> Result<Vec<serde_json::Value>, String> {
    let mut out: Vec<serde_json::Value> = fs::read_dir(dir)
        .map_err(|e| format!("{}: {e}", dir.display()))?
        .flatten()
        .filter(|e| e.file_name().to_string_lossy().ends_with(".summary.json"))
        .filter_map(|e| serde_json::from_slice(&fs::read(e.path()).ok()?).ok())
        .collect();
    let updated = |v: &serde_json::Value| v["updatedAt"].as_f64().unwrap_or(0.0);
    out.sort_by(|a, b| updated(b).total_cmp(&updated(a)));
    Ok(out)
}

pub fn delete(dir: &Path, id: &str) -> Result<(), String> {
    check_id(id)?;
    for name in [
        format!("{id}.json"),
        format!("{id}.json.bak"),
        format!("{id}.summary.json"),
    ] {
        match fs::remove_file(dir.join(&name)) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(format!("{name}: {e}")),
            _ => {}
        }
    }
    match fs::remove_dir_all(backups(dir, id)) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(format!("backups of {id}: {e}")),
        _ => Ok(()),
    }
}

/// The folder of a project's earlier versions. Callers check the id.
fn backups(dir: &Path, id: &str) -> PathBuf {
    dir.join("backups").join(id)
}

/// Keep the project file as it is on disk now, as the version last edited at
/// `at`. The summary goes first: a version is there once its project is.
pub fn keep_backup(dir: &Path, id: &str, at: u64, summary: &str) -> Result<(), String> {
    let project = load(dir, id)?;
    let d = backups(dir, id);
    let shown = |p: &Path, e: io::Error| format!("{}: {e}", p.display());
    fs::create_dir_all(&d).map_err(|e| shown(&d, e))?;
    for (name, text) in [
        (format!("{at}.summary.json"), summary),
        (format!("{at}.json"), project.as_str()),
    ] {
        let p = d.join(name);
        write_atomic(&p, text.as_bytes(), false).map_err(|e| shown(&p, e))?;
    }
    Ok(())
}

/// Every version, newest first: when, the size of its file, and its summary
/// (null when that does not parse: the version itself may still be whole).
pub fn list_backups(dir: &Path, id: &str) -> Result<Vec<(u64, u64, serde_json::Value)>, String> {
    check_id(id)?;
    let d = backups(dir, id);
    let entries = match fs::read_dir(&d) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
        r => r.map_err(|e| format!("{}: {e}", d.display()))?,
    };
    let mut out: Vec<_> = entries
        .flatten()
        .filter_map(|e| {
            let at: u64 = e
                .file_name()
                .to_str()?
                .strip_suffix(".json")?
                .parse()
                .ok()?;
            let about = fs::read(d.join(format!("{at}.summary.json"))).ok();
            let about = about.and_then(|b| serde_json::from_slice(&b).ok());
            Some((at, e.metadata().ok()?.len(), about.unwrap_or_default()))
        })
        .collect();
    out.sort_by_key(|b| std::cmp::Reverse(b.0));
    Ok(out)
}

pub fn load_backup(dir: &Path, id: &str, at: u64) -> Result<String, String> {
    check_id(id)?;
    let p = backups(dir, id).join(format!("{at}.json"));
    fs::read_to_string(&p).map_err(|e| format!("{}: {e}", p.display()))
}

pub fn drop_backups(dir: &Path, id: &str, at: &[u64]) -> Result<(), String> {
    check_id(id)?;
    let d = backups(dir, id);
    for name in at
        .iter()
        .flat_map(|t| [format!("{t}.json"), format!("{t}.summary.json")])
    {
        match fs::remove_file(d.join(&name)) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(format!("{name}: {e}")),
            _ => {}
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn backup_keep(
    app: tauri::AppHandle,
    id: String,
    at: u64,
    summary: String,
) -> Result<(), String> {
    keep_backup(&dir(&app)?, &id, at, &summary)
}

#[tauri::command]
pub async fn backup_list(
    app: tauri::AppHandle,
    id: String,
) -> Result<Vec<(u64, u64, serde_json::Value)>, String> {
    list_backups(&dir(&app)?, &id)
}

#[tauri::command]
pub async fn backup_load(app: tauri::AppHandle, id: String, at: u64) -> Result<String, String> {
    load_backup(&dir(&app)?, &id, at)
}

#[tauri::command]
pub async fn backup_drop(app: tauri::AppHandle, id: String, at: Vec<u64>) -> Result<(), String> {
    drop_backups(&dir(&app)?, &id, &at)
}

#[tauri::command]
pub async fn project_list(app: tauri::AppHandle) -> Result<Vec<serde_json::Value>, String> {
    list(&dir(&app)?)
}

/// The project as JSON text; the webview parses it.
#[tauri::command]
pub async fn project_load(app: tauri::AppHandle, id: String) -> Result<String, String> {
    load(&dir(&app)?, &id)
}

#[tauri::command]
pub async fn project_save(
    app: tauri::AppHandle,
    id: String,
    project: String,
    summary: String,
) -> Result<(), String> {
    save(&dir(&app)?, &id, &project, &summary)
}

#[tauri::command]
pub async fn project_delete(app: tauri::AppHandle, id: String) -> Result<(), String> {
    delete(&dir(&app)?, &id)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("ve-project-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn save_list_load_delete() {
        let d = temp_dir("roundtrip");
        save(&d, "p_old", r#"{"v":1}"#, r#"{"id":"p_old","updatedAt":1}"#).unwrap();
        save(&d, "p_new", r#"{"v":2}"#, r#"{"id":"p_new","updatedAt":2}"#).unwrap();
        let ids: Vec<_> = list(&d).unwrap().iter().map(|v| v["id"].clone()).collect();
        assert_eq!(ids, ["p_new", "p_old"], "newest first");
        assert_eq!(load(&d, "p_old").unwrap(), r#"{"v":1}"#);

        delete(&d, "p_old").unwrap();
        assert_eq!(list(&d).unwrap().len(), 1);
        assert!(load(&d, "p_old").is_err());
        delete(&d, "p_old").unwrap(); // deleting twice is fine
    }

    #[test]
    fn a_save_replaces_and_keeps_the_previous_version() {
        let d = temp_dir("bak");
        save(&d, "p1", "first", "{}").unwrap();
        save(&d, "p1", "second", "{}").unwrap();
        assert_eq!(load(&d, "p1").unwrap(), "second");
        assert_eq!(fs::read_to_string(d.join("p1.json.bak")).unwrap(), "first");
        let leftovers: Vec<_> = fs::read_dir(&d)
            .unwrap()
            .flatten()
            .filter(|e| e.file_name().to_string_lossy().ends_with(".tmp"))
            .collect();
        assert!(leftovers.is_empty(), "no temp files left behind");
    }

    #[test]
    fn earlier_versions_are_kept_listed_and_go_with_the_project() {
        let d = temp_dir("backups");
        assert!(list_backups(&d, "p1").unwrap().is_empty());
        assert!(
            keep_backup(&d, "p1", 1, "{}").is_err(),
            "nothing saved to keep"
        );
        let summary = r#"{"id":"p1","updatedAt":1}"#;
        save(&d, "p1", "first", summary).unwrap();
        keep_backup(&d, "p1", 1000, r#"{"clips":1}"#).unwrap();
        save(&d, "p1", "second", summary).unwrap();
        keep_backup(&d, "p1", 2000, r#"{"clips":2}"#).unwrap();
        let all = list_backups(&d, "p1").unwrap();
        assert_eq!(all[0], (2000, 6, serde_json::json!({"clips": 2})));
        assert_eq!(all[1].0, 1000, "newest first");
        assert_eq!(load_backup(&d, "p1", 1000).unwrap(), "first");
        assert_eq!(load(&d, "p1").unwrap(), "second");
        assert_eq!(list(&d).unwrap().len(), 1, "Home lists no versions");

        // A damaged summary leaves its version in the list.
        fs::write(d.join("backups/p1/1000.summary.json"), "{\"cl").unwrap();
        assert!(list_backups(&d, "p1").unwrap()[1].2.is_null());

        drop_backups(&d, "p1", &[1000, 1000]).unwrap(); // twice is fine
        assert_eq!(list_backups(&d, "p1").unwrap().len(), 1);
        for bad in ["", "..", "../p1", r"a\b"] {
            assert!(keep_backup(&d, bad, 1, "{}").is_err());
            assert!(list_backups(&d, bad).is_err());
            assert!(load_backup(&d, bad, 1).is_err());
            assert!(drop_backups(&d, bad, &[1]).is_err());
        }
        delete(&d, "p1").unwrap();
        assert!(!d.join("backups/p1").exists());
    }

    #[test]
    fn a_broken_summary_is_skipped() {
        let d = temp_dir("broken");
        save(&d, "good", "{}", r#"{"id":"good","updatedAt":1}"#).unwrap();
        fs::write(d.join("cut.summary.json"), r#"{"id":"cu"#).unwrap();
        assert_eq!(list(&d).unwrap().len(), 1);
    }

    #[test]
    fn ids_cannot_escape_the_folder() {
        let d = temp_dir("ids");
        for bad in [
            "",
            "../evil",
            "a/b",
            r"a\b",
            "C:",
            "x.json",
            &"a".repeat(65),
        ] {
            assert!(save(&d, bad, "{}", "{}").is_err(), "{bad:?} accepted");
            assert!(load(&d, bad).is_err());
            assert!(delete(&d, bad).is_err());
        }
        save(&d, "p_0a9F-x", "{}", "{}").unwrap();
    }
}
