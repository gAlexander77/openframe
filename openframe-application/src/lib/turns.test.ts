import { expect, it } from "vitest";
import { createTurns } from "./turns";

it("hands the turn over in the order asked, past those who left", async () => {
  const turns = createTurns();
  const log: string[] = [];
  const never = new AbortController().signal, leaves = new AbortController();
  expect(turns.take()).toBe(true);
  const a = turns.wait(never).then(() => log.push("a"));
  const b = turns.wait(leaves.signal).then(() => log.push("b"), () => log.push("b left"));
  const c = turns.wait(never).then(() => log.push("c"));
  leaves.abort();
  await b;
  turns.release();
  await a;
  // Nobody barges in between one and the next.
  expect(turns.take()).toBe(false);
  turns.release();
  await c;
  expect(log).toEqual(["b left", "a", "c"]);
  expect(turns.busy()).toBe(true);
  turns.release();
  expect(turns.busy()).toBe(false);
});

it("refuses a wait that was already canceled", async () => {
  const turns = createTurns();
  await expect(turns.wait(AbortSignal.abort())).rejects.toThrow();
  expect(turns.busy()).toBe(false);
});