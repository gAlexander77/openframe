import { useRef, useState } from "react";
import { ASR_MODELS, type TranscribeProgress } from "../engine/transcribe";
import { Captions, Download, Search, Type, Upload, WandSparkles } from "../icons";
import { replaceText } from "../lib/captions";
import { CAPTION_LOOKS } from "../lib/captionLooks";
import { runCommand } from "../lib/commands";
import { TRANSLATOR } from "../lib/speechLanguage";
import { cancelCaptions, captionClips, exportCaptions, generateCaptions, importCaptions, setCaptionLook, setCaptionsUi, useCaptionsUi } from "../state/captions";
import { sayRefused } from "../state/lockNotice";
import { store, useEditor } from "../state/store";
import { toast } from "../state/toast";
import { setSpeechLanguage, transcribing, useSpeechLanguage, useTranscriptVersion } from "../state/transcript";
import { Toggle } from "./inspector/controls";
import { LookSample } from "./LookSample";
import { TranscriptCard } from "./TranscriptCard";

const LANGUAGES: [string, string][] = [
  ["", "Detect automatically"],
  ["english", "English"],
  ["spanish", "Spanish"],
  ["french", "French"],
  ["german", "German"],
  ["italian", "Italian"],
  ["portuguese", "Portuguese"],
  ["dutch", "Dutch"],
  ["japanese", "Japanese"],
  ["korean", "Korean"],
  ["chinese", "Chinese"],
  ["hindi", "Hindi"],
  ["arabic", "Arabic"],
  ["russian", "Russian"],
];

const STAGE: Record<TranscribeProgress["stage"], string> = {
  mixing: "Preparing audio",
  downloading: "Downloading model",
  transcribing: "Recognizing speech",
};

/** CapCut's caption templates, there before any caption is: the one picked
 * is what Generate captions makes, and captions already on the timeline
 * take it in the same click. */
function CaptionLooks({ picked, onPick, count }: { picked: string; onPick: (id: string) => void; count: number }) {
  return (
    <div className="cap-card">
      <header className="cap-head">
        <Type size={16} />
        <strong>Look</strong>
      </header>
      <div className="cap-looks">
        {Object.entries(CAPTION_LOOKS).map(([id, look]) => (
            <button
              key={id}
              className="cap-look"
              aria-label={`${look.label} captions`}
              aria-pressed={picked === id}
              data-tip={count ? `Give every caption the ${look.label} look` : `Make captions in the ${look.label} look`}
              onClick={() => {
                onPick(id);
                if (count) store.edit(`Caption look ${look.label}`, (p) => runCommand(p, "set_caption_look", { look: id }));
              }}
            >
              <LookSample look={id} />
              <span className="cap-look-name">{look.label}</span>
            </button>
        ))}
      </div>
      {count > 0 && <HighlightWords />}
    </div>
  );
}

/** CapCut's keyword highlight: the words that carry the point, colored in
 * every caption that says them (highlight_words). */
function HighlightWords() {
  const [text, setText] = useState("");
  const words = text.split(",").map((w) => w.trim()).filter(Boolean);
  const run = (clear: boolean) => {
    if (!words.length) return;
    try {
      store.edit(clear ? "Clear highlighted words" : "Highlight words", (p) => runCommand(p, "highlight_words", { words, ...(clear ? { clear } : {}) }));
    } catch (e) {
      sayRefused(e, `No caption says ${words.join(" or ")}`);
    }
  };
  return (
    <>
      <label className="cap-field">
        <span>Highlight words</span>
        <input className="field" placeholder="free, today" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && run(false)} />
      </label>
      <div className="cap-actions">
        <button className="btn" disabled={!words.length} onClick={() => run(false)}>Highlight</button>
        <button className="btn ghost" disabled={!words.length} onClick={() => run(true)}>Clear</button>
      </div>
    </>
  );
}

/** CapCut's Captions tab, local: spoken language, model, clear-existing,
 * a full-width Generate button with progress; import and export SRT/VTT. */
export function CaptionsTab() {
  const count = useEditor((s) => captionClips(s.project).length);
  const empty = useEditor((s) => s.project.tracks.every((t) => t.clips.length === 0));
  const { translate, model, replace, oneWord, look, busy } = useCaptionsUi();
  const language = useSpeechLanguage();
  useTranscriptVersion();
  const file = useRef<HTMLInputElement>(null);

  const english = language === "english", translated = translate && !english;
  const models = ASR_MODELS.filter((m) => (translated ? m.id === TRANSLATOR : english || !m.englishOnly));
  const chosen = models.find((m) => m.id === model) ?? models[0];

  const run = () => generateCaptions({ model: chosen.id, language: chosen.englishOnly ? null : language || null, translate: translated, replace, oneWord, look });

  return (
    <div className="cap-panel">
      <div className="lib-content captions-tab">
      <CaptionLooks
        picked={look}
        count={count}
        onPick={setCaptionLook}
      />
      <div className="cap-card">
        <header className="cap-head">
          <WandSparkles size={16} />
          <strong>Auto captions</strong>
        </header>
        <p className="lib-hint">Recognizes speech in your timeline and adds editable captions. Runs on this computer — no upload, no limit.</p>
        <div className="cap-pair">
        <label className="cap-field">
          <span>Spoken language</span>
          <select className="field" value={language} onChange={(e) => setSpeechLanguage(e.target.value)} disabled={!!busy || transcribing()}>
            {LANGUAGES.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="cap-field">
          <span>Accuracy</span>
          <select className="field" value={chosen.id} onChange={(e) => setCaptionsUi({ model: e.target.value })} disabled={!!busy}>
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} · {m.size}
              </option>
            ))}
          </select>
        </label>
        </div>
        {!english && (
          <label className="cap-field row">
            <span>Translate to English</span>
            <Toggle label="Translate to English" on={translate} onChange={(v) => setCaptionsUi({ translate: v })} />
          </label>
        )}
        {translated && <p className="lib-hint">A first draft: read it before you publish. From Japanese, Korean, Chinese, Hindi and Arabic it often gets the meaning wrong.</p>}
        <label className="cap-field row">
          <span>One word at a time</span>
          <Toggle label="One word at a time" on={oneWord} onChange={(v) => setCaptionsUi({ oneWord: v })} />
        </label>
        {count > 0 && (
          <label className="cap-field row">
            <span>Replace the {count} existing captions</span>
            <Toggle label="Replace existing captions" on={replace} onChange={(v) => setCaptionsUi({ replace: v })} />
          </label>
        )}
        <p className="lib-hint">The first run downloads the speech model ({chosen.size}); after that it works offline.</p>
      </div>

      <div className="cap-card">
        <header className="cap-head">
          <Captions size={16} />
          <strong>Caption files</strong>
        </header>
        <div className="cap-actions">
          <button className="btn" onClick={() => file.current?.click()}>
            <Upload size={14} /> Import SRT or VTT
          </button>
          <button className="btn" disabled={!count} onClick={() => void exportCaptions("srt")}>
            <Download size={14} /> Export SRT
          </button>
          <button className="btn ghost" disabled={!count} onClick={() => void exportCaptions("vtt")}>
            <Download size={14} /> Export VTT
          </button>
        </div>
        <input
          ref={file}
          type="file"
          accept=".srt,.vtt,text/vtt"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void importCaptions(f);
            e.target.value = "";
          }}
        />
        <p className="lib-hint">Select any caption on the timeline to edit its words, or restyle every caption at once from its Text tab.</p>
      </div>

      {count > 0 && <FindReplace />}

      <TranscriptCard />
      </div>
      {/* Under the scroller: the looks above it push a button in the card off a short panel. */}
      <div className="cap-foot">
        {busy ? (
          <div className="cap-progress">
            <div className="cap-progress-text">
              <span>{STAGE[busy.stage]}…</span>
              <span className="num">{Math.round(busy.progress * 100)}%</span>
            </div>
            <div className="cap-bar">
              <span style={{ transform: `scaleX(${busy.stage === "mixing" ? 0.05 : busy.progress})` }} />
            </div>
            <button className="btn ghost" onClick={cancelCaptions}>
              Cancel
            </button>
          </div>
        ) : (
          <button className="btn primary cap-go" disabled={empty} onClick={() => void run()}>
            <Captions size={15} /> Generate captions
          </button>
        )}
        {/* Said beside it, not in a tooltip: a disabled button gets no hover. */}
        {empty && !busy && <p className="lib-hint">Add a clip with speech to the timeline first.</p>}
      </div>
    </div>
  );
}

/** CapCut's caption Find and replace: fix a misheard name everywhere. */
function FindReplace() {
  const project = useEditor((s) => s.project);
  const [find, setFind] = useState("");
  const [replace, setReplace] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(true);
  const o = { matchCase, wholeWord };
  const hits = find ? captionClips(project).reduce((n, c) => n + replaceText(c.text, find, replace, o)[1], 0) : 0;
  const run = () => {
    store.edit(`Replace "${find}"`, (p) => runCommand(p, "replace_caption_text", { find, replace, match_case: matchCase, whole_word: wholeWord }));
    toast(`Replaced ${hits} ${hits === 1 ? "match" : "matches"}`);
  };
  return (
    <div className="cap-card">
      <header className="cap-head">
        <Search size={16} />
        <strong>Find and replace</strong>
      </header>
      <label className="cap-field">
        <span>Find</span>
        <input className="field" value={find} onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => e.key === "Enter" && hits && run()} />
      </label>
      <label className="cap-field">
        <span>Replace with</span>
        <input className="field" value={replace} onChange={(e) => setReplace(e.target.value)} onKeyDown={(e) => e.key === "Enter" && hits && run()} />
      </label>
      <label className="cap-field row">
        <span>Match case</span>
        <Toggle label="Match case" on={matchCase} onChange={setMatchCase} />
      </label>
      <label className="cap-field row">
        <span>Whole words</span>
        <Toggle label="Whole words" on={wholeWord} onChange={setWholeWord} />
      </label>
      <button className="btn primary cap-wide" disabled={!hits} onClick={run}>
        {find ? (hits ? `Replace ${hits} ${hits === 1 ? "match" : "matches"}` : "No matches") : "Replace"}
      </button>
    </div>
  );
}
