//! Portable project copies: the native dialog, or a folder an agent named
//! (collect_project's `folder`, ADR-095), chooses where; each collection
//! creates a new directory and never overwrites existing files.
use serde_json::Value;
use std::{
    collections::HashMap,
    fs,
    io::Write,
    path::{Path, PathBuf},
};
use tauri_plugin_dialog::DialogExt;

/// Change every media path in a project: its files', proxies', LUTs', cutouts'
/// and, in a collected one, its fonts'.
pub fn rewrite(
    value: &mut Value,
    f: &mut impl FnMut(&str) -> Result<String, String>,
) -> Result<(), String> {
    match value {
        Value::Array(items) => {
            for item in items {
                rewrite(item, f)?;
            }
        }
        Value::Object(fields) => {
            for (key, value) in fields {
                if (key == "src" || key == "proxy") && value.is_string() {
                    *value = Value::String(f(value.as_str().unwrap())?);
                } else {
                    rewrite(value, f)?;
                }
            }
        }
        _ => {}
    }
    Ok(())
}
fn read_project(path: &Path) -> Result<Value, String> {
    if !path.is_absolute()
        || path
            .extension()
            .and_then(|x| x.to_str())
            .is_none_or(|x| !x.eq_ignore_ascii_case("json"))
    {
        return Err("Choose an absolute path to a project JSON file".into());
    }
    let meta = fs::metadata(path).map_err(|e| e.to_string())?;
    if !meta.is_file() || meta.len() > 32 * 1024 * 1024 {
        return Err("Project must be a JSON file under 32 MiB".into());
    }
    let value: Value = serde_json::from_slice(&fs::read(path).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?;
    if !value.is_object() {
        return Err("Project must be an object".into());
    }
    Ok(value)
}
fn collect(
    parent: &Path,
    mut value: Value,
    mut progress: impl FnMut(f64),
) -> Result<PathBuf, String> {
    if !parent.is_absolute() || !parent.is_dir() {
        return Err("Choose an existing folder".into());
    }
    // Playback caches are disposable, and can already be missing. Portable
    // copies collect delivery media only, so a cache cannot block collection.
    if let Some(assets) = value.get_mut("assets").and_then(Value::as_array_mut) {
        for asset in assets {
            if let Some(fields) = asset.as_object_mut() {
                fields.remove("playbackProxy");
            }
        }
    }
    let mut sources = HashMap::<String, String>::new();
    rewrite(&mut value, &mut |src| {
        if let Some(relative) = sources.get(src) {
            return Ok(relative.clone());
        }
        let path = Path::new(src);
        if !path.is_absolute() || !fs::metadata(path).is_ok_and(|m| m.is_file()) {
            return Err(format!("Media is missing or is not a local file: {src}"));
        }
        let ext = path.extension().and_then(|s| s.to_str()).unwrap_or("bin");
        if !ext.chars().all(|c| c.is_ascii_alphanumeric()) {
            return Err("Invalid media extension".into());
        }
        let relative = format!("media/{:04}.{ext}", sources.len() + 1);
        sources.insert(src.into(), relative.clone());
        Ok(relative)
    })?;
    // Named after the project, numbered when that name is taken.
    let name = crate::export::safe_name(
        value
            .get("name")
            .and_then(Value::as_str)
            .filter(|n| !n.trim().is_empty())
            .unwrap_or("OpenFrame project"),
    );
    let dest = (1..)
        .map(|n| match n {
            1 => parent.join(&name),
            n => parent.join(format!("{name} ({n})")),
        })
        .find(|p| !p.exists())
        .expect("some numbered name is free");
    fs::create_dir(&dest).map_err(|e| e.to_string())?;
    let result = (|| {
        fs::create_dir(dest.join("media")).map_err(|e| e.to_string())?;
        progress(0.0);
        for (index, (src, relative)) in sources.iter().enumerate() {
            let mut input = fs::File::open(src).map_err(|e| e.to_string())?;
            let mut output = fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(dest.join(relative))
                .map_err(|e| e.to_string())?;
            std::io::copy(&mut input, &mut output).map_err(|e| e.to_string())?;
            output.sync_all().map_err(|e| e.to_string())?;
            progress((index + 1) as f64 / (sources.len() + 1) as f64);
        }
        let mut output = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(dest.join("project.json"))
            .map_err(|e| e.to_string())?;
        output
            .write_all(&serde_json::to_vec_pretty(&value).map_err(|e| e.to_string())?)
            .map_err(|e| e.to_string())?;
        output.sync_all().map_err(|e| e.to_string())?;
        progress(1.0);
        Ok(dest.join("project.json"))
    })();
    if result.is_err() {
        let _ = fs::remove_dir_all(&dest);
    }
    result
}
#[tauri::command]
pub async fn project_collect(
    app: tauri::AppHandle,
    project: String,
    progress: tauri::ipc::Channel<f64>,
    folder: Option<String>,
) -> Result<Option<String>, String> {
    if project.len() > 32 * 1024 * 1024 {
        return Err("Project is too large".into());
    }
    let value: Value = serde_json::from_str(&project).map_err(|e| e.to_string())?;
    if !value.is_object() {
        return Err("Project must be an object".into());
    }
    let _fonts = FontCopies::of(&value);
    let parent = match folder {
        Some(f) => {
            let dir = crate::export::agent_folder(&f)?;
            fs::create_dir_all(&dir).map_err(|e| format!("{}: {e}", dir.display()))?;
            dir
        }
        None => {
            let Some(picked) = app
                .dialog()
                .file()
                .set_title("Collect files")
                .blocking_pick_folder()
            else {
                return Ok(None);
            };
            picked.into_path().map_err(|e| e.to_string())?
        }
    };
    tauri::async_runtime::spawn_blocking(move || {
        collect(&parent, value, |v| {
            let _ = progress.send(v);
        })
        .map(|p| Some(p.to_string_lossy().into_owned()))
    })
    .await
    .map_err(|e| e.to_string())?
}
fn font_dir() -> PathBuf {
    std::env::temp_dir().join("openframe-fonts")
}
/// The files `font_file` made for one collect: deleted when it ends, however
/// it does.
struct FontCopies(Vec<PathBuf>);
impl FontCopies {
    fn of(project: &Value) -> Self {
        let fonts = project.get("fonts").and_then(Value::as_array);
        let paths = fonts.into_iter().flatten().filter_map(|f| f.get("src"));
        Self(
            paths
                .filter_map(|src| Some(PathBuf::from(src.as_str()?)))
                .filter(|path| path.parent() == Some(font_dir().as_path()))
                .collect(),
        )
    }
}
impl Drop for FontCopies {
    fn drop(&mut self) {
        for path in &self.0 {
            let _ = fs::remove_file(path);
        }
    }
}
/// An imported font as a file `collect` can copy: the webview keeps them in
/// storage of its own. Body = the font; the `x-name` header is a plain name,
/// made one of its own, so two collects at once never share a file.
#[tauri::command]
pub async fn font_file(request: tauri::ipc::Request<'_>) -> Result<PathBuf, String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("expected a raw body".into());
    };
    let name = request
        .headers()
        .get("x-name")
        .and_then(|n| n.to_str().ok());
    let name = crate::export::safe_name(name.ok_or("missing x-name")?);
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    fs::create_dir_all(font_dir()).map_err(|e| e.to_string())?;
    let path = font_dir().join(format!("{stamp:x}-{}-{name}", std::process::id()));
    fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)
        .and_then(|mut file| file.write_all(bytes))
        .map_err(|e| format!("{}: {e}", path.display()))?;
    Ok(path)
}
#[tauri::command]
pub async fn project_open_file(
    app: tauri::AppHandle,
    path: Option<String>,
) -> Result<Option<Value>, String> {
    let path = match path {
        Some(path) => PathBuf::from(path),
        None => {
            let Some(file) = app
                .dialog()
                .file()
                .set_title("Open project file")
                .add_filter("Project", &["json"])
                .blocking_pick_file()
            else {
                return Ok(None);
            };
            file.into_path().map_err(|e| e.to_string())?
        }
    };
    tauri::async_runtime::spawn_blocking(move || {
        read_project(&path)
            .map(|project| Some(serde_json::json!({ "project": project, "path": path })))
    })
    .await
    .map_err(|e| e.to_string())?
}
#[derive(serde::Serialize)]
pub struct FolderFile {
    /// Below the folder, with "/".
    path: String,
    size: u64,
    src: String,
}
#[derive(serde::Serialize)]
pub struct Folder {
    name: String,
    files: Vec<FolderFile>,
    /// There were more than `max` files; the rest are not listed.
    cut: bool,
}
/// Every file in a folder and the folders inside it. Links and junctions are
/// not followed: one can lead out of the folder, or around in a circle. A
/// folder that may not be read is passed over.
fn scan(root: &Path, max: usize) -> Result<Folder, String> {
    if !root.is_absolute() {
        return Err("Choose an absolute path to a folder".into());
    }
    let shown = |e: std::io::Error| format!("{}: {e}", root.display());
    let mut folder = Folder {
        name: root
            .file_name()
            .unwrap_or(root.as_os_str())
            .to_string_lossy()
            .into_owned(),
        files: Vec::new(),
        cut: false,
    };
    let mut open = vec![fs::read_dir(root).map_err(shown)?];
    while let Some(entries) = open.pop() {
        for entry in entries.flatten() {
            let path = entry.path();
            let Ok(kind) = entry.file_type() else {
                continue;
            };
            if kind.is_dir() {
                open.extend(fs::read_dir(&path));
            } else if kind.is_file() {
                if folder.files.len() == max {
                    folder.cut = true;
                    return Ok(folder);
                }
                let below = path.strip_prefix(root).unwrap_or(&path);
                folder.files.push(FolderFile {
                    path: below.to_string_lossy().replace('\\', "/"),
                    size: entry.metadata().map_or(0, |m| m.len()),
                    src: path.to_string_lossy().into_owned(),
                });
            }
        }
    }
    Ok(folder)
}
/// The files in the folder picked (or named by a drop or an agent), for
/// Import folder. None when the dialog was canceled.
#[tauri::command]
pub async fn folder_scan(
    app: tauri::AppHandle,
    path: Option<String>,
    max: usize,
) -> Result<Option<Folder>, String> {
    let path = match path {
        Some(path) => PathBuf::from(path),
        None => {
            let picker = app.dialog().file().set_title("Import folder");
            let Some(picked) = picker.blocking_pick_folder() else {
                return Ok(None);
            };
            picked.into_path().map_err(|e| e.to_string())?
        }
    };
    tauri::async_runtime::spawn_blocking(move || scan(&path, max).map(Some))
        .await
        .map_err(|e| e.to_string())?
}
#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};
    #[test]
    fn a_collect_deletes_its_font_copies_and_no_other_file() {
        let name = format!("openframe-test-{}.ttf", std::process::id());
        let (copy, own) = (font_dir().join(&name), std::env::temp_dir().join(&name));
        fs::create_dir_all(font_dir()).unwrap();
        for path in [&copy, &own] {
            fs::write(path, b"font").unwrap();
        }
        let project = serde_json::json!({ "fonts": [{ "src": copy }, { "src": own }] });
        drop(FontCopies::of(&project));
        assert!(!copy.exists() && own.exists());
        fs::remove_file(own).unwrap();
    }
    #[test]
    fn scans_a_folder_without_following_links() {
        let root = std::env::temp_dir().join(format!("openframe-scan-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let trip = root.join("Trip");
        fs::create_dir_all(trip.join("Day 1/raw")).unwrap();
        fs::write(root.join("outside.mp4"), b"no").unwrap();
        fs::write(trip.join("a.mp4"), b"12345").unwrap();
        fs::write(trip.join("Day 1/raw/b.wav"), b"123").unwrap();
        // A junction needs no rights on Windows, as a link does.
        #[cfg(windows)]
        let linked = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(trip.join("loop"))
            .arg(&root)
            .output()
            .is_ok_and(|o| o.status.success());
        #[cfg(unix)]
        let linked = std::os::unix::fs::symlink(&root, trip.join("loop")).is_ok();
        assert!(linked, "the test needs its link");
        let mut found = scan(&trip, 100).unwrap();
        found.files.sort_by(|a, b| a.path.cmp(&b.path));
        let listed: Vec<_> = found.files.iter().map(|f| (&*f.path, f.size)).collect();
        assert_eq!(listed, [("Day 1/raw/b.wav", 3), ("a.mp4", 5)]);
        assert_eq!(found.name, "Trip");
        assert!(!found.cut);
        assert_eq!(fs::read(&found.files[1].src).unwrap(), b"12345");
        let one = scan(&trip, 1).unwrap();
        assert!(one.cut && one.files.len() == 1);
        assert!(scan(&trip.join("a.mp4"), 9).is_err(), "a file is no folder");
        assert!(scan(Path::new("Trip"), 9).is_err());
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn copies_deduplicates_and_resolves() {
        let root = std::env::temp_dir().join(format!(
            "openframe-collect-{}",
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir(&root).unwrap();
        let src = root.join("source.gif");
        fs::write(&src, b"pixels").unwrap();
        let value = serde_json::json!({"name":"Trip: day 1","assets":[{"src":src,"proxy":src,"playbackProxy":{"src":root.join("missing-playback.mp4"),"width":960,"height":540,"size":"half","fingerprint":"old-machine"}}],"luts":[]});
        let mut steps = Vec::new();
        let path = collect(&root, value.clone(), |v| steps.push(v)).unwrap();
        assert!(path.parent().unwrap().ends_with("Trip_ day 1"));
        let again = collect(&root, value, |_| {}).unwrap();
        assert!(again.parent().unwrap().ends_with("Trip_ day 1 (2)"));
        let saved: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
        assert!(
            saved["assets"][0].get("playbackProxy").is_none(),
            "disposable caches do not travel"
        );
        assert_eq!(saved["assets"][0]["src"], "media/0001.gif");
        assert_eq!(saved["assets"][0]["src"], saved["assets"][0]["proxy"]);
        let opened = read_project(&path).unwrap();
        assert_eq!(
            fs::read(
                path.parent()
                    .unwrap()
                    .join(opened["assets"][0]["src"].as_str().unwrap())
            )
            .unwrap(),
            b"pixels"
        );
        assert_eq!(steps.last(), Some(&1.0));
        assert_eq!(fs::read(&src).unwrap(), b"pixels");
        assert!(collect(
            &root,
            serde_json::json!({"assets":[{"src":"relative.gif"}]}),
            |_| {}
        )
        .is_err());
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn refuses_non_project_paths() {
        assert!(read_project(Path::new("relative.json")).is_err());
    }
}
