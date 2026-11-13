# Exploration: Anacrusis (pickup bar)

**Status:** Complete — handed off to change `openspec/changes/anacrusis/` (all 4 artifacts done, validates `--strict`). Format version is 3.4 (batch 1 took 3.3).
**Last updated:** 2026-11-11

Sibling exploration: [2026-11-11-editing-ergonomics-batch.md](2026-11-11-editing-ergonomics-batch.md) (items 1–7). Build that one **first** — its item 5 moves the bar-number box this change renumbers.

## What We're Exploring

Support a pickup bar. Example, 4/4 song:

- Bar 0 holds only 2 beats (the pickup). It is numbered **0**.
- The last bar holds only the missing 2 beats (the closing complement).
- Neither bar gets the yellow wrong-beat box.
- The first full bar is bar **1**.

Shape:

- One **global** on/off setting (plus pickup length).
- Turning it on **edits the existing first and last bars** (adds/removes rests). No bars are prepended or appended.
- Data lives per bar, on `MeasureProperty`. Inspiration: MusicXML.

## Context Gathered

### What MusicXML actually does (small correction)

- `<divisions>` is **tick resolution** (ticks per quarter note). It sits in the first measure's `<attributes>` because attributes start there, not because it marks a pickup. Fonata's equivalent is `DEFAULT_DIVISION = 120`.
- The pickup is marked by `<measure number="0" implicit="yes">`. `implicit` = "don't count this bar in the numbering".
- MusicXML stores **no expected length**. A bar's length is the sum of its notes' `<duration>`. The closing short bar is a normal numbered bar that happens to be short.
- Fonata differs on purpose: it **validates** bars (yellow box) and **pre-fills rests**, so it needs an explicit expected length.

### Where bar capacity comes from today

- There is **no capacity field**. Entry fills a bar by consuming whatever notes are already in it (`placeSequence` / `buildConsumeChain`, `src/model/mutations/entry.ts:544-580`). Bars start full of rests (`createMeasure`, `src/model/accessors/factory.ts:15`).
- Good news: a pickup bar holding 2 beats of rests **already behaves** as a 2-beat bar during entry. No entry-engine change.
- The **only** "expected length" computation: `computeInvalidMeasures`, `src/renderer/layout.ts:466-492`.

### Everything that assumes "bar length = time signature"

| Site | What it does | Pickup impact |
|---|---|---|
| `layout.ts:477` `computeInvalidMeasures` | yellow-box check | Use per-bar expected length |
| `annotation-renderer.tsx:88-97` | cumulative quarter count before each bar (annotation x-ordering) | Off by the missing beats after bar 0 |
| `overline-renderer.tsx:57` | beam groups by `floor(tickOffset / beatTicks)` from bar start | Fine for whole-beat pickups. A pickup is the *tail* of a bar, so for bar 0 count offsets from the bar end |
| `parts.ts:31` `addPart` | new part gets `createMeasure(ts)` per index | Must create partial bars where `partialLength` is set |
| `measure-ops.ts:45` insert, `entry.ts:398` auto-append | new bars are full | Correct — new bars are interior |

### Bar numbers

- Decided: row 0's box shows **0**. No skip logic, no change to how the box is drawn.
- What still changes: the number itself. With the pickup on, bar index `i` is numbered `i`, not `i + 1`. So bar index 4 (5th bar) shows 4.
- Four sites compute `measureIndex + 1` inline. Each becomes a call to one shared accessor `displayBarNumber(score, index)` — a one-line change per site:
  - `src/renderer/barline-renderer.tsx:77` — bar-number box
  - `components/editor/properties-panel.tsx:853` — measure panel
  - `components/editor/key-change-dialog.tsx:68`
  - `components/editor/time-signature-dialog.tsx:64`

### Data model (decided: Option B)

`Measure = { notes }` is a documented invariant (CLAUDE.md), so the per-bar field goes on `MeasureProperty`:

```
MeasureProperty.partialLength: { numerator, denominator } | null
  null      expected = effective time signature (today)
  non-null  expected = this fraction of a whole note, e.g. {2,4} = 2 quarter beats

Pickup is ON  <=>  measureProperties[0].partialLength !== null
displayBarNumber(score, i) = pickupOn ? i : i + 1
```

- Global toggle in the UI reads bar 0 and writes bar 0 + the current last bar.
- The value travels with its bar through insert/delete/duplicate, because every measure op already edits `measureProperties` column-wise. Deleting a bar removes its entry (`measure-ops.ts` `deleteMeasureAtCursor` filters `measureProperties`).
- Same shape as a time signature. Handles eighth pickups (`{1,8}`).
- Later (not this change): the same field could mark a mid-score partial bar (repeat ending mid-bar), set from the measure panel.

### Deleting the end bars — what the user sees

Each bar is checked against **its own** stored length, so neither order produces a yellow box.

Delete the **last** bar first:

1. Closing bar (2 beats, `partialLength {2,4}`) is removed with its property.
2. The new last bar is an ordinary full bar with full content → no yellow box.
3. Bar 0 still has its pickup property → still numbered 0, no yellow box.
4. Then delete bar 0: its property goes with it. The old bar 1 becomes index 0 with `partialLength: null` → pickup off, numbering back to 1-based. All normal.

Delete bar **0** first:

1. Bar 0 is removed with its property → pickup off, numbering back to 1-based, toggle reads **off**.
2. The closing bar keeps `partialLength {2,4}` and holds 2 beats → matches its own length → no yellow box. It stays a legitimate short bar.
3. Then delete the last bar → all normal.

The one leftover case: after step 1 of the second order, the toggle is off but a short closing bar remains. If the user turns the pickup on again, the closing bar must not be trimmed twice. Rule for the mutation: **resize** each end bar to its target length (add or drop rests to reach it), rather than "subtract L". That one rule covers on, off, changing L, and this leftover.

### Toggle mutation (working name `setAnacrusis(score, length | null)`)

Shared step: `resizeBar(bar, target, side)` — add rests or drop rests on one side until the bar's voice-1 content equals `target`. Rejects if a dropped note isn't a rest or a tuplet crosses the cut.

Turn **on** with length `L` (every part):

1. Bar 0: resize to `L`, working on the **start** (a pickup is the tail of a bar; its notes stay at the end).
2. Last bar: resize to `full - L`, working on the **end**.
3. Set `partialLength`: `L` on bar 0, `full - L` on the last bar.

Turn **off**:

1. Bar 0: resize to `full`, prepending rests. Existing pickup notes stay on beats 3–4.
2. Last bar: resize to `full`, appending rests — only if it has a `partialLength` (don't touch a bar that's already full).
3. Clear `partialLength` on both.

Changing `L` while on = turn on with the new `L` (resize handles it). One score write, one undo step.

`full` = the bar's effective time signature (`effectiveTimeSignatures`).

### `Ctrl+D` on bar 0 — what "flagged until filled" means

- `Ctrl+D` copies bar 0's **notes** into a new bar right after it. `partialLength` is not copied (same as `keyChange` / `timeSignatureChange`, `measure-ops.ts:221`).
- So the copy is an ordinary bar that expects 4 beats but holds only the pickup's 2 beats.
- It shows the **yellow box** until the user brings it to 4 beats (types 2 more beats, or fills them with rests). Then the box disappears.
- Nothing is lost or blocked — it's the same yellow box any short bar gets today.

## Open Questions

None.

## Decisions Made

| # | Question | Decision | Rationale |
|---|---|---|---|
| 1 | Separate proposal from items 1–7? | Yes, its own change, built second | Touches data model, schema version, validation, numbering, a new mutation. |
| 2 | "Property on Measure" literally `Measure`? | No — `MeasureProperty` | `Measure = { notes }` is a documented invariant. |
| 3 | Prepend/append vs edit in place | Edit in place | Bar count never changes → line breaks, voltas, annotations, slurs keep their indices. |
| 4 | Data model | Option B: `MeasureProperty.partialLength: {numerator, denominator} \| null`; pickup on ⇔ bar 0 has it | Survives typing past the end and measure insert/delete. Deleting either end bar never produces a yellow box (see "Deleting the end bars"). |
| 5 | Toggle when trimmed region holds notes / a tuplet crosses the cut | Reject with a toast naming bar and beats; only rests are removed | Non-destructive. |
| 6 | Bar-number box on row 0 | Show **0** | User can count manually; no special drawing logic. Only the number shifts, via `displayBarNumber`. |
| 7 | Where the setting lives | Score panel (by time signature) + New Score dialog | Most users set it on a new, empty score, where Q5's reject never fires. |
| 8 | Pickup length input | Beat count in the meter's unit, half-beat steps, stored as a fraction; `0 < L < full` | Covers eighth pickups without exposing fractions. |
| 9 | `Ctrl+D` on bar 0 copies `partialLength`? | No | Consistent with `keyChange` / `timeSignatureChange`. Copy is a normal bar with the yellow box until it's filled to 4 beats. |
| 10 | Multi-rest collapse across a partial bar | Reject | Keeps `collapseMeasures` simple. |
| 11 | How the mutation edits bars | `resize to target`, not `subtract L` | One rule covers on, off, changing L, and re-enabling after bar 0 was deleted. |

## Risks & Unknowns

| Risk | Severity | Status |
|---|---|---|
| Beam grouping counts from bar start; non-whole-beat pickups mis-group | Medium | Known — offset bar 0's tick offsets by `full - L` in `overline-renderer.tsx:57` |
| Annotation cumulative-quarter table off after bar 0 | Low | Known — switch to per-bar expected length |
| `addPart` creates full bars at index 0 / last | Medium | Known — `createMeasure` takes per-bar expected length |
| Format bump: additive field `.default(null)` → minor version. Batch 1 takes 3.3, so this is 3.4 | Low | Confirm once batch 1 lands |
| `demo-score.ts` ↔ `sample/demo-score-sample.json` sync — adding a pickup renumbers the whole demo | Low | Use a separate pickup sample file instead |
| Re-enabling after deleting bar 0 could trim the leftover short closing bar twice | Medium | Mitigated by decision 11 (resize to target) |
| Time-signature change on the last bar after enabling → stored complement no longer matches | Low | Stored length is authoritative; bar flagged if content disagrees. Revisit if it annoys |

## Refinements made while proposing

- **Two more reject cases.** The pickup is rejected when bar 0 or the last bar is inside a collapsed multi-rest block (expand it first).
- **Dropped rests take their attachments with them.** A rest can carry lyrics and annotations (lyric slots include rests), so its syllables and anchored annotations are removed with it.
- **Voice 1 only.** Resize touches voice-1 notes only; other-voice notes stay, matching validation and collapse (Mode B is v2).
- **Beam offset is computed in Pass 2** (`MeasureOverlineData.beatOffsetTicks`), so the overline pass never reads `measureProperties`.
- **Stale spec fixed in passing.** `score-data-model` said the format version is `"3.1"`; the delta sets it to `"3.4"`.

## Next Steps

1. Review `openspec/changes/anacrusis/`, then `/opsx:apply`.
