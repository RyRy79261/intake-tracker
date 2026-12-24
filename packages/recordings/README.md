# @intake/recordings

Opens recordings from medical devices in the browser. "Here are the files, this is what they are" goes in; one shape comes out, whatever the format.

```ts
import { openInBackground } from "@intake/recordings/client";
import { makeClock } from "@intake/recordings";

const outcome = await openInBackground(files, "ecg");
```

| `outcome.status` | Meaning |
|---|---|
| `ready` | `recording.info`, `.read(lead, from, to)`, `.overview(lead)`, `.marks()`, `.close()` |
| `questions` | The file leaves something out (which column, what unit). Show the questions, open again with the answers |
| `missing` | Another file of the same recording is needed. `files` names it |
| `refused` | Cannot be read. `text` is a sentence for the person |

Nothing is uploaded and nothing is stored. ESLint forbids network calls, the current time and random numbers in `src`.

## Rules

1. **A reader only says which channels exist, in which uninterrupted stretches, and how to load samples.** Gaps, lead choice, joining files, outline, heart rate and marks are written once, on top.
2. **Positions are seconds since the first sample.** Pauses count. Clock time exists only in `makeClock`, so a mark cannot sit in two places.
3. **Nothing is invented.** A pause stays empty, a missing sample is `NaN`, and what the file does not say is `null` or a warning.
4. **Unsure means refuse.** A wrong trace is worse than none. Packing that was never tested against a real file is refused by name.
5. **A person's name and number stay in `info.person`**, so showing them is always a decision. Marker texts can hold names too.

## Time

Start time in the file → `makeClock(info.start, zone, anchors)` → real time.

- Clock changes are handled: a recording across one keeps running in real seconds.
- A recorder's clock can be off by up to about 20 seconds a day (the worst we found). `uncertaintySec` says how far off a drawn time can be.
- One known moment (a button press that is also in the log) corrects the start. Two exact ones, far enough apart, also correct the pace. Log entries are only exact to the minute, so they never do.
- `canShowGaps: false` means this kind of file cannot say that the recorder paused. `buttonSupport` says whether "no presses" means anything.

## Formats

| Format | Checked against | Not supported, or not known |
|---|---|---|
| EDF, EDF+, BDF (Bittium Faros and many others) | Real files up to 24 hours; pyEDFlib, MNE | |
| MIT / WFDB | Real files; `wfdb` | FLAC packing |
| ISHNE | One short real file; no public multi-day file found | Start of the beat list is not certain: a warning says so |
| SCP-ECG | Real 10-second files; ECGToolkit, ECGDataKit | Version 3, second-difference tables other than the standard one |
| HL7 aECG, GE MUSE, Philips XML | Real 10-second files; ECGDataKit | Mortara, Schiller and CardioSoft XML |
| DICOM waveform | Real 10-second files, all common byte orders; pydicom | Scans and reports are turned away |
| Text and CSV (Apple Watch, OpenSignals, Shimmer, others) | Real files; pandas | Beat lists and heart rate tables |

The heart rate is an estimate for finding your way around, not a medical measurement.

## Adding a format

1. Add `src/formats/<name>.ts` with a `Reader`: `recognise` looks at the bytes, never only at the name; `open` returns the raw channels.
2. Put it in `READERS` in `src/open.ts`. The order matters: the surest signature first, text last.
3. Add a real sample to `fixtures/` with its source and licence, and its values as read by another program (`fixtures/make.py`).
4. Add it to the damage tests in `test/open.test.ts`.

A new kind of data (a blood test, say) is a new `DataType` with its own readers and its own output shape.

`pnpm --filter @intake/recordings test` runs the tests; CI runs them in two time zones.
