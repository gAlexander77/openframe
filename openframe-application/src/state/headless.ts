// Headless rendering (ADR-029): when the desktop app was started with
// `--render project.json --out file`, export the project with the same
// engine as the export dialog and report to the calling pipeline as JSON
// lines on stdout — no window, no person.

import { exportProject } from "../engine/export";
import { canBeTransparent, defaultExportSettings, isMaster, NOT_TRANSPARENT, planExport, withFormat, type ExportSettings, type QualityLevel, type ResolutionId } from "../lib/export";
import { normalizeProject } from "../lib/project/defaults";
import { platform } from "../platform";
import { bringFonts } from "./fonts";
import { store } from "./store";

const FORMATS = ["mp4", "mov", "webm", "mkv"];

/** Run the render job if there is one. Returns true when the app is in
 * headless mode (the caller should not expect a user). */
export async function runHeadlessIfAsked(): Promise<boolean> {
  const h = platform.headless;
  const job = h ? await h.job() : null;
  if (!h || !job) return false;
  const line = (o: Record<string, unknown>) => JSON.stringify(o);
  try {
    const file = JSON.parse(job.project);
    await bringFonts(file);
    const project = normalizeProject(file);
    store.load(project);
    let settings: ExportSettings = defaultExportSettings(project);
    const format = job.format ?? job.out.split(".").pop()?.toLowerCase() ?? "";
    if (FORMATS.includes(format) || isMaster(format)) settings = withFormat(settings, format);
    if (job.resolution) settings.resolution = job.resolution as ResolutionId;
    if (job.quality) settings.quality = job.quality as QualityLevel;
    if (job.transparent) {
      if (!settings.video || !canBeTransparent(settings.format, settings.codec)) throw new Error(NOT_TRANSPARENT);
      settings.transparent = true;
    }
    const plan = planExport(project, settings, { inPoint: null, outPoint: null });
    await h.report(line({ event: "start", frames: plan.frames, width: plan.video?.width, height: plan.video?.height, codec: plan.video?.codec, out: job.out }));
    const target = await h.output();
    let last = 0;
    const started = performance.now();
    const result = await exportProject(project, plan, target, (pr) => {
      const now = performance.now();
      if (now - last < 500 && pr.fraction < 1) return;
      last = now;
      void h.report(line({ event: "progress", fraction: +pr.fraction.toFixed(3), fps: +pr.fps.toFixed(1), eta: pr.eta === null ? null : +pr.eta.toFixed(1) }));
    });
    await h.finish(true, line({ event: "done", out: job.out, ...result, wallSeconds: +((performance.now() - started) / 1000).toFixed(2) }));
  } catch (e) {
    await h.finish(false, line({ event: "error", message: e instanceof Error ? e.message : String(e) }));
  }
  return true;
}
