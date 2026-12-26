# Reduce noise keeps the voice, whatever is behind it

2026-12-25 · Accepted

Reduce noise was a spectral gate: it learns what never changes in a clip and
takes that out. It did little against traffic, a crowd, clatter or a song under
the talking, which is what CapCut's Isolate voice, Premiere's Enhance Speech and
Resolve's Voice Isolation are for.

**Decision.** Reduce noise runs **DeepFilterNet3**, a network that knows voices,
on this computer. What it says is voice stays, and the strength says how much of
the rest goes: the result is the original with that part of everything else taken
off. The gate stays as a choice, **Hiss, hum**, because it is the only one of the
two that works on sound that is not speech.

## How it was chosen

Four voices (two recorded readers, two of the app's own) of 15 to 18 seconds, each
under twelve noises (traffic, a café, a bus, a square, a restaurant, a kitchen, an
office, and the app's wind, rain, city, a song, and hiss with hum) at 0, 5 and 15
dB: 144 mixes and the four clean voices. The noises are DEMAND's and the readers
VoiceBank's, both CC BY 4.0; neither is in the repository.

Everything at full strength, mean over the 48 mixes at 5 dB:

| | SI-SDR | PESQ | STOI | Seconds per minute of sound, one thread | Download |
|---|---|---|---|---|---|
| Nothing done | 3.4 dB | 1.15 | 0.86 | | |
| The gate | 7.5 dB | 1.43 | 0.86 | | none |
| GTCRN (16 kHz) | 11.6 dB | 1.83 | 0.89 | 14 | 0.5 MB |
| **DeepFilterNet3** | **14.0 dB** | **2.27** | **0.92** | **3.5** | **8.6 MB** |
| DPDFNet-2, 48 kHz | 14.6 dB | 2.33 | 0.92 | 57 | 10.5 MB |
| DPDFNet-8, 48 kHz | 15.3 dB | 2.41 | 0.93 | 145 | 14.9 MB |

- DPDFNet is a little better on noise and 16 to 40 times slower, since it takes
  one 10 ms frame per call, and it harms clean speech more (PESQ 3.94 and 3.98
  against 4.51).
- GTCRN ends at 8 kHz, which sounds dull.
- Inworld's Voice Isolator did better on the one noisy clip tried (16.4 dB, PESQ
  2.60, against DeepFilterNet3's 14.7 dB and 2.38). It is 129 MB or more, and took 19 minutes
  per minute of sound on the processor. It is the one to look at again if a
  large model for the graphics card is wanted.
- MossFormer2 (118 MB) was not measured.

By level, the gate against the network at full strength:

| Voice over noise | Nothing done | The gate | The network |
|---|---|---|---|
| 0 dB | -1.6 dB, PESQ 1.08, STOI 0.79 | 2.2, 1.20, 0.78 | 10.7, 1.85, 0.87 |
| 5 dB | 3.4 dB, 1.15, 0.86 | 7.5, 1.43, 0.86 | 14.0, 2.27, 0.92 |
| 15 dB | 13.4 dB, 1.67, 0.95 | 16.9, 2.27, 0.94 | 20.1, 3.17, 0.96 |

It is ahead of the gate in every kind of noise, hiss and hum included (15.8 dB
against 12.3). The mix with the least gain, a bus at 15 dB, still gained 2.7 dB.

**What it does to clean speech:** little. SI-SDR 38 dB, PESQ 4.51 of 4.64, 0.2 dB
quieter. The gate leaves clean speech untouched.

**Captions.** The app's Whisper (base, English), words wrong:

| | Nothing done | The gate, Strong | The network, Medium | The network, Strong |
|---|---|---|---|---|
| Voice as loud as the noise | 16.8 % | 17.3 % | **12.7 %** | 18.4 % |
| 5 dB louder | **6.7 %** | 8.1 % | 6.9 % | 9.2 % |
| Clean | 2.7 % | 2.7 % | 2.7 % | 2.7 % |

Whisper was trained on noise and reads through it; what a network takes away with
the noise it misses. So cleaning is for the listener. Medium, which leaves a
quarter of the background in, costs the captions nothing and helps in the loudest
noise, and it stays the default for that too.

**Where the gate wins.** A song, a stream and a city, 15 dB above hiss and hum:
the gate leaves them 0.5 to 5 dB quieter, the network 33 to 44 dB quieter, which is
to say gone. So when less than 0.3 % of a clip's energy is voice (those three have
0.05 % and less, speech as loud as its noise 18 % and more), the result says that
hardly any voice was found and names Hiss, hum. Calls from before the choice
existed get the network too.

**The opposite, keep the background and drop the voice,** costs one subtraction,
so it is there. The voice goes down 17 dB where the noise is as loud, 21 dB at 5
dB over it and 29 dB at 15 dB, the background keeps its level within 2 dB, and
Whisper can no longer read a word of it (96 % wrong and more in every noise).

## How it runs

- **The network** is the authors' own weights in one file that takes the whole
  time axis at once: every number of the 2.1 million was compared with their
  release. The app fetches one exact revision and checks its SHA-256 before use,
  each time, also from the cache.
- **The rest is `lib/analysis/voice.ts`**: the transform (960 points, which the
  app's power-of-two one does as fifteen of 64), the loudness of 32 bands and the
  lowest 96 bins as the network wants them, and its answer applied. It matches the
  reference written in Python to 67 dB and better.
- **Sample for sample.** The transform's half window and the network's look ahead
  are taken out in place. The drive finds no shift in either channel. Sound that is
  not at 48 kHz is resampled there and back, without delay either.
- **Blocks of 20 s**, each hearing the 4 s before it and a quarter second after it,
  because the network's memory starts empty. With no lead-in the first second
  after a join was once louder in error than in sound (+14 dB); with 4 s it is
  32 dB down, and two neighbors differ by -26 dB where they fade into each other
  over 20 ms.
- **Stereo:** the network hears the sum of the sides and their difference, each on
  its own, and the two answers make left and right again. See below.
- **Surround** is folded to left and right as the browser plays 5.1: the center and
  the surrounds 3 dB down in each side or their own, no subwoofer. Before, only the
  first two channels were read, and a film's dialogue is in the third.
- **On the processor**, in the runtime the other models already bring
  (onnxruntime-web through transformers.js), from the app's own files. A plain
  build of that runtime, 14 MB more to ship, was no faster. A minute of
  stereo takes 23 seconds in the browser on a Core Ultra 7 155H that was busy with
  other work, most of it the network, and 14 when the two sides are equal; ten
  minutes took three.
- **Nothing is whole in memory** but the blocks at work and the finished file's
  pieces, which the browser may keep on disk.

## Which channels the network hears

The first version ran once, on the mix, or on the difference of the sides as soon
as they disagreed more than they agreed. A voice in the middle under a noise that
is wide (one side the other's negative) and 1 dB louder was then erased: the
difference holds none of it. Waiting until the sum has under a tenth of the
difference's energy keeps that voice, with the noise still in it, and loses the
ones wired backward.

Four voices, each with two backgrounds, in the middle, at one side or wired
backward, under noise that was as recorded, wide, in the middle or at one side, 5 dB
quieter than the voice, 1 dB louder and 5 dB louder: 288 mixes, at full strength.

| Heard | SI-SDR, mean | Less than half the voice kept | Balance off by, mean |
|---|---|---|---|
| Nothing done | -2.2 dB | none | 0.1 dB |
| The mix, or the difference when they disagree (the first version) | 5.6 dB | 20.5 % | 0.2 dB |
| The mix, or the difference when the sum is under a tenth | 3.1 dB | 28.1 % | 0.2 dB |
| Left and right, each on its own | 10.4 dB | none | 7.4 dB |
| **The sum and the difference, each on its own** | **14.5 dB** | **0.3 %** (one mix) | 2.3 dB |

The erased voice above went from -13.0 dB to 31.4. Nothing has to be decided, so
nothing can be decided wrong. The price is a second run of the network, unless the
two sides are equal, and for a voice at one side in loud noise 1 to 2 dB less than
left and right on their own, whose balance moved by 37 dB or more in the worst
twentieth of the mixes (13 dB here; it is the quiet side that moves).

## What an edit keeps

- The clip stays the clip: only its file and its place in that file change, so EQ,
  filters, pitch, fade curves, keyframes and the link to the picture stay. It was
  first replaced as Timeline Replace does, which keeps volume, pan and fades only.
- A call that does not name what to remove, or how strongly, gets background and
  0.75. It never follows the card, which the caller cannot see: with the card on
  Voice, an agent that asked for less noise lost the voice. The answer names what
  was removed.

## Limits

- Another person talking nearby is a voice and partly stays.
- Echo was not measured and is not promised.
- One file ends at 4 GB, which is six hours of stereo.
- Hiss, hum still reads the whole clip into memory, as before.
- A surround fold louder than full scale clips in the 16-bit file.
- Hiss, hum still learns from the plain mix of the sides.
- Keyboards were not among the sounds measured; office and kitchen clatter were.
