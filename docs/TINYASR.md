# TinyASR against Orukeet

Measured 2027-01-02 for the owner's rule: TinyASR becomes an option in Kuulas only if it
beats Orukeet. In the text it does. In the word starts inside a phrase it does not.

- **TinyASR**: `tinyasr` 0.2.0 from crates.io, model `hu-fi-et` (38 MB compressed), Apache-2.0,
  <https://github.com/dkaraush/tinyasr>. Run through `local_tinyasr.local`.
- **Orukeet**: 0.1.1 with the Q8 weights Kuulas installs, through Kuulas's own worker, in
  30 s pieces with 1 s of context as `transcribe.local` does. On FLEURS it gave 9.2 %; its
  maker reports 9.35 % for the whole Finnish test set.

Both ran on the processor of a Linux machine (4 cores, x86-64), not on a Mac. Nobody has
measured the accuracy of this TinyASR version on Apple silicon yet.

## Text: word errors

Against transcripts made by people. The interviews are old dialect recordings (SKN) with
standard-Finnish transcripts, so the level of both is high: "mä oon" for "minä olen" counts
as an error. Only the difference tells something. "Bleed" is an interview with another
speaker mixed under it, 20 or 10 dB below.

| Material | Words | TinyASR | Orukeet | Difference, 95 % |
|---|---|---|---|---|
| Read speech (FLEURS, 80 clips) | 1309 | **7.2 %** | 9.2 % | 0.2 to 3.8 |
| Interviews (100 clips) | 3352 | **40.8 %** | 46.1 % | 2.5 to 8.2 |
| Interviews, bleed -20 dB (40) | 1208 | **42.8 %** | 49.5 % | 2.4 to 11.3 |
| Interviews, bleed -10 dB (40) | 1208 | **53.9 %** | 58.6 % | -0.2 to 10.1 |
| One 16-minute track with pauses | 1656 | **29.5 %** | 37.7 % | one track |

Against the dialect transcripts (what was said, letter by letter) the order is the same:
21.5 % and 25.7 % of the letters in the interviews. In the long track TinyASR put 1 word
in the pauses and Orukeet 8.

## Word times

Against the forced aligner (`wordalign`) run on the human text, 540 words both got right.
Negative is too early.

| | TinyASR | Orukeet |
|---|---|---|
| Start, median | -69 ms | **-11 ms** |
| Start, median size of the error | 82 ms | **46 ms** |
| Start within 100 ms | 58 % | **79 %** |
| Start after a pause (93 words), median size | **63 ms** | 157 ms |
| End, median | -96 ms | **+48 ms** |

Kuulas keeps TinyASR's own times. The correction Whisper gets could be run on them too; it
needs a 1.2 GB model, and it is not built.

## Speed and memory

On that processor, with 4 threads, six clips (80 s) took TinyASR 3.5 s and Orukeet 28 s.
TinyASR took 224 s for 90 minutes, with about 200 MB of memory at most; Orukeet used 950 MB. Orukeet runs on
the GPU on a Mac, so this says nothing of its speed there.

## The ready-made Python package is worse

The PyPI package `tinyasr` 0.3.0 has the same model files but an older version of the
library, which drops words: 50.3 % and 63.3 % errors in the two bleed rows, worse than
Orukeet. Its deletions were 23 % at -20 dB, against 11 % with 0.2.0. So Kuulas builds
its own small program from the crate (`native/tinyasr`, `scripts/build_tinyasr.sh`).
Measure again before the version changes.

## Not measured

A real podcast with a hand-corrected transcript, English words in Finnish speech, names
(the owner's home-command test found TinyASR weak in names and long words), and other
languages than Finnish: `local_tinyasr` refuses them.
