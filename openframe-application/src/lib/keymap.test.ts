import { describe, expect, it } from "vitest";
import { bindChord, buildIndex, chordOf, chordText, DEFAULT_KEYMAP, differing, focusKeeps, usersOf, withChanges, type ActionId, type Focused } from "./keymap";
import { KEYMAP_PRESETS, presetOf } from "./keymapPresets";

/** The actions a preset leaves without a key: that editor uses the key for
 * something else. Each has a button or a menu item. */
const NO_KEY: Record<string, ActionId[]> = {
  premiere: ["togglePreviewAxis"],
  finalcut: ["liftRange", "extractRange"],
  resolve: ["selectNextEdit", "selectPrevEdit"],
  vegas: ["duplicate", "toolSlide", "togglePreviewAxis"],
};

const ev = (key: string, code: string, mods: Partial<Record<"ctrlKey" | "metaKey" | "altKey" | "shiftKey", boolean>> = {}) => ({
  key,
  code,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
});

describe("chordOf", () => {
  it("names letters by physical key so Shift does not change them", () => {
    expect(chordOf(ev("B", "KeyB", { ctrlKey: true }), false)).toBe("Mod+B");
    expect(chordOf(ev("Z", "KeyZ", { ctrlKey: true, shiftKey: true }), false)).toBe("Mod+Shift+Z");
    expect(chordOf(ev("+", "Equal", { ctrlKey: true, shiftKey: true }), false)).toBe("Mod+Shift+=");
  });
  it("maps Cmd to Mod on a Mac and keeps Ctrl distinct", () => {
    expect(chordOf(ev("b", "KeyB", { metaKey: true }), true)).toBe("Mod+B");
    expect(chordOf(ev("b", "KeyB", { ctrlKey: true }), true)).toBe("Ctrl+B");
  });
  it("names space", () => {
    expect(chordOf(ev(" ", "Space"), false)).toBe("Space");
  });
});

describe("defaults", () => {
  it("bind no chord twice", () => {
    const seen = new Map<string, string>();
    for (const [id, chords] of Object.entries(DEFAULT_KEYMAP)) {
      for (const c of chords) {
        expect(seen.get(c), `${c} bound to ${seen.get(c)} and ${id}`).toBeUndefined();
        seen.set(c, id);
      }
    }
    expect(buildIndex(DEFAULT_KEYMAP).get("Mod+B")).toBe("split");
  });
  it("read per platform", () => {
    expect(chordText("Mod+Shift+Z", false)).toBe("Ctrl+Shift+Z");
    expect(chordText("Mod+Shift+Z", true)).toBe("⌘⇧Z");
  });
});

describe("custom shortcuts", () => {
  it("rebinds a chord, taking it from its old action, and drops no-op changes", () => {
    const changes = bindChord({}, "freeze", "Mod+B");
    const map = withChanges(changes);
    expect(map.freeze).toEqual(["Mod+B"]);
    expect(map.split).toEqual(["Mod+K"]);
    expect(usersOf(map, "Mod+B")).toEqual(["freeze"]);
    // Back to the default: freeze's change goes, and split has its key again.
    const back = bindChord(changes, "freeze", "Alt+F");
    expect(back).toEqual({});
    expect(withChanges(back).split).toEqual(["Mod+B", "Mod+K"]);
    expect(withChanges(bindChord({}, "split", null)).split).toEqual([]);
  });
  it("takes a chord back from the viewer's own earlier choice", () => {
    const twice = bindChord(bindChord({}, "freeze", "Mod+B"), "split", "Mod+B");
    const map = withChanges(twice);
    expect([map.freeze, map.split]).toEqual([[], ["Mod+B"]]);
  });
  it("ignores unreadable saved changes", () => {
    expect(withChanges({ split: "Mod+B", nope: ["X"], freeze: ["F"] }).split).toEqual(DEFAULT_KEYMAP.split);
    expect(withChanges({ freeze: ["F"] }).freeze).toEqual(["F"]);
    expect(withChanges(null)).toEqual(DEFAULT_KEYMAP);
  });
});

describe("presets of other editors (ADR-172)", () => {
  const mods = ["Mod", "Alt", "Shift"];
  for (const p of KEYMAP_PRESETS) {
    it(`${p.label}: no chord twice, all as a key press writes them, none lost unsaid`, () => {
      const map = withChanges(p.keys);
      const chords = Object.values(map).flat();
      expect(chords.filter((c, i) => chords.indexOf(c) !== i)).toEqual([]);
      for (const c of chords) {
        const parts = c.split("+");
        const key = parts.pop()!;
        // A chord in another order, or a lowercase letter, would never match.
        expect(parts, c).toEqual(mods.filter((m) => parts.includes(m)));
        expect(key, c).toMatch(/^([A-Z0-9=\-/[\].,;'`\\]|F\d+|Num\d|Space|Enter|Escape|Delete|Backspace|Insert|Home|End|Arrow(Left|Right|Up|Down))$/);
      }
      expect((Object.keys(map) as ActionId[]).filter((id) => !map[id].length)).toEqual(NO_KEY[p.id] ?? []);
    });
  }
  it("keeps the viewer's own keys on top, whatever preset is under them", () => {
    const premiere = withChanges(presetOf("premiere").keys);
    expect([premiere.toolSelect, premiere.toolBlade, premiere.toggleClipEnabled]).toEqual([["V"], ["C"], ["Shift+E"]]);
    const own = bindChord({}, "freeze", "V", premiere);
    const map = withChanges(own, premiere);
    expect([map.freeze, map.toolSelect]).toEqual([["V"], []]);
    // The same change over OpenFrame's keys takes V from what has it there.
    expect(withChanges(own).toolSelect).toEqual(["A"]);
    expect(withChanges(own).toggleClipEnabled).toEqual([]);
    expect(differing(premiere, DEFAULT_KEYMAP)).toContain("toolSelect");
    expect(presetOf("gone").id).toBe("openframe");
  });
  it("tells the keypad's digits from the row's", () => {
    expect(chordOf(ev("1", "Numpad1"), false)).toBe("Num1");
    expect(chordOf(ev("1", "Digit1"), false)).toBe("1");
    expect(chordOf(ev("End", "Numpad1"), false)).toBe("End");
  });
});

describe("focusKeeps", () => {
  const at = (kind: Focused["kind"], keyboard = true): Focused => ({ kind, keyboard });
  const space = ev(" ", "Space");
  it("lets Space press a button, switch, checkbox or menu item the keyboard reached (ADR-111)", () => {
    // It played the timeline instead: a switch reached with Tab never toggled.
    expect(focusKeeps(space, at("control"))).toBe(true);
    expect(focusKeeps(space, at("dropdown"))).toBe(true);
    // The play chord still plays from the timeline, the viewer and the page.
    expect(focusKeeps(space, at("none"))).toBe(false);
    expect(focusKeeps(space, at("none", false))).toBe(false);
    // A slider keeps its arrows, not Space: adjust, then play (UX-06).
    expect(focusKeeps(space, at("slider"))).toBe(false);
    expect(focusKeeps(ev("ArrowLeft", "ArrowLeft"), at("slider"))).toBe(true);
    // A link is pressed by Enter; Space would only scroll.
    expect(focusKeeps(space, at("link"))).toBe(false);
  });
  it("still plays after a click left a button focused, as CapCut does", () => {
    expect(focusKeeps(space, at("control", false))).toBe(false);
    expect(focusKeeps(space, at("dropdown", false))).toBe(false);
  });
  it("gives chords with Space to the app, and every key to a text field", () => {
    expect(focusKeeps(ev(" ", "Space", { ctrlKey: true, shiftKey: true }), at("control"))).toBe(false);
    expect(focusKeeps(ev(" ", "Space", { shiftKey: true }), at("control"))).toBe(false);
    expect(focusKeeps(space, at("text"))).toBe(true);
    expect(focusKeeps(ev("Escape", "Escape"), at("text", false))).toBe(true);
    expect(focusKeeps(ev("b", "KeyB", { ctrlKey: true }), at("text"))).toBe(true);
  });
  it("lets Enter press a focused control or link however it got focus, and leaves other keys to the app", () => {
    expect(focusKeeps(ev("Enter", "Enter"), at("control", false))).toBe(true);
    expect(focusKeeps(ev("Enter", "Enter"), at("link"))).toBe(true);
    expect(focusKeeps(ev("Enter", "Enter"), at("none"))).toBe(false);
    expect(focusKeeps(ev("Delete", "Delete"), at("control"))).toBe(false);
    expect(focusKeeps(ev("ArrowLeft", "ArrowLeft", { ctrlKey: true }), at("dropdown"))).toBe(false);
  });
});
