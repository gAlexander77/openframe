# ADR-165: A sound is known by its gaps, its beat and its held notes, and bars come from the whole song

2026-12-24. Accepted.

## Context

The guess at import (speech or music) read loudness alone. Of 76 openly
licensed songs it called 7 music and 16 speech, and left 53 unset. The beat
reading assumed one tempo near 120 BPM and took a bar's first beat from
accents: a sparse intro had its bars guessed, a fast song was read at half or
three quarters of its tempo, and a song that changes tempo got a grid that
was quietly wrong.

## Decision

**What a sound is** (`lib/analysis/audioRole.ts`), from its first minute:

- *gaps*: the share of 20 ms slices under half the level of the second around
  them, and how far a second falls below its loudest moment. Heard above
  200 Hz, so a hum under a voice hides nothing.
- *pulse*: how well its attacks come back after one, two and four beats.
- *tones*: how clearly the five steadiest lines of the spectrum are held over
  2.4 s. Notes hold their pitch, a voice glides. Lines 60 dB under the loudest
  do not count: a file's own rounding makes some.

Gaps with no pulse is speech. Pulse and tones together are music. Both or
neither stays unset. Speech over quiet music is speech; under loud music its
gaps fill, and it is music.

**Tempo** (`lib/analysis/beats.ts`). A beat also repeats after two and four of
itself, so those lags are added: dotted-eighth drums repeat at 4/3 of the beat
but not at the bar. A song read under 90 BPM is doubled when the kick falls on
the beats and the snare halfway between, or the reverse, each twice as strong
there and in most beats.

**Bars** come from every bar of the song, each voting alike: the kick, a snare
on two and four, the chord changing, parts starting, accents. A loud chorus
does not outvote the verses. The phase holds back through an intro with no
drums, whose beats are counted back from the ones after it. `confidence.bars`
is the winner's lead times the share of the song that agrees.

**A tempo that does not hold** is said. The tracker follows the song's own
tempo (a third faster or slower at most). `tempo_changes` lists each tempo and
where it starts when no one straight line keeps the beats within a tenth of a
beat. `bpm` is the longest one's, and Detect beat grid fits its one grid to
that stretch and says so. A tempo given is taken at its word.

**One steady pulse is tried first.** A tracker follows a dotted rhythm off the
beat and back, and that reads as a tempo that changes: 3 of 7 produced tracks
said so on first use, 2 of them made to a steady click. So when the beats keep
no one line, the whole song is folded over single tempos near the one found
(`steadyPulse`). Its grid is taken when 80% of the song's stretches of 16 beats
have their attacks at the same point of the beat, and its beats land on the
attacks about as well as the tracked ones: 0.95 of their strength on the
produced tracks, at most 0.83 on rendered songs whose tempo moves.

## Measured

Beats, before and after. "Sure but wrong" is a bar confidence of 0.4 or more
on bars that are wrong.

| Set | Tempo right | Bars right | Sure but wrong |
| --- | --- | --- | --- |
| 71 rendered songs | 56, 69 | 39, 69 | 11, 0 |
| 48 human drum takes, tuned on | 39, 45 | 24, 31 | 10, 2 |
| 48 more, looked at while tuning | 34, 39 | 11, 25 | 12, 8 |
| 60 more, never tuned on | 30, 48 | 15, 28 | 20, 9 |

The rendered songs have a pickup, swing, a half-time part, a sparse intro or a
moving tempo. All 16 whose tempo moves say so, and none of the 55 steady ones
does. Of the 156 human takes, played to a click, 29 say so (50 without the
steady pulse). The human takes are the Groove MIDI Dataset (CC BY 4.0), alone and with
a bass and chords added.

The guess at import, music / speech / unset:

| Kind | Files | Before | After |
| --- | --- | --- | --- |
| Songs | 76 | 7 / 16 / 53 | 66 / 1 / 9 |
| Instrumentals | 88 | 11 / 13 / 64 | 79 / 1 / 8 |
| Speech | 66 | 1 / 62 / 3 | 0 / 61 / 5 |
| Speech over quiet music | 33 | 0 / 29 / 4 | 0 / 32 / 1 |
| Speech under loud music | 22 | 0 / 0 / 22 | 21 / 0 / 1 |
| Ambience | 18 | 6 / 0 / 12 | 0 / 0 / 18 |
| Single effects | 24 | 0 / 0 / 24 | 0 / 0 / 24 |
| Fresh songs | 30 | 7 / 9 / 14 | 28 / 0 / 2 |
| Fresh instrumentals | 18 | 5 / 2 / 11 | 16 / 0 / 2 |
| Fresh speech | 17 | 0 / 17 / 0 | 0 / 15 / 2 |
| Fresh ambience | 6 | 0 / 1 / 5 | 1 / 0 / 5 |

The fresh rows were read once, after the thresholds were set. Recordings are
openly licensed ones from the Internet Archive, labeled by how they were
filed. Of 51 filed as field recordings, nature, rain or soundscapes, 29 were
music and 6 were talk by their track and spectrogram; those are not counted.
That check was made after the guesses were seen. Of 15 podcasts, 3 were called
music, before 0: episodes of one music show. The first minute is enough: the
middle minute of all 85 speech, music and podcast recordings over 8 minutes
would have changed no answer.

## Consequences

- `audio_role` answers `gaps`, `dip`, `pulse` and `tones` instead of `pauses`,
  `modulation` and `periodicity`.
- Import takes about 0.25 s longer for a minute of sound.
- A test tone, a beep or a tune on one sine wave is no longer music.
- ponytail: four beats to a bar. A drummer alone with no backbeat, jazz and
  Latin above all, is still wrong about half the time, and slow songs with
  sixteenth-note drums can be read at double. A trained model (Beat This!,
  MIT) is the upgrade.
- ponytail: a voice in rhythm with no beat behind it reads as speech, a
  machine that hums a chord as music.
