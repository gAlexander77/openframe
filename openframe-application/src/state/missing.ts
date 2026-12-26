// Which of the project's files can be read (ADR-155): opening a project looks
// at each, as Manage media does, so a moved or deleted one is badged on its
// card and clips and said once, instead of playing black in silence. A file
// is looked at again when its location changes (relink, undo), when Manage
// media opens and when a check runs. Session state: never in the project.

import { useSyncExternalStore } from "react";
import { probe } from "../engine/media";
import { formatName, SNIFF_BYTES } from "../lib/mediaKind";
import { fileHolds, shareHiding } from "../lib/hideFaces";
import type { Asset, Id, Project } from "../lib/project/types";
import { platform } from "../platform";
import { contentOf } from "./heardFiles";
import { store } from "./store";
import { toast } from "./toast";

export type MediaState = "checking" | "ok" | "undecodable" | "missing";

/** By location, so a relink or its undo needs no bookkeeping. */
const states = new Map<string, MediaState>();
let managing = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

const locationOf = (a: Asset) => a.proxy ?? a.src;
export const mediaState = (a: Asset): MediaState => states.get(locationOf(a)) ?? "checking";
export const useMediaState = (a?: Asset): MediaState => useSyncExternalStore(subscribe, () => (a ? mediaState(a) : "ok"));

async function look(src: string): Promise<MediaState> {
  try {
    // Its format by its own name or bytes, never by the library's label.
    const name = formatName(src) ?? formatName(src, await platform.head(src, SNIFF_BYTES)) ?? src;
    return (await probe(src, name)).decodable ? "ok" : "undecodable";
  } catch {
    return "missing";
  }
}

/** Whether the files whose faces are hidden still hold what was looked at: one
 * overwritten since is covered whole, in the open project too (ADR-183). Answers
 * `p` as it stands then. Asked where files are looked at anyway and before every
 * export, never for a frame. */
export async function checkHidden<P extends Pick<Project, "assets">>(p: P): Promise<P> {
  await Promise.all(p.assets.map(async ({ src, hideFaces }) => {
    // One that cannot be read shows nothing either.
    if (hideFaces?.file) await contentOf(src).then((now) => fileHolds(src, now), () => undefined);
  }));
  store.retake();
  return shareHiding(p);
}

/** Look at each file, four at a time, and answer the ids of those that
 * cannot be read. */
export async function findMissing(assets: Asset[]): Promise<Id[]> {
  const hidden = checkHidden({ assets }), queue = [...new Set(assets.map(locationOf))];
  for (const src of queue) if (!states.has(src)) states.set(src, "checking");
  emit();
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let src = queue.shift(); src !== undefined; src = queue.shift()) {
      states.set(src, await look(src));
      emit();
    }
  }));
  await hidden;
  return assets.filter((a) => mediaState(a) === "missing").map((a) => a.id);
}

/** The Manage media dialog, opened from the library or a toast. */
export function manageMedia(on: boolean) {
  managing = on;
  emit();
}
export const useManagingMedia = () => useSyncExternalStore(subscribe, () => managing);

let open: Id | null = null;
let seen: Asset[] | null = null;
store.subscribe(() => {
  const { id, assets } = store.get().project;
  if (id === open && assets === seen) return;
  const opened = id !== open;
  open = id;
  seen = assets;
  if (opened) {
    states.clear();
    managing = false;
  }
  const fresh = assets.filter((a) => !states.has(locationOf(a)));
  if (!fresh.length) return;
  void findMissing(fresh).then((ids) => {
    if (!opened || id !== open || !ids.length) return;
    const what = ids.length === 1 ? `${fresh.find((a) => a.id === ids[0])!.name} can't be found. Its clips play nothing until you locate the file.` : `${ids.length} media files can't be found. Their clips play nothing until you locate the files.`;
    toast(what, "error", 15000, {
      label: "Locate",
      run: () => {
        store.set({ leftTab: "media", scopes: false });
        manageMedia(true);
      },
    });
  });
});
