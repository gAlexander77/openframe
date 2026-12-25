// Import a folder (ADR-172): its media, with the folders inside it as media
// folders. Into the library only: a shoot's every take end to end on the
// timeline is nobody's edit.

import { FOLDER_ASK, FOLDER_FILES, folderQuestion, folderRefusal, folderSummary, planFolder, type Folder } from "../lib/folderImport";
import { platform, type ImportedFile } from "../platform";
import { importEach, type ImportOutcome } from "./media";
import { projectWork } from "./projectWork";
import { store } from "./store";
import { dismiss, toast, updateToast } from "./toast";

export interface FolderImported {
  outcomes: ImportOutcome[];
  /** Files the project had already. */
  here: number;
  /** Paths that are nothing this app opens. */
  skipped: string[];
}

/** Import a folder as one undo step, with one notice of what came of it.
 * Null when it was canceled, or the project closed: then nothing is added.
 * Throws when the folder is too large, or has nothing to import. */
export async function importFolder(folder: Folder, scope = projectWork.capture()): Promise<FolderImported | null> {
  if (scope.aborted) return null;
  const doc = store.document();
  const { take, skipped } = planFolder(folder, doc.mediaFolders);
  const refusal = folderRefusal(folder, take);
  if (refusal) throw new Error(refusal);
  const cancel = new AbortController();
  const signal = AbortSignal.any([cancel.signal, scope]);
  const id = toast(`Importing “${folder.name}”`, "progress", undefined, { label: "Cancel", run: () => cancel.abort() });
  const files: ImportedFile[] = [];
  let here = 0;
  try {
    const srcs = [...doc.assets, ...(doc.luts ?? [])].map((a) => a.src);
    for (const f of take) {
      if (signal.aborted) break;
      if (await platform.findImported(f, srcs)) {
        here++;
        continue;
      }
      const [file] = f.file ? await platform.adoptFiles([f.file]) : [{ name: f.path.split("/").pop()!, src: f.src!, size: f.size }];
      files.push({ ...file, folder: f.folder });
    }
    const outcomes = await importEach(files, signal, undefined, {
      label: `Import folder ${folder.name}`,
      step: (done) => updateToast(id, { progress: done / files.length, text: `Importing “${folder.name}”: ${done + 1} of ${files.length}` }),
    });
    if (signal.aborted) {
      for (const f of files) void platform.discard?.(f.src).catch(() => undefined);
      return null;
    }
    const failed = outcomes.flatMap((o) => ("error" in o ? [o] : []));
    const said = toast(folderSummary(folder.name, outcomes.length - failed.length, here, [...failed.map((o) => o.file.name), ...skipped]), "info", 8000);
    if (failed.length) updateToast(said, { tip: failed.slice(0, 6).map((o) => `${o.file.name}: ${o.error}`).join("\n") });
    return { outcomes, here, skipped };
  } finally {
    dismiss(id);
  }
}

/** Folders picked or dropped: each imported, a large one once the person
 * says so. */
export async function takeFolders(folders: Folder[] | Promise<Folder[]>, scope = projectWork.capture()): Promise<void> {
  const failed = (e: unknown) => void toast(e instanceof Error ? e.message : String(e), "error", 8000);
  try {
    for (const folder of await folders) {
      if (scope.aborted) return; // dropped on Home, or the project closed
      const { take } = planFolder(folder);
      const go = () => importFolder(folder, scope).catch(failed);
      if (take.length > FOLDER_ASK && !folderRefusal(folder, take)) toast(folderQuestion(folder.name, take), "info", 30_000, { label: "Import all", run: () => void go() });
      else await go();
    }
  } catch (e) {
    failed(e);
  }
}

/** File > Import folder. */
export const pickFolder = () => takeFolders(platform.openFolder().then((f) => (f ? [f] : [])));

/** What an HTML drop holds: its files, and its folders with what is in them.
 * Called in the drop event itself: a moment later its entries are gone. */
export function dropped(data: DataTransfer): { files: File[]; folders: Promise<Folder[]> } {
  const items = [...data.items].filter((i) => i.kind === "file").map((i) => ({ entry: i.webkitGetAsEntry?.(), file: i.getAsFile() }));
  const folders = items.flatMap(({ entry }) => (entry?.isDirectory ? [readFolder(entry as FileSystemDirectoryEntry)] : []));
  return { files: items.flatMap(({ entry, file }) => (file && !entry?.isDirectory ? [file] : [])), folders: Promise.all(folders) };
}

async function readFolder(root: FileSystemDirectoryEntry): Promise<Folder> {
  const out: Folder = { name: root.name, files: [] };
  const open = [root];
  for (let dir = open.pop(); dir; dir = open.pop()) {
    const reader = dir.createReader();
    // It answers a hundred at a time, and none at the end.
    for (;;) {
      const some = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no)).catch(() => []);
      if (!some.length) break;
      for (const e of some) {
        if (e.isDirectory) {
          open.push(e as FileSystemDirectoryEntry);
          continue;
        }
        if (out.files.length === FOLDER_FILES) return { ...out, cut: true };
        const file = await new Promise<File>((ok, no) => (e as FileSystemFileEntry).file(ok, no)).catch(() => null);
        if (file) out.files.push({ path: e.fullPath.slice(root.fullPath.length + 1), size: file.size, file });
      }
    }
  }
  return out;
}
