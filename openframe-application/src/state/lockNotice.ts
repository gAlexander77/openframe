// An edit refused because its track is locked (ADR-152) throws out of the
// control that asked for it, and React hands that to the window: said here
// once, for every control, instead of each one doing nothing.

import { LockedTrackError } from "../lib/commands";
import { lockedWords } from "../lib/project/ops";
import { toast } from "./toast";

/** Say why an edit a button made was refused: the lock when that is the
 * reason, else `sorry`, the button's own words for it. */
export function sayRefused(e: unknown, sorry: string) {
  toast(e instanceof LockedTrackError ? lockedWords(e.track) : sorry, "error");
}

let last = 0;

export function installLockNotice() {
  addEventListener("error", (e) => {
    if (!(e.error instanceof LockedTrackError)) return;
    e.preventDefault();
    // A slider's drag asks again at every step.
    if (e.timeStamp - last > 3000) toast(lockedWords(e.error.track), "error");
    last = e.timeStamp;
  });
}
