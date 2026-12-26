// The library's "AI tools" tab: one card per local tool, acting on the
// selected clip. Each card has its settings in a small popover, shows its
// progress while running (cancelable) and its last result after. All the
// work is in src/state/ai.ts; this file only shows it.

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { thumbs } from "../engine/thumbs";
import { Activity, AudioLines, AudioWaveform, Captions, Check, Clapperboard, Drum, Eraser, Film, Gauge, Merge, Funnel, Focus, Volume1, Loader2, MousePointerClick, Ratio, ScanFace, SlidersHorizontal, Speech, Video, X, ZoomIn } from "../icons";
import { formatDuration, framesToSeconds } from "../lib/time";
import { angleAt, anglesAt, programOf } from "../lib/multicam";
import { punchInCuts } from "../lib/punchIn";
import { hasBeats } from "../lib/montage";
import { aiStore, anglesNow, cutToBeat, hitTheBeats, montageSources, punchIn, punchScope, switchAngle, duckUnderSpeech, markBeats, NEEDS, normalizeLoudness, reduceNoise, reframeClip, reframeScope, removeBackground, removeFillers, removeSilences, splitScenes, stabilizeClip, deflickerClip, hideFaces, coversHere, toggleCover, syncAudio, targetFor, useAi, type AiSettings, type ToolId } from "../state/ai";
import { LEVELS, type StabilizeLevel } from "../lib/analysis/stabilize";
import { store, useEditor } from "../state/store";
import { heardAsEnglish } from "../state/transcript";
import "./ai-tools.css";
import { HighlightsCard } from "./HighlightsCard";

type Icon = typeof Film;

/** Each tool with what its card is set to: a call that says nothing gets the
 * defaults, since an agent cannot see the cards. */
const card = () => aiStore.get().settings;
const RUN: Record<ToolId, () => Promise<unknown>> = {
  silences: () => removeSilences(undefined, card().silences),
  fillers: () => {
    const on = targetFor("fillers"); // The card's models know only English.
    return removeFillers(undefined, typeof on !== "string" && heardAsEnglish(on.asset) ? card().fillers : {});
  },
  scenes: () => splitScenes(undefined, card().scenes),
  beats: () => markBeats(undefined, card().beats),
  loudness: () => normalizeLoudness(undefined, card().loudness),
  ducking: () => duckUnderSpeech(undefined, card().ducking),
  denoise: () => reduceNoise(undefined, card().denoise),
  stabilize: () => stabilizeClip(undefined, card().stabilize),
  deflicker: () => deflickerClip(),
  cutout: () => removeBackground(),
  faces: () => hideFaces(undefined, card().faces),
  sync: () => syncAudio(undefined, { muteCamera: card().sync.camera === "mute" }),
  reframe: () => reframeClip(undefined, { clipIds: reframeScope().ids, ...card().reframe }),
};

export function AiToolsTab() {
  // Re-render on selection and edits: which clip a tool can use depends on both.
  useEditor((s) => s.selection);
  useEditor((s) => s.project);
  const scenesOut = useAi((s) => s.settings.scenes.output);
  return (
    <div className="lib-content ai-tab">
      <TargetBanner />
      <div className="ai-cards">
        <ToolCard tool="silences" icon={AudioWaveform} title="Remove silences" blurb="Cut the pauses out of speech and close the gaps." action="Remove" settings={<SilenceSettings />} />
        <PunchCard />
        <ToolCard tool="fillers" icon={Speech} title="Remove filler words" blurb="Cut the ums out of speech and close the gaps." action="Remove" settings={<FillerSettings />} />
        <ToolCard tool="scenes" icon={Clapperboard} title="Split scenes" blurb="Find every shot change in a video." action={scenesOut === "markers" ? "Mark" : "Split"} settings={<SceneSettings />} />
        <ToolCard tool="beats" icon={Drum} title="Beat markers" blurb="Drop a marker on the beat of a music track." action="Mark" settings={<BeatSettings />} more={<BeatActions />} />
        <ToolCard tool="loudness" icon={Gauge} title="Normalize loudness" blurb="Even out the volume of the selected clips." action="Normalize" settings={<LoudnessSettings />} />
        <ToolCard tool="ducking" icon={Volume1} title="Auto ducking" blurb="Lower the selected music while people talk." action="Duck" settings={<DuckSettings />} />
        <ToolCard tool="stabilize" icon={Focus} title="Stabilize" blurb="Smooth out a shaky handheld shot." action="Stabilize" settings={<StabilizeSettings />} />
        <ToolCard tool="deflicker" icon={Activity} title="Deflicker" blurb="Even out light that pumps, from lamps or in a time lapse." action="Even out" />
        <ToolCard tool="denoise" icon={Funnel} title="Reduce noise" blurb="Take traffic, crowds, wind, music and hiss out from behind a voice, or the voice out of them." action="Reduce" settings={<DenoiseSettings />} />
        <ToolCard tool="sync" icon={Merge} title="Sync audio" blurb="Line up a separately recorded sound with the camera's, by waveform." action="Sync" settings={<SyncSettings />} />
        <AngleCard />
        <ToolCard tool="cutout" icon={Eraser} title="Remove background" blurb="Keep the person or main subject, drop the background." action="Remove" />
        <ToolCard tool="faces" icon={ScanFace} title="Hide faces" blurb="Cover every face it finds in a video or picture file, in all its clips." action="Hide" settings={<FacesSettings />} more={<FaceCovers />} />
        <LinkCard icon={Captions} title="Auto captions" blurb="Turn speech into captions, on your computer." action="Open Captions" onClick={() => store.set({ leftTab: "captions" })} />
        <ToolCard tool="reframe" icon={Ratio} title="Auto reframe" blurb="Frame each shot on its subject in 9:16, 1:1 or 4:5, and follow it." action="Reframe" settings={<ReframeSettings />} />
        <HighlightsCard />
      </div>
      <p className="ai-foot">Everything runs on this computer. Nothing is uploaded.</p>
    </div>
  );
}

/** Punch-in cuts: instant, so no progress; it acts on the selected pieces
 * or the whole main track. */
function PunchCard() {
  const p = store.get().project, ids = punchScope();
  const { cuts } = punchInCuts(p, { ids });
  const on = p.tracks.some((t) => t.clips.some((c) => c.type === "video" && c.punch && (!ids || ids.includes(c.id))));
  return (
    <ActionCard icon={ZoomIn} title="Punch-in cuts" blurb="Show every other piece a little larger, so jump cuts look meant." status={cuts ? `${cuts} jump ${cuts === 1 ? "cut" : "cuts"}` : "Remove silences first: it makes the cuts"}>
      {on && <button className="btn ghost" onClick={() => punchIn(ids, true)}>Remove</button>}
      <button className="btn primary ai-run" disabled={!cuts} onClick={() => punchIn(ids)}>Punch in</button>
    </ActionCard>
  );
}

/** Angle switch: the cameras stacked at the playhead, one press each. */
function AngleCard() {
  // Re-render as the playhead crosses an angle, not on every frame.
  useEditor((s) => {
    const angles = anglesAt(s.project, s.selection, s.playhead);
    return angles.map((c) => c.id).join() + angleAt(programOf(angles), s.playhead);
  });
  const s = store.get(), angles = anglesNow();
  const now = angleAt(programOf(angles), s.playhead);
  const ready = angles.length > 1;
  return (
    <ActionCard icon={Video} title="Angle switch" blurb="Cut between synced cameras: pick the one to show from the playhead on." status={ready ? "" : "Put two synced cameras on separate tracks"}>
      {ready && angles.map((c) => {
        const name = s.project.assets.find((a) => a.id === c.assetId)?.name ?? "Missing media";
        return <button key={c.id} className={`btn ai-angle${now === c.id ? " on" : ""}`} aria-pressed={now === c.id} data-tip={name} onClick={() => switchAngle(c.id)}>{name}</button>;
      })}
    </ActionCard>
  );
}

/** Which clip the tools will use, or how to pick one. */
function TargetBanner() {
  useSyncExternalStore(thumbs.subscribe, thumbs.version); // the poster arrives after import
  const s = store.get();
  const p = s.project;
  const clip = p.tracks.flatMap((t) => t.clips).find((c) => s.selection.includes(c.id) && (c.type === "video" || c.type === "audio" || c.type === "image"));
  if (!clip || !("assetId" in clip)) {
    return (
      <div className="ai-target empty-target">
        <MousePointerClick size={16} strokeWidth={1.6} />
        <span>Select a video, picture or audio clip on the timeline. The tools work on the selected clip.</span>
      </div>
    );
  }
  const asset = p.assets.find((a) => a.id === clip.assetId);
  const poster = asset && thumbs.poster(asset);
  const Icon = clip.type === "audio" ? AudioLines : Film;
  return (
    <div className="ai-target">
      <div className={`ai-target-thumb${clip.type === "audio" ? " audio" : ""}`}>{poster ? <img src={poster} alt="" draggable={false} /> : <Icon size={15} strokeWidth={1.6} />}</div>
      <div className="ai-target-text">
        <span className="ai-target-label">Selected clip</span>
        <strong data-cut>{asset?.name ?? "Missing media"}</strong>
      </div>
      <span className="chip-inline num">{formatDuration(framesToSeconds(clip.duration, p.fps))}</span>
    </div>
  );
}

function ToolCard(props: { tool: ToolId; icon: Icon; title: string; blurb: string; action: string; settings?: ReactNode; more?: ReactNode }) {
  const { tool } = props;
  const job = useAi((s) => s.jobs[tool]);
  const result = useAi((s) => s.results[tool]);
  const [open, setOpen] = useState(false);
  // Auto reframe takes every clip selected, or the main track; the others one.
  const scope = tool === "reframe" ? reframeScope() : null;
  const target = scope?.ids.length ? null : targetFor(tool);
  // With nothing selected the banner already says to select a clip; the
  // card only says what kind.
  const nothing = !store.get().selection.length;
  const reason = typeof target !== "string" ? null : nothing ? `For ${NEEDS[tool]}` : target;
  const pct = job ? Math.round(job.progress * 100) : 0;
  return (
    <section className={`ai-card ai-${tool}${job ? " running" : ""}${open ? " has-pop" : ""}`} aria-label={props.title}>
      <div className="ai-card-head">
        <div className="ai-icon">
          <props.icon size={20} strokeWidth={1.7} />
        </div>
        <div className="ai-card-text">
          <h3>{props.title}</h3>
          <p>{job?.stage ?? props.blurb}</p>
        </div>
        {props.settings && (
          <button className={`icon-btn ai-gear${open ? " on" : ""}`} aria-label={`${props.title} settings`} aria-expanded={open} onClick={() => setOpen(!open)}>
            <SlidersHorizontal />
          </button>
        )}
      </div>
      {open && (
        <Popover title={`${props.title} settings`} onClose={() => setOpen(false)} onReset={() => aiStore.resetSettings(tool as keyof AiSettings)}>
          {props.settings}
        </Popover>
      )}
      <div className="ai-card-foot">
        {job ? (
          <>
            <div className="ai-progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <span style={{ transform: `scaleX(${job.progress})` }} />
            </div>
            <span className="ai-pct num">
              <Loader2 size={13} className="spin" /> {pct}%
            </span>
            <button className="icon-btn ai-cancel" aria-label="Cancel" onClick={() => aiStore.cancel(tool)}>
              <X />
            </button>
          </>
        ) : (
          <>
            {/* A reason why not can be long: two lines, then its tooltip. */}
            <span className={`ai-status${result && !reason ? " done" : ""}`}>
              {!reason && result && <Check size={13} strokeWidth={2.2} />}
              <span className="ai-status-text" data-cut>{reason ?? (result || (scope ? `${scope.ids.length} ${scope.selected ? "selected " : ""}${scope.ids.length === 1 ? "clip" : "clips"}${scope.selected ? "" : " on the main track"}` : "Ready"))}</span>
            </span>
            <button className="btn primary ai-run" disabled={!!reason} onClick={() => void RUN[tool]().catch(() => {})}>
              {props.action}
            </button>
          </>
        )}
      </div>
      {props.more}
    </section>
  );
}

/** A tool that acts at once: what it would act on, and its buttons. */
function ActionCard(props: { icon: Icon; title: string; blurb: string; status: string; children: ReactNode }) {
  return (
    <section className="ai-card" aria-label={props.title}>
      <div className="ai-card-head">
        <div className="ai-icon">
          <props.icon size={20} strokeWidth={1.7} />
        </div>
        <div className="ai-card-text">
          <h3>{props.title}</h3>
          <p>{props.blurb}</p>
        </div>
      </div>
      <div className="ai-card-foot">
        {props.status && <span className="ai-status"><span className="ai-status-text" data-cut>{props.status}</span></span>}
        {props.children}
      </div>
    </section>
  );
}

/** A tool that lives elsewhere (Captions) or is not built yet. */
function LinkCard(props: { icon: Icon; title: string; blurb: string; action?: string; onClick?: () => void; soon?: boolean }) {
  return (
    <section className={`ai-card ai-link${props.soon ? " soon" : ""}`} aria-label={props.title}>
      <div className="ai-card-head">
        <div className="ai-icon">
          <props.icon size={20} strokeWidth={1.7} />
        </div>
        <div className="ai-card-text">
          <h3>
            {props.title}
            {props.soon && <span className="ai-soon">Coming soon</span>}
          </h3>
          <p>{props.blurb}</p>
        </div>
      </div>
      {/* In the foot, where every tool card has its button: in the head it
          squeezed the blurb to three lines in a narrow panel. */}
      {props.action && (
        <div className="ai-card-foot">
          <button className="btn ai-open" onClick={props.onClick}>
            {props.action}
          </button>
        </div>
      )}
    </section>
  );
}

// ---- settings ------------------------------------------------------------------

function Popover(props: { title: string; children: ReactNode; onClose: () => void; onReset: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const { onClose } = props;
  // The panel is short; bring the whole popover into view when it opens.
  useEffect(() => {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    ref.current?.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
  }, []);
  useEffect(() => {
    // Outside clicks close it, except on this card's own gear (which toggles).
    const down = (e: PointerEvent) => {
      const el = ref.current;
      const gear = el?.parentElement?.querySelector(".ai-gear");
      if (el && !el.contains(e.target as Node) && !gear?.contains(e.target as Node)) onClose();
    };
    // Escape closes the popover and nothing else: caught in the capture
    // phase so the app's own Escape (deselect) never sees it.
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("pointerdown", down);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("keydown", key, true);
    };
  }, [onClose]);
  return (
    <div className="ai-pop" ref={ref} role="dialog" aria-label={props.title}>
      {props.children}
      <div className="ai-pop-foot">
        <button className="btn ghost" onClick={props.onReset}>
          Reset
        </button>
        <button className="btn" onClick={props.onClose}>
          Done
        </button>
      </div>
    </div>
  );
}

function Slider(props: { label: string; value: number; min: number; max: number; step: number; show: (v: number) => string; hint?: string; onChange: (v: number) => void }) {
  return (
    <label className="ai-field">
      <span className="ai-field-row">
        <span>{props.label}</span>
        <span className="ai-value num">{props.show(props.value)}</span>
      </span>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        style={{ "--fill": `${((props.value - props.min) / (props.max - props.min)) * 100}%` } as React.CSSProperties}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
      {props.hint && <span className="ai-hint">{props.hint}</span>}
    </label>
  );
}

function Segmented<T extends string | number>(props: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="ai-field">
      <span className="ai-field-row">
        <span>{props.label}</span>
      </span>
      <div className="ai-seg" role="radiogroup" aria-label={props.label}>
        {props.options.map(([v, text]) => (
          <button key={String(v)} role="radio" aria-checked={props.value === v} className={props.value === v ? "on" : ""} onClick={() => props.onChange(v)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

const seconds = (v: number) => `${v.toFixed(2)} s`;
const percent = (v: number) => `${Math.round(v * 100)}`;

function useSettings<T extends keyof AiSettings>(tool: T): [AiSettings[T], (patch: Partial<AiSettings[T]>) => void] {
  const s = useAi((st) => st.settings[tool]);
  return [s, (patch) => aiStore.setSettings(tool, patch)];
}

function SilenceSettings() {
  const [s, set] = useSettings("silences");
  return (
    <>
      <Slider label="Sensitivity" value={s.sensitivity} min={0} max={1} step={0.05} show={percent} hint="Higher also cuts quiet breaths and room noise." onChange={(v) => set({ sensitivity: v })} />
      <Slider label="Shortest pause" value={s.minSilence} min={0.2} max={2} step={0.05} show={seconds} hint="Shorter pauses are the rhythm of speech; they stay." onChange={(v) => set({ minSilence: v })} />
      <Slider label="Padding" value={s.padding} min={0} max={0.5} step={0.02} show={seconds} hint="Kept on each side of speech so words are not clipped." onChange={(v) => set({ padding: v })} />
    </>
  );
}

function FillerSettings() {
  const [s, set] = useSettings("fillers");
  return (
    <>
      {/* Tiny is left out: it drops every filler word. */}
      <Segmented
        label="Speech model"
        value={s.model}
        options={[
          ["onnx-community/whisper-base.en_timestamped", "Balanced · 77 MB"],
          ["onnx-community/whisper-small.en_timestamped", "Accurate · 249 MB"],
        ]}
        onChange={(v) => set({ model: v })}
      />
      <span className="ai-hint">Whisper hears &ldquo;um&rdquo; but not &ldquo;uh&rdquo;. English; downloaded once, then runs on this computer.</span>
    </>
  );
}

function SceneSettings() {
  const [s, set] = useSettings("scenes");
  return (
    <>
      <Slider label="Sensitivity" value={s.sensitivity} min={0} max={1} step={0.05} show={percent} hint="Higher finds subtler cuts, and more false ones." onChange={(v) => set({ sensitivity: v })} />
      <Slider label="Shortest scene" value={s.minScene} min={0.2} max={3} step={0.1} show={seconds} onChange={(v) => set({ minScene: v })} />
      <Segmented label="Detector" value={s.detector} options={[["adaptive", "Adaptive"], ["content", "Fixed"]]} onChange={(v) => set({ detector: v })} />
      <Segmented label="At each cut" value={s.output} options={[["split", "Split clip"], ["markers", "Add marker"]]} onChange={(v) => set({ output: v })} />
    </>
  );
}

function BeatSettings() {
  const [s, set] = useSettings("beats");
  return (
    <>
      <Segmented label="Marker on" value={s.every} options={[[1, "Every beat"], [2, "Every 2"], [4, "Every 4"]]} onChange={(v) => set({ every: v })} />
      <Segmented label="Cut clips every" value={s.cut} options={[[1, "Beat"], [2, "2 beats"], [4, "4 beats"]]} onChange={(v) => set({ cut: v })} />
      <Segmented label="On the beat" value={s.land} options={[["cut", "Cuts"], ["action", "Cuts and action"]]} onChange={(v) => set({ land: v })} />
      <Segmented label="Beat hit" value={s.hit} options={[["zoom", "Zoom"], ["flash", "Flash"], ["shake", "Shake"]]} onChange={(v) => set({ hit: v })} />
    </>
  );
}

/** What the marked beats are for: a montage, and hits. */
function BeatActions() {
  useEditor((s) => s.mediaBrowser.selected);
  const beats = hasBeats(store.get().project), from = montageSources();
  const n = from.clips?.length ?? from.assets?.length ?? 0;
  const why = !beats ? "Mark the beats of your music first" : n ? null : "Select clips on the timeline, or tick videos and pictures in Media";
  return (
    <div className="ai-more">
      <button className="btn" disabled={!!why} data-tip={why ?? `${n} ${n === 1 ? "shot" : "shots"}, one after another on the beat`} onClick={() => void cutToBeat(from)}>Cut clips to beat</button>
      <button className="btn" disabled={!beats} data-tip={beats ? "An effect on every marked beat" : why!} onClick={hitTheBeats}>Add beat hits</button>
      {why && beats && <p className="ai-hint">{why}.</p>}
    </div>
  );
}

function LoudnessSettings() {
  const [s, set] = useSettings("loudness");
  return (
    <Segmented
      label={`Target · ${String(s.target).replace("-", "−")} LUFS`}
      value={s.target}
      options={[
        [-14, "Social"],
        [-16, "Podcast"],
        // EBU R128 and ATSC A/85: their true-peak ceilings come with them.
        [-23, "TV (EU)"],
        [-24, "TV (US)"],
      ]}
      onChange={(v) => set({ target: v })}
    />
  );
}

function StabilizeSettings() {
  const [s, set] = useSettings("stabilize");
  return (
    <Segmented
      label="Level"
      value={s.level}
      options={(Object.keys(LEVELS) as StabilizeLevel[]).map((k) => [k, LEVELS[k].label.replace(" cropping", " crop")])}
      onChange={(v) => set({ level: v })}
    />
  );
}

function DenoiseSettings() {
  const [s, set] = useSettings("denoise");
  return (
    <>
      <Segmented
        label="Take out"
        value={s.remove}
        options={[
          ["background", "Background"],
          ["voice", "Voice"],
          ["steady", "Hiss, hum"],
        ]}
        onChange={(v) => set({ remove: v })}
      />
      <Segmented
        label="Strength"
        value={s.strength}
        options={[
          [0.5, "Light"],
          [0.75, "Medium"],
          [1, "Strong"],
        ]}
        onChange={(v) => set({ strength: v })}
      />
    </>
  );
}

function FacesSettings() {
  const [s, set] = useSettings("faces");
  return (
    <Segmented
      label="Under"
      value={s.style}
      options={[
        ["blur", "Blur"],
        ["pixelate", "Blocks"],
      ]}
      onChange={(v) => set({ style: v })}
    />
  );
}

/** The covers at the playhead, each to be taken off where it is over no face,
 * and those taken off, to be put back. */
function FaceCovers() {
  const here = () => coversHere().map((c) => ({ ...c, where: c.x < 0.4 ? "left" : c.x > 0.6 ? "right" : "middle" }));
  useEditor(() => JSON.stringify(here().map((c) => [c.clip, c.face, c.off, c.where])));
  const covers = here();
  return covers.length ? (
    <div className="ai-more">
      {covers.map((c) => {
        const same = covers.filter((o) => o.where === c.where), name = `${c.where}${same.length > 1 ? ` ${same.indexOf(c) + 1}` : ""}`;
        return <button key={`${c.clip} ${c.face}`} className="btn ai-angle" data-tip={c.off ? "Cover this face again" : "For a cover over what is no face"} onClick={() => toggleCover(c.asset, c.face)}>{c.off ? `Cover the ${name}` : `Uncover the ${name}`}</button>;
      })}
      <p className="ai-hint">Covers at the playhead. For a face it missed: an adjustment layer with a Blur, a round mask over the face, and Track mask.</p>
    </div>
  ) : null;
}

function DuckSettings() {
  const [s, set] = useSettings("ducking");
  return (
    <Segmented
      label={`Lower by · ${s.depth} dB`}
      value={s.depth}
      options={[
        [6, "Light"],
        [12, "Medium"],
        [18, "Strong"],
      ]}
      onChange={(v) => set({ depth: v })}
    />
  );
}

function ReframeSettings() {
  const [s, set] = useSettings("reframe");
  return (
    <>
      <Segmented label="Shape" value={s.ratio} options={[["9:16", "9:16"], ["1:1", "1:1"], ["4:5", "4:5"], ["keep", "Keep"]]} onChange={(v) => set({ ratio: v })} />
      <Segmented label="Zoom" value={s.zoom} options={[[1, "None"], [1.25, "Closer"], [1.5, "Close"]]} onChange={(v) => set({ zoom: v })} />
      <span className="ai-hint">Reframes the selected clips, or the whole main track when none is selected. To pick the subject yourself, use Animation &gt; Tracking &gt; Keep subject centered.</span>
    </>
  );
}

function SyncSettings() {
  const [s, set] = useSettings("sync");
  return (
    <>
      <Segmented label="Camera sound" value={s.camera} options={[["keep", "Keep"], ["mute", "Mute"]]} onChange={(v) => set({ camera: v })} />
      <span className="ai-hint">Select the audio clip and its video. The audio moves; the video stays.</span>
    </>
  );
}
