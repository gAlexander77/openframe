// What was heard in each file, kept between sessions (ADR-189): listening takes
// minutes for a long recording, and searching speech needs all of it. By file and
// not by project, so a recording is heard once for every project it is in.

import type { Asset } from "../lib/project/types";
import type { Heard } from "../lib/transcript";
import { platform } from "../platform";

type File = Pick<Asset, "src" | "size" | "duration">;
/** The model that heard it and the language it was told: another transcript each. */
type How = { model: string; language: string | null };
type Kept = Heard & { spoken?: string };
/** An hour of speech is about half a megabyte here. */
const MOST = 300;

let db: Promise<IDBDatabase> | undefined;
const open = () => (db ??= new Promise((resolve, reject) => {
  const r = indexedDB.open("ve.heard", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("files").createIndex("at", "at");
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
}));
const done = <T>(r: IDBRequest<T>) => new Promise<T>((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });

const PIECES = 8, PIECE = 8192;
/** What a file holds, read in a few places over its `size` bytes (its size now,
 * when that is not told). */
export async function contentOf(src: string, size?: number): Promise<string> {
  const bytes = size || (await (await platform.sourceFor(src)).getSize()), last = Math.max(0, bytes - PIECE);
  const pieces = await Promise.all(Array.from({ length: PIECES }, (_, i) => platform.head(src, PIECE, Math.round((last * i) / (PIECES - 1)))));
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", await new Blob(pieces as BlobPart[]).arrayBuffer()));
  return Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join("");
}
/** A file by its name, its size and its content, read in a few places: known
 * again when moved or (on the web, where every import gets a prefix of its own)
 * imported again. By name and size alone, a recorder's next card would pass for
 * the last one; by content alone, one speaker's silent track for another's. */
export async function fingerprint(a: File): Promise<string> {
  const name = a.src.split(/[\\/]/).at(-1)!.replace(/^[0-9a-f]{8}-/, "");
  return JSON.stringify(a.size ? [name, a.size, await contentOf(a.src, a.size)] : [a.src, a.duration]);
}
const keyOf = async (a: File, how: How) => (await fingerprint(a)) + JSON.stringify([how.model, how.language]);

/** Storage may be blocked or full, or the file gone: then it is heard again next time. */
export async function recallHearing(a: File, how: How): Promise<Kept | undefined> {
  try {
    const key = await keyOf(a, how);
    const kept = await done((await open()).transaction("files").objectStore("files").get(key));
    return Array.isArray(kept?.words) && Array.isArray(kept.spans) ? { words: kept.words, spans: kept.spans, spoken: kept.spoken } : undefined;
  } catch {
    return undefined;
  }
}

/** One after the other: an earlier minute must not land on a later one. */
let writing: Promise<void> = Promise.resolve();
export const keepHearing = (a: File, how: How, { words, spans, spoken }: Kept): Promise<void> => (writing = writing.then(async () => {
  try {
    const key = await keyOf(a, how), files = (await open()).transaction("files", "readwrite").objectStore("files");
    files.put({ words, spans, spoken, at: Date.now() }, key);
    const over = (await done(files.count())) - MOST;
    if (over > 0) for (const old of await done(files.index("at").getAllKeys(null, over))) files.delete(old);
  } catch {
    // Kept for this session only.
  }
}));
