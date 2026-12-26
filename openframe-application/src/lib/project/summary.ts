// What Home lists for a project, from the project alone (no thumbnail: that
// needs the rendered picture, so the editor adds it when it saves).
import { framesToSeconds } from "../time";
import { projectDuration } from "./ops";
import type { Project } from "./types";

export function projectSummary(p: Project) {
  // Which covers its picture was made with (ADR-183): with others it may show faces.
  const covers = p.assets.flatMap(({ id, hideFaces: h }) => (h ? [[id, h.faces.length, ...h.faces.filter((f) => f.off).map((f) => f.id)].join(" ")] : [])).join();
  return {
    id: p.id,
    name: p.name,
    updatedAt: p.updatedAt,
    width: p.width,
    height: p.height,
    duration: framesToSeconds(projectDuration(p), p.fps),
    clips: p.tracks.reduce((n, t) => n + t.clips.length, 0),
    ...(covers ? { covers } : {}),
  };
}
