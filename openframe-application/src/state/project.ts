// Project lifecycle: create, open, autosave, close. CapCut has no save
// dialog — every change is saved within a moment and the home screen lists
// projects with a thumbnail. We do the same: autosave debounced on every
// revision, a "Saved" stamp in the title bar, and Ctrl+S to save now.

import { useSyncExternalStore } from "react";
import { prepare } from "../engine/thumbs";
import { player } from "../engine/player";
import { createProject, normalizeProject, uid, type ProjectInit } from "../lib/project/defaults";
import { facesIn } from "../lib/facesShown";
import { withHiding } from "../lib/hideFaces";
import { projectSummary } from "../lib/project/summary";
import type { Project } from "../lib/project/types";
import { platform, type ProjectSummary } from "../platform";
import { provide } from "./actions";
import { store } from "./store";
import { bringFonts, fontsToTake } from "./fonts";
import { dismiss, updateToast, toast } from "./toast";
import { holdForExports } from "./exportQueue";
import { projectWork } from "./projectWork";
import { copyProject } from "../lib/project/copy";
import { backupDue, backupsToDrop, type Backup } from "../lib/backups";
import { markDeleted, markRestored, splitTrash } from "../lib/projectTrash";
import { fromOtio } from "../lib/interchange/fromOtio";
import { fromFcpxml } from "../lib/interchange/fcpxml";
import { resolveProjectPath } from "../lib/projectFiles";
import { sourceName } from "../lib/mediaKind";

export type Screen = "home" | "editor";

interface Session {
  screen: Screen;
  /** Incremented by Open, including when Home is already showing. */
  openRequest: number;
  /** One navigation at a time; repeated requests are ignored, not queued. */
  transitioning: boolean;
  /** "Saving…", "Saved 10:42", "Couldn't save: …" */
  saveState: string;
}

let session: Session = { screen: "home", saveState: "", openRequest: 0, transitioning: false };
const listeners = new Set<() => void>();
const set = (patch: Partial<Session>) => {
  session = { ...session, ...patch };
  listeners.forEach((l) => l());
};

/** Home or editor, for automation (describe and list_projects). */
export const currentScreen = () => session.screen;

export function useSession(): Session {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => session,
  );
}

/** A small JPEG of what the viewer shows, for the home screen card: none while it
 * still shows faces that were hidden just now (ADR-183). */
function thumbnail(): string | undefined {
  const px = player.covered ? player.pixels() : null;
  if (!px || px.width < 2) return undefined;
  const src = new OffscreenCanvas(px.width, px.height);
  src.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0);
  const h = 180;
  const w = Math.round((px.width / px.height) * h);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  c.getContext("2d")!.drawImage(src, 0, 0, w, h);
  return c.toDataURL("image/jpeg", 0.72);
}

/** `s` with the picture of its card, unless that one was made with other covers. */
const pictured = <S extends ProjectSummary>(s: S, card?: ProjectSummary): S => (card?.thumbnail && card.covers === s.covers ? { ...s, thumbnail: card.thumbnail } : s);

function summaryOf(p: Project): ProjectSummary {
  return { ...projectSummary(p), thumbnail: thumbnail() };
}

let saving: Promise<boolean> | null = null;
let again = false;
/** The store's revision when the open project was last saved or opened. */
let savedRevision = -1;

/** The project New just made, until it is touched (ADR-073). An untouched
 * one is never saved, and leaving it discards it, so pressing Create and
 * leaving at once keeps no empty project on Home. Undoing every edit makes
 * it untouched again: the document is then this very object. */
let fresh: Project | null = null;
const untouched = () => !!fresh && store.document() === fresh;

// ---- earlier versions (ADR-172) ----------------------------------------------------

/** What is on disk for the open project; null until its first save. */
let onDisk: ProjectSummary | null = null;
/** When its newest version was last edited; null until that was looked up. */
let newestBackup: number | null = null;

/** Keep the project file as it is on disk as an earlier version, and let go
 * of the versions that have had their time. */
async function keepVersion(s: ProjectSummary & Pick<Backup, "restore">) {
  // An opened project has no picture of its own until it is saved again.
  await platform.backups.keep(s.thumbnail ? s : pictured(s, (await platform.listProjects()).find((c) => c.id === s.id)));
  newestBackup = s.updatedAt;
  const drop = backupsToDrop(await platform.backups.list(s.id), Date.now());
  if (drop.length) await platform.backups.drop(s.id, drop);
}

/** Before a save: keep what it replaces, when that is due. The save goes
 * ahead whatever becomes of this. */
async function keepPrevious() {
  const s = onDisk;
  if (!s) return;
  try {
    newestBackup ??= (await platform.backups.list(s.id))[0]?.at ?? 0;
    if (backupDue(s.updatedAt, newestBackup, Date.now())) await keepVersion(s);
  } catch (e) {
    console.warn("The earlier version could not be kept:", e);
  }
}

const isOpen = (id: string) => session.screen === "editor" && store.document().id === id;

/** A project as it is now, and its earlier versions, newest first. */
export async function listBackups(id: string): Promise<{ now: ProjectSummary; versions: Backup[] }> {
  const card = (await platform.listProjects()).find((c) => c.id === id);
  // Read from the project itself, open or saved: a card may be older than
  // the count of clips. One whose file is damaged still has its card.
  const now = isOpen(id) ? summaryOf(store.document()) : { ...card, ...(await platform.loadProject(id).then((p) => projectSummary(p as Project)).catch(() => null)) };
  if (now.id !== id) throw new Error("That project is not there any more.");
  const versions = await platform.backups.list(id);
  // A picture made with other covers than now may show a face that is hidden.
  const bare = (b: Backup) => !!now.covers && b.covers !== now.covers;
  return { now: now as ProjectSummary, versions: versions.filter((b) => b.at !== now.updatedAt).map((b) => (bare(b) ? { ...b, thumbnail: undefined } : b)) };
}

/**
 * Put an earlier version of a project in place of what it is now, opening it
 * when it is not open. What it is now is kept as a version first, or nothing
 * changes; undo takes the restore back too. When the project's own file
 * cannot be read there is nothing to keep, so the file is left alone and the
 * version opens as a copy. Throws, with nothing changed, when it cannot.
 */
export async function restoreBackup(id: string, at: number): Promise<{ copy: boolean }> {
  const version = await platform.backups.load(id, at).then(normalizeProject).catch(() => null);
  // `{}` reads as an empty project with an id of its own.
  if (version?.id !== id) throw new Error("This version's file is damaged and can't be read. Nothing was changed: pick another version.");
  if (!isOpen(id)) {
    const readable = await platform.loadProject(id).then(normalizeProject).catch(() => null);
    if (!readable) {
      const copy = copyProject(version, `${version.name.slice(0, 109)} (restored)`);
      await platform.saveProject(copy, projectSummary(copy));
      if (!await openProject(copy.id)) throw new Error("The version was saved as a copy, but it could not be opened. It is on Home.");
      toast("The project's own file is damaged, so the version opened as a copy", "info", 6000);
      return { copy: true };
    }
    if (!await openProject(id)) throw new Error("The project could not be opened. Nothing was changed.");
  }
  if (!await saveNow() || !onDisk) throw new Error("The project as it is now could not be saved first, so nothing was changed.");
  try {
    await keepVersion({ ...onDisk, restore: true });
  } catch (e) {
    throw new Error(`The project as it is now could not be kept first, so nothing was changed: ${e instanceof Error ? e.message : e}`);
  }
  if (!isOpen(id)) throw new Error("Another project was opened meanwhile. Nothing was changed.");
  // Its name is the one it has today: that is how it is found on Home. And
  // faces hidden since then stay hidden.
  const now = store.document();
  if (!store.replace("Restore earlier version", withHiding({ ...version, name: now.name }, now.assets))) {
    throw new Error("A style or a short is being made on this timeline. Stop it, or let it finish, then restore.");
  }
  version.assets.forEach(prepare);
  await saveNow();
  toast("Restored. What it replaced is in Earlier versions, and undo brings it back.", "info", 6000);
  return { copy: false };
}

/** Save the open project now. Saves never overlap; a request during a save
 * runs once more when it finishes. A false result keeps navigation from
 * discarding the project after a storage failure. */
export async function saveNow(): Promise<boolean> {
  if (session.screen !== "editor" || untouched()) return true;
  if (saving) {
    again = true;
    return saving;
  }
  saving = (async () => {
    let saved = false;
    do {
      again = false;
      // The whole document, even with a compound clip open.
      const p = store.document();
      const { revision } = store.get();
      // Its picture now: after the wait below the viewer may show another state, with
      // faces this one hides.
      const summary = summaryOf(p);
      set({ saveState: "Saving…" });
      try {
        await keepPrevious();
        await platform.saveProject(p, summary);
        onDisk = summary;
        // Editing stays available during disk I/O. Leaving the project must
        // persist what changed meanwhile; otherwise the re-armed autosave
        // timer does, without a save per keystroke while the edits go on.
        if (store.get().revision !== revision && session.transitioning) {
          again = true;
          continue;
        }
        savedRevision = revision;
        if (store.get().revision === revision) {
          clearTimeout(timer);
          localStorage.removeItem(KEPT + p.id);
        }
        const t = new Date();
        set({ saveState: `Saved ${t.getHours()}:${String(t.getMinutes()).padStart(2, "0")}` });
        saved = true;
      } catch (e) {
        set({ saveState: "Not saved" });
        toast(`Couldn't save the project: ${e instanceof Error ? e.message : e}`, "error");
        saved = false;
      }
    } while (again);
    return saved;
  })();
  try {
    return await saving;
  } finally {
    saving = null;
  }
}

// Autosave: shortly after the last change, never more than every 800 ms.
let timer = 0;
let lastRevision = -1;
store.subscribe(() => {
  const s = store.get();
  if (session.screen !== "editor" || s.revision === lastRevision) return;
  lastRevision = s.revision;
  clearTimeout(timer);
  timer = window.setTimeout(() => void saveNow(), 800);
});

// ---- leaving within the autosave's 800 ms (ADR-155) -------------------------------
//
// A write to the browser's file storage takes several steps, and one begun
// as the page goes may never land. localStorage is written before the call
// returns, so the unsaved document is kept there, and put where projects
// live the next time the app starts.

const KEPT = "ve.unsaved.";
const unsaved = () => session.screen === "editor" && !untouched() && store.get().revision !== savedRevision;

/** Keep the open project's unsaved work; false when it does not fit (the
 * browser allows about 5 MB) or storage is blocked. */
function keep(): boolean {
  if (!unsaved()) return true;
  const p = store.document();
  try {
    localStorage.setItem(KEPT + p.id, JSON.stringify(p));
    return true;
  } catch {
    return false;
  }
}

/** Save what the last visit kept. Its save never finished, or it would have
 * taken the copy away, so the copy is the newer. */
async function recoverKept() {
  const keys = Object.keys(globalThis.localStorage ?? {}).filter((k) => k.startsWith(KEPT));
  if (!keys.length) return;
  const cards = await platform.listProjects();
  for (const key of keys) {
    try {
      const p = normalizeProject(JSON.parse(localStorage.getItem(key)!));
      await platform.saveProject(p, pictured({ ...cards.find((c) => c.id === p.id), covers: undefined, thumbnail: undefined, ...projectSummary(p) }, cards.find((c) => c.id === p.id)));
      localStorage.removeItem(key);
    } catch (e) {
      console.warn("Unsaved work from the last visit could not be saved:", e);
    }
  }
}
const recovered = recoverKept().catch((e) => console.warn("Unsaved work could not be read:", e));

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "hidden" || !unsaved()) return;
    keep();
    void saveNow();
  });
  window.addEventListener("pagehide", keep);
  // Too big to keep: the browser asks before it leaves.
  window.addEventListener("beforeunload", (e) => {
    if (!keep()) e.preventDefault();
  });
}
let warned = false;
platform.onClose?.(async () => {
  if (holdForExports()) return false;
  if (!unsaved()) return true;
  const kept = keep();
  const saved = await Promise.race([saveNow(), new Promise<boolean>((done) => setTimeout(done, 4000, false))]);
  if (saved || kept || warned) return true;
  warned = true;
  toast("Your last changes couldn't be saved. Close again to leave without them.", "error", 12000);
  return false;
});

/** Leaving the open project: an untouched new one goes, with any save an
 * edit since undone made of it. */
function leave() {
  if (untouched()) void platform.deleteProject(fresh!.id).catch(() => undefined);
  fresh = null;
}

function enter(p: Project, saved = true) {
  leave();
  clearTimeout(timer);
  store.load(p);
  onDisk = saved ? projectSummary(p) : null;
  newestBackup = null;
  lastRevision = savedRevision = store.get().revision;
  p.assets.forEach(prepare);
  set({ screen: "editor", saveState: "" });
}

/** Keep a slow request from replacing a project opened by a later click. */
async function navigate(action: () => Promise<boolean>): Promise<boolean> {
  if (session.transitioning) return false;
  set({ transitioning: true });
  player.pause();
  try {
    return await action();
  } finally {
    set({ transitioning: false });
  }
}

export function newProject(init: ProjectInit = {}) {
  return navigate(async () => {
    if (!await saveNow()) return false;
    const now = new Date();
    const name = init.name ?? `Project ${now.toLocaleDateString(undefined, { month: "short", day: "numeric" })} ${now.getHours()}:${String(now.getMinutes()).padStart(2, "0")}`;
    enter(createProject({ ...init, name }), false);
    // A new project starts with bringing media in, whatever tab the last one was left on.
    store.set({ leftTab: "media" });
    fresh = store.document();
    return true;
  });
}

export function openProject(id: string) {
  return navigate(async () => {
    try {
      // Save first: the project asked for may be the open one, never saved
      // yet (an agent's open_project of its own new project, mid-edit),
      // and then it is already open.
      if (!await saveNow()) return false;
      if (session.screen === "editor" && store.document().id === id) return true;
      await recovered;
      const p = normalizeProject(await platform.loadProject(id));
      enter(p);
      return true;
    } catch (e) {
      toast(`Couldn't open the project: ${e instanceof Error ? e.message : e}`, "error");
      return false;
    }
  });
}

export function closeProject(focusSearch = false) {
  return navigate(async () => {
    if (!await saveNow()) return false;
    leave();
    clearTimeout(timer);
    projectWork.close();
    store.unload();
    set({ screen: "home", ...(focusSearch ? { openRequest: session.openRequest + 1 } : {}) });
    return true;
  });
}

/** The home screen's Duplicate (CapCut's): a copy of a saved project
 * beside it, sharing its media files, with the card's thumbnail. */
export async function duplicateProject(s: ProjectSummary): Promise<string> {
  const copy = copyProject(normalizeProject(await platform.loadProject(s.id)), `${s.name} copy`.slice(0, 120));
  await platform.saveProject(copy, { ...s, id: copy.id, name: copy.name, updatedAt: copy.updatedAt });
  return copy.id;
}

/** The home screen's Rename, without opening the project. */
export async function renameProject(s: ProjectSummary, name: string): Promise<void> {
  const clean = name.trim();
  if (!clean || clean.length > 120) throw new Error("Use a project name between 1 and 120 characters.");
  const p = normalizeProject(await platform.loadProject(s.id));
  const named = { ...p, name: clean, updatedAt: Date.now() };
  await platform.saveProject(named, { ...s, name: clean, updatedAt: named.updatedAt });
}

// ---- Recently deleted (ADR-078) ------------------------------------------------

/** Saved projects Home lists, the trash and what has expired; Home deletes
 * the expired ones for good as it lists them. */
export async function listSaved(): Promise<{ live: ProjectSummary[]; trash: ProjectSummary[] }> {
  await recovered;
  const { live, trash, expired } = splitTrash(await platform.listProjects(), Date.now());
  for (const s of expired) void platform.deleteProject(s.id).catch(() => undefined);
  return { live, trash };
}

/** Write a saved project's summary again, its project as it was on disk. */
async function resummarize(next: ProjectSummary) {
  await platform.saveProject((await platform.loadProject(next.id)) as Project, next);
}

/** Home's Delete: to Recently deleted, where it waits TRASH_DAYS. */
export const trashProject = (s: ProjectSummary) => resummarize(markDeleted(s, Date.now()));

/** Back from Recently deleted, where it was in the list. */
export const restoreProject = (s: ProjectSummary) => resummarize(markRestored(s));

/** Persist a detached version before switching; retries reuse the draft ID. */
export function saveProjectCopy(name: string, openCopy: boolean, id?: string) {
  return navigate(async () => {
    if (session.screen !== "editor" || !await saveNow()) return false;
    const copy = copyProject(store.document(), name, id);
    await platform.saveProject(copy, summaryOf(copy));
    if (openCopy) {
      // The original may have received an automation edit during the write.
      if (!await saveNow()) throw new Error(`Saved "${copy.name}", but this project's latest edits could not be saved, so it stays open.`);
      enter(copy);
    }
    toast(`Saved copy: ${copy.name}`);
    return true;
  });
}

provide({
  newProject: () => void newProject(),
  openProject: () => void closeProject(true),
  saveProject: () => void saveNow().then((saved) => { if (saved) toast("Project saved"); }),
});

/** Importing a document always gives it a new identity, preserving saved originals. */
export function openProjectFile(path?: string) {
  return navigate(async () => {
    const raw = await platform.openProjectFile(path);
    if (raw === null) return false;
    await bringFonts(raw);
    const p = { ...normalizeProject(raw), id: uid("p") };
    if (!await saveNow()) return false;
    await platform.saveProject(p, projectSummary(p));
    enter(p);
    return true;
  });
}

/** Import owns the navigation lock, including the file picker and media check. */
export async function importTimeline(file?: string): Promise<{ opened: boolean; project: Project; warnings: string[] } | null> {
  let result: { opened: boolean; project: Project; warnings: string[] } | null = null;
  await navigate(async () => {
    const picked = await platform.openTimelineFile(file);
    if (!picked) return false;
    const imported = picked.text.trimStart().startsWith("<") ? fromFcpxml(picked.text) : fromOtio(picked.text);
    const { project: p, warnings } = imported;
    // Probing enriches the placeholders without changing any edit timing.
    const { probe } = await import("../engine/media");
    for (const a of p.assets) {
      if (picked.path) a.src = resolveProjectPath(a.src, picked.path);
      if (platform.kind === "web" && !/^https?:\/\//i.test(a.src)) {
        warnings.push(`Missing media: ${a.name}. The web build resolves HTTP(S) URLs only; relink this file in Media.`);
        continue;
      }
      try {
        const info = await probe(a.src, sourceName(a.src));
        Object.assign(a, { ...info, duration: Math.max(a.duration, info.duration) });
        if (!info.decodable) warnings.push(`${a.name} is not decodable here; relink it to an edit-friendly file.`);
      } catch { warnings.push(`Missing media: ${a.name} (${a.src}); relink it in Media.`); }
    }
    if (!await saveNow()) throw new Error("The current project could not be saved. Timeline import was canceled.");
    await platform.saveProject(p, projectSummary(p));
    // Delayed save may have allowed another edit of the original.
    if (!await saveNow()) throw new Error("The current project's latest edits could not be saved, so it stays open.");
    enter(p);
    result = { opened: true, project: p, warnings };
    return true;
  });
  return result;
}
export async function collectProject(desktopOnly = false, folder?: string) {
  if (desktopOnly && platform.kind !== "desktop") throw new Error(`collect_project${folder !== undefined ? " (and its folder)" : ""} is desktop only: a page cannot write into a folder of your choosing. File > Collect files downloads project JSON on the web; media stays in the browser.`);
  const id = toast("Collecting project files", "progress");
  try {
    const p = store.document(), { files, installed, missing } = await fontsToTake(p);
    const result = await platform.collectProject(p, progress => updateToast(id, { progress }), folder, files);
    if (result) toast(result);
    if (result && facesIn(p) && platform.kind === "desktop") toast("The files are copied as they are: the faces hidden in this project are bare in them.", "error");
    if (result && installed.length) toast(`${installed.join(", ")}: installed on this computer and not copied. Install ${installed.length > 1 ? "them" : "it"} on the other one, or import the font file here first.`);
    if (result && missing.length) toast(`${missing.join(", ")}: not on this computer, so the text is shown in another font and ${missing.length > 1 ? "they were" : "it was"} not copied. Import the font file and collect again.`, "error");
    return result;
  } finally { dismiss(id); }
}
