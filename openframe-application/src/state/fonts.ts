// Fonts beyond the built-in list (CapCut's font upload, Premiere's system
// fonts): fonts imported from files, kept per viewer in the origin-private
// file system and registered at startup so preview and export both draw
// them; and the computer's installed families through Local Font Access.
// A project names fonts by family; on a computer without one, text falls
// back to the system font, as in CapCut.

import { useSyncExternalStore } from "react";
import { player } from "../engine/player";
import { fontsArrived } from "../engine/text";
import { BUNDLED_FONTS, SYSTEM_FONTS } from "../lib/catalog";
import { seenTexts } from "../lib/designCheck";
import { missingFontNote } from "../lib/fontNote";
import { sourceName } from "../lib/mediaKind";
import type { Project } from "../lib/project/types";
import { familiesOf } from "../lib/projectFiles";
import { fontsOf } from "../lib/textRuns";
import { platform } from "../platform";
import { toast } from "./toast";

const DIR = "fonts";
const FONT_FILE = /\.(ttf|otf|woff2?)$/i;
export const isFontName = (name: string) => FONT_FILE.test(name);
let imported: string[] = [];
let system: string[] = [];
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());
let snapshot = { imported, system };
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
export const useFonts = () => useSyncExternalStore(subscribe, () => snapshot);
const publish = () => {
  snapshot = { imported, system };
  changed();
};

/** The family a font file is drawn under: its name without the extension. */
export const familyOf = (fileName: string) => fileName.replace(FONT_FILE, "").replace(/[_]+/g, " ").trim();

async function fontsDir() {
  return (await navigator.storage.getDirectory()).getDirectoryHandle(DIR, { create: true });
}

/** Load every face of styles/fonts.css. Exports wait for them as well:
 * document.fonts.ready holds while one loads. One that will not load leaves
 * its family to the fallback, which check_project names. */
export async function loadBundledFonts() {
  await Promise.allSettled([...document.fonts].map((face) => face.load()));
}

async function register(family: string, data: ArrayBuffer) {
  const face = new FontFace(family, data);
  await face.load();
  document.fonts.add(face);
  // A title already on screen in this font's stead is drawn again.
  fontsArrived();
  player.request();
  if (!imported.includes(family)) imported = [...imported, family].sort((a, b) => a.localeCompare(b));
}

/** The files of the imported fonts. */
async function* savedFonts() {
  const dir = await fontsDir();
  for await (const [name, handle] of (dir as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) {
    if (handle.kind === "file" && FONT_FILE.test(name)) yield await (handle as FileSystemFileHandle).getFile();
  }
}

/** Register every imported font; the headless renderer waits for this. */
export async function loadSavedFonts() {
  try {
    for await (const file of savedFonts()) {
      try {
        await register(familyOf(file.name), await file.arrayBuffer());
      } catch {
        /* a damaged file: skip it, keep the rest */
      }
    }
  } catch {
    /* no private storage here: imported fonts last this session */
  }
  publish();
}

/** Import font files, keeping them for next time. Returns the families. */
export async function importFonts(files: File[]): Promise<string[]> {
  const out: string[] = [];
  for (const file of files) {
    if (!FONT_FILE.test(file.name)) {
      toast(`${file.name} is not a font file (TTF, OTF or WOFF).`, "error");
      continue;
    }
    const data = await file.arrayBuffer();
    try {
      await register(familyOf(file.name), data);
    } catch {
      toast(`${file.name} could not be read as a font.`, "error");
      continue;
    }
    out.push(familyOf(file.name));
    try {
      const w = await (await (await fontsDir()).getFileHandle(file.name, { create: true })).createWritable();
      await w.write(data);
      await w.close();
    } catch {
      /* kept for this session only */
    }
  }
  publish();
  return out;
}

/** Import fonts by where they live (import_media, a path or an address):
 * each is drawn under the name given, without its extension, and kept for
 * next time. Answers each one's family, or why it failed. */
export async function importFontSources(files: { name: string; src: string }[]): Promise<({ family: string } | { error: string })[]> {
  const out: ({ family: string } | { error: string })[] = [];
  for (const f of files) {
    try {
      const ext = sourceName(f.src).match(FONT_FILE)?.[0] ?? ".ttf";
      const [family] = await importFonts([new File([await platform.blobFor(f.src)], `${familyOf(f.name)}${ext}`)]);
      out.push(family ? { family } : { error: "it could not be read as a font (TTF, OTF, WOFF or WOFF2)" });
    } catch {
      out.push({ error: "it could not be read: check that the path or address is right" });
    }
  }
  return out;
}

/** What a project's text needs on another computer: the imported fonts, as
 * files to go with it, and the names of those only installed here, and of
 * those that are not here either. */
export async function fontsToTake(p: Project): Promise<{ files: File[]; installed: string[]; missing: string[] }> {
  const used = familiesOf(p), files: File[] = [];
  if (used.some((f) => imported.includes(f))) for await (const file of savedFonts()) if (used.includes(familyOf(file.name))) files.push(file);
  const installed: string[] = [], missing: string[] = [];
  for (const f of used) if (!imported.includes(f) && !BUNDLED_FONTS.includes(f) && !SYSTEM_FONTS.includes(f)) ((await fontDraws(f)) ? installed : missing).push(f);
  return { files, installed, missing };
}

/** Import the fonts a collected project file came with (its `fonts`), those
 * this computer does not have. */
export async function bringFonts(file: unknown) {
  const { fonts } = file as { fonts?: { name: string; src: string }[] };
  if (!Array.isArray(fonts)) return;
  for (const f of fonts) if (typeof f?.name === "string" && typeof f.src === "string" && !(await fontDraws(familyOf(f.name)))) await importFontSources([f]);
}

/** Whether text set in this family draws in it on this computer, or in the
 * fallback face: its letters are measured beside two generic faces, and a
 * family that measures as both is not here. (document.fonts.check answers
 * true for a family nobody has, since nothing needs loading.) */
export async function fontDraws(family: string): Promise<boolean> {
  try {
    const name = `"${family.replace(/["\\]/g, "")}"`;
    await document.fonts.load(`72px ${name}`).catch(() => undefined);
    const g = new OffscreenCanvas(8, 8).getContext("2d")!;
    const width = (font: string) => {
      g.font = `72px ${font}`;
      return g.measureText("mmmmmmmmlliWQ@ 0123456789").width;
    };
    return ["monospace", "serif"].some((generic) => Math.abs(width(`${name}, ${generic}`) - width(generic)) > 0.01);
  } catch {
    return true;
  }
}

/** What to say about the fonts an edit brought in that do not draw here. */
export async function fontNotes(before: Project, after: Project): Promise<string[]> {
  if (before === after) return [];
  const named = (p: Project) => new Set(seenTexts(p).flatMap((t) => fontsOf(t.c.style)));
  const had = named(before), out: string[] = [];
  for (const f of named(after)) if (!had.has(f) && !SYSTEM_FONTS.includes(f) && !(await fontDraws(f))) out.push(missingFontNote(f, imported));
  return out;
}

export const canListSystemFonts = () => typeof (window as unknown as { queryLocalFonts?: unknown }).queryLocalFonts === "function";

/** The families installed on this computer (asks for permission once).
 * Call from a click: the browser requires a user gesture. */
export async function loadSystemFonts() {
  try {
    const fonts = await (window as unknown as { queryLocalFonts(): Promise<{ family: string }[]> }).queryLocalFonts();
    system = [...new Set(fonts.map((f) => f.family))].sort((a, b) => a.localeCompare(b));
    publish();
    if (!system.length) toast("No installed fonts were shared with the editor.");
  } catch (e) {
    toast(`Installed fonts are not available: ${(e as Error).message || e}`, "error");
  }
}

/** A file picker for fonts, from a click. */
export function pickFontFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.accept = ".ttf,.otf,.woff,.woff2";
    input.onchange = () => resolve([...(input.files ?? [])]);
    input.oncancel = () => resolve([]);
    input.click();
  });
}
