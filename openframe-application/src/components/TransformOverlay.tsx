import { moveMotionPoint } from "../lib/motionPoint";
import { useMemo, useRef, useState } from "react";
import { layerBox, otherBoxes, SNAP, snapBox, snapLines, tidy, type Box } from "../lib/align";
import { paramAt } from "../lib/keyframes";
import { findClip, setParam, setUniformScale } from "../lib/project/ops";
import type { Project, VisualClip } from "../lib/project/types";
import { maskIndex } from "../lib/mask";
import { anchorShift, layerAt, resolveMasks } from "../lib/render/plan";
import { store, useEditor } from "../state/store";
import { editOnCanvas } from "../state/textEdit";
import { CropOverlay } from "./CropOverlay";
import { GroupOverlay } from "./GroupOverlay";
import { MaskOverlay } from "./MaskOverlay";
import { TrackBoxOverlay } from "./TrackBoxOverlay";
import { useTrackBox } from "../state/tracking";
import { TextEditor } from "./TextEditor";

type Drag =
  | { kind: "move"; x0: number; y0: number; px: number; py: number; box: Box; lines: { x: number[]; y: number[] } }
  | { kind: "scale"; s0: number; sy0?: number; d0: number }
  | { kind: "stretch"; path: "transform.scale" | "transform.scaleY"; s0: number; other: number; d0: number }
  | { kind: "rotate"; r0: number; a0: number };

/**
 * CapCut-style handles over the selected visual clip in the viewer: drag
 * the box to move, a corner to scale uniformly, a side to stretch one way,
 * the knob to rotate. A moved
 * box snaps its edges and center to the canvas's and to the other visible
 * pictures'; holding Ctrl (Cmd on a Mac) ignores them, Shift keeps the move
 * on one axis. Values are written
 * through setParam, so keyframed properties get a keyframe at the playhead.
 * Double-click a text clip's box to type into it on the canvas instead.
 */
export function TransformOverlay({ width: W, height: H }: { width: number; height: number }) {
  const sel = useEditor((s) => s.selection);
  const project = useEditor((s) => s.project);
  const frame = useEditor((s) => s.playhead);
  const playing = useEditor((s) => s.playing);
  const editing = useEditor((s) => s.textEdit);
  const cropping = useEditor((s) => s.cropEdit);
  const maskTab = useEditor((s) => s.maskHandles);
  const maskId = useEditor((s) => s.maskId);
  const trackBox = useTrackBox();
  const [guides, setGuides] = useState<{ x?: number; y?: number }>({});
  const drag = useRef<Drag | null>(null);
  const frameRef = useRef<HTMLDivElement>(null);

  if (sel.length > 1) return playing || W === 0 ? null : <GroupOverlay ids={sel} width={W} />;
  const loc = sel.length === 1 ? findClip(project, sel[0]) : null;
  const clip = loc?.clip;
  if (!clip || playing || W === 0 || clip.type === "audio") return null;
  if (frame < clip.start || frame >= clip.start + clip.duration || loc!.track.hidden) return null;

  const nth = maskIndex(clip, maskId);
  if (clip.type === "adjustment") {
    const { mask, moreMasks = [] } = resolveMasks(clip, frame - clip.start);
    return maskTab && mask ? <MaskOverlay key={nth} project={project} clip={clip} mask={[mask, ...moreMasks][nth]} nth={nth} k={W / project.width} /> : null;
  }
  const layer = layerAt(project, clip, frame);
  if (!layer) return null;
  if (clip.type === "text" && editing === clip.id) {
    return (
      <div className="tf-layer">
        <TextEditor key={clip.id} clip={clip} layer={layer} project={project} width={W} height={H} />
      </div>
    );
  }
  const k = W / project.width;
  if (cropping?.id === clip.id) return <CropOverlay project={project} clip={clip} layer={layer} session={cropping} k={k} />;
  if (trackBox?.target === clip.id) return <TrackBoxOverlay box={trackBox} k={k} />;
  if (maskTab && layer.mask) return <MaskOverlay key={nth} project={project} clip={clip as VisualClip} layer={layer} mask={[layer.mask, ...(layer.moreMasks ?? [])][nth]} nth={nth} k={k} />;
  const box = layerBox(project, clip, layer);
  const cx = box.cx * k, cy = box.cy * k, bw = box.w * k, bh = box.h * k;
  // Scale and rotation turn about the anchor point (the center unless set).
  const anchor = { ax: paramAt(clip, "transform.anchorX", frame - clip.start), ay: paramAt(clip, "transform.anchorY", frame - clip.start) };
  const sh = anchorShift(project, clip, { ...anchor, scale: layer.scale, scaleY: layer.scaleY, rotation: layer.rotation });
  const px = W / 2 + (layer.x - sh.dx) * W, py = H / 2 + (layer.y - sh.dy) * H;
  const rel = frame - clip.start;
  const c = clip as VisualClip;

  const set = (path: string, v: number) => store.previewGesture((p) => setParam(p, [c.id], path, v, rel));

  const begin = (e: React.PointerEvent, d: Drag) => {
    // Only the primary button moves pictures; the middle one pans the viewer.
    if (e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = d;
    store.beginGesture();
  };
  const local = (e: React.PointerEvent) => {
    const r = frameRef.current!.parentElement!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const m = local(e);
    const free = e.ctrlKey || e.metaKey;
    if (d.kind === "move") {
      let dx = (m.x - d.px) / k, dy = (m.y - d.py) / k;
      // Shift holds the axis the drag mostly isn't on; it never snaps.
      const held = e.shiftKey ? (Math.abs(dx) > Math.abs(dy) ? "y" : "x") : null;
      if (held === "x") dx = 0;
      if (held === "y") dy = 0;
      const hit: { dx: number; dy: number; gx?: number; gy?: number } = free ? { dx: 0, dy: 0 } : snapBox({ ...d.box, cx: d.box.cx + dx, cy: d.box.cy + dy }, d.lines, SNAP / k);
      const gx = held === "x" ? undefined : hit.gx, gy = held === "y" ? undefined : hit.gy;
      if (gx !== undefined) dx += hit.dx;
      if (gy !== undefined) dy += hit.dy;
      setGuides({ x: gx, y: gy });
      const x = tidy(d.x0 + dx / project.width), y = tidy(d.y0 + dy / project.height);
      store.previewGesture((p) => setParam(setParam(p, [c.id], "transform.x", x, rel), [c.id], "transform.y", y, rel));
    } else if (d.kind === "scale") {
      const dist = Math.hypot(m.x - px, m.y - py);
      let s = Math.max(0.01, d.s0 * (dist / d.d0));
      if (!free && Math.abs(s - 1) < 0.02) s = 1;
      // A stretched picture keeps its proportions while a corner scales it.
      const sy = d.sy0 === undefined ? undefined : +((d.sy0 * s) / d.s0).toFixed(4);
      store.previewGesture((p) => {
        p = setParam(p, [c.id], "transform.scale", +s.toFixed(4), rel);
        return sy === undefined ? p : setParam(p, [c.id], "transform.scaleY", sy, rel);
      });
    } else if (d.kind === "stretch") {
      let s = Math.max(0.01, (d.s0 * along(m, d.path)) / d.d0);
      // Caught where the picture has its own proportions.
      if (!free && Math.abs(s - d.other) < 0.02) s = d.other;
      store.previewGesture((p) => setParam(setUniformScale(p, [c.id], false), [c.id], d.path, +s.toFixed(4), rel));
    } else {
      const a = (Math.atan2(m.y - py, m.x - px) * 180) / Math.PI;
      let r = d.r0 + (a - d.a0);
      if (!free) {
        const snapped = Math.round(r / 45) * 45;
        if (Math.abs(r - snapped) < 3) r = snapped;
      }
      set("transform.rotation", +r.toFixed(2));
    }
  };

  const end = () => {
    if (!drag.current) return;
    const label = drag.current.kind === "move" ? "Move" : drag.current.kind === "scale" ? "Scale" : drag.current.kind === "stretch" ? "Stretch" : "Rotate";
    drag.current = null;
    setGuides({});
    store.endGesture(label);
  };

  /** How far a pointer is from the anchor along the picture's own width or height. */
  const along = (m: { x: number; y: number }, path: string) => {
    const a = (layer.rotation * Math.PI) / 180, x = m.x - px, y = m.y - py;
    return path === "transform.scale" ? x * Math.cos(a) + y * Math.sin(a) : y * Math.cos(a) - x * Math.sin(a);
  };
  const side = (pos: "n" | "s" | "w" | "e") => (
    <div
      key={pos}
      className={`tf-side tf-${pos}`}
      onPointerDown={(e) => {
        const path = pos === "w" || pos === "e" ? "transform.scale" : "transform.scaleY";
        const sx = paramAt(c, "transform.scale", rel), sy = c.transform.scaleY === undefined ? sx : paramAt(c, "transform.scaleY", rel);
        const d = along(local(e), path);
        begin(e, { kind: "stretch", path, s0: path === "transform.scale" ? sx : sy, other: path === "transform.scale" ? sy : sx, d0: Math.abs(d) < 1 ? 1 : d });
      }}
    />
  );
  const corner = (pos: string) => (
    <div
      key={pos}
      className={`tf-handle tf-${pos}`}
      onPointerDown={(e) => {
        const m = local(e);
        const sy0 = c.transform.scaleY === undefined ? undefined : paramAt(c, "transform.scaleY", rel);
        begin(e, { kind: "scale", s0: paramAt(c, "transform.scale", rel), sy0, d0: Math.max(1, Math.hypot(m.x - px, m.y - py)) });
      }}
    />
  );

  return (
    <div className="tf-layer" ref={frameRef} onPointerMove={onMove} onPointerUp={end} onPointerCancel={end}>
      {guides.x !== undefined && <div className="tf-guide tf-guide-v" style={{ left: guides.x * k }} />}
      {(anchor.ax !== 0 || anchor.ay !== 0) && <div className="tf-anchor" style={{ left: px, top: py }} aria-hidden />}
      <MotionPath project={project} clip={c} k={k} />
      {guides.y !== undefined && <div className="tf-guide tf-guide-h" style={{ top: guides.y * k }} />}
      <div
        className="tf-box"
        style={{ left: cx, top: cy, width: Math.abs(bw), height: Math.abs(bh), transform: `translate(-50%, -50%) rotate(${layer.rotation}deg)` }}
        onPointerDown={(e) => {
          const m = local(e);
          const lines = snapLines(project, otherBoxes(project, frame, [c.id]), store.get().viewerGuides);
          begin(e, { kind: "move", x0: paramAt(c, "transform.x", rel), y0: paramAt(c, "transform.y", rel), px: m.x, py: m.y, box, lines });
        }}
        onDoubleClick={(e) => {
          if (c.type !== "text") return;
          e.stopPropagation(); // not the stage's full screen
          editOnCanvas(c.id);
        }}
      >
        {(["w", "e"] as const).filter(() => Math.abs(bh) > 40 || drag.current).map(side)}
        {(["n", "s"] as const).filter(() => Math.abs(bw) > 40 || drag.current).map(side)}
        {["nw", "ne", "sw", "se"].map(corner)}
        <div
          className="tf-rotate"
          onPointerDown={(e) => {
            const m = local(e);
            begin(e, { kind: "rotate", r0: paramAt(c, "transform.rotation", rel), a0: (Math.atan2(m.y - py, m.x - px) * 180) / Math.PI });
          }}
        />
      </div>
    </div>
  );
}

/** Premiere's motion path: where an animated picture's center travels
 * over the clip, with a draggable dot at each position-key time. A drag
 * updates both axes and commits one undo step. */
function MotionPath({ project, clip, k }: { project: Project; clip: VisualClip; k: number }) {
  const drag = useRef<{ f: number; px: number; py: number; x: number; y: number } | null>(null);
  const finish = (e: React.PointerEvent, cancel = false) => {
    if (!drag.current) return;
    e.stopPropagation(); drag.current = null;
    if (cancel) store.cancelGesture(); else store.endGesture("Move motion point");
  };
  const path = useMemo(() => {
    const keyed = [...(clip.keyframes?.["transform.x"] ?? []), ...(clip.keyframes?.["transform.y"] ?? [])];
    if (!keyed.length) return null;
    const at = (f: number) => {
      const l = layerAt(project, clip, clip.start + f);
      return l ? { x: (0.5 + l.x) * project.width, y: (0.5 + l.y) * project.height } : null;
    };
    // ponytail: at most 240 samples a path, plenty for a polyline.
    const step = Math.max(1, Math.round(clip.duration / 240));
    const line: { x: number; y: number }[] = [];
    for (let f = 0; f < clip.duration; f += step) {
      const q = at(f);
      if (q) line.push(q);
    }
    const dots = [...new Set(keyed.map((x) => x.f))].flatMap((f) => (f >= 0 && f < clip.duration && at(f) ? [{ ...at(f)!, f }] : [])).filter(Boolean);
    return { line, dots };
  }, [project, clip]);
  if (!path || project.tracks.some(t => t.locked && t.clips.some(c => c.id === clip.id))) return null;
  return (
    <svg className="motion-path" aria-label="Motion path">
      <polyline points={path.line.map((q) => `${(q.x * k).toFixed(1)},${(q.y * k).toFixed(1)}`).join(" ")} />
      {path.dots.map((q, i) => (
        <circle key={i} cx={q.x * k} cy={q.y * k} r={5} aria-label={`Motion point ${i + 1}`} role="button" tabIndex={0}
          onPointerDown={e => {
            if (e.button !== 0) return;
            e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { f: q.f, px: e.clientX, py: e.clientY, x: paramAt(clip, "transform.x", q.f), y: paramAt(clip, "transform.y", q.f) };
            store.beginGesture();
          }}
          onPointerMove={e => {
            const d = drag.current;
            if (!d) return;
            e.stopPropagation();
            store.previewGesture(p => moveMotionPoint(p, clip.id, clip.start + d.f, d.x + (e.clientX - d.px) / (k * project.width), d.y + (e.clientY - d.py) / (k * project.height)));
          }}
          onPointerUp={e => finish(e)} onPointerCancel={e => finish(e, true)}
          onKeyDown={e => {
            const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
            if (!delta) return;
            e.preventDefault(); e.stopPropagation();
            store.edit("Move motion point", p => moveMotionPoint(p, clip.id, clip.start + q.f, paramAt(clip, "transform.x", q.f) + delta[0] / project.width, paramAt(clip, "transform.y", q.f) + delta[1] / project.height));
          }}
        />
      ))}
    </svg>
  );
}
