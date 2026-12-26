import { shareHiding, withHiding } from "../hideFaces";
import { reaches } from "./compound";
import { uid } from "./defaults";
import type { Clip, Id, Project, Track } from "./types";

/** Independent edit document, shared source file references. */
export function copyProject(project: Project, name: string, id = uid("p")): Project {
  const clean = name.trim();
  if (!clean || clean.length > 120) throw new Error("Use a project name between 1 and 120 characters.");
  if (id === project.id) throw new Error("A copy needs its own project identity.");
  return { ...structuredClone(project), id, name: clean, createdAt: Date.now(), updatedAt: Date.now() };
}

/** `p` with the media, LUTs and nested timelines `clips` use from `from`,
 * for a paste into another project. Files are shared, as above; what `p`
 * has already stays as it is there. */
export function bringSources(p: Project, from: Project, clips: Clip[]): Project {
  const missing = <T extends { id: Id }>(there: T[] | undefined, here: T[] | undefined, used: (x: T) => boolean) =>
    (there ?? []).filter((x) => used(x) && !here?.some((h) => h.id === x.id));
  const compounds = missing(from.compounds, p.compounds, (k) => reaches(from, [{ clips } as Track], k.id));
  const all = [...clips, ...compounds.flatMap((k) => k.tracks.flatMap((t) => t.clips))];
  const assets = missing(from.assets, p.assets, (a) => all.some((c) => "assetId" in c && c.assetId === a.id));
  const luts = missing(from.luts, p.luts, (l) => all.some((c) => "adjust" in c && c.adjust.lut?.id === l.id));
  // A file whose faces are hidden there is hidden here too, whichever import of
  // it the clips are of. A paste where they were copied changes nothing.
  const theirs = from.id === p.id ? [] : shareHiding(from).assets.filter((a) => a.hideFaces && all.some((c) => "assetId" in c && c.assetId === a.id));
  p = withHiding(p, theirs);
  if (!assets.length && !luts.length && !compounds.length) return p;
  return shareHiding({
    ...p,
    assets: [...p.assets, ...assets],
    ...(luts.length ? { luts: [...(p.luts ?? []), ...luts] } : {}),
    ...(compounds.length ? { compounds: [...(p.compounds ?? []), ...compounds] } : {}),
  });
}
