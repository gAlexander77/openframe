/** One at a time, in the order asked: exports share one encoder, one GPU and
 * one disk, so two at once finish later than one after the other (ADR-168). */
export function createTurns() {
  let taken = false;
  const waiting: (() => void)[] = [];
  return {
    busy: () => taken,
    /** Take the turn now, or answer false: someone has it. */
    take() {
      if (taken) return false;
      return (taken = true);
    },
    /** Resolves with the turn taken; rejects when `signal` aborts first. */
    async wait(signal: AbortSignal): Promise<void> {
      signal.throwIfAborted();
      if (this.take()) return;
      await new Promise<void>((resolve, reject) => {
        const go = () => {
          signal.removeEventListener("abort", leave);
          resolve();
        };
        const leave = () => {
          waiting.splice(waiting.indexOf(go), 1);
          reject(signal.reason);
        };
        waiting.push(go);
        signal.addEventListener("abort", leave, { once: true });
      });
    },
    /** Hand the turn to who waited longest. */
    release() {
      const next = waiting.shift();
      if (next) next();
      else taken = false;
    },
  };
}