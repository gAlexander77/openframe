# Saving battery is a choice made before the window opens

2026-12-25 · Accepted

[[ADR-178 The desktop app asks Windows for the fast GPU]] made the app faster and
kept the hungry chip of a laptop awake for as long as it is open. Away from a
socket somebody may want that the other way round.

**Decision.** Preferences has **Save battery** in the Windows app: use the slower of
two graphics chips, from the next start. It is off until chosen, and Reset to
defaults turns it off.

WebView2 takes its arguments when the window is made, before there is a page to
ask. So the choice is not with the other preferences in the page's storage but a
file, `save-battery`, in the app's config folder: there or not there. The window
in `tauri.conf.json` has `"create": false`, and `graphics::open_window` makes it
from that same entry, without `--force_high_performance_gpu` when the file is
there.

**Checked** in the desktop app on a laptop with an Intel and an NVIDIA chip: the
page draws on NVIDIA, on Intel after the switch and a restart, and on NVIDIA again
after switching back. `--render` still shows no window.

**Two at once.** WebView2 refuses a second process with other arguments on the
same data folder, and Tauri then ends the app. Until now the arguments never
differed. With the choice changed in an open app, `openframe --render` or a second
window crashed at the start, and trying again with the other arguments failed too:
the first refusal holds for the whole process. So each run writes down what it
started with (`graphics-in-use`, beside WebView2's folder), and one that finds
WebView2's `lockfile` held goes by that instead of the choice. The lock is let go
a third of a second after the last window, so it is waited for, up to two seconds,
by somebody who switches, closes and opens again.

**What it saves**, on a laptop with an Intel Core Ultra and an NVIDIA RTX 500 Ada,
plugged in. What the app itself uses, twice each and the same both times:

| | Processor, of one core | Intel chip | NVIDIA chip |
|---|---|---|---|
| Open and idle, fast | 1% | nothing | nothing, but awake: 2.2 to 2.6 W |
| Open and idle, saving | 1% | nothing | nothing, and it can sleep |
| Playing 1080p, fast | 44% | 13% drawing | 4% drawing, 6% decoding, 28% copying: 7.8 to 9.7 W |
| Playing 1080p, saving | 37 to 40% | 22% drawing, 10% decoding | nothing, and it can sleep |

So about 2.4 W with the editor open, and at most 8 to 9 W while it plays, less what the
Intel chip draws for the work it takes over. That part drowned in what other programs did
at the same time: the processor and the Intel chip together drew 20 to 25 W playing one way
and 22 to 27 W the other. In all, the two chips drew about 30 W. No frame was dropped either
way, but for 3 in one of the runs with the choice on.

Measuring it had two traps. Asking `nvidia-smi` wakes the chip for about a minute, so whether
it sleeps is read from Windows (`DEVPKEY_Device_PowerData`). And the power of a whole
processor says little of one program on a computer in use: ask what its own processes take.

## Consequences

- A test run that replaces the window's entry in a config file should keep
  `"create": false`. Without it Tauri makes the window itself and the preference
  has no effect.
- The lock is Chromium's own and nobody promises it. Without it a second window
  would fail to open again, and only while the choice has changed under an open one.
- What it saves depends on the laptop, and on what else keeps the fast chip awake (below).
- On a computer with one chip the switch changes nothing. It is shown there too,
  and says that it is for computers with two.
