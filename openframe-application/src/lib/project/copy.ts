import { reaches } from "./compound";
import { uid } from "./defaults";
import type { Asset, Clip, Id, Project, Track } from "./types";

/** Independent edit document, shared source file references. */
export function copyProject(project: Project, name: string, id = uid("p")): Project {
  const clean = name.trim();
  if (!clean || clean.length > 120) throw new Error("Use a project name between 1 and 120 characters.");
  if (id === project.id) throw new Error("A copy needs its own project identity.");
  return { ...structuredClone(project), id, name: clean, createdAt: Date.now(), updatedAt: Date.now() };
}

/** What `from` hides of a file its pasted clips show. */
const hidingFrom = (from: Project, a: Asset, clips: Clip[]) => {
  const hideFaces = clips.some((c) => "assetId" in c && c.assetId === a.id) && from.assets.find((x) => x.id === a.id)?.hideFaces;
  return hideFaces ? { hideFaces } : {};
};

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
  // A file whose faces are hidden there is hidden here too.
  const hidden = p.assets.map((a) => (a.hideFaces ? a : { ...a, ...hidingFrom(from, a, all) }));
  const hides = hidden.some((a, i) => a.hideFaces !== p.assets[i].hideFaces);
  if (!assets.length && !luts.length && !compounds.length && !hides) return p;
  return {
    ...p,
    assets: [...(hides ? hidden : p.assets), ...assets],
    ...(luts.length ? { luts: [...(p.luts ?? []), ...luts] } : {}),
    ...(compounds.length ? { compounds: [...(p.compounds ?? []), ...compounds] } : {}),
  };
}
