// Rules for Whisper while it writes, which transformers.js (4.3.1) leaves out
// (ADR-188). Pure.

/** Written this often in a row, a word or phrase is not written once more. */
const REPEATS = 8;
/** The longest phrase looked for, in tokens. */
const PHRASE = 16;
/** Held back this often in one stretch of sound, it only goes in circles. */
export const CIRCLES = 6;

/**
 * What may come after `seq`, the tokens written so far for one stretch of
 * sound (those from `timestamps` on are times, 0.02 s apart).
 *
 * `earliest`: times before this one may not come. OpenAI's own decoder has the
 * rule, so that times never go back and no segment has no length: a segment that
 * ended at 0.00 sent the library back to the same second, for ever.
 *
 * `again`: the token that would say the same once more. Left alone, a loop goes
 * on until there is no room left, 40 s and more for 6 s of sound in a language
 * it was not told. Ending the stretch there lost what was said after ten times
 * "no"; without that one token the model goes on with it.
 */
export function whisperRules(seq: number[], timestamps: number): { earliest: number; again?: number } {
  const isTime = (t: number | undefined) => t !== undefined && t >= timestamps;
  const last = seq.findLast(isTime);
  // A time after words closes their segment, and the next may start with it.
  const closing = isTime(seq.at(-1)) && seq.length > 1 && !isTime(seq.at(-2));
  const earliest = last === undefined ? 0 : last - timestamps + (closing ? 0 : 1);
  const text = seq.filter((t) => !isTime(t)).slice(-REPEATS * PHRASE);
  for (let n = 1; n <= PHRASE && n * REPEATS <= text.length; n++) {
    let same = true;
    for (let i = text.length - n * (REPEATS - 1); i < text.length && same; i++) same = text[i] === text[i - n];
    if (same) return { earliest, again: text[text.length - n] };
  }
  return { earliest };
}
