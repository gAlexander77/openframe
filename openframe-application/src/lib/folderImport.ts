// Importing a folder (ADR-172): which of its files come in, the media
// folders they go to, and what is said about the rest.

import { looksLikeMedia } from "./mediaKind";

/** A file inside a folder, as the platform lists it. */
export interface FolderFile {
  /** Below the folder, with "/": "Day 1/take 2.mp4". */
  path: string;
  size: number;
  /** Desktop: its absolute path. */
  src?: string;
  /** Web: the file itself. */
  file?: File;
}

export interface Folder {
  name: string;
  files: FolderFile[];
  /** There are more files than the platform reads (FOLDER_FILES). */
  cut?: boolean;
}

/** Over this many files to import, the person is asked first. */
export const FOLDER_ASK = 200;
/** The most one folder brings in. ponytail: media is probed one file at a
 * time, about 20 a second; probing several at once would lift this. */
export const FOLDER_MAX = 2000;
/** Where listing stops: a whole drive picked by mistake ends in a moment. */
export const FOLDER_FILES = 20_000;

/** Hidden files and what operating systems leave behind: nobody asked for
 * these, so they are not reported as skipped. "._a.mp4" is macOS's note
 * about a.mp4, not a video. */
const JUNK = /(^|\/)(\.|__MACOSX\/|\$RECYCLE\.BIN\/|System Volume Information\/|(thumbs\.db|desktop\.ini)$)/i;
const USABLE = /\.(cube|ttf|otf|woff2?)$/i;

/** A media folder's name for a path. They are a flat list of names of at
 * most 80 characters, so a subfolder is named by its whole path; a longer
 * one keeps its end, which tells it from its neighbors. */
const nameFor = (path: string) => (path.length > 80 ? `…${path.slice(-79)}` : path);

/** The files to import, in the order a file manager lists them, each with
 * the media folder it goes to: one of `existing` when there is one by that
 * name. And the paths that are nothing this app opens. */
export function planFolder(folder: Folder, existing: string[] = []): { take: (FolderFile & { folder: string })[]; skipped: string[] } {
  const names = new Map(existing.map((n) => [n.toLocaleLowerCase(), n]));
  const take: (FolderFile & { folder: string })[] = [], skipped: string[] = [];
  const files = folder.files.filter((f) => !JUNK.test(f.path));
  for (const f of files.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: "base" }))) {
    if (!looksLikeMedia(f.path) && !USABLE.test(f.path)) {
      skipped.push(f.path);
      continue;
    }
    const inside = f.path.split("/").slice(0, -1);
    const name = nameFor([folder.name, ...inside].join("/").trim() || "Folder");
    const key = name.toLocaleLowerCase();
    if (!names.has(key)) names.set(key, name);
    take.push({ ...f, folder: names.get(key)! });
  }
  return { take, skipped };
}

const files = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "file" : "files"}`;
const gb = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`);

/** The question before a large folder. */
export const folderQuestion = (name: string, take: { size: number }[]) => `“${name}” has ${files(take.length)} to import (${gb(take.reduce((n, f) => n + f.size, 0))}).`;

/** Why a folder is not imported at all; undefined when it can be. */
export function folderRefusal(folder: Folder, take: unknown[]): string | undefined {
  if (folder.cut) return `“${folder.name}” holds more than ${files(FOLDER_FILES)}. Import one of the folders inside it.`;
  if (take.length > FOLDER_MAX) return `“${folder.name}” has ${files(take.length)} to import, and one import takes up to ${FOLDER_MAX.toLocaleString("en-US")}. Import the folders inside it one at a time.`;
  if (!take.length) return `“${folder.name}” has no video, audio, picture, LUT or font to import.`;
}

/** What came of it, said once. */
export function folderSummary(name: string, imported: number, here: number, skipped: string[]): string {
  const last = (path: string) => path.split("/").pop()!;
  const some = skipped.slice(0, 2).map(last).join(", ");
  return [
    imported ? `Imported ${files(imported)} from “${name}”.` : `Nothing new in “${name}”.`,
    here && `${files(here)} ${here === 1 ? "was" : "were"} already in the project.`,
    skipped.length && `Skipped ${files(skipped.length)} that can't be imported: ${some}${skipped.length > 2 ? ` and ${skipped.length - 2} more` : ""}.`,
  ].filter(Boolean).join(" ");
}
