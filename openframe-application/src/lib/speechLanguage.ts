// Which Whisper model hears a language, and what is made of its own guess (ADR-188).

/** English only. Base keeps "um" and runs at a third of small's download. */
export const TRANSCRIPT_MODEL = "onnx-community/whisper-base.en_timestamped";
/** The one that translates well enough to use. */
export const TRANSLATOR = "onnx-community/whisper-small_timestamped";
const ANY_LANGUAGE = "onnx-community/whisper-base_timestamped";

export const isEnglish = (language: string) => /^en(glish)?$/i.test(language);

/** The model and language to listen with. No language, "" or "auto" is told by
 * ear, except by a model that hears only English. */
export function hearingOf({ model, language }: { model?: string; language?: string | null }): { model: string; language: string | null } {
  const named = language && language !== "auto" ? language : null;
  if (model?.includes(".en_")) {
    if (language && !isEnglish(language)) throw new Error(`${model.split("/").pop()} hears only English: leave model out, or name one without .en`);
    return { model, language: null };
  }
  if (!model && named && isEnglish(named)) return { model: TRANSCRIPT_MODEL, language: null };
  return { model: model ?? ANY_LANGUAGE, language: named };
}

/** A language told by ear, that language's share of all it could be, and
 * Whisper's own share for nobody speaking at all. */
export interface HeardLanguage { language: string; sure: number; silent: number }

/** Music and wind, which Whisper would write stock phrases over, or one word
 * for 40 s. Of 520 windows of speech, half of them under music, this drops none;
 * of 260 with one line of 3 s in music, one; of 34 with nobody, it finds 18.
 * Not for a short stretch, where speech scores as nobody does, nor for the
 * English model, which would lose most of those single lines. */
export const nobodySpeaks = (heard: Pick<HeardLanguage, "silent">, seconds: number) => seconds >= 10 && heard.silent > 0.5;

/** Of 130 recordings in 13 languages, the first 1.5 s were told wrong in 29,
 * 27 of them below this. From 6 s, one was wrong. */
export const SURE = 0.7;

/** The language to write a stretch in: as heard, or the last sure one where
 * the stretch is too short to tell. */
export const writtenIn = (heard: Pick<HeardLanguage, "language" | "sure">, last?: string) => (heard.sure < SURE && last ? last : heard.language);
