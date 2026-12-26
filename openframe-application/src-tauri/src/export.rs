//! Files the webview writes (ADR-012): exports, and dropped `File`s copied
//! into app data. The webview streams positional chunks as raw `invoke`
//! bodies (metadata in headers), Rust writes them into `<dest>.part` and
//! renames it into place on success, so a crash or a cancel never leaves a
//! truncated file under the user's chosen name.

use crate::{files, master};
use std::{
    collections::HashMap,
    fs::File,
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{
    ipc::{InvokeBody, Request},
    Manager,
};
use tauri_plugin_dialog::DialogExt;

struct Job {
    file: Arc<File>,
    part: PathBuf,
    dest: PathBuf,
    /// Its entry in the export queue's folder, locked while this job lives.
    kept: Option<(PathBuf, File)>,
    /// The FFmpeg writing its file (master.rs).
    encoder: Option<Encoder>,
}
pub type Encoder = Arc<Mutex<std::process::Child>>;

/// A queued export on disk (ADR-177), so closing the app loses none: where
/// it goes, what the list shows of it, and what the page needs to make it.
/// The path stays in Rust: the page asks for an entry by its key.
#[derive(serde::Serialize, serde::Deserialize)]
struct Kept {
    dest: PathBuf,
    /// The file of that name when it was added: the one the person agreed to
    /// replace.
    there: Option<Stamp>,
    name: String,
    detail: String,
    job: String,
}

/// A file's size and time, by which it is known again.
type Stamp = (u64, SystemTime);
fn stamp(path: &Path) -> Option<Stamp> {
    let meta = path.metadata().ok()?;
    Some((meta.len(), meta.modified().ok()?))
}

/// An entry nothing is exporting. Its lock says so: the system lets go of it
/// even when an app crashes, and a second app sees the first one's.
fn read_kept(path: &Path) -> Result<(File, Kept), String> {
    let shown = |e: std::io::Error| format!("{}: {e}", path.display());
    let mut file = File::options()
        .read(true)
        .write(true)
        .open(path)
        .map_err(shown)?;
    file.try_lock()
        .map_err(|_| "This export is already under way".to_string())?;
    let mut text = String::new();
    file.read_to_string(&mut text).map_err(shown)?;
    let kept = serde_json::from_str(&text).map_err(|e| format!("{}: {e}", path.display()))?;
    Ok((file, kept))
}

/// Keys are file names, so they must not be able to name anything else.
fn kept_path(dir: &Path, key: &str) -> Result<PathBuf, String> {
    let ok = !key.is_empty() && key.chars().all(|c| c.is_ascii_digit() || c == '-');
    ok.then(|| dir.join(format!("{key}.json")))
        .ok_or_else(|| format!("not a queued export: {key:?}"))
}

#[derive(Default)]
pub struct Exports {
    next: Mutex<u32>,
    jobs: Mutex<HashMap<u32, Job>>,
    /// Finished exports, so "show in folder" never takes a path from the page.
    done: Mutex<HashMap<u32, PathBuf>>,
}

impl Exports {
    /// Start writing `dest` (through `<dest>.part`); answers the job id.
    /// Refused while another job writes it: they would share one part file
    /// (two exports queued under one name).
    pub fn open(&self, dest: PathBuf) -> Result<u32, String> {
        let same = |j: &Job| j.dest == dest || j.dest.as_os_str().eq_ignore_ascii_case(&dest);
        if self.jobs.lock().unwrap().values().any(same) {
            return Err(format!(
                "{} is still being written by another export: choose another name",
                dest.display()
            ));
        }
        let mut part = dest.clone().into_os_string();
        part.push(".part");
        let part = PathBuf::from(part);
        let file = File::options()
            .write(true)
            .create(true)
            .truncate(true)
            .open(&part)
            .map_err(|e| format!("{}: {e}", part.display()))?;
        let id = {
            let mut n = self.next.lock().unwrap();
            *n += 1;
            *n
        };
        self.jobs.lock().unwrap().insert(
            id,
            Job {
                file: Arc::new(file),
                part,
                dest,
                kept: None,
                encoder: None,
            },
        );
        Ok(id)
    }

    fn file(&self, id: u32) -> Result<Arc<File>, String> {
        let jobs = self.jobs.lock().unwrap();
        Ok(jobs.get(&id).ok_or("unknown export")?.file.clone())
    }

    /// The part file of a job under way, for FFmpeg to write (master.rs).
    pub fn part(&self, id: u32) -> Result<PathBuf, String> {
        let jobs = self.jobs.lock().unwrap();
        Ok(jobs.get(&id).ok_or("unknown export")?.part.clone())
    }

    /// FFmpeg writes job `id`'s file, and ends with it if it is dropped, even
    /// when it has stopped listening (a drive that hangs).
    pub fn encoded_by(&self, id: u32, child: &Encoder) {
        match self.jobs.lock().unwrap().get_mut(&id) {
            Some(job) => job.encoder = Some(child.clone()),
            None => drop(child.lock().unwrap().kill()), // dropped meanwhile
        }
    }

    /// Write job `id` down for the next start, until its file is made or it is
    /// dropped (`forget`). Answers its key.
    fn keep(
        &self,
        dir: &Path,
        id: u32,
        name: String,
        detail: String,
        job: String,
    ) -> Result<String, String> {
        let unknown = "unknown export";
        let dest = {
            let jobs = self.jobs.lock().unwrap();
            jobs.get(&id).ok_or(unknown)?.dest.clone()
        };
        let at = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis();
        // Sorted by name is the order they were added in.
        let key = format!("{at}-{id:06}");
        let path = dir.join(format!("{key}.json"));
        let shown = |e: std::io::Error| format!("{}: {e}", path.display());
        let text = serde_json::to_string(&Kept {
            there: stamp(&dest),
            dest,
            name,
            detail,
            job,
        })
        .map_err(|e| e.to_string())?;
        std::fs::create_dir_all(dir).map_err(shown)?;
        // Under its name only once it is whole: half an entry is no export.
        let part = path.with_extension("part");
        let mut file = File::options()
            .read(true)
            .write(true)
            .create_new(true)
            .open(&part)
            .map_err(shown)?;
        let whole = file
            .lock()
            .and_then(|()| file.write_all(text.as_bytes()))
            .and_then(|()| file.sync_all())
            .and_then(|()| std::fs::rename(&part, &path));
        if let Err(e) = whole {
            drop(file);
            let _ = files::remove(&part);
            return Err(shown(e));
        }
        if let Some(j) = self.jobs.lock().unwrap().get_mut(&id) {
            j.kept = Some((path, file));
            return Ok(key);
        }
        // It finished or was canceled meanwhile.
        drop(file);
        files::remove(&path).map_err(shown)?;
        Err(unknown.into())
    }

    /// What an earlier run left in the queue, oldest first.
    fn kept(&self, dir: &Path) -> Vec<KeptExport> {
        // After a reload `abandon` may still be letting go of them.
        let _jobs = self.jobs.lock().unwrap();
        let mut all: Vec<_> = std::fs::read_dir(dir)
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(|e| {
                let path = e.path();
                let key = path.file_stem()?.to_str()?.to_string();
                let (_, k) = read_kept(&kept_path(dir, &key).ok()?).ok()?;
                Some(KeptExport {
                    key,
                    name: k.name,
                    detail: k.detail,
                })
            })
            .collect();
        all.sort_by(|a, b| a.key.cmp(&b.key));
        all
    }

    /// Open a kept export's file again. A file that came to its name since it
    /// was queued is not the one the person agreed to replace: this one then
    /// takes a numbered name.
    fn reopen(&self, dir: &Path, key: &str) -> Result<(u32, PathBuf, String), String> {
        let path = kept_path(dir, key)?;
        let (file, kept) = read_kept(&path)?;
        let folder = kept.dest.parent().unwrap_or(Path::new(""));
        if !folder.is_dir() {
            return Err(format!(
                "The folder {} is not there. Bring it back (a drive to plug in?), or remove this export and add it again",
                folder.display()
            ));
        }
        let part =
            |x: Option<&std::ffi::OsStr>| x.unwrap_or_default().to_string_lossy().into_owned();
        let dest = if kept.dest.exists() && stamp(&kept.dest) != kept.there {
            let (name, extension) = (part(kept.dest.file_stem()), part(kept.dest.extension()));
            free_name(folder, &name, &extension)
        } else {
            kept.dest
        };
        let id = self.open(dest.clone())?;
        if let Some(j) = self.jobs.lock().unwrap().get_mut(&id) {
            j.kept = Some((path, file));
        }
        Ok((id, dest, kept.job))
    }

    /// The app is closing, or its page went away in a reload: exports that
    /// never finished leave no part file, and their names are free again.
    /// Queued ones stay in the queue's folder for the next start.
    /// Held locked meanwhile, so a new export never shares a part file.
    pub fn abandon(&self) {
        for (_, job) in self.jobs.lock().unwrap().drain() {
            let sound = master::sound_beside(&job.part);
            let _ = complete(job, false);
            if sound.exists() {
                let _ = files::remove(&sound);
            }
        }
    }

    fn take(&self, id: u32) -> Result<Job, String> {
        let job = self.jobs.lock().unwrap().remove(&id);
        job.ok_or_else(|| "unknown export".into())
    }
}

/// `complete`, and off the queue's folder once the file is made. An export
/// that failed stays there: it can be made when what stopped it is put right.
fn finish(mut job: Job, commit: bool) -> Result<PathBuf, String> {
    let kept = job.kept.take();
    let dest = complete(job, commit)?;
    if let Some((path, lock)) = kept.filter(|_| commit) {
        drop(lock);
        let _ = files::remove(&path);
    }
    Ok(dest)
}

/// Flush and move into place (`commit`), or delete the partial file. Blocks:
/// the rename may wait out a virus scanner (`files::replace`).
fn complete(job: Job, commit: bool) -> Result<PathBuf, String> {
    let shown = |e: std::io::Error| format!("{}: {e}", job.dest.display());
    let synced = job.file.sync_all();
    drop(job.file); // close before the rename, or Windows answers os error 32
    if !commit {
        if let Some(child) = job.encoder {
            let _ = child.lock().unwrap().kill();
        }
        files::remove(&job.part).map_err(shown)?;
        return Ok(job.dest);
    }
    synced.map_err(shown)?;
    files::replace(&job.part, &job.dest).map_err(shown)?;
    Ok(job.dest)
}

#[derive(serde::Serialize)]
pub struct KeptExport {
    key: String,
    name: String,
    detail: String,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Reopened {
    id: u32,
    display_name: String,
    job: String,
}

fn queue_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_local_data_dir();
    Ok(dir.map_err(|e| e.to_string())?.join("export-queue"))
}

/// Keep a queued export for the next start, until it is done or canceled.
#[tauri::command]
pub async fn export_keep(
    app: tauri::AppHandle,
    id: u32,
    name: String,
    detail: String,
    job: String,
    exports: tauri::State<'_, Exports>,
) -> Result<String, String> {
    exports.keep(&queue_dir(&app)?, id, name, detail, job)
}

/// Queued exports the app was closed on.
#[tauri::command]
pub async fn export_kept(
    app: tauri::AppHandle,
    exports: tauri::State<'_, Exports>,
) -> Result<Vec<KeptExport>, String> {
    Ok(exports.kept(&queue_dir(&app)?))
}

#[tauri::command]
pub async fn export_reopen(
    app: tauri::AppHandle,
    key: String,
    exports: tauri::State<'_, Exports>,
) -> Result<Reopened, String> {
    let (id, dest, job) = exports.reopen(&queue_dir(&app)?, &key)?;
    Ok(Reopened {
        id,
        display_name: dest.display().to_string(),
        job,
    })
}

#[tauri::command]
pub async fn export_forget(app: tauri::AppHandle, key: String) -> Result<(), String> {
    forget(&kept_path(&queue_dir(&app)?, &key)?)
}

fn forget(path: &Path) -> Result<(), String> {
    drop(read_kept(path)?);
    files::remove(path).map_err(|e| format!("{}: {e}", path.display()))
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Begun {
    id: u32,
    display_name: String,
    /// The folder it goes into, for more files beside it.
    folder: String,
    /// An agent asked to replace a file of the name, and one is there.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    replaced: bool,
}

/// Ask where to save; `None` when the user cancels. Rust shows the dialog so
/// the page can never pick an arbitrary destination itself.
#[tauri::command]
pub async fn export_begin(
    app: tauri::AppHandle,
    suggested_name: String,
    extension: String,
    exports: tauri::State<'_, Exports>,
) -> Result<Option<Begun>, String> {
    let picked = app
        .dialog()
        .file()
        .set_title("Export")
        .set_file_name(format!("{suggested_name}.{extension}"))
        .add_filter(extension.to_uppercase(), &[extension.as_str()])
        .blocking_save_file(); // an async command: blocking here is off the main thread
    let Some(picked) = picked else {
        return Ok(None);
    };
    let dest = picked.into_path().map_err(|e| e.to_string())?;
    let display_name = dest
        .file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned();
    Ok(Some(Begun {
        folder: folder_of(&dest),
        id: exports.open(dest)?,
        display_name,
        replaced: false,
    }))
}

/// Start an export without a dialog: an agent exporting over MCP has no one
/// to answer one. It goes into `<Videos>/<app name>/`, or into `folder`, an
/// absolute folder the agent named (ADR-095; created if missing). The page
/// names the file and at most that folder, and an existing file is never
/// replaced (" (2)", " (3)"...), so an agent can add files but never write
/// over one, unless it asks to with `replace` and names the folder: then a
/// file of that name in that folder is replaced when the export finishes
/// (ADR-125). `display_name` is the whole path, which the agent reports.
#[tauri::command]
pub async fn export_begin_auto(
    app: tauri::AppHandle,
    suggested_name: String,
    extension: String,
    folder: Option<String>,
    replace: Option<bool>,
    exports: tauri::State<'_, Exports>,
) -> Result<Begun, String> {
    let replace = replace.unwrap_or(false);
    if replace && folder.is_none() {
        return Err("replace needs folder: it replaces a file only in the folder you name".into());
    }
    let plain = |s: &str| {
        !s.is_empty()
            && !s.contains(['/', '\\', ':'])
            && Path::new(s).file_name() == Some(std::ffi::OsStr::new(s))
    };
    if !plain(&suggested_name) || !plain(&extension) {
        return Err("an export needs a plain file name".into());
    }
    let dir = match folder.as_deref() {
        Some(f) => agent_folder(f)?,
        None => app
            .path()
            .video_dir()
            .map_err(|e| e.to_string())?
            .join(&app.package_info().name),
    };
    std::fs::create_dir_all(&dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    let (dest, replaced) = agent_dest(&dir, &suggested_name, &extension, replace)?;
    Ok(Begun {
        id: exports.open(dest.clone())?,
        display_name: dest.display().to_string(),
        folder: folder_of(&dest),
        replaced,
    })
}

fn folder_of(dest: &Path) -> String {
    let dir = dest.parent().unwrap_or(dest);
    dir.display().to_string()
}

/// A folder an agent named for its files (export_video's, export_versions'
/// and collect_project's `folder`): an absolute path, not an existing file.
/// It may not exist yet; the caller creates it. Written the system's way: an
/// agent's C:/Cuts answered C:/Cuts\one.mp4.
pub fn agent_folder(folder: &str) -> Result<PathBuf, String> {
    let dir: PathBuf = Path::new(folder.trim()).components().collect();
    if !dir.is_absolute() {
        return Err(format!(
            "folder must be an absolute path, such as C:\\Users\\you\\Videos\\Cuts or /home/you/cuts; got {folder:?}"
        ));
    }
    if dir.exists() && !dir.is_dir() {
        return Err(format!("{} is a file, not a folder", dir.display()));
    }
    Ok(dir)
}

/// Where an agent's export goes in `dir`: the first free name (ADR-095),
/// or with `replace` `<name>.<ext>` itself, a file of that name there
/// replaced when the export finishes (the fourth film test could only add a
/// numbered file beside a superseded one, ADR-125), never a folder or a
/// file another export is still writing. Answers the path and whether a
/// file is there to replace.
fn agent_dest(
    dir: &Path,
    name: &str,
    extension: &str,
    replace: bool,
) -> Result<(PathBuf, bool), String> {
    if !replace {
        return Ok((free_name(dir, name, extension), false));
    }
    let dest = dir.join(format!("{name}.{extension}"));
    if dest.is_dir() {
        return Err(format!(
            "{} is a folder: replace replaces only a file",
            dest.display()
        ));
    }
    if dest.with_extension(format!("{extension}.part")).exists() {
        return Err(format!(
            "{} is still being written by another export",
            dest.display()
        ));
    }
    let there = dest.exists();
    Ok((dest, there))
}

/// `<name>.<ext>` in `dir`, or the first of `<name> (2).<ext>`, `<name>
/// (3).<ext>`... that no file (finished or still being written) has taken.
fn free_name(dir: &Path, name: &str, extension: &str) -> PathBuf {
    let taken = |p: &Path| p.exists() || p.with_extension(format!("{extension}.part")).exists();
    (1..)
        .map(|n| match n {
            1 => dir.join(format!("{name}.{extension}")),
            n => dir.join(format!("{name} ({n}).{extension}")),
        })
        .find(|p| !taken(p))
        .expect("some numbered name is free")
}

#[derive(serde::Serialize)]
pub struct Adopted {
    id: u32,
    path: PathBuf,
}

/// Copy a webview `File` (which has no path) into app data: the same writes
/// as an export, into `<local data>/media/`. Media is local data, never
/// Roaming, because it can be gigabytes.
#[tauri::command]
pub async fn adopt_begin(
    app: tauri::AppHandle,
    name: String,
    exports: tauri::State<'_, Exports>,
) -> Result<Adopted, String> {
    let dir = app
        .path()
        .app_local_data_dir()
        .map_err(|e| e.to_string())?
        .join("media");
    std::fs::create_dir_all(&dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let path = dir.join(format!("{stamp:x}-{}", safe_name(&name)));
    Ok(Adopted {
        id: exports.open(path.clone())?,
        path,
    })
}

/// A file name that cannot climb out of its folder or upset any OS.
pub(crate) fn safe_name(name: &str) -> String {
    let base = Path::new(name)
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let clean: String = base
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || " ._-()".contains(c) {
                c
            } else {
                '_'
            }
        })
        .collect();
    let clean = clean.trim_matches(|c| c == '.' || c == ' ');
    if clean.is_empty() {
        "file".into()
    } else {
        clean.chars().take(120).collect()
    }
}

/// Body = raw bytes; `x-export-id` and `x-position` headers carry the rest.
/// Writes land in call order: an MP4 muxer patches earlier bytes at the end.
#[tauri::command]
pub async fn export_write(
    request: Request<'_>,
    exports: tauri::State<'_, Exports>,
) -> Result<(), String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("expected a raw body".into());
    };
    let num = |k: &str| request.headers().get(k)?.to_str().ok()?.parse::<u64>().ok();
    let (Some(id), Some(pos)) = (num("x-export-id"), num("x-position")) else {
        return Err("missing x-export-id / x-position".into());
    };
    let file = exports.file(id as u32)?;
    let bytes = bytes.clone(); // borrowed from the request: one memcpy
    tauri::async_runtime::spawn_blocking(move || write_all_at(&file, &bytes, pos))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn export_finish(
    id: u32,
    commit: bool,
    exports: tauri::State<'_, Exports>,
) -> Result<(), String> {
    let job = exports.take(id)?;
    let dest = tauri::async_runtime::spawn_blocking(move || finish(job, commit))
        .await
        .map_err(|e| e.to_string())??;
    if commit {
        exports.done.lock().unwrap().insert(id, dest);
    }
    Ok(())
}

/// Where a finished export's sidecar goes: beside it, with its name and
/// `extension` ("srt"); `None` for an extension that is not plain letters.
fn sidecar_path(export: &Path, extension: &str) -> Option<PathBuf> {
    let plain = !extension.is_empty()
        && extension.len() <= 8
        && extension.chars().all(|c| c.is_ascii_alphanumeric());
    plain.then(|| export.with_extension(extension))
}

/// Write a text file beside a finished export (captions as `.srt`): the
/// page names the export by id and the extension, never a path. A file of
/// that name there is replaced, as the export itself was when the person
/// chose its name. Answers the sidecar's path.
#[tauri::command]
pub async fn export_sidecar(
    id: u32,
    extension: String,
    text: String,
    exports: tauri::State<'_, Exports>,
) -> Result<String, String> {
    let export = exports
        .done
        .lock()
        .unwrap()
        .get(&id)
        .cloned()
        .ok_or("unknown export")?;
    let dest = sidecar_path(&export, &extension).ok_or("a sidecar needs a plain extension")?;
    let tmp = dest.with_extension(format!("{extension}.part"));
    tauri::async_runtime::spawn_blocking(move || {
        let shown = |e: std::io::Error| format!("{}: {e}", dest.display());
        std::fs::write(&tmp, text.as_bytes()).map_err(shown)?;
        files::replace(&tmp, &dest).map_err(shown)?;
        Ok(dest.display().to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Show a finished export in the system file manager.
#[tauri::command]
pub async fn export_reveal(id: u32, exports: tauri::State<'_, Exports>) -> Result<(), String> {
    let path = exports
        .done
        .lock()
        .unwrap()
        .get(&id)
        .cloned()
        .ok_or("unknown export")?;
    reveal(&path).map_err(|e| format!("{}: {e}", path.display()))
}

/// Open the folder holding `path`, with the file selected where the OS
/// supports it. ponytail: Linux opens the folder without selecting; the
/// FileManager1 D-Bus call would select it.
fn reveal(path: &Path) -> std::io::Result<()> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // explorer parses its own command line: the quotes must be raw.
        std::process::Command::new("explorer")
            .raw_arg(format!("/select,\"{}\"", path.display()))
            .spawn()?;
    }
    #[cfg(target_os = "macos")]
    std::process::Command::new("open")
        .arg("-R")
        .arg(path)
        .spawn()?;
    #[cfg(all(unix, not(target_os = "macos")))]
    std::process::Command::new("xdg-open")
        .arg(path.parent().unwrap_or(path))
        .spawn()?;
    Ok(())
}

fn write_all_at(f: &File, mut buf: &[u8], mut off: u64) -> std::io::Result<()> {
    while !buf.is_empty() {
        #[cfg(windows)]
        let n = std::os::windows::fs::FileExt::seek_write(f, buf, off)?;
        #[cfg(unix)]
        let n = std::os::unix::fs::FileExt::write_at(f, buf, off)?;
        if n == 0 {
            return Err(std::io::ErrorKind::WriteZero.into());
        }
        buf = &buf[n..];
        off += n as u64;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("ve-export-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    /// The MP4 case: later writes patch earlier offsets, and the file only
    /// appears under its real name once finished.
    #[test]
    fn positional_writes_then_rename() {
        let d = temp_dir("commit");
        let dest = d.join("out.mp4");
        let ex = Exports::default();
        let id = ex.open(dest.clone()).unwrap();
        let f = ex.file(id).unwrap();
        write_all_at(&f, b"HELLO", 4).unwrap();
        write_all_at(&f, b"WORLD", 9).unwrap();
        write_all_at(&f, b"MP4!", 0).unwrap();
        drop(f);
        assert!(!dest.exists(), "nothing under the real name before finish");
        assert_eq!(complete(ex.take(id).unwrap(), true).unwrap(), dest);
        assert_eq!(std::fs::read(&dest).unwrap(), b"MP4!HELLOWORLD");
        assert!(!d.join("out.mp4.part").exists());
        assert!(ex.take(id).is_err(), "a job finishes once");
    }

    #[test]
    fn abort_deletes_the_part_file() {
        let d = temp_dir("abort");
        let ex = Exports::default();
        let id = ex.open(d.join("gone.mp4")).unwrap();
        write_all_at(&ex.file(id).unwrap(), b"partial", 0).unwrap();
        complete(ex.take(id).unwrap(), false).unwrap();
        assert_eq!(std::fs::read_dir(&d).unwrap().count(), 0);
    }

    #[test]
    fn one_file_is_written_by_one_export_and_none_is_left_at_the_end() {
        let d = temp_dir("same");
        let ex = Exports::default();
        ex.open(d.join("cut.mov")).unwrap();
        for again in [
            d.join("cut.mov"),
            d.join("CUT.mov"),
            format!("{}/cut.mov", d.display()).into(),
        ] {
            let e = ex.open(again).unwrap_err();
            assert!(e.contains("another export"), "{e}");
        }
        ex.open(d.join("other.mov")).unwrap();
        ex.abandon();
        assert_eq!(std::fs::read_dir(&d).unwrap().count(), 0);
    }

    /// A master under way: FFmpeg holds the part file and the sound beside it
    /// until it ends, and Windows deletes neither before that.
    #[test]
    fn abandoning_waits_for_what_still_writes_the_file() {
        let d = temp_dir("abandon");
        let ex = Exports::default();
        let part = ex.part(ex.open(d.join("cut.mov")).unwrap()).unwrap();
        let hold = |path: &Path| {
            let mut o = File::options();
            o.write(true).create(true);
            #[cfg(windows)]
            std::os::windows::fs::OpenOptionsExt::share_mode(&mut o, 3); // read and write, as FFmpeg
            o.open(path).unwrap()
        };
        let held = [hold(&part), hold(&master::sound_beside(&part))];
        let ffmpeg = std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(300));
            drop(held);
        });
        ex.abandon();
        ffmpeg.join().unwrap();
        assert_eq!(std::fs::read_dir(&d).unwrap().count(), 0);
        ex.open(d.join("cut.mov")).expect("the name is free again");
    }

    #[test]
    fn dropping_an_export_ends_an_ffmpeg_that_stopped_listening() {
        let ex = Exports::default();
        let id = ex.open(temp_dir("hung").join("cut.mov")).unwrap();
        let hung = || {
            let (name, args): (_, &[_]) = if cfg!(windows) {
                ("ping", &["-n", "60", "127.0.0.1"])
            } else {
                ("sleep", &["60"])
            };
            let mut c = std::process::Command::new(name);
            let c = c.args(args).stdout(std::process::Stdio::null());
            Arc::new(Mutex::new(c.spawn().unwrap()))
        };
        let ended = |c: &Encoder| !c.lock().unwrap().wait().unwrap().success();
        let child = hung();
        ex.encoded_by(id, &child);
        let started = std::time::Instant::now();
        complete(ex.take(id).unwrap(), false).unwrap();
        assert!(ended(&child));
        // One that starts after its export was dropped.
        let late = hung();
        ex.encoded_by(id, &late);
        assert!(ended(&late));
        assert!(started.elapsed().as_secs() < 20);
    }

    #[test]
    fn a_queued_export_outlives_the_app_and_nothing_else_does() {
        let d = temp_dir("queue");
        let (dir, out) = (d.join("export-queue"), d.join("out"));
        std::fs::create_dir_all(&out).unwrap();
        let keep = |ex: &Exports, id, name: &str| {
            ex.keep(
                &dir,
                id,
                name.into(),
                "1080p".into(),
                format!("job of {name}"),
            )
        };
        let names =
            |ex: &Exports| -> Vec<String> { ex.kept(&dir).into_iter().map(|k| k.name).collect() };
        let first = Exports::default();
        assert!(first.kept(&dir).is_empty(), "no folder yet");
        std::fs::write(out.join("b.mp4"), b"to be replaced").unwrap();
        for name in ["a", "b", "c"] {
            let id = first.open(out.join(format!("{name}.mp4"))).unwrap();
            keep(&first, id, name).unwrap();
        }
        assert!(keep(&first, 99, "gone").is_err());
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 3);
        // Under way here, so neither this app nor a second one offers them.
        let second = Exports::default();
        assert!(names(&first).is_empty() && names(&second).is_empty());

        first.abandon();
        assert_eq!(
            std::fs::read_dir(&out).unwrap().count(),
            1,
            "only the old b.mp4"
        );
        let left = second.kept(&dir);
        assert_eq!(names(&second), ["a", "b", "c"]);

        // To its own name again, over the file it was meant to replace.
        let (id, dest, job) = second.reopen(&dir, &left[1].key).unwrap();
        assert_eq!((dest, job.as_str()), (out.join("b.mp4"), "job of b"));
        assert!(second.reopen(&dir, &left[1].key).is_err(), "one at a time");
        assert_eq!(names(&second), ["a", "c"]);
        // Closed on again: still there.
        drop(second.take(id).unwrap());
        assert_eq!(names(&second), ["a", "b", "c"]);

        // Someone put a file there since: it is not replaced, not even one
        // older than the export, copied or moved there.
        let put = out.join("a.mp4");
        std::fs::write(&put, b"another").unwrap();
        let file = File::options().write(true).open(&put).unwrap();
        file.set_modified(UNIX_EPOCH + std::time::Duration::from_secs(9))
            .unwrap();
        drop(file);
        let (id, dest, _) = second.reopen(&dir, &left[0].key).unwrap();
        assert_eq!(dest, out.join("a (2).mp4"));

        // It fails: it is still there to be made. Made, it is gone.
        finish(second.take(id).unwrap(), false).unwrap();
        assert_eq!(names(&second), ["a", "b", "c"]);
        let (id, dest, _) = second.reopen(&dir, &left[1].key).unwrap();
        assert_eq!(finish(second.take(id).unwrap(), true).unwrap(), dest);
        assert_eq!(names(&second), ["a", "c"]);

        forget(&kept_path(&dir, &left[2].key).unwrap()).unwrap();
        assert_eq!(names(&second), ["a"]);
        std::fs::remove_dir_all(&out).unwrap();
        let e = second.reopen(&dir, &left[0].key).unwrap_err();
        assert!(e.contains("is not there"), "{e}");
        assert_eq!(names(&second), ["a"], "and it is still in the queue");
        assert_eq!(
            std::fs::read_dir(&dir).unwrap().count(),
            1,
            "nothing half made"
        );
        for bad in ["", "../x", "a", "1.json"] {
            assert!(kept_path(&dir, bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn sidecars_sit_beside_their_export() {
        let v = Path::new("C:/Videos/Trip (2).mp4");
        assert_eq!(
            sidecar_path(v, "srt"),
            Some(PathBuf::from("C:/Videos/Trip (2).srt"))
        );
        assert_eq!(sidecar_path(v, "../x"), None);
        assert_eq!(sidecar_path(v, ""), None);
        assert_eq!(sidecar_path(v, "s.rt"), None);
    }

    #[test]
    fn agent_exports_never_replace_a_file() {
        let d = temp_dir("free");
        assert_eq!(free_name(&d, "Trip", "mp4"), d.join("Trip.mp4"));
        std::fs::write(d.join("Trip.mp4"), b"x").unwrap();
        assert_eq!(free_name(&d, "Trip", "mp4"), d.join("Trip (2).mp4"));
        // A file still being written is taken too.
        std::fs::write(d.join("Trip (2).mp4.part"), b"x").unwrap();
        assert_eq!(free_name(&d, "Trip", "mp4"), d.join("Trip (3).mp4"));
    }

    #[test]
    fn agent_exports_replace_only_when_asked_and_only_a_file() {
        let d = temp_dir("replace");
        // Asked: the name itself, nothing there yet.
        assert_eq!(
            agent_dest(&d, "Trip", "mp4", true).unwrap(),
            (d.join("Trip.mp4"), false)
        );
        std::fs::write(d.join("Trip.mp4"), b"old").unwrap();
        assert_eq!(
            agent_dest(&d, "Trip", "mp4", true).unwrap(),
            (d.join("Trip.mp4"), true)
        );
        // Not asked: a numbered name, as always.
        assert_eq!(
            agent_dest(&d, "Trip", "mp4", false).unwrap(),
            (d.join("Trip (2).mp4"), false)
        );
        // The export replaces the old file only when it finishes.
        let ex = Exports::default();
        let id = ex.open(d.join("Trip.mp4")).unwrap();
        write_all_at(&ex.file(id).unwrap(), b"new", 0).unwrap();
        assert_eq!(std::fs::read(d.join("Trip.mp4")).unwrap(), b"old");
        // Another export of the name meanwhile is refused.
        assert!(agent_dest(&d, "Trip", "mp4", true)
            .unwrap_err()
            .contains("being written"));
        complete(ex.take(id).unwrap(), true).unwrap();
        assert_eq!(std::fs::read(d.join("Trip.mp4")).unwrap(), b"new");
        // Never a folder.
        std::fs::create_dir_all(d.join("Cut.mp4")).unwrap();
        assert!(agent_dest(&d, "Cut", "mp4", true)
            .unwrap_err()
            .contains("folder"));
    }

    #[test]
    fn agent_folders_are_absolute_and_not_files() {
        let d = temp_dir("folder");
        assert_eq!(agent_folder(d.to_str().unwrap()).unwrap(), d);
        let new = d.join("not yet");
        assert_eq!(agent_folder(new.to_str().unwrap()).unwrap(), new);
        #[cfg(windows)]
        assert_eq!(
            agent_folder("C:/Cuts/new/")
                .unwrap()
                .join("a.mp4")
                .as_os_str(),
            "C:\\Cuts\\new\\a.mp4"
        );
        assert!(agent_folder("cuts").unwrap_err().contains("absolute"));
        assert!(agent_folder("../cuts").is_err());
        std::fs::write(d.join("a file"), b"x").unwrap();
        assert!(agent_folder(d.join("a file").to_str().unwrap())
            .unwrap_err()
            .contains("not a folder"));
    }

    #[test]
    fn adopted_names_stay_in_their_folder() {
        assert_eq!(safe_name("clip.mp4"), "clip.mp4");
        assert_eq!(safe_name("../../evil.exe"), "evil.exe");
        let n = safe_name(r"C:\Windows\x.dll");
        assert!(n.ends_with("x.dll") && !n.contains(['\\', '/', ':']), "{n}");
        assert_eq!(safe_name("a<b>:c?.mov"), "a_b__c_.mov");
        assert_eq!(safe_name(".."), "file");
        assert_eq!(safe_name(""), "file");
    }
}
