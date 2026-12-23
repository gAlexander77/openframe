# ADR-158: A finished short in one call

2026-12-22. Accepted.

## Context

An agent could already do every step of a TikTok-style edit, one tool at a
time. Making one short from an interview took about thirty calls, most of
them reading ids out of the last answer, and the order mattered in ways no
description said: frame before cutting, or each piece is framed a little
differently and every cut jumps; duck after the levels are set; captions
after the cuts. The tools people name when they ask for such an edit
(OpusClip, Submagic, Captions) take a style and answer a finished video.

## Decision

**Three tools make a whole edit.** `make_short` starts from a recording,
`build_video` from a plan of shots, `apply_edit_style` from what is on the
timeline. All three end in the same pass (`dress`, `state/autoEdit.ts`), so
a style looks the same however the video began.

**A style is a table row of numbers** (`lib/editStyles.ts`): caption look,
pause length, punch-in sizes, grade, music, sounds. The pass calls the
functions the single tools call. There is no second engine, and nothing in
the result an ordinary tool or a hand cannot change.

**Order is fixed in code.** Shots, framing, pauses, punch-ins, cutaways,
grade, captions, titles, sounds, voice level, music, check.

**Things arrive on words, not on seconds.** A cue names a phrase; the pass
finds it in what is heard after the cuts. An agent reads a transcript in the
recording's time, and cutting pauses moves everything, so a time worked out
beforehand is wrong by the end. A phrase nobody says is reported, not
guessed at.

**A style can be swapped.** The project keeps what the last style added
(`autoEdit`), and the next one takes that away first. Trying three looks
leaves one look.

**One undo step,** and a part that cannot be done (no speech, no room for the
title) is left out and named in `notes`; the rest is still made.

**A tool that opens a project opens it before its job starts** (`AppTool.open`).
Opening a project ends the jobs of the one before, which ended the call that
had just opened it. The same call sent again follows the running job.

**A pass owns the timeline until it ends.** It takes a minute or more and is
one undo step, so an edit made in between joined that step and an undo pulled
the ground from under it. While one runs the editor waits behind a dialog with
one button, Cancel; undo and redo wait; an agent's edit is refused with the job
to wait for. Canceled or failed, the timeline is exactly as it was. What would
stop it halfway (a locked track, a second pass) is said before it starts.

**A short may be cut from several passages.** `parts` lists stretches of the
recording in the order to play them, so the strongest sentence can open. Each
is laid, read and cut by its own plan, and they share one length limit.

**Word times are pulled onto the sound.** Whisper's stamps are off by up to
0.6 s beside a pause, which is where cuts fall. Every transcript is laid over
the pauses measured in the same audio (`onSound`, `lib/transcript.ts`): a word
does not start or end inside one. `check_project` says when a cut still goes
through a word (`cut_in_word`).

**What was heard comes along.** Reading a transcript to choose the moment and
then hearing the same minute again cost 40 s of a short's time, so the words
and shot list of a file move into the new project with it.

## Rejected

- *An edit script format of our own* that a caller sends back changed. The
  timeline already is one, and every tool edits it.
- *Styles as saved projects or templates.* A template fixes times; a style has
  to follow whatever is said.
- *Flashes and shakes by default.* See
  [[Short-form edit styles]].

## Consequences

- The speaker is found by what stands out in the picture, not by a face
  detector. Two people side by side, or a busy background, can be framed
  wrong; the answer's `framing` says when a frame cuts its subject.
- Key words are picked by simple rules (numbers, strong words, long words)
  when none are given. An agent that names them does better.
- Captions sit under the middle of a tall frame, as low as the phone apps
  leave room for. On a close-up that is still the speaker's mouth or chin.
- The hook goes over the head. On a close-up that fills the frame it sits on
  the forehead, and `notes` says so.
- Music that was already there is muted, not deleted, when a call asks for
  another song.
- The music is made to length after the cuts are known, so it cannot be
  prepared while the speech is being read.
