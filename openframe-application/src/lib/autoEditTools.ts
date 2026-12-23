// The MCP tools that make a finished edit in one call (ADR-158):
// make_short from a recording, build_video from a plan of shots,
// apply_edit_style on the open timeline. Each answers what it did, what
// the design check found and a contact sheet, so the next call is a fix
// and not a look around.

import { appAnswer, groupFindings } from "./answerSize";
import { REGION_SCHEMA, type JsonSchema } from "./commands";
import { DEFAULT_EDIT_STYLE, EDIT_STYLE_IDS, EDIT_STYLES } from "./editStyles";
import type { AppTool, McpHost } from "./mcp";
import { STYLE_IDS } from "./music/styles";
import { SFX } from "./sfx";
import { TRANSITIONS } from "./catalog";

const str = (description: string, more: Partial<JsonSchema> = {}): JsonSchema => ({ type: "string", description, ...more });
const num = (description: string, more: Partial<JsonSchema> = {}): JsonSchema => ({ type: "number", description, ...more });
const bool = (description: string): JsonSchema => ({ type: "boolean", description });
const obj = (properties: Record<string, JsonSchema>, required: string[] = [], description?: string): JsonSchema => ({ type: "object", properties, ...(required.length ? { required } : {}), additionalProperties: false, ...(description ? { description } : {}) });
const list = (items: JsonSchema, description: string): JsonSchema => ({ type: "array", items, description });

const style = str(`The look, default ${DEFAULT_EDIT_STYLE}: ${EDIT_STYLE_IDS.map((id) => `${id} (${EDIT_STYLES[id].suits})`).join(", ")}`, { enum: EDIT_STYLE_IDS });
const music: JsonSchema = { anyOf: [bool("false: no music"), obj({ asset_id: str("Your own song"), style: str("A bed made here in this style", { enum: STYLE_IDS }) })], description: "false for none; {asset_id} for your own; {style} for one made here. Default: the music already there, else the look's own quiet bed" };

/** What apply_edit_style and make_short both take. */
const styling: Record<string, JsonSchema> = {
  style,
  hook: str("The opening title, on for 3 s clear of the face: a promise or a question in 3 to 8 words"),
  highlight_words: list(str("A word or phrase as it is said"), "The words that carry the point: colored in the captions, and punched in on where the look does. Default: numbers and strong words, picked here"),
  cues: list(
    obj({
      phrase: str("Words someone says: it arrives just before them"),
      at: num("Or timeline seconds, in the finished cut", { minimum: 0 }),
      asset_id: str("A cutaway: a video or picture shown full frame, silent"),
      in: num("Source seconds the cutaway starts at", { minimum: 0 }),
      text: str("A title shown then"),
      sound: str("A sound effect with it; none for silence. Default the look's", { enum: [...Object.keys(SFX), "none"] }),
      duration: num("Seconds it stays; default to the phrase's end, 2 to 4", { minimum: 0.2 }),
    }),
    "Things that arrive on spoken words: cutaways, titles, sounds. One every 3 to 6 s keeps a talking head alive",
  ),
  music,
  second_asset_id: str("The stack look's second video, under the speaker"),
  captions: bool("false: no captions (default true)"),
  sounds: bool("false: no sound effects (default true)"),
  punch: bool("false: no punch-ins (default true)"),
  loudness: num("The voice's loudness, LUFS; default -14", { minimum: -30, maximum: -8 }),
};

const shot = obj({
  asset_id: str("A video or picture in the project (import_media)"),
  file: str("Or a file to import: an absolute path or a URL"),
  color: str("Or a plain CSS color, for a title card"),
  in: num("Source seconds the shot starts at", { minimum: 0 }),
  duration: num("Seconds; longer when its line needs it. Default the line's length, or 3", { minimum: 0.1 }),
  beats: { type: "integer", minimum: 1, description: "Or beats of the music, so the cut lands on one" },
  line: str("What the voice says over it: one sentence"),
  voice: str("This line's voice, when not the plan's"),
  region: { ...REGION_SCHEMA, description: "The part of the picture shown (fractions of the source). Default: framed on its subject" },
  to_region: { ...REGION_SCHEMA, description: "Where it moves to by the shot's end: a slow push or pan" },
  fit: str("fill (default) covers the frame, fit shows all of it, blur fits it over a blurred copy", { enum: ["fill", "fit", "blur"] }),
  title: str("Words on screen, 2 to 6"),
  callout: { ...REGION_SCHEMA, description: "A part to ring and point at (fractions of the source)" },
  transition: str("How the shot is entered; default a straight cut, which most should be", { enum: [...Object.keys(TRANSITIONS), "none"] }),
  sound: str("A sound effect as it starts", { enum: Object.keys(SFX) }),
  volume: num("Its own sound's level; default 0 under a voice or music, else 1", { minimum: 0, maximum: 4 }),
});

/** The answer as text, and six frames of the result. */
async function shown(h: McpHost, answer: unknown) {
  const seconds = (answer as { seconds: number }).seconds;
  const times = Array.from({ length: 6 }, (_, i) => +((seconds * (i + 0.5)) / 6).toFixed(2));
  const content = [{ type: "text" as const, text: JSON.stringify(appAnswer(groupFindings<{ findings?: []; sheet: string }>({ ...(answer as object), sheet: `Six frames, at ${times.join(", ")} s.` }))) }];
  try {
    return { content: [...content, { type: "image" as const, data: await h.sheet(times, 240, 6), mimeType: "image/jpeg" }] };
  } catch {
    // The edit is made; a sheet that cannot be drawn is no reason to lose the answer.
    return { content };
  }
}

const run = (tool: "make_short" | "build_video" | "apply_edit_style") => async (h: McpHost, a: Record<string, unknown>) => {
  if (!h.autoEdit) throw new Error(`${tool} is unavailable in this host`);
  return shown(h, await h.autoEdit(tool, a));
};
const open = (tool: "make_short" | "build_video") => async (h: McpHost, a: Record<string, unknown>) => {
  if (!h.autoEdit) throw new Error(`${tool} is unavailable in this host`);
  await h.autoEdit(tool, a, true);
};

export const autoEditTools: AppTool[] = [
  {
    name: "make_short",
    description: "A recording of someone talking, or a stretch of one, made into a finished vertical short in one call, in a new project: framed on the speaker, pauses and ums cut, punch-ins, captions, hook, cutaways on spoken phrases, color, sound effects, music under the voice, levels, then checked. Read get_transcript first and pass start and end for the best 20 to 60 s (or parts, passages from anywhere in it, in the order they should play), a hook, highlight_words and cues. Every part is an ordinary clip afterwards, so fix single things with the other tools; undo takes the whole pass back. Answers what was cut and added, the check's findings and six frames.",
    inputSchema: obj({
      asset_id: str("The recording: a video in the open project"),
      file: str("Or a file to import: an absolute path or a URL"),
      start: num("Source seconds it starts at; default 0", { minimum: 0 }),
      end: num("Source seconds it ends at; default the recording's end, within max_length", { minimum: 0 }),
      parts: list(obj({ start: num("Source seconds", { minimum: 0 }), end: num("Source seconds", { minimum: 0 }) }, ["start", "end"]), "Instead of start and end: passages in the order they play, the strongest line first"),
      ...styling,
      ratio: str("The canvas; default 9:16", { enum: ["9:16", "1:1", "4:5", "16:9", "original"] }),
      max_length: num("Seconds at most, stopping at a sentence's end; default 60", { minimum: 3, maximum: 180 }),
      keep_pauses: bool("true: leave pauses and fillers in"),
      name: str("The project's name; default the hook"),
    }),
    open: open("make_short"),
    call: run("make_short"),
  },
  {
    name: "build_video",
    description: "A whole video from a plan, in one call, in a new project: shots in order, each with its picture, spoken line, title, move and sound. Lines are read by a voice made here and set the shots' lengths; music is made to fit; captions, color, levels and the check come with the look. The plan is checked whole first, and every bad shot is named before anything is made. dry_run only checks it. Look at the footage first (preview_media) to choose in and region. Answers each shot's clip id and times, the check's findings and six frames; fix single shots with the other tools.",
    inputSchema: obj({
      shots: list(shot, "The shots in order. 2 to 4 s each keeps a short video moving"),
      name: str("The project's name"),
      ratio: str("The canvas; default 9:16", { enum: ["9:16", "16:9", "1:1", "4:5"] }),
      fps: num("Frames a second; default 30", { minimum: 12, maximum: 60 }),
      style,
      voice: str("Who reads the lines (list_catalog section voices)"),
      music: { anyOf: [bool("false: no music"), obj({ asset_id: str("Your own song"), style: str("Made here in this style", { enum: STYLE_IDS }), bpm: num("Tempo, for shots timed in beats", { minimum: 40, maximum: 220 }), drop_at_shot: { type: "integer", minimum: 1, description: "Index of the shot the music opens up on" } })], description: "false for none. Default: made here in the look's style, to the video's length" },
      hook: str("The opening title over the first shots, 3 to 8 words"),
      highlight_words: styling.highlight_words,
      end_card: obj({ headline: str("The last words"), subline: str("A line under them"), cta: str("Button words"), url: str("Website"), duration: num("Seconds; default 3", { minimum: 1 }) }, [], "A closing card after the last shot"),
      captions: styling.captions,
      sounds: styling.sounds,
      loudness: styling.loudness,
      dry_run: bool("true: only check the plan"),
    }, ["shots"]),
    open: async (h, a) => { if (a.dry_run !== true) await open("build_video")(h, a); },
    call: async (h, a) => {
      if (a.dry_run !== true) return run("build_video")(h, a);
      if (!h.autoEdit) throw new Error("build_video is unavailable in this host");
      return { content: [{ type: "text", text: JSON.stringify(await h.autoEdit("build_video", a)) }] };
    },
  },
  {
    name: "apply_edit_style",
    description: "Put a named short-form look on the talking video already on the timeline, in one undo step: punch-ins on cuts and key words, cutaways and titles on spoken phrases, captions, hook, color, sound effects, music under the voice, levels, then the check. Bold punch also draws a thin progress bar along the bottom. Applying another look takes the last one away first, so looks can be tried in turn. Cut the pauses first (remove_silences). make_short does all of it from a recording. Answers what was added, the check's findings and six frames.\n\nThe looks: " + EDIT_STYLE_IDS.map((id) => `${id}: ${EDIT_STYLES[id].blurb}`).join(" "),
    inputSchema: obj(styling),
    call: run("apply_edit_style"),
  },
];
