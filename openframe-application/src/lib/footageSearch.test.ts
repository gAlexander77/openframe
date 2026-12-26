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

it("quoted words stand together", () => {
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
