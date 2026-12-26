// Two rules for Whisper while it writes, which transformers.js (4.3.1) leaves
// out (ADR-188). Pure.

/** Said this often in a row, a word or phrase is a loop and not speech. */
const REPEATS = 8;
/** The longest phrase looked for, in tokens. */
const PHRASE = 16;

/**
 * What may come after `seq`, the tokens written so far for one stretch of
 * sound (those from `timestamps` on are times, 0.02 s apart).
 *
 * `earliest`: times before this one may not come. OpenAI's own decoder has the
 * rule, so that times never go back and no segment has no length: a segment that
 * ended at 0.00 sent the library back to the same second, for ever.
 *
 * `end`: it only repeats itself. Left alone it does so until it runs out of
 * room, 40 s and more for 6 s of sound in a language it was not told.
 */
export function whisperRules(seq: number[], timestamps: number): { earliest: number; end: boolean } {
  const isTime = (t: number | undefined) => t !== undefined && t >= timestamps;
  const last = seq.findLast(isTime);
  // A time after words closes their segment, and the next may start with it.
  const closing = isTime(seq.at(-1)) && seq.length > 1 && !isTime(seq.at(-2));
  const earliest = last === undefined ? 0 : last - timestamps + (closing ? 0 : 1);
  const text = seq.filter((t) => !isTime(t)).slice(-REPEATS * PHRASE);
  let end = false;
  for (let n = 1; n <= PHRASE && n * REPEATS <= text.length && !end; n++) {
    end = true;
    for (let i = text.length - n * (REPEATS - 1); i < text.length && end; i++) end = text[i] === text[i - n];
  }
  return { earliest, end };
}
