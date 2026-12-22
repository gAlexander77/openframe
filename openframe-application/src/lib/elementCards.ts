// The library's cards for the short-form elements (lib/elements.ts,
// ADR-154): what each adds with one click, as its command and sample
// words, and the clips its preview draws, which are the element's own.

import type { Chat, Made } from "./elements";
import { addBeforeAfter, addChat, addNameCard, addRankedList, addSocialCard, CARD_KINDS, CARD_LABELS, type CardKind } from "./elements";
import { createColorClip, createProject, createTrack, clipForAsset } from "./project/defaults";
import type { Asset, Clip, Project } from "./project/types";

const CARD_WORDS: Record<CardKind, Record<string, string>> = {
  comment: { name: "Maya", text: "Wait, how did you do that?", likes: "1.2K", time: "2h" },
  post: { name: "Maya Torres", handle: "@maya", text: "Day one of building this in public.", likes: "4.8K", time: "9:41" },
  notification: { name: "New order", text: "Someone in Lisbon just bought one", time: "now" },
  message: { name: "Sam", text: "You have to see this", time: "now" },
  search: { text: "how to edit videos" },
};

const CHAT: Pick<Chat, "messages" | "name"> = { name: "Sam", messages: [{ from: "them", text: "Is it done?" }, { from: "me", text: "Almost" }, { from: "me", text: "Look at this" }, { from: "them", text: "No way" }] };
const LIST = { title: "Top 3 places", items: [{ text: "First place" }, { text: "Second place" }, { text: "Third place" }] };
const NAME = { name: "Ana Ruiz", role: "Founder" };

export interface ElementCard {
  label: string;
  command: string;
  /** Sample arguments; the clip and time are filled in where it lands. */
  args: Record<string, unknown>;
  /** The frame of the preview (30 a second) that shows it best. */
  still: number;
}

export const ELEMENT_CARDS: Record<string, ElementCard> = {
  ...Object.fromEntries(CARD_KINDS.map((k) => [k, { label: `${CARD_LABELS[k]}${k === "search" ? "" : " card"}`, command: "add_social_card", args: { kind: k, ...CARD_WORDS[k] }, still: k === "search" ? 50 : 20 }])),
  chat: { label: "Text conversation", command: "add_chat", args: { ...CHAT }, still: 110 },
  ranked: { label: "Ranked list", command: "add_ranked_list", args: { ...LIST, order: "down", style: "ranked" }, still: 110 },
  name_card: { label: "Freeze-frame name", command: "add_name_card", args: { ...NAME }, still: 24 },
  before_after: { label: "Before and after", command: "add_before_after", args: {}, still: 60 },
};

/** The clips a card's preview draws over the sample scene, on a 16:9 frame:
 * the element built for real, less the footage it is laid over. */
export function elementPreview(id: string): Clip[] {
  const p = createProject({ width: 1920, height: 1080, fps: { num: 30, den: 1 } });
  const shot = (key: string): Asset => ({ id: key, kind: key === "shot" ? "video" : "image", name: key, src: key, duration: 10, width: 1920, height: 1080, hasVideo: true, hasAudio: false });
  const made = (q: Project, r: Made) => r.project.tracks.flatMap((t) => t.clips).filter((c) => r.clipIds.includes(c.id)).sort((a, b) => r.clipIds.indexOf(a.id) - r.clipIds.indexOf(b.id)).filter((c) => !q.tracks[0].clips.length || c.type !== "video");
  if (id === "chat") return made(p, addChat(p, { ...CHAT, start: 0 }));
  if (id === "ranked") return made(p, addRankedList(p, { ...LIST, start: 0, order: "down", style: "ranked" }));
  if (id === "name_card") {
    const a = shot("shot"), clip = clipForAsset(a, 0, p.fps);
    const q = { ...p, assets: [a], tracks: [{ ...createTrack("video", "Main", true), clips: [clip] }] };
    return made(q, addNameCard(q, { clipId: clip.id, at: 0, duration: 60, ...NAME }));
  }
  if (id === "before_after") {
    const q = { ...p, assets: [shot("before"), shot("after")] };
    // The sample scene has one picture: the after side is a tint over it,
    // with the wipe's own mask, line and keys.
    return made(q, addBeforeAfter(q, { before: "before", after: "after" })).flatMap((c): Clip[] => {
      if (c.type !== "image") return [c];
      return c.mask ? [{ ...createColorClip("#2a2f6b", c.start, c.duration), opacity: 0.62, mask: c.mask, border: c.border, keyframes: c.keyframes }] : [];
    });
  }
  return made(p, addSocialCard(p, { kind: id as CardKind, ...(CARD_WORDS[id as CardKind] as { text: string }), start: 0 }));
}
