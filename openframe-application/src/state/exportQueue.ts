// The export queue (ADR-168): several exports, one after another, while the
// person keeps editing, opens another project or waits on Home. Each is a job
// of the one job registry (state/jobs.ts), so job_status and cancel_job see
// it; what is here is the list a person reads and the turn all exports take.
//
// An export is queued with the project as it is at that moment. Documents are
// never changed in place (ADR-005), so holding on to one is a snapshot. On
// the desktop it is written down too, and what is not made when the app closes
// is in the list next time (ADR-177).

import { useSyncExternalStore } from "react";
import { exportProject as exportVideo, type ExportResult } from "../engine/export";
import { exportGif } from "../engine/gif";
import { CODEC_LABELS, AUDIO_LABELS, type ExportPlan } from "../lib/export";
import { bareSince } from "../lib/facesShown";
import { normalizeProject } from "../lib/project/defaults";
import type { Project } from "../lib/project/types";
import { formatDuration } from "../lib/time";
import { createTurns } from "../lib/turns";
import { platform } from "../platform";
import type { ExportTarget } from "../platform/types";
import { jobs } from "./jobs";
import { checkHidden } from "./missing";
import { store } from "./store";
import { toast } from "./toast";

/** One export at a time in the whole app, queued or not. */
export const turns = createTurns();

/** A GIF has its own encoder; everything else goes through mediabunny. */
export const exportProject = async (...[p, plan, ...a]: Parameters<typeof exportVideo>) => (plan.container === "gif" ? exportGif : exportVideo)(await checkHidden(p), plan, ...a);

/** An export ready to run: its project, its settings worked out, its file. */
export interface Planned {
  project: Project;
  plan: ExportPlan;
  target: ExportTarget;
  /** The captions to write beside it. */
  srt?: string | null;
}

export interface Exported {
  path: string;
  result: ExportResult;
  captionsFile?: string;
}

/** Write the SRT beside a finished export; a failure is a note, since the
 * file itself is done. */
export async function writeSidecar(target: Pick<ExportTarget, "sidecar">, srt: string | null | undefined): Promise<{ file?: string; note?: string }> {
  if (!srt) return {};
  if (!target.sidecar) return { note: "This build cannot write the captions file." };
  try {
    return { file: await target.sidecar("srt", srt) };
  } catch (e) {
    return { note: `The captions file was not saved: ${e instanceof Error ? e.message : e}` };
  }
}

export interface QueuedExport {
  /** Of one still to be made ("stopped": an earlier run left it, or it
   * failed), the key it is kept under. */
  jobId: string;
  /** The project's name, then its file's. */
  name: string;
  detail: string;
  state: "waiting" | "running" | "done" | "failed" | "canceled" | "stopped";
  fraction: number;
  eta: number | null;
  /** Why it failed, or what to know about a finished one. */
  message?: string;
  /** Show the file in its folder (desktop), or download it again. */
  reveal?: { label: string; run: () => Promise<void> };
}

let list: QueuedExport[] = [];
const listeners = new Set<() => void>();
const publish = (next: QueuedExport[]) => {
  list = next;
  listeners.forEach((l) => l());
};
const patch = (jobId: string, change: Partial<QueuedExport>) => publish(list.map((x) => (x.jobId === jobId ? { ...x, ...change } : x)));

export const isUnfinished = (x: QueuedExport) => x.state === "waiting" || x.state === "running";
export const exportQueue = () => list;
export const cancelQueued = (jobId: string) => void jobs.cancel(jobId);
export const isStopped = (x: QueuedExport) => x.state === "stopped";
export const clearFinished = () => publish(list.filter((x) => isUnfinished(x) || isStopped(x)));

export function useExportQueue(): QueuedExport[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => list,
  );
}

/** What the exports still to be made were added with, by job. */
const added = new Map<string, { projectId: string; project: Project }>();
const BARE = "Added before faces were hidden, so it shows them: export it again.";
/** Say so of every export not made yet that shows bare what the open project
 * hides by now (ADR-183). How many there are. */
export function sayBare(): number {
  const now = store.document(), bare = list.filter(({ jobId }) => added.get(jobId)?.projectId === now.id && bareSince(added.get(jobId)!.project, now));
  for (const x of bare) patch(x.jobId, { message: BARE });
  return bare.length;
}

/** What is being made, in a few words. */
const describePlan = (plan: ExportPlan) =>
  [plan.video ? `${plan.video.width}×${plan.video.height}` : "Sound only", plan.video ? CODEC_LABELS[plan.video.codec] : plan.audio ? AUDIO_LABELS[plan.audio.codec] : "", formatDuration(plan.seconds)].filter(Boolean).join(" · ");

/**
 * Add an export to the queue. `planned` may be the error that kept it from
 * being planned: it is listed as failed, and the others go on. `done` settles
 * with the file, or why there is none.
 */
export function enqueue(name: string, projectId: string, planned: Planned | Error, onProgress?: (fraction: number, eta: number | null) => void): { jobId: string; done: Promise<Exported> } {
  let settle!: (x: Promise<Exported>) => void;
  const done = new Promise<Exported>((resolve) => (settle = resolve));
  done.catch(() => undefined); // read by whoever asked, and in the list
  const title = planned instanceof Error ? name : (planned.target.displayName.split(/[\\/]/).pop() ?? name);
  // Where it is written down. Not at all (a full disk): exported all the same.
  let kept: Promise<string | void> | undefined;
  const run = async (signal: AbortSignal, progress: (fraction: number, stage?: string) => void): Promise<Exported> => {
    if (planned instanceof Error) throw planned;
    const { project, plan, target, srt } = planned;
    try {
      progress(0, "Waiting for the exports before it");
      await turns.wait(signal);
      try {
        patch(jobId, { state: "running" });
        sayBare(); // of one an earlier run left, too
        progress(0, "Exporting");
        const result = await exportProject(project, plan, target, (p) => {
          patch(jobId, { fraction: p.fraction, eta: p.eta });
          progress(p.fraction);
          onProgress?.(p.fraction, p.eta);
        }, signal);
        const side = await writeSidecar(target, srt);
        const said = list.find((x) => x.jobId === jobId)?.message;
        if (side.note || said) result.note = [said, result.note, side.note].filter(Boolean).join(" ");
        // Made in the browser's own storage: hand it over at once.
        if (target.revealLabel) await target.reveal();
        return { path: target.displayName, result, ...(side.file ? { captionsFile: side.file } : {}) };
      } finally {
        turns.release();
      }
    } catch (e) {
      // Canceled while it waited, its file was open since it was added. One
      // that ran has already let go of it, and this is refused.
      await target.writable.abort(e).catch(() => undefined);
      throw e;
    }
  };
  const jobId: string = jobs.start("export", projectId, undefined, async (context) => {
    const made = run(context.signal, context.progress);
    settle(made);
    try {
      const { path, result, captionsFile } = await made;
      const { target } = planned as Planned;
      const label = target.revealLabel ?? (platform.kind === "desktop" ? "Show in folder" : undefined);
      patch(jobId, { state: "done", fraction: 1, eta: 0, message: result.note, ...(label ? { reveal: { label, run: () => target.reveal() } } : {}) });
      toast(`Exported ${title}`);
      // As a tool answers, for job_status.
      return { content: [{ type: "text", text: JSON.stringify({ state: "done", path, ...result, ...(captionsFile ? { captions_file: captionsFile } : {}) }) }] };
    } catch (e) {
      const key = await kept;
      if (context.signal.aborted) {
        patch(jobId, { state: "canceled", eta: null });
        if (key) await platform.keptExports!.forget(key).catch(() => undefined);
      } else {
        const message = e instanceof Error ? e.message : String(e);
        // Media gone, a full disk: it can be exported once that is put right.
        patch(jobId, { ...(key ? { jobId: key, state: "stopped", fraction: 0 } : { state: "failed" }), eta: null, message });
        toast(`${title} wasn't exported: ${message}`, "error");
      }
      throw e;
    } finally {
      added.delete(jobId);
    }
  }, `export ${++count}`);
  const detail = planned instanceof Error ? "" : describePlan(planned.plan);
  publish([...list, { jobId, name: title, detail, state: "waiting", fraction: 0, eta: null }]);
  if (!(planned instanceof Error)) {
    const { project, plan, srt, target } = planned;
    if (plan.video) added.set(jobId, { projectId, project });
    kept = target.keep?.(title, detail, JSON.stringify({ project, plan, srt })).catch(() => undefined);
  }
  return { jobId, done };
}
let count = 0;

/** List what an earlier run left. It waits to be asked: an app that starts
 * exporting by itself slows down whoever opened it to edit. */
export async function restoreQueue() {
  const left = (await platform.keptExports?.list()) ?? [];
  if (left.length) publish([...left.map(({ key, name, detail }): QueuedExport => ({ jobId: key, name, detail, state: "stopped", fraction: 0, eta: null })), ...list]);
}

/** Put one of them back in the queue. One that cannot be (its folder is
 * gone) stays, and says why. */
export async function resumeStopped(key: string) {
  try {
    const { target, job } = await platform.keptExports!.open(key);
    let planned: Planned;
    try {
      const { project, plan, srt } = JSON.parse(job) as Omit<Planned, "target">;
      planned = { project: normalizeProject(project), plan, srt, target };
    } catch (e) {
      await target.writable.abort(e).catch(() => undefined);
      throw e;
    }
    const name = list.find((x) => x.jobId === key)?.name ?? target.displayName;
    publish(list.filter((x) => x.jobId !== key));
    enqueue(name, planned.project.id, planned);
  } catch (e) {
    patch(key, { message: e instanceof Error ? e.message : String(e) });
  }
}

export async function forgetStopped(key: string) {
  try {
    await platform.keptExports!.forget(key);
    publish(list.filter((x) => x.jobId !== key));
  } catch (e) {
    patch(key, { message: e instanceof Error ? e.message : String(e) });
  }
}

/** Closing now would lose an export: asked once, then the person knows. */
let asked = 0;
export function holdForExports(): boolean {
  if (!turns.busy() || Date.now() - asked < 12_000) return false;
  asked = Date.now();
  const kept = platform.keptExports && list.some(isUnfinished);
  toast(`An export is still running. Close again to stop it and leave${kept ? ": the queue will be here next time" : ""}.`, "error", 12_000);
  return true;
}
if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", (e) => {
    if (turns.busy()) e.preventDefault();
  });
}