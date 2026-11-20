# Design: MusicXML export

## Context

See proposal.md for the motivation and specs/musicxml-export/spec.md for the behaviour. The current state that shapes this design:

- **`src/io/`** already holds the bytes ↔ Score pipeline for `.fonata` (`notangka-file.ts`, `score-schema.ts`, `migrations.ts`). All of it is pure TypeScript and unit-tested in vitest with `environment: "node"`. There is no DOM, so there is no `DOMParser` and no `XMLSerializer`.
- **`exportPrefs`** is an untyped `Record<string, unknown>` (`notangka-file.ts:7`):
  - It lives in the store, but it isn't autosaved (`useEditorStore.ts:208,282`).
  - It is reset to `{}` on New Score and replaced on Open.
- **Tick math** lives in `src/model/accessors/ticks.ts`:
  - `durationTicks` / `noteTicks` work in ticks per quarter (default 120).
  - `noteTicks` isn't rounded for tuplets.
  - `computeDivision` gives a measure's lcm.
  - `CHORD_TICKS_PER_QUARTER` (27720) is the chord position unit.
- **Keys:**
  - `keySignatureToName` / `nameToKeySignature` (`key-mapping.ts`) cover 13 named keys. These are the only names the model can hold today.
  - `effectiveTimeSignatures` and the key-change data in `measureProperties` give the key and meter in force at each measure.
- **Beam grouping** for the screen is `formBeatGroups` in `overline-renderer.tsx` (Pass 3). It works on Fonata notes, sustain dots included.
- **Dialog conventions:** Radix `Dialog` components in `components/editor/` (`time-signature-dialog.tsx`, `key-change-dialog.tsx`), opened from `App.tsx` state. Downloads go through `downloadTextFile` in `App.tsx:85`.

## Goals / Non-Goals

**Goals:**
- Same `Score` and settings in → byte-identical XML out, so it can be snapshot-tested.
- Every rule in the spec is a pure function that can be tested without the UI.
- Import (change 2b) can reuse the pitch, chord-text and divisions helpers in reverse.

**Non-Goals:**
- A general XML library or DOM.
- Reusing renderer layout (no Bézier points, no page-position fidelity beyond credits).
- Streaming or performance work. Scores are at most hundreds of bars.

## Decisions

### 1. Module layout: a `src/io/musicxml/` folder of pure modules

| File | Job |
|---|---|
| `xml-writer.ts` | A tiny element builder: `el(name, attrs, children)` → string, with text and attribute escaping and fixed 2-space indentation. |
| `pitch.ts` | Key → tonic letter and step alterations. Degree + octave + accidental → `{ step, alter, octave }`. Staff accidental-mark tracker. |
| `rhythm.ts` | Fonata notes of one part-measure → exported note events (run collapse, tied chains, leading-dot continuation, whole-bar rest). Divisions per part. Beam assignment. |
| `chord-text.ts` | Chord text → `{ root, bass, kindValue, kindText }`, plus the suffix → kind table. |
| `prefs.ts` | Reads and writes `exportPrefs.musicxml` with defaults and field-by-field fallback. |
| `export.ts` | `serializeMusicXml(score, prefs): string`. Builds the part and measure skeleton, places directions, harmonies and lyrics, and calls the writer. |

*Why a folder instead of one `musicxml-export.ts`:* the rule count (≈20 spec requirements) would put one file over 1500 lines. Import will add `import.ts` next to these and reuse `pitch.ts` / `chord-text.ts`.

*Alternative rejected:* a template-string serializer with no builder. Escaping would be scattered, and indentation would drift.

### 2. A hand-written serializer, no XML dependency at runtime

This follows spec §4.1. The output is small and the writer is about 60 lines. Its output order is deterministic. `fast-xml-parser` is added now, but only tests import it, to parse the output and assert structure. Import will use it at runtime.

*Alternative rejected:* `fast-xml-parser`'s builder. Its element order and attribute output depend on how the object is shaped, which is harder to reason about than a direct writer.

### 3. Two-phase export per part: events, then XML

For each part and each measure, `rhythm.ts` produces an ordered list of **events**, each with an onset in the part's divisions:

- `note`: pitch or rest, type, dots, duration, tuplet info, tie flags, beam levels, chord members
- `direction`: dynamic, wedge, words, rehearsal, segno, coda or metronome, each with placement and `<sound>`
- `harmony`
- `print`: line or page break, always first in the measure

`export.ts` then writes the events in onset order:

- directions and harmonies go just before the note at the same onset
- end-of-measure items (navigation words, wedge stop after the last note) go after the notes

When a score-wide item falls inside a note of the carrier part (for example a chord on another part's triplet), it is written before that note with `<offset>` equal to the gap.

*Why:* separating "what happens when" from "how it's spelled in XML" keeps the §4.4.1 rules testable on their own.

### 4. Tick conversion is exact, never rounded

Each exported duration is computed from the note value and the part's divisions, not from 120-tick values:

- `durationTicks(duration, divisions)`
- × `normal / actual` for tuplets

Divisions per part = lcm(120, every tuplet `actual` in the part). For the **carrier part** (the first included part, which holds chords and score-wide annotations):

- each chord adds the factor `27720 / gcd(tickOffset, 27720)`, so `tickOffset × divisions / 27720` is a whole number
- each score-wide annotation anchored to a note in a tuplet adds that tuplet's `actual`

An assertion throws if any duration or offset isn't a whole number. That would be a bug, never user error.

### 5. Pitch: compute it, don't look it up

- The tonic letter comes from the key name in force (`keyChange.key`, or `keySignatureToName(score.keySignature)`).
- Step alterations come from `<fifths>`, using the sharp order F C G D A E B and the flat order B E A D G C F. This works for all 15 signatures, so this change doesn't need to extend `key-mapping.ts`. That stays in the import change (Aug decision A22), where foreign `<fifths>` values arrive.
- Octave number = base octave + part shift + note octave + 1 if the step has wrapped past B (letters indexed C = 0 … B = 6).
- Divisi pitches go through the same function.

### 6. Staff accidental marks are tracked separately from pitch

`pitch.ts` exposes a per-bar tracker. It is seeded from the key signature and keyed by `step + octave`. For each exported note, including chord members, in onset order:

- emit `<accidental>` when the note's alter differs from the tracker's value, then update the tracker
- notes that continue a tie (tie stop) print no mark but still update the tracker

The tracker resets at every barline. It only decides `<accidental>`; `<alter>` comes from decision 5.

### 7. Dot runs and ties

- A **run** is a head note plus the sustain dots that follow it within one measure.
- A sustain dot at the start of a measure continues the previous measure's last sounding note. It becomes a tie-stop note of that pitch, and the previous note gets tie start.
- Tie targets come from `buildTieTargets` (`src/model/accessors/ties.ts`, v35), the same function the tie renderer uses.
  - `tied` sits on the head note (`type: "note"`).
  - The target is the next non-dot note of the same voice, skipping the head's sustain dots, across barlines.
  - A rest first means no target, so no tie is written.
- The tied head's run ends in its **last exported note**, which carries tie start. The target note carries tie stop.
- Because the function is shared, export can never disagree with the arc the editor draws.
- Tied chains produced by the single-dot rule get internal start/stop pairs on top of the above.

### 8. Beams are computed on exported notes, not with `formBeatGroups`

The collapse step changes which notes exist: `[quarter, dot quarter]` becomes one half note. So beams are assigned after collapse, using the same rule as Pass 3:

- the beat is a quarter in simple time and a dotted quarter in compound time
- a tuplet is one group
- in a pickup bar, beats are aligned to the bar's end

Beam levels: level 1 for eighths, 2 for 16ths, 3 for 32nds. A level that covers one note gets `forward hook` or `backward hook`.

*Alternative rejected:* mapping `formBeatGroups` output through the collapse. That needs an index map between two note lists for little gain.

### 9. Chord text: parse only the root and bass

The text is matched against a note name at the start (`A`–`G`, then `#`/`b`/`♯`/`♭`), an optional `/X` bass at the end, and the middle as the suffix:

- The suffix is written verbatim to `kind@text`.
- `kind`'s value comes from a table of about 25 common suffixes (`""` major, `m` minor, `7` dominant, `maj7` major-seventh, `m7` minor-seventh, `m7b5` / `ø` half-diminished, `dim` / `°` diminished, `sus4` suspended-fourth, `6`, `9`, `add9`…), with anything else becoming `other`.
- No match → `kind="none"`, with the whole text in `text` and a placeholder `<root>C</root>`. The schema requires a root, and the receiving app shows `text` in its place.

**Status (2026-11-20): spike not run.** MuseScore 4 wasn't installed. Export writes `kind@text` on every kind (no fallback). Output was checked against the MusicXML 4.0 XSD only. Run task 1.1 and 9.1 when MuseScore is available.

**Spike first (task 1):** hand-write a tiny file with `kind@text` values and open it in MuseScore 4. If MuseScore ignores `text` for standard kinds, fall back to writing `text` only for kind `other` / `none`, and accept that standard kinds are drawn in MuseScore's own spelling.

### 10. `exportPrefs.musicxml`: typed at the edge, untyped in the envelope

- `ExportPrefs` stays `Record<string, unknown>`, so the envelope and `scoreSchema` don't change and there is no version bump.
- `prefs.ts` offers:
  - `readMusicXmlPrefs(exportPrefs)`, which validates each field with a small zod schema and replaces any bad field with its default
  - `withMusicXmlPrefs(exportPrefs, value)`, which returns `{ ...exportPrefs, musicxml: value }` so other keys are kept
- Per-part entries are keyed by part id. Stale ids are kept in the stored object (harmless) but ignored by the dialog.

### 11. Autosave `exportPrefs` under its own localStorage key

`not-angka-export-prefs-v1`:

- It is written in `setExportPrefs` and read during store hydration.
- New Score clears it. Open and a File → Recent restore overwrite it, mirroring the in-memory `setExportPrefs` calls in `App.tsx`.
- Recent entries (`src/io/recent-scores.ts`) already store the whole envelope, `exportPrefs` included, so settings travel with them with no extra work.
- It follows the view-state pattern (`useEditorStore.ts:13-31`), with try/catch around every access.

*Why a separate key:* the score autosave key holds a bare `Score`, which has no room for envelope data. Folding it in would change the hydration shapes.

### 12. Dialog and wiring

- `components/editor/musicxml-export-dialog.tsx` follows the existing Radix dialog pattern. It holds draft state locally and fills it from `readMusicXmlPrefs` plus `Part.visible` for Include.
- **Include** isn't persisted. It is a per-export choice that defaults from visibility.
- **On Export:**
  1. if the prefs changed: `setExportPrefs(withMusicXmlPrefs(...))` and `isDirty = true`
  2. `serializeMusicXml(score, prefs)`
  3. `downloadTextFile(name, xml)`
- If the serializer throws (an internal bug), an error toast is shown and nothing is downloaded.
- In `top-bar.tsx`, the Export item loses `disabled`. The Import item stays disabled.

### 13. Volta ends and the opening barline match what Fonata draws

- Every volta end is `<ending type="stop">`, never `discontinue`. Since v35, Fonata draws the closing hook on every volta's true end, whether or not a repeat mark is there.
- The heavy + thin opening bar at the score's first boundary (`barline-glyphs.ts`, `isScoreStart`) is a drawing style, not stored data, so it isn't exported. Staff notation has no opening barline. A `repeatStart` on bar 0 still exports as a forward repeat.

### 14. Credits and page defaults

- `<defaults>` writes `<scaling>` and the page size and margins from `displaySettings`.
- Credits get page-relative `default-x` / `default-y`:
  - title and subtitle at top centre
  - composer and arranger at top right
  - lyricist at top left
  - footer at bottom centre
- Multi-line text becomes one `<credit-words>` per line, as in the MuseScore fixture.
- The printed footer watermark ("Created with Fonata") isn't a credit. Fonata is named in `<encoding><software>`.

## Risks / Trade-offs

- **MuseScore may not show `kind@text` as written for standard kinds.** → Spike in task 1, with the fallback in decision 9.
- **Large `<divisions>` (up to 27720 × chord factors) in the carrier part.** → It is valid MusicXML. A test asserts the value stays at or below 27720 for every sample score. A pathological chord offset can only add factors that already divide 27720, so the value never exceeds 27720.
- **Export can't be checked in a real app inside CI.** → Unit and structure tests run in CI. A manual MuseScore 4 open of the demo score export is the last task, with a screenshot.
- **The demo score covers every feature, so its export is a large snapshot that churns on any change.** → Snapshot per feature fixture (small scores built in tests). The demo-score test asserts well-formedness and counts only.
- **Hidden parts default to excluded.** Someone exporting a working score with an eye-hidden part may expect it in the file. → The dialog shows every part with its Include box, so the choice is visible.

## Migration Plan

- No data migration and no format version bump. `exportPrefs.musicxml` is optional, and older files read as defaults.
- Rollback: re-add `disabled` on the menu item. Nothing else depends on the new modules.
