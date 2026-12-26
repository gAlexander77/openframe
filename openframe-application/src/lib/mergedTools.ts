// One tool for what several small ones did (ADR-157): an agent chooses
// among about 90 tools instead of 207. A merged tool holds no editing of
// its own. It names the old commands a call stands for, and they do the
// work, so a part and its old command cannot drift: a part takes exactly
// the old tool's arguments (its schema, by reference), less the clip ids.
//
// Two kinds. mergeCommands: commands (set_picture, a wider split), run in
// any batch. appRoutes: merges that reach the app's own tools
// (preview_frames, sync_audio), one call turned into one other call before
// it is dispatched (mcp.ts). Types only are imported from commands.ts,
// which calls mergeCommands as it loads.

import type { Command, CommandReport, JsonSchema } from "./commands";
import type { Project } from "./project/types";

type Args = Record<string, unknown>;
type Props = Record<string, JsonSchema>;
/** What a call gives (its part), the command that does it, and its arguments. */
type Step = [part: string, command: string, args: Args];

const str = (description: string, ...e: string[]): JsonSchema => ({ type: "string", description, ...(e.length ? { enum: e } : {}) });
const num = (description: string): JsonSchema => ({ type: "number", description });
const bool = (description: string): JsonSchema => ({ type: "boolean", description });
const ids = (description: string): JsonSchema => ({ type: "array", items: { type: "string" }, description });
const arr = (description: string, items: JsonSchema): JsonSchema => ({ type: "array", description, items });
const obj = (properties: Props, required: string[] = [], description?: string): JsonSchema => ({ type: "object", ...(description ? { description } : {}), properties, ...(required.length ? { required } : {}), additionalProperties: false });

const omit = (o: Args, ...keys: string[]): Args => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
const has = (o: Args, ...keys: string[]) => keys.some((k) => o[k] !== undefined);
/** The clip an earlier step of the same call added. */
const MADE = "$made";

/** adjust.* as set_color takes it: every slider and its range. */
const ADJUST: Props = Object.fromEntries([
  ...["exposure", "brightness", "contrast", "saturation", "vibrance", "temperature", "tint", "highlights", "shadows", "whites", "blacks"].map((k) => [k, { type: "number", minimum: -100, maximum: 100, description: "0 is unchanged" }] as const),
  ["hue", { type: "number", minimum: -180, maximum: 180, description: "Degrees" }] as const,
  ...["fade", "sharpen", "vignette", "grain"].map((k) => [k, { type: "number", minimum: 0, maximum: 100, description: "0 is none" }] as const),
]);

interface Merged {
  name: string;
  description: string;
  input: JsonSchema;
  /** The commands a call stands for, in order; null: the call is the
   * command's own work, as it was before it was widened. */
  steps(a: Args): Step[] | null;
}

function definitions(old: (name: string) => JsonSchema): Merged[] {
  const props = (name: string, ...drop: string[]) => omit(old(name).properties!, "clip_id", "clip_ids", ...drop) as Props;
  /** An old command's arguments, as one part of a merged tool. */
  const part = (name: string, description: string, ...drop: string[]) => {
    const p = props(name, ...drop);
    return obj(p, (old(name).required ?? []).filter((k) => k in p), description);
  };
  const whole = (name: string, description: string): JsonSchema => ({ ...old(name), description });
  /** A command with more arguments: its own work, then the parts given. */
  const wide = (name: string, more: Props, required = old(name).required ?? []) => obj({ ...old(name).properties, ...more }, required);
  const clips = ids("Clip ids");
  const each = (a: Args, f: (clip_id: string) => Step) => ((a.clip_ids as string[] | undefined) ?? [String(a.clip_id)]).map(f);
  const list = (v: unknown) => (v ?? []) as Args[];
  /** Parts that are one command each, taking clip_ids. */
  const given = (a: Args, map: Record<string, [command: string, only?: string]>): Step[] =>
    Object.entries(map).filter(([k]) => a[k] !== undefined).map(([k, [command, only]]) => [k, command, { clip_ids: a.clip_ids, ...(only ? { [only]: a[k] } : (a[k] as Args)) }]);

  return [
    {
      name: "edit_track",
      description: "Add, change, move or delete a track. action add takes kind (and name, role); update takes track_id and what to change; move takes track_id with above_track_id or below_track_id; delete takes track_id and removes its clips too. tracks[0] in describe_project is the top: a new video track lands above the others, under the captions, and an adjustment clip grades every track below it. The main track stays at the bottom.",
      input: obj({ action: str("What to do", "add", "update", "move", "delete"), ...props("add_track"), ...props("update_track"), ...props("move_track") }, ["action"]),
      steps: (a) => [[String(a.action), `${String(a.action)}_track`, omit(a, "action")]],
    },
    {
      name: "set_clip",
      description: "Turn clips off and on, name them, color their label, or group them so they move together. An off clip stays on the timeline and is left out of preview and export.",
      input: obj({ clip_ids: clips, enabled: old("set_clip_enabled").properties!.enabled, name: old("rename_clip").properties!.name, label: old("set_clip_label").properties!.label, group: bool("true: group the clips (two or more); false: break up their groups") }, ["clip_ids"]),
      steps: (a) => [
        ...given(a, { enabled: ["set_clip_enabled", "enabled"], name: ["rename_clip", "name"], label: ["set_clip_label", "label"] }),
        ...(a.group === undefined ? [] : [["group", a.group ? "group_clips" : "ungroup_clips", { clip_ids: a.clip_ids }] as Step]),
      ],
    },
    {
      name: "edit_markers",
      description: "Add, change or delete timeline markers and chapters, any number in one call. Deletes run first, then changes, then additions, so one call can replace every marker with a label.",
      input: obj({ add: arr("Markers to add: chapter true makes one a chapter of the exported MP4", old("add_marker")), update: arr("Markers to change, by id", old("update_marker")), delete: whole("delete_markers", "Markers to delete: give one of marker_ids, label or all") }),
      steps: (a) => [
        ...(a.delete === undefined ? [] : [["delete", "delete_markers", a.delete as Args] as Step]),
        ...list(a.update).map((m, i): Step => [`update[${i}]`, "update_marker", m]),
        ...list(a.add).map((m, i): Step => [`add[${i}]`, "add_marker", m]),
      ],
    },
    {
      name: "set_keyframes",
      description: "Animate one parameter: add, move, ease or remove its keyframes, any number in one call. Two or more keys on a path move the value between them. A key with value (or color, on a color path) is written; with to, the key at `at` moves there; with ease or bezier alone, its curve changes. clear and remove_at run first. Help topic params lists the paths. Example: {\"clip_ids\": [\"c_1\"], \"path\": \"transform.scale\", \"keys\": [{\"at\": 2, \"value\": 1, \"ease\": \"easeInOut\"}, {\"at\": 4, \"value\": 1.2}]}.",
      input: obj({
        clip_ids: clips,
        path: str("Parameter path, e.g. transform.scale, opacity, volume, effects.glow.amount; may be left out only with clear"),
        keys: arr("Keys, in timeline seconds", obj({ at: num("Timeline seconds of the key"), value: old("add_keyframe").properties!.value, color: old("add_keyframe").properties!.color, ease: old("add_keyframe").properties!.ease, bezier: old("add_keyframe").properties!.bezier, to: num("Move the key at `at` to these timeline seconds") }, ["at"])),
        remove_at: { type: "array", items: { type: "number" }, description: "Timeline seconds of the keys to remove" },
        clear: bool("Remove every key on path, or on every path when path is left out"),
      }, ["clip_ids"]),
      steps: (a) => {
        const on = { path: a.path };
        const key = (clip_id: string, { to, ease, bezier, ...k }: Args, i: number): Step[] => {
          const at = to ?? k.at, curve = { ...(ease === undefined ? {} : { ease }), ...(bezier === undefined ? {} : { bezier }) }, eased = has(curve, "ease", "bezier");
          const name = `keys[${i}]`;
          const write = has(k, "color") || (to === undefined && has(k, "value"));
          return [
            ...(to === undefined ? [] : [[name, "move_keyframe", { clip_id, ...on, ...omit(k, "color"), to }] as Step]),
            ...(write || (to === undefined && !eased) ? [[name, "add_keyframe", { clip_id, ...on, ...k, at, ...curve }] as Step] : []),
            ...(eased && !write ? [[name, "set_keyframe_ease", { clip_id, ...on, at, ...curve }] as Step] : []),
          ];
        };
        return [
          ...(a.clear ? [["clear", "remove_keyframes", { clip_ids: a.clip_ids, ...(a.path === undefined ? {} : on) }] as Step] : []),
          ...(a.remove_at ? [["remove_at", "remove_keyframes", { clip_ids: a.clip_ids, ...on, at: a.remove_at }] as Step] : []),
          ...(a.clip_ids as string[]).flatMap((id) => list(a.keys).flatMap((k, i) => key(id, k, i))),
        ];
      },
    },
    {
      name: "set_picture",
      description: "Set how a picture is drawn: crop, flip, blend, border, shadow, 3D tilt, edges, motion blur, camera shake, canvas fill, a wide lens's bend or a dark shot's grain taken out, or a shape's own look. Give only the parts to change; a part's off: true removes it. Example: {\"clip_ids\": [\"c_1\"], \"border\": {\"width\": 8, \"color\": \"#fff\"}, \"shadow\": {\"blur\": 60, \"y\": 24}}.",
      input: obj({
        clip_ids: ids("Pictures, titles, shapes or compound clips"),
        crop: part("set_crop", "Fractions cut off each side, or a ratio"),
        flip: part("set_flip", "Mirror the picture"),
        blend: { ...old("set_blend").properties!.mode, description: "How it mixes with what is under it: screen or add for light on black, multiply for paper on white, normal undoes it" },
        canvas_fill: part("set_canvas_fill", "What fills the canvas around a picture that does not cover it"),
        border: part("set_border", "A line around the picture, following its mask"),
        shadow: part("set_shadow", "A drop shadow"),
        tilt: part("set_tilt", "Turn it in 3D, for a floating window"),
        edge: old("set_edge_mode").properties!.edge,
        motion_blur: part("set_motion_blur", "Blur what moves"),
        wiggle: part("set_wiggle", "Handheld drift or shake"),
        lens: part("set_lens", "Video only: straighten a wide lens's bent lines"),
        noise_reduction: part("set_noise_reduction", "Video only: take grain and high-ISO noise out"),
        uniform_scale: old("set_uniform_scale").properties!.uniform,
        shape: part("set_shape", "Shapes only: the shape's own geometry and paint"),
      }, ["clip_ids"]),
      steps: (a) => given(a, { crop: ["set_crop"], flip: ["set_flip"], blend: ["set_blend", "mode"], canvas_fill: ["set_canvas_fill"], border: ["set_border"], shadow: ["set_shadow"], tilt: ["set_tilt"], edge: ["set_edge_mode", "edge"], motion_blur: ["set_motion_blur"], wiggle: ["set_wiggle"], lens: ["set_lens"], noise_reduction: ["set_noise_reduction"], uniform_scale: ["set_uniform_scale", "uniform"], shape: ["set_shape"] }),
    },
    {
      name: "set_color",
      description: "Grade clips, or everything under an adjustment clip: a look (filter), a LUT, basic adjustments, HSL bands, tone curves and curves over the hue, color wheels or a tint. Give only the parts to change. One look over a whole film: add_adjustment_clip across it, then this on that clip.",
      input: obj({
        clip_ids: ids("Pictures or adjustment clips"),
        filter: part("set_filter", "A color look (list_catalog filters)"),
        lut: part("apply_lut", "A .cube file, by the id import_media gave it"),
        adjust: obj({ ...ADJUST, at: num("Timeline seconds: key the values there instead of setting them") }, [], "Basic sliders"),
        hsl: arr("One entry a color band", part("set_hsl", "A band's shift")),
        curves: arr("One entry a channel", part("set_curve", "A channel's curve")),
        wheels: arr("One entry a wheel", part("set_color_wheel", "A wheel's shift")),
        colorize: part("set_colorize", "Tint the picture one color, black staying black"),
      }, ["clip_ids"]),
      steps: (a) => {
        const { at, ...sliders } = (a.adjust ?? {}) as Args;
        const every = (what: string, command: string) => list(a[what]).flatMap((x, i) => each(a, (clip_id) => [`${what}[${i}]`, command, { clip_id, ...x }]));
        return [
          ...(a.filter ? each(a, (clip_id) => ["filter", "set_filter", { clip_id, ...(a.filter as Args) }]) : []),
          ...(a.lut ? each(a, (clip_id) => ["lut", "apply_lut", { clip_id, ...(a.lut as Args) }]) : []),
          ...Object.entries(sliders).map(([k, value]): Step => [`adjust.${k}`, "set_param", { clip_ids: a.clip_ids, path: `adjust.${k}`, value, ...(at === undefined ? {} : { at }) }]),
          ...every("hsl", "set_hsl"), ...every("curves", "set_curve"), ...every("wheels", "set_color_wheel"),
          ...given(a, { colorize: ["set_colorize"] }),
        ];
      },
    },
    {
      name: "set_sound",
      description: "Shape clips' sound: clean a voice, change its character or pitch, compress, filter, add a room, echo or a tape stop. Give only the parts to change; a part's off: true removes it. voice_preset replaces the pitch, compressor, filters, echo and reverb, so it runs first. Volume and pan are set_param.",
      input: obj({
        clip_ids: ids("Video or audio clips"),
        track_id: str("cleanup only: a whole audio track instead of clips, one chain across every cut (best for dialog)"),
        cleanup: { ...old("set_dynamics").properties!.preset, description: "A chain of EQ, gate, de-esser, compressor and limiter: dialog_cleanup for recorded talk" },
        voice_preset: old("apply_voice_preset").properties!.preset,
        pitch: old("set_pitch").properties!.semitones,
        compressor: part("set_compressor", "Even out loud and quiet"),
        filter: part("set_audio_filter", "Low-pass (muffled) or high-pass (thin), with an optional sweep"),
        reverb: part("set_reverb", "A room around the sound"),
        echo: part("set_echo", "Repeats"),
        tape_stop: part("set_tape_stop", "Slow to a stop at the clip's end"),
        channel_fill: old("set_channel_fill").properties!.fill,
      }),
      steps: (a) => {
        if (a.track_id !== undefined && a.cleanup === undefined) throw new Error("track_id goes with cleanup; everything else takes clip_ids");
        if (a.track_id !== undefined) return [["cleanup on a track", "add_audio_insert", { ...omit(a, "cleanup"), preset: a.cleanup }]];
        const rest = given(a, { pitch: ["set_pitch", "semitones"], compressor: ["set_compressor"], filter: ["set_audio_filter"], reverb: ["set_reverb"], echo: ["set_echo"], tape_stop: ["set_tape_stop"], channel_fill: ["set_channel_fill", "fill"] });
        if (a.clip_ids === undefined) throw new Error("give clip_ids (or track_id, for cleanup)");
        return [...given(a, { voice_preset: ["apply_voice_preset", "preset"] }), ...(a.cleanup === undefined ? [] : each(a, (clip_id) => ["cleanup", "set_dynamics", { clip_id, preset: a.cleanup }])), ...rest];
      },
    },
    // ---- commands made wider: what they took still works as it did ----
    {
      name: "split",
      description: "Cut clips at a time, or one clip at many source times. at cuts every clip there, or clip_ids; source_times (seconds into the clip's file, as a transcript or a shot list gives them) needs clip_id.",
      input: wide("split", { clip_id: str("With source_times: the clip to cut"), source_times: old("split_at_times").properties!.times }, []),
      steps: (a) => (a.source_times === undefined ? null : [["source_times", "split_at_times", { ...omit(a, "source_times"), times: a.source_times }]]),
    },
    {
      name: "trim_clip",
      description: "Move a clip's edge, roll the cut it shares with its neighbor, or slip its media. mode trim (default): the edge goes to `to`, ripple moving later clips with it. roll: the cut at that edge (default end) goes to `to`, one clip growing as the other shrinks, nothing else moving. slip: the clip keeps its place and length and shows its source `by` seconds later (or earlier, negative). Limited by the media and the neighbors: the answer says where it stopped and why. A detached sound is trimmed with its picture.",
      input: wide("trim_clip", { mode: str("What moves; default trim", "trim", "roll", "slip"), by: { ...old("slip_clip").properties!.by, description: "slip: seconds of source, positive shows later material" }, to: { ...old("trim_clip").properties!.to, description: "trim, roll: timeline seconds the edge goes to" }, edge: { ...old("trim_clip").properties!.edge, description: "Which edge; trim needs it, roll defaults to end" } }, ["clip_id"]),
      steps: (a) => {
        if (a.mode === "roll") return [["roll", "roll_edit", omit(a, "mode")]];
        if (a.mode === "slip" || (a.mode === undefined && has(a, "by"))) return [["slip", "slip_clip", omit(a, "mode")]];
        return a.mode === undefined ? null : [["trim", "trim_clip", omit(a, "mode")]];
      },
    },
    {
      name: "delete_clips",
      description: "Delete clips, or everything in a stretch of the timeline. Give clip_ids, or start and end: clips crossing the stretch's edges are cut there, on every unlocked track. ripple true closes the gap, false (default) leaves it.",
      input: wide("delete_clips", { start: { ...old("lift_range").properties!.start, description: "Timeline seconds, with end, instead of clip_ids" }, end: { ...old("lift_range").properties!.end, description: "Timeline seconds" } }, []),
      steps: (a) => (has(a, "start", "end") ? [["a stretch", "lift_range", a]] : null),
    },
    {
      name: "edit_compound",
      description: "Edit inside a compound clip, or make, break apart or rename one. A compound is a nested timeline that plays as one clip. action run (default) runs an editing command inside compound_id (batch works; clip ids and times are the compound's own), and every clip that plays it shows the change. create nests clip_ids; break puts clip_id's contents back on the timeline; rename names compound_id. describe_project lists compounds.",
      input: wide("edit_compound", { action: str("Default run", "run", "create", "break", "rename"), clip_ids: ids("create: the clips to nest"), clip_id: str("break: the compound clip"), name: str("create, rename: the name") }, []),
      steps: (a) => {
        const rest = omit(a, "action");
        if (a.action === "create") return [["create", "create_compound_clip", rest]];
        if (a.action === "break") return [["break", "break_compound_clip", rest]];
        if (a.action === "rename") return [["rename", "rename_compound", rest]];
        return a.action === undefined ? null : [["run", "edit_compound", rest]];
      },
    },
    {
      name: "set_speed",
      description: "Change a clip's speed: constant, a curve, a slow or fast moment, a held frame, or backward. speed 2 is twice as fast, 0.5 slow motion; the clip's length changes and later clips on its track move. ramp keeps the clip's place and length and lands its slow (or fast) moment on a beat. freeze holds one frame, pushing the rest right (mode overwrite covers it instead).",
      input: wide("set_speed", {
        curve: part("set_speed_curve", "A preset, or speed points over the clip; the length changes"),
        ramp: part("set_speed_ramp", "A slow or fast moment landing at `at`, the clip's place and length kept"),
        freeze: part("freeze_frame", "Hold the frame at `at`"),
        reverse: { ...old("set_reverse").properties!.reverse, description: "true plays it backward, false forward" },
        preserve_pitch: { ...old("set_preserve_pitch").properties!.preserve, description: "Keep the pitch as the speed changes (default); false lets it rise and fall like tape" },
        frame_blending: { ...old("set_frame_blending").properties!.on, description: "Mix neighboring frames so slow motion looks smoother" },
        optical_flow: { ...old("set_frame_blending").properties!.on, description: "Draw the pictures between frames by moving pixels along the motion: the smoothest slow motion, sharp where frame_blending doubles, also in footage that holds each picture for a few frames. Slower to export" },
      }, ["clip_id"]),
      steps: (a) => {
        if (!has(a, "curve", "ramp", "freeze", "reverse", "preserve_pitch", "frame_blending", "optical_flow")) return null;
        const { clip_id } = a;
        const one = (k: string, command: string, args: Args): Step[] => (a[k] === undefined ? [] : [[k, command, { clip_id, ...args }]]);
        return [
          ...one("speed", "set_speed", { speed: a.speed }), ...one("curve", "set_speed_curve", a.curve as Args), ...one("ramp", "set_speed_ramp", a.ramp as Args),
          ...one("reverse", "set_reverse", { reverse: a.reverse }), ...one("preserve_pitch", "set_preserve_pitch", { preserve: a.preserve_pitch }),
          ...(a.frame_blending === undefined && a.optical_flow === undefined ? [] : [[a.optical_flow === undefined ? "frame_blending" : "optical_flow", "set_frame_blending", { clip_ids: [clip_id], on: !!(a.optical_flow || a.frame_blending), ...(a.optical_flow ? { method: "flow" } : {}) }] as Step]),
          // Last: it cuts the clip in two.
          ...one("freeze", "freeze_frame", a.freeze as Args),
        ];
      },
    },
    {
      name: "align_clips",
      description: "Line pictures and titles up with the canvas, space them evenly, or fit them to the frame. align puts one clip against a canvas edge or its center (margin 0.05 keeps it title-safe), several against each other; distribute spaces three or more evenly; frame fits, fills or stretches each to the canvas.",
      input: wide("align_clips", { distribute: { ...old("distribute_clips").properties!.axis, description: "Even gaps along this direction, for three or more clips" }, frame: { ...old("frame_clips").properties!.mode, description: "fit shows the whole picture, fill covers the canvas, stretch ignores proportions" } }, ["clip_ids"]),
      steps: (a) => {
        if (!has(a, "distribute", "frame")) return null;
        const at = a.at === undefined ? {} : { at: a.at };
        return [
          ...(a.frame === undefined ? [] : [["frame", "frame_clips", { clip_ids: a.clip_ids, mode: a.frame, ...at }] as Step]),
          ...(a.align === undefined ? [] : [["align", "align_clips", omit(a, "distribute", "frame")] as Step]),
          ...(a.distribute === undefined ? [] : [["distribute", "distribute_clips", { clip_ids: a.clip_ids, axis: a.distribute, ...at }] as Step]),
        ];
      },
    },
    {
      name: "set_mask",
      description: "Show only part of a picture: a shape, a drawn path, or another clip's alpha or brightness (matte). On an adjustment clip it limits the grade and effects to that part. x, y, width and height are fractions of the picture, from its center; feather softens the edge, invert keeps the outside; shape none removes it. matte cuts the clip to a title or shape (video inside big letters).",
      input: wide("set_mask", { matte: part("set_track_matte", "Show the clip only where another clip's picture is") }, ["clip_ids"]),
      steps: (a) => (a.matte === undefined ? null : [
        ...(Object.keys(omit(a, "clip_ids", "matte")).length ? [["mask", "set_mask", omit(a, "matte")] as Step] : []),
        ...each(a, (clip_id) => ["matte", "set_track_matte", { clip_id, ...(a.matte as Args) }]),
      ]),
    },
    {
      name: "add_text",
      description: "Add a title or any text above everything, for start and duration in seconds. role sizes, places and colors it from the brand (headline, subhead, body, label, cta, badge) and style sets anything else; x and y are offsets from the canvas center in fractions (y 0.35 is near the bottom). Long lines wrap inside the safe area. anchor pins it to a point of a clip's picture, following its zooms. counter makes it count a number where the text holds {n}. Then set_animation for its in and out.",
      input: wide("add_text", { counter: part("set_counter", "Count from one number to another where the text holds {n}, e.g. text \"{n}+ users\"", "off") }),
      steps: (a) => (a.counter === undefined ? null : [["text", "add_text", omit(a, "counter")], ["counter", "set_counter", { clip_id: MADE, ...(a.counter as Args) }]]),
    },
    {
      name: "set_text",
      description: "Change text clips' words, style, word art or counter. text needs exactly one clip; style changes only the fields given and works on many. word_art gives a ready look, keeping words, size and place.",
      input: wide("set_text", { word_art: { ...old("apply_word_art").properties!.name, description: "A Word art look (list_catalog text_templates)" }, counter: part("set_counter", "Count a number where the text holds {n}; off: true stops it") }),
      steps: (a) => {
        if (!has(a, "word_art", "counter")) return null;
        const own = omit(a, "word_art", "counter");
        return [
          ...(a.word_art === undefined ? [] : [["word_art", "apply_word_art", { clip_ids: a.clip_ids ?? [a.clip_id], name: a.word_art }] as Step]),
          ...(has(own, "text", "style") ? [["text", "set_text", own] as Step] : []),
          ...(a.counter === undefined ? [] : each(a, (clip_id) => ["counter", "set_counter", { clip_id, ...(a.counter as Args) }])),
        ];
      },
    },
    {
      name: "set_caption_look",
      description: "Restyle every caption at once: a look, place and size, words to color, or a misheard word to fix. look is a built-in style (pop for shorts); y, x, size, maxWidth and style adjust it. highlight_words makes the words that carry the point stand out wherever they are said. replace_text corrects what speech recognition misheard. Words and timings stay. Example: {\"look\": \"pop\", \"y\": -0.2, \"highlight_words\": {\"words\": [\"free\"]}}.",
      input: wide("set_caption_look", { highlight_words: whole("highlight_words", "Style chosen words in every caption (default color yellow)"), replace_text: whole("replace_caption_text", "Find and replace in every caption") }),
      steps: (a) => {
        if (!has(a, "highlight_words", "replace_text")) return null;
        const own = omit(a, "highlight_words", "replace_text");
        return [
          ...(a.replace_text === undefined ? [] : [["replace_text", "replace_caption_text", a.replace_text as Args] as Step]),
          ...(Object.keys(own).length ? [["look", "set_caption_look", own] as Step] : []),
          ...(a.highlight_words === undefined ? [] : [["highlight_words", "highlight_words", a.highlight_words as Args] as Step]),
        ];
      },
    },
    {
      name: "set_brand",
      description: "Save the brand's colors, fonts, logos and tagline, and put them on clips. add_text's role, add_ad_element and apply_to all draw from it, so set it before any title. Only what is given changes; reset true starts it over. apply_to restyles titles or solid color clips already made.",
      input: wide("set_brand", { apply_to: whole("apply_brand", "Restyle these clips with the brand; role gives a title that role's whole look") }),
      steps: (a) => (a.apply_to === undefined ? null : [...(Object.keys(a).length > 1 ? [["brand", "set_brand", omit(a, "apply_to")] as Step] : []), ["apply_to", "apply_brand", a.apply_to as Args]]),
    },
    {
      name: "add_effect",
      description: "Put an effect on a picture or an adjustment clip; type none takes every effect off. params override the effect's defaults (list_catalog effects has each one's, with ranges). Keep a flash at 3 a second or slower: faster can trigger seizures (WCAG 2.3.1).",
      input: wide("add_effect", { type: { ...old("add_effect").properties!.type, enum: [...old("add_effect").properties!.type.enum!, "none"] } }),
      steps: (a) => (a.type === "none" ? [["none", "edit_effects", { ...omit(a, "type"), action: "clear" }]] : null),
    },
    {
      name: "set_transition",
      description: "Put a transition on the cut after a clip, after several, or on every cut. The next clip must touch it; type none removes it. every_cut covers the main track, keeping transitions already there unless replace is true, and says which cuts it skipped and why.",
      input: wide("set_transition", { clip_ids: ids("Several clips instead of clip_id: the clip before each cut"), every_cut: bool("Every cut on the main track instead"), audio: bool("every_cut: crossfade the sound too"), replace: bool("every_cut: replace the transitions already there") }, ["type"]),
      steps: (a) => {
        if (a.every_cut !== true) {
          if (has(a, "audio", "replace")) throw new Error("audio and replace go with every_cut: true (set_crossfade softens one sound join)");
          if (!has(a, "clip_id", "clip_ids")) throw new Error("give clip_id or clip_ids (the clip before each cut), or every_cut: true");
          return a.clip_ids === undefined ? null : each(a, (clip_id) => ["clip_ids", "set_transition", { ...omit(a, "clip_ids", "every_cut"), clip_id }]);
        }
        const { type, duration, replace } = a;
        return [["every_cut", "apply_default_transitions", { ...omit(a, "every_cut", "audio"), type, ...(duration === undefined ? {} : { duration }), ...(replace === undefined ? {} : { replace }), kind: a.audio ? "both" : "video" }]];
      },
    },
  ];
}

/** A widened tool's description: what it does now, then, where the tool
 * had more to say than that, all it said before. */
export const inFull = (now: string, before = "") => (before.length > 300 ? `${now}\n\n${before}` : now);

export interface MergeContext {
  /** Run a command inside another, with an agent's linkage when one asked (commands.ts). */
  run(p: Project, name: string, args: unknown, report?: CommandReport): Project;
  validate(value: unknown, schema: JsonSchema): string[];
  fail(message: string): Error;
}

/** Add the merged commands to the registry, widening the ones that keep
 * their name. Answers those as they were, for a model that needs the short
 * schemas (the in-app assistant). */
export function mergeCommands(commands: Command[], ctx: MergeContext): Map<string, Command> {
  const base = new Map(commands.map((c) => [c.name, c]));
  const clipIds = (p: Project) => p.tracks.flatMap((t) => t.clips.map((c) => c.id));
  const words = (e: unknown) => (e instanceof Error ? e.message : String(e));
  const plain = new Map<string, Command>();
  for (const m of definitions((name) => base.get(name)!.input)) {
    const was = base.get(m.name);
    const command: Command = {
      name: m.name,
      description: inFull(m.description, was?.description),
      input: m.input,
      run(p, a, report) {
        let steps: Step[] | null;
        try {
          steps = m.steps(a);
        } catch (e) {
          throw ctx.fail(words(e));
        }
        if (!steps) {
          const errs = ctx.validate(a, was!.input);
          if (errs.length) throw ctx.fail(`${errs.join("; ")} (${m.name} also takes ${Object.keys(m.input.properties!).filter((k) => !was!.input.properties![k]).join(", ")})`);
          return was!.run(p, a, report);
        }
        if (!steps.length) throw ctx.fail(`give at least one of ${Object.keys(m.input.properties!).filter((k) => k !== "clip_ids").join(", ")}`);
        const before = new Set(clipIds(p));
        return steps.reduce((q, [part, name, args]) => {
          try {
            return ctx.run(q, name, args.clip_id === MADE ? { ...args, clip_id: clipIds(q).find((id) => !before.has(id)) } : args, report);
          } catch (e) {
            throw ctx.fail(`${part}: ${words(e)}`);
          }
        }, p);
      },
    };
    if (was) {
      plain.set(m.name, was);
      commands[commands.indexOf(was)] = command;
    } else commands.push(command);
  }
  return plain;
}

// ---- merges that reach the app's own tools --------------------------------------

export interface Route {
  name: string;
  description: string;
  inputSchema: JsonSchema;
  /** The tool a call stands for and its arguments, with the words that
   * chose it (for an error); null: the tool's own work. */
  to(a: Args, project: () => Project): [tool: string, args: Args, how: string] | null;
}

export function appRoutes(old: (name: string) => JsonSchema): Route[] {
  const p = (name: string) => old(name).properties!;
  const wide = (name: string, more: Props, required = old(name).required ?? []) => obj({ ...p(name), ...more }, required);
  const wait = p("remove_silences").wait;
  return [
    {
      name: "describe_project",
      description: "Read the timeline: tracks, clips, media and markers with their ids and seconds. Call it first, and after edits you need the whole picture of. Ask for less on a long project: clips false gives the tracks alone; clip_ids, track_ids or start and end narrow it; fields keeps only the clip fields named ([\"text\"] for captions as words and times). query (or kind) finds clips by their words, name or media instead, inside compound clips too, as short rows. Example: {\"clip_ids\": [\"c_12\"]}.",
      inputSchema: wide("describe_project", { query: p("find_clips").query, kind: p("find_clips").kind, limit: { ...p("find_clips").limit, description: "With query or kind: most rows (default 50)" } }),
      to: (a) => {
        if (!has(a, "query", "kind", "limit")) return null;
        const tracks = a.track_ids as string[] | undefined;
        if (tracks && tracks.length !== 1) throw new Error("query and kind search every track, or one: give one track id in track_ids");
        // Rows are short already: what narrows the timeline's own answer is no part of a search.
        return ["find_clips", { ...omit(a, "track_ids", "fields", "clips", "clip_ids"), ...(tracks ? { track_id: tracks[0] } : {}) }, "with query or kind"];
      },
    },
    {
      name: "open_project",
      description: "Open a saved project by id or name, or a project or timeline file; with neither, list the saved projects. The open project is saved first. file takes a project .json, or an .otio, .fcpxml or .xml timeline from another editor. Answers a summary; describe_project has the timeline.",
      inputSchema: wide("open_project", { file: str("Path of a .json project, or an .otio, .fcpxml or .xml timeline") }, []),
      to: (a) => {
        if (a.project !== undefined && a.file !== undefined) throw new Error("give project or file, not both");
        if (a.file !== undefined) return /\.json$/i.test(String(a.file)) ? ["open_project_file", { path: a.file }, "with file"] : ["import_timeline", { file: a.file }, "with file"];
        return a.project === undefined ? ["list_projects", {}, "with nothing given"] : null;
      },
    },
    {
      name: "get_shot_log",
      description: "Read what analyze_footage saw: the log of one video, a search over every analyzed video, or one moment looked at closely. asset_id (or clip_id) with from and to reads the time-coded picture, on-screen text, cuts, sound and words heard; detail brief skims a long one. query searches actions and on-screen text. time, with an optional question, looks at that source second again. Desktop app only.",
      inputSchema: wide("get_shot_log", { query: { ...p("find_shots").query, description: "Search instead of read: words for an action or on-screen text; \"quoted\" phrases must match. Without asset_id, every analyzed video" }, limit: { ...p("find_shots").limit, description: "With query: most matches (default 10)" }, time: { ...p("describe_moment").time, description: "Look closely at this source second instead" }, question: { ...p("describe_moment").question, description: "With time: what to ask about it" }, span: { ...p("describe_moment").span, description: "With time: seconds before and after it (default 1)" }, wait: p("describe_moment").wait }),
      to: (a) => {
        if (a.query !== undefined) return ["find_shots", omit(a, "wait"), "with query"];
        return has(a, "time", "question", "span") ? ["describe_moment", a, "with time"] : null;
      },
    },
    {
      name: "generate_music",
      description: "Compose, render and place original music fitted to a length, or to sections that land on given seconds. Made on this computer, royalty-free, about 10-15 s for a minute. sections names the form ({name: \"drop\", at: 8}, {name: \"outro\", end_at: 56}; intro, verse, build, drop, breakdown, outro) and the tempo bends to land them. Answers the cue sheet in timeline seconds: bpm, bars, sections, drops, final_hit, cut_points, and the clip. plan_only answers it without making anything: try a form, then call again with the seed it names. For a bed under talk: no drop, fx false. The same arguments and seed give the same music.",
      inputSchema: wide("generate_music", { plan_only: bool("Answer the cue sheet without making the music") }),
      to: (a) => (a.plan_only === true ? ["plan_music", omit(a, "plan_only", "loudness", "stems", "place", "markers", "name"), "with plan_only"] : a.plan_only === undefined ? null : ["generate_music", omit(a, "plan_only"), "with plan_only"]),
    },
    {
      name: "analyze_music",
      description: "Hear a song: its tempo, bars, sections and drops in timeline seconds, placed as markers when asked. Then cut_to_beats, add_beat_hits and fit_music work from them. confidence says how sure it is. When it is wrong, or you know the song, correct: true keeps your bpm, first_downbeat and cues (in the file's own seconds) as the song's grid without listening again; without correct they are hints for this one reading. The markers follow the clip through later edits. Example: {\"clip_id\": \"c_3\", \"markers\": [\"bars\", \"drop\"]}.",
      inputSchema: wide("analyze_music", { correct: bool("Keep the given bpm, first_downbeat and cues as the song's grid, without listening") }),
      to: (a) => {
        if (a.correct !== true) return a.correct === undefined ? null : ["analyze_music", omit(a, "correct"), "with correct"];
        const { cues, ...rest } = omit(a, "correct", "detail");
        return ["set_music_grid", { ...rest, ...(cues === undefined ? {} : { sections: cues }) }, "with correct"];
      },
    },
    {
      name: "auto_captions",
      description: "Hear the speech on the timeline and caption it, or place captions you already have. words_per_caption 2 or 3 with look pop suits a short; left out, captions are whole readable lines. captions ([{start, end, text}], timeline seconds) places those instead of listening. Existing captions are replaced unless replace is false. detail full answers every caption. Fix a misheard name with set_caption_look replace_text.",
      inputSchema: wide("auto_captions", { captions: { ...p("add_captions").captions, description: "Captions to place as they are, instead of listening" } }),
      to: (a) => {
        if (a.captions === undefined) return null;
        // The two tools' defaults differed; one tool has one.
        return ["add_captions", { ...omit(a, "wait"), replace: a.replace ?? true }, "with captions"];
      },
    },
    {
      name: "remove_background",
      description: "Cut the subject out of its background: by looking (people and objects), or by keying out one color such as a green screen, or the dark or bright part. With clip_id alone a model on this computer makes a matte for every frame of a video (seconds to minutes; the first run downloads it). color (or similarity, smoothness, spill) keys that color out instead, at once; luma keys out black (smoke, sparks, ink filmed on black) or, with invert, white paper. enabled false turns any of them off, true back on.",
      inputSchema: wide("remove_background", { ...omit(p("set_chroma_key"), "clip_ids", "enabled") as Props, color: { ...p("set_chroma_key").color, description: "Key this color out instead (#00b140 is studio green)" }, luma: obj(omit(p("set_luma_key"), "clip_ids") as Props, [], "Key out the dark part instead, or with invert the bright part; {} takes the defaults"), enabled: bool("Turn the cutout or key off, or back on") }),
      to: (a, project) => {
        const { clip_id, ...rest } = omit(a, "wait"), clip_ids = [clip_id];
        const color = has(rest, "color", "similarity", "smoothness", "spill");
        if (color && rest.luma !== undefined) throw new Error("color and luma are two keys: call once for each (a clip can have both)");
        if (color) return ["set_chroma_key", { clip_ids, ...rest }, "with color"];
        if (rest.luma !== undefined) return ["set_luma_key", { clip_ids, enabled: a.enabled ?? true, ...(rest.luma as Args) }, "with luma"];
        if (a.enabled === undefined) return null;
        const clip = project().tracks.flatMap((t) => t.clips).find((c) => c.id === clip_id) as Partial<Record<"chromaKey" | "lumaKey" | "cutout", { enabled: boolean }>> | undefined;
        // Whatever is not already so: a clip can have a cutout and both keys.
        const change = ([["set_background_removal", clip?.cutout], ["set_chroma_key", clip?.chromaKey], ["set_luma_key", clip?.lumaKey]] as const).filter(([, part]) => part && part.enabled !== a.enabled).map(([command]) => ({ command, args: { clip_ids, enabled: a.enabled } }));
        if (change.length > 1) return ["batch", { commands: change }, "with enabled"];
        if (change.length) return [change[0].command, change[0].args, "with enabled"];
        if (clip?.cutout || a.enabled === false) return ["set_background_removal", { clip_ids, enabled: a.enabled }, "with enabled"];
        return ["remove_background", omit(a, "enabled"), "with enabled"];
      },
    },
    {
      name: "apply_layout",
      description: "Arrange 2 to 4 overlapping visual clips in input order: side by side, stacked, a grid, or picture in picture (the first clip full frame, the others as cards above it). fit cover (default) fills each cell, cropping the picture; contain shows the whole picture in it, over background. follow_subjects finds the person or action in each picture and keeps it in its cell as it moves; focus names the points yourself. The clips move to Layout tracks directly above the highest of their tracks, so titles above them stay on top; their transform, crop, mask and animations are reset. One undo step.",
      inputSchema: wide("apply_layout", { follow_subjects: bool("Find the subject of each video or picture on this computer (seconds) and keep it in its cell, following it as it moves, instead of showing the picture's middle. Finds focus itself; with fit cover and animate none"), wait }),
      to: (a) => {
        if (!a.follow_subjects) return null;
        if (has(a, "focus", "background") || a.fit === "contain" || (a.animate ?? "none") !== "none") throw new Error("follow_subjects finds each cell's focus itself, with fit cover and animate none: leave focus, background, fit and animate out");
        return ["layout_on_subjects", omit(a, "follow_subjects", "focus", "fit", "animate"), "with follow_subjects"];
      },
    },
    {
      name: "sync_audio",
      description: "Line a separately recorded sound up with its video by listening, or put it at a known offset. clip_id moves (the sound, or a second camera's video on a track above the main one, for switch_angles); video_clip_id is what it lines up with. offset places it without listening. Answers the offset and a confidence, and refuses when the sounds do not match.",
      inputSchema: wide("sync_audio", { offset: { ...p("sync_to_clip").offset, description: "Do not listen: clip_id's source seconds minus video_clip_id's for the same moment (0 for a clip's own detached sound)" } }),
      to: (a) => {
        if (a.offset === undefined) return null;
        if (a.video_clip_id === undefined) throw new Error("offset needs video_clip_id: the clip it lines up with");
        const { video_clip_id, mute_camera, ...rest } = omit(a, "wait");
        return ["sync_to_clip", { ...rest, to_clip_id: video_clip_id, ...(mute_camera === undefined ? {} : { mute_reference: mute_camera }) }, "with offset"];
      },
    },
    {
      name: "pin_to_footage",
      description: "Pin titles, shapes or stickers to a clip's picture. anchor holds them to a fixed point of it, so they ride its zooms and pans (a label on a screen recording). follow tracks a moving subject on this computer and keeps one clip beside it (size and turn: growing and turning with it too), or with mask one of its masks on it, sized and turned with it (a blur that stays on a face); keyed in the answer names the numbers that got keyframes, and cut_at the second a cut or dissolve ended the shot at: follow again from there, or from next_at if given, for the next one. none unpins them where they are.",
      inputSchema: obj({ clip_ids: ids("The clips to pin (follow takes one)"), anchor: p("set_anchor").anchor, follow: obj({ box: p("track_motion").box, at: { ...p("track_motion").at, description: "Timeline seconds where box is drawn; default the playhead" }, video_clip_id: { ...p("track_motion").video_clip_id, description: "The video with the subject; default the one under the clip" }, mask: p("track_motion").mask, size: p("track_motion").size, turn: p("track_motion").turn }, [], "Track a moving subject to the end of the clip"), none: p("set_anchor").none, wait }, ["clip_ids"]),
      to: (a) => {
        const { clip_ids, follow, wait, ...rest } = a;
        if (follow === undefined) return ["set_anchor", { clip_ids, ...rest }, "with anchor or none"];
        if ((clip_ids as string[]).length !== 1) throw new Error("follow tracks the subject for one clip at a time: call it once for each");
        return ["track_motion", { clip_id: (clip_ids as string[])[0], ...rest, ...(follow as Args), ...(wait === undefined ? {} : { wait }) }, "with follow"];
      },
    },
    {
      name: "clean_up_clip",
      description: "Repair one clip by measuring it: the noise behind a voice, camera shake, light that flickers, or exposure and white balance. fix noise (sound) takes strength, and remove (steady for music and other sounds that are not speech; voice keeps the background instead), shake (shift, roll and zoom; a meant pan or push-in stays) takes level (off removes it), flicker (mains light, a time lapse) evens brightness that pumps and leaves fades, cuts and flashes, exposure reads the frame at the playhead and sets the clip's basic sliders. Grain in the picture is set_picture noise_reduction.",
      inputSchema: obj({ clip_id: str("The clip"), fix: str("What to repair", "noise", "shake", "flicker", "exposure"), strength: { ...p("reduce_noise").strength, description: "noise: 0.5 gentle, 0.75 default, 1 strong" }, remove: { ...p("reduce_noise").remove, description: "noise: background (default) leaves only the voice; voice leaves only the background; steady takes out only hiss and hum" }, level: { ...p("stabilize_clip").level, description: "shake: how strongly to smooth (default recommended)" }, off: { ...p("deflicker_clip").off, description: "flicker: true removes the correction" }, wait }, ["clip_id", "fix"]),
      to: (a) => [{ noise: "reduce_noise", shake: "stabilize_clip", flicker: "deflicker_clip", exposure: "auto_adjust" }[String(a.fix)]!, omit(a, "fix"), `with fix ${String(a.fix)}`],
    },
    {
      name: "preview_frames",
      description: "Look at the edit as the export draws it: many moments on one sheet, one moment large, or consecutive frames of a stretch. With nothing given, the middle of every shot (up to 24), with the times shown. times picks the moments. at shows one large, for small type and detail. start (and end, fps) shows movement: frames in a row with the cuts and beat markers in that stretch.",
      inputSchema: wide("preview_frames", { at: { ...p("preview_frame").at, description: "One moment, large (timeline seconds)" }, max_width: { ...p("preview_frame").max_width, description: "With at: pixels wide, default 640" }, start: { ...p("preview_motion").start, description: "A stretch to look at frame after frame, from here" }, end: { ...p("preview_motion").end, description: "With start: its end; default start + 2" }, fps: { ...p("preview_motion").fps, description: "With start: frames a second, default 8, at most 36 frames in all" } }),
      to: (a) => {
        if (has(a, "at", "max_width")) return ["preview_frame", a, "with at"];
        return has(a, "start", "end", "fps") ? ["preview_motion", a, "with start"] : null;
      },
    },
    {
      name: "export_video",
      description: "Export the open project, one frame of it, or several projects, and answer the file paths. No dialog: files go to the user's Videos folder, or folder. loudness -14 suits online video. An existing file is kept (the new one is numbered) unless replace is true with folder. format mp3, m4a or wav is the sound alone; prores, prores4444 and dnxhr are masters for another editor. transparent leaves the background out (prores4444, webm). queue true answers at once and exports after those before it. captions burn (default), srt (a file beside it), both or none. frame_at with format png or jpg writes that frame: a cover. project_ids exports saved projects (ratios adds shapes; [] for all create_clips made). Other shapes and lengths of the open project are export_versions. Long exports answer a job: follow it with job_status.",
      inputSchema: wide("export_video", { format: { ...p("export_video").format, enum: [...p("export_video").format.enum!, ...p("export_frame").format.enum!], description: "Default mp4 (H.264 + AAC); mp3, m4a and wav are sound only; prores, prores4444 and dnxhr are masters (.mov, desktop); png and jpg go with frame_at" }, frame_at: { ...p("export_frame").at, description: "Export only the frame at this timeline second, as a picture (png by default)" }, project_ids: { ...p("export_projects").project_ids, description: "Export these saved projects instead of the open one; [] for the ones create_clips made this session" }, ratios: { ...p("export_projects").ratios, description: "With project_ids: more shapes of each" } }),
      to: (a) => {
        const { frame_at, project_ids, ...rest } = a;
        if (frame_at !== undefined && project_ids !== undefined) throw new Error("give frame_at or project_ids, not both");
        if (frame_at !== undefined) return ["export_frame", { at: frame_at, ...rest }, "with frame_at"];
        if (a.format === "png" || a.format === "jpg") throw new Error(`format ${a.format} needs frame_at: the timeline second to export as a picture`);
        if (project_ids !== undefined) return ["export_projects", { ...omit(rest, "queue"), ...((project_ids as string[]).length ? { project_ids } : {}) }, "with project_ids"];
        if (a.ratios !== undefined) throw new Error("ratios goes with project_ids; export_versions exports the open project in other shapes");
        return null;
      },
    },
  ];
}
