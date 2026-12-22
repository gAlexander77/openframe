// An edit refused because its track is locked (ADR-152) throws out of the
// control that asked for it, and React hands that to the window: said here
// once, for every control, instead of each one doing nothing.

import { LockedTrackError } from "../lib/commands";
import { toast } from "./toast";

let last = 0;

export function installLockNotice() {
  addEventListener("error", (e) => {
    if (!(e.error instanceof LockedTrackError)) return;
    e.preventDefault();
    // A slider's drag asks again at every step.
    if (e.timeStamp - last > 3000) toast(`${e.error.track.name} is locked. Unlock it to change its clips.`, "error");
    last = e.timeStamp;
  });
}
