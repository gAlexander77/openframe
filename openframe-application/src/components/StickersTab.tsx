import { EmptyState } from "./EmptyState";
// The Stickers tab: CapCut's sticker library, made locally — emoji from the
// system font and drawn graphics — grouped by category with search. Click +
// (or double-click) to add at the playhead, or drag onto the timeline.
// The audio visualizers (ADR-171) are here too, where CapCut keeps its own.

import { useEffect, useMemo, useRef, useState } from "react";
import { stickerThumb } from "../engine/stickers";
import { Plus, Search } from "../icons";
import { SOUND_LOOKS, type SoundLook } from "../lib/shapes";
import { LOOKS, visualizerClip } from "../lib/soundGraphic";
import { searchStickers, STICKER_CATEGORIES, STICKER_MOTIONS, type StickerCategory, type StickerDef } from "../lib/stickers";
import { addVisualizer } from "../state/apply";
import { beginDrag } from "../state/drag";
import { addSticker, setStickerMotion, stickerMotion } from "../state/stickers";
import { CatalogCard } from "./CatalogCard";
import { EnginePreview } from "./EnginePreview";
import { useInView } from "./useInView";

const VISUALIZERS = "Audio visualizers";
/** What people search for: CapCut's users find them as "audio wave". */
const VISUALIZER_TAGS = "audio visualizer visualiser spectrum equalizer sound waves waveform soundwave music podcast voice bars line ring circle dots";

export function StickersTab() {
  const [cat, setCat] = useState<StickerCategory | typeof VISUALIZERS | null>(null);
  const [q, setQ] = useState("");
  const [motion, setMotion] = useState(stickerMotion);
  // A search looks through every category.
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const visualizers = words.length ? words.every((w) => VISUALIZER_TAGS.includes(w)) : !cat || cat === VISUALIZERS;
  const list = cat !== VISUALIZERS ? searchStickers(q, cat) : words.length ? searchStickers(q) : [];
  const groups = STICKER_CATEGORIES.map((c) => [c, list.filter((s) => s.category === c)] as const).filter(([, items]) => items.length);

  return (
    <div className="lib-split">
      <div className="lib-subnav">
        <button className={!cat ? "on" : ""} onClick={() => setCat(null)}>
          All
        </button>
        <button className={cat === VISUALIZERS ? "on" : ""} onClick={() => setCat(VISUALIZERS)}>
          {VISUALIZERS}
        </button>
        {STICKER_CATEGORIES.map((c) => (
          <button key={c} className={cat === c ? "on" : ""} onClick={() => setCat(c)}>
            {c}
          </button>
        ))}
      </div>
      <div className="lib-content">
        <div className="lib-toolbar">
          <label className="lib-search">
            <Search size={14} />
            <input className="field" placeholder="Search stickers" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <select
            className="field sticker-motion"
            aria-label="Motion for new stickers"
            data-tip="How new stickers move"
            value={motion}
            onChange={(e) => {
              setMotion(e.target.value);
              setStickerMotion(e.target.value);
            }}
          >
            {Object.entries(STICKER_MOTIONS).map(([k, m]) => (
              <option key={k} value={k}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
        {visualizers && (
          <section className="lib-section">
            <h4 className="lib-group">{VISUALIZERS}</h4>
            <p className="lib-hint">They move with the music and voices under them. Select a picture first to put a ring around it.</p>
            <div className="card-grid wide">
              {SOUND_LOOKS.map((look) => (
                <VisualizerCard key={look} look={look} />
              ))}
            </div>
          </section>
        )}
        {groups.length === 0 && !visualizers ? (
          <EmptyState icon={<Search size={24} />} title="No stickers match" hint="Try another search or category." />
        ) : (
          groups.map(([c, items]) => (
            <section key={c} className="lib-section">
              <h4 className="lib-group">{c}</h4>
              <div className="card-grid small">
                {items.map((s) => (
                  <StickerCard key={s.id} s={s} />
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </div>
  );
}

/** Its picture is the clip it adds, moving to a made-up beat while pointed
 * at. */
function VisualizerCard({ look }: { look: SoundLook }) {
  const { label } = LOOKS[look];
  const clips = useMemo(() => [visualizerClip(look, { width: 960, height: 540 }, 0, 60)], [look]);
  return (
    <CatalogCard
      label={label}
      name={`audio visualizer, ${label.toLowerCase()}`}
      payload={{ kind: "visualizer", look, label: `${label} visualizer` }}
      onAdd={() => addVisualizer(look)}
      preview={<EnginePreview spec={{ kind: "text", id: `visualizer:${look}`, clips, scene: false, still: 20 }} shape="wide" />}
    />
  );
}

function StickerCard({ s }: { s: StickerDef }) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!visible || url) return;
    let live = true;
    void stickerThumb(s).then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [visible, url, s]);
  const add = () => void addSticker(s.id);
  return (
    <div
      ref={ref}
      className="card sticker-card"
      data-tip={s.label}
      onPointerDown={(e) => beginDrag(e, { kind: "sticker", id: s.id, label: s.label })}
      onDoubleClick={add}
    >
      <div className="card-thumb sticker-thumb">
        {url ? <img src={url} alt="" draggable={false} /> : <span className="thumb-wait" />}
        <button className="card-add" aria-label={`Add ${s.label} sticker`} onPointerDown={(e) => e.stopPropagation()} onClick={add}>
          <Plus size={14} strokeWidth={2.4} />
        </button>
      </div>
      <span className="card-label">{s.label}</span>
    </div>
  );
}
