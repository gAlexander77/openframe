import { expect, it } from "vitest";
import { wholeWords, type Word } from "./captions";
import { findSaid } from "./footageSearch";

const say = (text: string, at = 0): Word[] => text.split(" ").map((t, i) => ({ text: ` ${t}`, start: at + i * 0.4, end: at + i * 0.4 + 0.35 }));
const talk = { asset: "talk", words: [...say("We start with the plan. The budget is the hard part."), ...say("Then the team edited the film.", 20), ...say("And the rest of the day went to the lights, the sound and the set.", 30)] };
const charla = { asset: "charla", words: say("Buenos días a todos. El presupuesto es la parte difícil.") };
const found = (query: string, files = [talk, charla]) => findSaid(files, query).map((x) => `${x.asset} ${x.said}`);

it("finds the sentence, with where it is said", () => {
  expect(findSaid([talk], "budget")).toEqual([{ asset: "talk", start: 2, end: expect.closeTo(4.35, 1), said: "The budget is the hard part.", score: 1 }]);
});

it("searches while it is typed, without accents, and by a word's beginning", () => {
  expect(found("budg")).toEqual(["talk The budget is the hard part."]);
  expect(found("dias")).toEqual(["charla Buenos días a todos."]);
  expect(found("editing")).toEqual(["talk Then the team edited the film."]);
});

it("a question's small words neither find nor hide the word that matters", () => {
  expect(found("the budget")[0]).toBe("talk The budget is the hard part.");
  const day = { asset: "day", words: Array.from({ length: 40 }, (_, i) => say(`On the day number ${i} the crew came.`, i * 10)).flat() };
  expect(found("the budget", [talk, day])).toEqual(["talk The budget is the hard part."]);
  expect(found("the gadget", [talk, day])).toEqual([]);
  expect(found("nothing like that")).toEqual([]);
  expect(found("  ")).toEqual([]);
});

it("a word half typed does not hide what the others found", () => {
  const talks = [talk, { asset: "cut", words: Array.from({ length: 40 }, (_, i) => say(`Then came cut number ${i} of the scene.`, i * 10)).flat() }];
  for (const typed of ["budget", "budget ", "budget h", "budget ha", "budget har", "budget hard", "budget x"]) expect(found(typed, talks)[0], typed).toBe("talk The budget is the hard part.");
});

it("the word as typed comes before those that only look like it, and all are counted", () => {
  const notes = { asset: "n", words: [...Array.from({ length: 40 }, (_, i) => say(`It is not so ${i}.`, i * 10)).flat(), ...say("She takes notes.", 500), ...say("Another thing entirely.", 510)] };
  expect(found("notes", [notes])).toEqual(["n She takes notes."]);
  expect(found("thing", [notes])).toEqual(["n Another thing entirely."]);
  expect(found("not", [notes])[0]).toBe("n It is not so 0.");
  expect(found("not", [notes])).toHaveLength(41);
});

it("numbers and quotes match across punctuation", () => {
  const pay = { asset: "pay", words: [...say("Yes, we can."), ...say("It cost $5,000 in 2020.", 10)] };
  expect(found('"yes we can"', [pay])).toEqual(["pay Yes, we can."]);
  expect(found("5000", [pay])).toEqual(["pay It cost $5,000 in 2020."]);
  expect(found("5,000", [pay])).toEqual(["pay It cost $5,000 in 2020."]);
});

it("a word written another way is the same word, and a piece of one is none", () => {
  const one = (text: string) => [{ asset: "a", words: say(text) }];
  for (const [query, text] of [["don't", "I don't know."], ["dont", "I don't know."], ["l'eau", "Il boit de l’eau."], ["eau", "Il boit de l’eau."], ["email", "Send an e-mail."], ["e-mail", "Send an email."], ["well known", "A well-known place."], ["strasse", "Die Straße ist leer."], ["isik", "Bu ışık güçlü."], ["lodz", "Mieszkam w Łódź."], ["duong", "Con đường dài."], ["ميزانية", "الميزانية صعبة."], ["احمد", "قال أحمد نعم."], ["5000", "Ça coûte 5 000 euros."]])
    expect(found(query, one(text)), query).toHaveLength(1);
  // "we're" was cut into "we" and "re", and every sentence with "really" in it was found.
  expect(found("we're", one("They were really ready."))).toEqual([]);
  expect(found("were", one("They were here."))).toHaveLength(1);
});

it("words of a language without spaces need not stand together, and those that do come first", () => {
  const zh = (t: string, at: number) => wholeWords([...t].map((c, i) => ({ text: c, start: at + i * 0.2, end: at + i * 0.2 + 0.2 })));
  expect(found("昨天公园", [{ asset: "a", words: [...zh("我们昨天去了公园。", 0), ...zh("他说昨天公园很美。", 10)] }])).toEqual(["a 他说昨天公园很美。", "a 我们昨天去了公园。"]);
});

it("a whole page pasted by mistake does not stop the app", () => {
  const files = Array.from({ length: 50 }, (_, f) => ({ asset: `f${f}`, words: say(Array.from({ length: 600 }, (_, i) => `word${(i * 7 + f) % 900}${i % 12 === 11 ? "." : ""}`).join(" ")) }));
  const t = performance.now();
  findSaid(files, Array.from({ length: 2000 }, (_, i) => `other${i}`).join(" "));
  expect(performance.now() - t).toBeLessThan(3000);
});

it("quoted words stand together, also over a breath", () => {
  const breath = [{ text: " The", start: 0, end: 0.2 }, { text: " hard", start: 0.2, end: 0.5 }, { text: " part", start: 1.9, end: 2.2 }, { text: " ends.", start: 2.2, end: 2.5 }];
  expect(findSaid([{ asset: "b", words: breath }], '"hard part"')).toMatchObject([{ start: 0, end: 2.5, said: "The hard part ends." }]);
  expect(found('"hard part"')).toEqual(["talk The budget is the hard part."]);
  expect(found('"part hard"')).toEqual([]);
});

it("finds a word in a language written without spaces", () => {
  // As the recognizer gives them: in pieces, a Latin word among them too.
  const pieces = (text: string[]) => wholeWords(text.map((t, i) => ({ text: t, start: i * 0.2, end: i * 0.2 + 0.2 })));
  const ja = { asset: "ja", words: pieces(["今日", "は", "公", "園", "で", "i", "Phone", "の", "写", "真", "。", "天", "気", "は", "雨", "。"]) };
  expect(found("公園", [ja])).toEqual(["ja 今日は公園でiPhoneの写真。"]);
  expect(found("iphone", [ja])).toEqual(["ja 今日は公園でiPhoneの写真。"]);
  expect(found('"天気は"', [ja])).toEqual(["ja 天気は雨。"]);
  const hi = { asset: "hi", words: say("यह पहला वाक्य है। यह दूसरा है।") };
  expect(found("दूसरा", [hi])).toEqual(["hi यह दूसरा है।"]);
});
