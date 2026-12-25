# One check guards locked tracks, and set_param writes only what reopens

2026-12-22 · Accepted

An audit ran random commands and checked the document after each. Some
twenty commands edited locked tracks, because each had to remember the rule.
`set_param` wrote any number at any path, and a saved overlap did not reopen.

**Locked tracks.** `runCommand` compares every locked track's clips before
and after a command and refuses the whole edit when they differ, naming the
track and `update_track`. Exempt: `update_track`, `batch` (its steps are
checked one by one, so it may unlock first) and a new frame rate. Pinned
overlays still follow their picture (ADR-120): that runs after the check.
Refusing beats skipping the locked clips, which reported success for work
not done. The app shows one notice for them (`state/lockNotice.ts`). Since
2026-12-25 the store asks the same question (`ops.lockedChange`) of every
edit and drag the interface makes, so the inspector's controls, which edit
through `ops` and run no command, are refused with the same words. An agent's
commands reach the document by `editDocument` and stay with the first check: a
batch may unlock, edit and lock again. Tools that listen or measure before they
edit (captions, a voice line read again, auto adjust, match color, tracking) ask
before that work and answer with the refusal; a new canvas size leaves a locked
track's captions as they are, or their lock would refuse the size.

**set_param.** Fields that move other clips are refused with their command's
name. Ranges come from the catalog and the title schema; for the rest the
file loader is the judge: a number it would change is refused. Only the
command checks. The inspector's sliders keep their own limits, and positions
past the frame stay legal.

**Sound and speed.** Retiming a picture retimes its extracted sound. A J or
L cut under a curve or a reverse is left alone and reported as out of sync.
A compound clip is refused when its track is muted and its sounds are not.

**Files.** Opening one repairs a frame rate of 0 and clip ids used twice.

The harness is now `commands.fuzz.test.ts`, small in the normal suite. It
ignores what opening tidies without a visible change (empty lists, defaults,
a matte whose clip is gone).
