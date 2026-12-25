import { safeFileName } from "../lib/export";
import { toOtio } from "../lib/interchange/otio";
import { timelineWarnings } from "../lib/interchange/warnings";
import { toFcpxml } from "../lib/interchange/fcpxml";
import { audioEdls, toEdl } from "../lib/interchange/edl";
import { loadLut } from "../engine/luts";
import { gradeCube, LUT_POINTS } from "../lib/gradeLut";
import { formatCube } from "../lib/lut";
import { findClip, getAsset } from "../lib/project/ops";
import type { Id } from "../lib/project/types";
import { framesToSeconds, secondsToFrames } from "../lib/time";
import { platform, type ExportTarget } from "../platform";
import { store } from "./store";

export type TimelineFormat = "otio" | "fcpxml" | "edl";

/** The same positional save path as a video or the original OTIO export. */
export async function saveTimeline(format: TimelineFormat, folder?: string, agent = false): Promise<{ files: string[]; warnings: string[] } | null> {
  if (folder !== undefined && platform.kind !== "desktop") throw new Error("Exporting to a folder is desktop only; the web build uses a save dialog or download.");
  const p = store.document();
  const warnings = timelineWarnings(p, format);
  const tracks = [...p.tracks, ...(p.compounds ?? []).flatMap(k => k.tracks)];
  if (format === "edl" && tracks.some(t => t.clips.some((c, i) => {
    const next = t.clips[i + 1];
    return "transitionOut" in c && c.transitionOut && next && "in" in next && next.in * p.fps.num / p.fps.den < Math.floor(c.transitionOut.duration / 2);
  }))) warnings.push("An incoming clip has too little source before its in-point for a centered EDL dissolve; that dissolve begins later, at the available handle.");
  const entries = [{ name: p.name, text: format === "otio" ? JSON.stringify(toOtio(p), null, 2) : format === "fcpxml" ? toFcpxml(p) : toEdl(p) }, ...(format === "edl" ? audioEdls(p).map((e, i) => ({ name: `${p.name} - A${i + 1} ${e.name}`, text: e.text })) : [])];
  const files: string[] = [];
  for (const entry of entries) {
    const target = agent && platform.createAgentExportTarget
      ? await platform.createAgentExportTarget(safeFileName(entry.name), format, folder)
      : await platform.createExportTarget(safeFileName(entry.name), format);
    if (!target) return files.length ? { files, warnings: [...warnings, "Save canceled before all timeline files were written."] } : null;
    await writeText(target, entry.text);
    files.push(target.displayName);
  }
  return { files, warnings };
}

async function writeText(target: ExportTarget, text: string) {
  const writer = target.writable.getWriter();
  try {
    await writer.write({ type: "write", data: new TextEncoder().encode(text), position: 0 });
    await writer.close();
  } catch (e) { await writer.abort(e).catch(() => undefined); throw e; }
  finally { writer.releaseLock(); }
  if (target.revealLabel) await target.reveal();
}

/** A clip's color as a .cube (ADR-172), at `at` seconds on the timeline or
 * the playhead, or where the clip starts when that is outside it. Null when
 * the save dialog was canceled. */
export async function exportLut(o: { clip_id: Id; at?: number; name?: string; folder?: string }, agent = false) {
  if (o.folder !== undefined && platform.kind !== "desktop") throw new Error("Exporting to a folder is desktop only; the web build uses a save dialog or download.");
  const { project: p, playhead } = store.get();
  const clip = findClip(p, o.clip_id)?.clip;
  if (!clip) throw new Error(`no clip with id ${o.clip_id}`);
  if (!("adjust" in clip)) throw new Error(`${clip.type} clips have no color to export`);
  const wanted = o.at === undefined ? playhead : secondsToFrames(o.at, p.fps);
  const inside = wanted >= clip.start && wanted < clip.start + clip.duration;
  if (o.at !== undefined && !inside) throw new Error(`at ${o.at} is outside the clip`);
  const r = inside ? wanted - clip.start : 0;
  const file = p.luts?.find((l) => l.id === clip.adjust.lut?.id);
  const cube = gradeCube(p, clip, r, file && (await loadLut(file.src).catch(() => undefined)));
  if (!cube) throw new Error("This clip's color changes nothing a LUT can hold. Vignette, grain, sharpen, masks and effects depend on more than a pixel's color.");
  const asset = "assetId" in clip ? getAsset(p, clip.assetId)?.name.replace(/\.[^.]+$/, "") : undefined;
  const name = safeFileName(o.name ?? `${asset ?? p.name} color`);
  const target = agent && platform.createAgentExportTarget ? await platform.createAgentExportTarget(name, "cube", o.folder) : await platform.createExportTarget(name, "cube");
  if (!target) return null;
  await writeText(target, formatCube({ ...cube.lut, title: name.replace(/"/g, "'") }));
  const { leftOut, moving } = cube;
  return { file: target.displayName, points: LUT_POINTS, left_out: leftOut, ...(moving ? { color_at: framesToSeconds(clip.start + r, p.fps), note: "The clip's color changes over time; the LUT holds this one moment of it." } : {}) };
}
