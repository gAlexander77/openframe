// The library's Styles tab (ADR-158): a named short-form look put on the
// talking video on the timeline, or a recording made into a finished short,
// in one click. The work is state/autoEdit.ts, the same as an agent's
// apply_edit_style and make_short; this file only asks for it.

import { useState } from "react";
import { Zap } from "../icons";
import { EDIT_STYLE_IDS, EDIT_STYLES, type EditStyleId } from "../lib/editStyles";
import { mainTrack } from "../lib/project/ops";
import { applyEditStyle, makeShort, openShort, type ShortRequest, type StyleAnswer, useWorking } from "../state/autoEdit";
import { store, useEditor } from "../state/store";
import { toast } from "../state/toast";
import { LookSample } from "./LookSample";
import { Toggle } from "./inspector/controls";

/** What was chosen, kept while another tab shows. */
let kept = { style: "boldPunch" as EditStyleId, hook: "", captions: true, punch: true, music: true, sounds: true, seconds: 45, recording: "", second: "" };
let last: StyleAnswer | null = null;

const PARTS = [["captions", "Captions"], ["punch", "Punch-ins"], ["music", "Music"], ["sounds", "Sound effects"]] as const;
const LENGTHS = [15, 30, 45, 60, 90];

export function StylesTab() {
  const project = useEditor((s) => s.project);
  const busy = !!useWorking();
  const [o, setO] = useState(kept);
  const set = (patch: Partial<typeof kept>) => setO((kept = { ...kept, ...patch }));
  const videos = project.assets.filter((a) => a.kind === "video");
  const recording = videos.find((a) => a.id === o.recording) ?? videos.find((a) => a.hasAudio) ?? videos[0];
  const second = videos.find((a) => a.id === o.second);
  const talking = mainTrack(project).clips.length > 0;
  const wants = o.style === "stack" && !second ? "Choose the second video first" : null;

  const request = (): ShortRequest => ({
    style: o.style,
    captions: o.captions,
    punch: o.punch,
    sounds: o.sounds,
    ...(o.hook.trim() ? { hook: o.hook.trim() } : {}),
    ...(o.music ? {} : { music: false as const }),
    ...(o.style === "stack" && second ? { second_asset_id: second.id } : {}),
  });
  const run = (work: () => Promise<StyleAnswer>) => {
    last = null;
    work().then((done) => { last = done; }, (e: unknown) => {
      if ((e as Error)?.name !== "AbortError") toast(e instanceof Error ? e.message : String(e), "error");
    });
  };
  const short = async () => {
    const a: ShortRequest = { ...request(), asset_id: recording!.id, max_length: o.seconds };
    await openShort(a);
    return makeShort(a);
  };

  return (
    <div className="lib-content styles-tab">
      <div className="cap-looks" role="group" aria-label="Edit style">
        {EDIT_STYLE_IDS.map((id) => (
          <button key={id} className="cap-look" aria-pressed={o.style === id} data-tip={EDIT_STYLES[id].blurb} onClick={() => set({ style: id })}>
            <LookSample look={EDIT_STYLES[id].captions.look} />
            <span className="cap-look-name">{EDIT_STYLES[id].label}</span>
          </button>
        ))}
      </div>
      <p className="styles-blurb">{EDIT_STYLES[o.style].blurb.replace(/ Needs second_asset_id\.$/, "")}</p>

      <label className="styles-field">Opening title<input className="field" value={o.hook} maxLength={80} placeholder="Optional" onChange={(e) => set({ hook: e.target.value })} /></label>
      {o.style === "stack" && (
        <label className="styles-field">Second video<select className="field" value={second?.id ?? ""} onChange={(e) => set({ second: e.target.value })}>
          <option value="">Choose a video</option>
          {videos.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select></label>
      )}
      <div className="styles-parts">
        {PARTS.map(([key, label]) => <label key={key}><span>{label}</span><Toggle label={label} on={o[key]} onChange={(v) => set({ [key]: v })} /></label>)}
      </div>

      <button className="btn primary" disabled={busy || !talking || !!wants} data-tip={wants ?? (talking ? undefined : "Put a talking video on the timeline first")} onClick={() => run(() => applyEditStyle(request()))}>
        <Zap size={15} /> Apply to timeline
      </button>

      <div className="styles-short">
        <strong>Make a short from a recording</strong>
        <p>Opens a new vertical project: framed on the speaker, pauses cut, then this style.</p>
        <label className="styles-field">Recording<select className="field" value={recording?.id ?? ""} disabled={!videos.length} onChange={(e) => set({ recording: e.target.value })}>
          {!videos.length && <option value="">Import a video first</option>}
          {videos.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select></label>
        <label className="styles-field">Longest<select className="field" value={o.seconds} onChange={(e) => set({ seconds: +e.target.value })}>
          {LENGTHS.map((n) => <option key={n} value={n}>{n} seconds</option>)}
        </select></label>
        <button className="btn" disabled={busy || !recording || !!wants} data-tip={wants ?? undefined} onClick={() => run(short)}>Make a short</button>
      </div>

      {last && !busy && (
        <div className="styles-done" role="status">
          {last.notes.map((n) => <p key={n}>{n}</p>)}
          {last.findings.length > 0 && <button className="btn" onClick={() => store.set({ leftTab: "check" })}>{last.findings.length === 1 ? "1 thing to check" : `${last.findings.length} things to check`}</button>}
        </div>
      )}
    </div>
  );
}
