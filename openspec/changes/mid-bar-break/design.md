# Design: line and page breaks inside a bar

## Context

- See `proposal.md` for the why.
- Pass 1 (`src/renderer/layout.ts`) turns each bar into one `PrelimMeasure`, packs those into rows, then builds one `MeasureLayout` per bar. Everything after reads that plan.
- The right-click menu exists (`src/App.tsx:1363`). The hit region already carries `noteId`. The handler at `App.tsx:727` drops it.
- Evidence and audit: `openspec/explore/2026-12-21-hymnal-print-layout.md`.

## Goals / Non-Goals

**Goals:**

- The bar stays whole in the data. Only its drawing is split.
- A score with no mid-bar break gives exactly the same layout plan as today.

**Non-Goals:** see `proposal.md`.

## Decisions

### D1. Data shape

```ts
export type MidBarBreakBarline = BarlineType | "none"
export interface MidBarBreak {
  measureIndex: number
  eighthOffset: number          // whole eighths from the bar's start, >= 1
  kind: "line" | "page"
  barline: MidBarBreakBarline
}
// Score.midBarBreaks: MidBarBreak[], sorted by measureIndex, at most one per bar
```

- **Eighths, not ticks.** The "quarter or eighth only" rule then holds by construction. It also avoids a tick unit: layout division changes per bar when tuplets are present.
- **One list with a `kind`**, not two lists like `lineBreaks` / `pageBreaks`. The barline belongs to the break, so two lists could disagree about it.
- **`"none"` stays out of `BarlineType`.** An ordinary bar can't have no barline.
- Rejected: marking two short bars as joined. Every bar operation would need to know about pairs, and the bar count would stop meaning bars.

### D2. One rule function

`resolveMidBarBreak(score, measureIndex, eighthOffset)` in `src/model/accessors/mid-bar-breaks.ts` returns ok or a reason:

- `collapsed`, `at-bar-edge`, `not-on-eighth`
- `inside-tuplet`, `note-crosses`, `rest-crosses`: these also name the parts in the way

- The mutation, Pass 1, the exporter and the toast all use it, so they can't disagree.
- It checks every part and voice, hidden parts included. Otherwise showing a part could switch a break off.
- `activeMidBarBreaks(score)` returns only the breaks that pass.

### D3. Pieces in Pass 1

- After `buildPrelimMeasures`, a new `splitAtMidBarBreaks` replaces a broken bar with two `PrelimMeasure`s: head and tail. Tick slots and `noteTickMap` are divided. Tail slots are re-based to its left pad. Tick offsets stay bar-relative, so beats, beams and chords need no change.
- `PrelimMeasure` and `MeasureLayout` gain an optional `piece: { role: "head" | "tail"; startTick; endTick }`. Absent = whole bar.
- **No break, no new code path.** That gives the "same plan as today" goal.
- Packing: a tail always starts a row and doesn't count toward `measuresPerRow`. This follows the pickup-bar rule already in `packMeasuresIntoRows`.
- Pagination: a page-kind tail sets the same `forcedBreak` flag as `pageBreaks`.

### D4. Places that assume one bar = one row

| Place | Pass | Change |
|---|---|---|
| `rowPartNotes`, `computePartHeightBudgets`, `verseHasContentInRow` | 1 | Read only notes in the piece's `noteTickMap` |
| `isPartEmptyInRange`, `partsWithBelowArcs`, annotation band metrics | 1 | Row range becomes (bar, tick) order keys. `noteOrderKey` already supports this |
| `buildPartShownLookup` | 1 | A part is shown in a bar when any of its pieces shows it |
| `noteRowIndex` in `note-renderer.tsx` | 2 | Find a tie end's row by note id, not by bar index |
| Bar number box, boundary glyphs, break markers | 5 | Brackets on a tail. Head's right edge uses the break's barline |
| Key / meter change labels | 6 | Skip tails |
| `measureMap` in `annotation-renderer.tsx` | 11 | Head for left-aligned marks, tail for right-aligned ones |
| Chord lookup in `chord-renderer.tsx` | 12 | Draw a chord only in the piece whose tick range holds it |

- `buildPartShownLookup` is deliberately loose. A cursor can sit on a note whose part is hidden in that row (rests in the head). The cursor pass already draws nothing for a hidden part.
- Hit testing needs no change for notes. It reads `noteLayouts`, which holds only the piece's notes.

### D5. Menu and markers

- `contextMenuTarget` gains `noteId`. "After this note" = the note's end tick, turned into eighths.
- An item that isn't allowed stays clickable and toasts the reason, like "Can't collapse". A greyed-out item can't explain itself.
- Markers use `¦` (U+00A6) plus today's glyphs. `¦` is in Latin-1, so no new font is needed.
- Data-hit value: `midbarbreak:<measureIndex>`.
- A distinct marker matters: with a Normal barline, the row end looks like a full bar's end.

### D6. New parts

`insertPartAt` fills bars with rests. A quarter rest over an off-beat break would switch the break off for everyone. So it splits rests at existing breaks.

### D7. Things in the way

`splitMeasureAt(measure, tick)` cuts whatever runs across the tick. D6 uses it too.

- Rests: `addMidBarBreak` always cuts them. No musical effect.
- Notes and dots: only with `splitHeldNotes`, which the toast button passes. The note keeps its id, so everything attached to it stays.
- The toast stays for 15 seconds. The default 5 is too short to read it and press the button.

## Risks / Trade-offs

- **[Pass 1 change breaks ordinary scores]** → Snapshot the plan of `DEMO_SCORE` before the change and compare after. It must be identical.
- **[A missed one-bar-one-row assumption]** → One test per row of the D4 table, plus a browser check with Mazmur 90.
- **[A Normal barline makes the bar look finished]** → Default is None. The bracketed number shows the bar continues.
- **[MusicXML loses the row break]** → Accepted. A system break inside a `<measure>` is not something other apps can be relied on to honour.
- **[`DEMO_SCORE` is meant to show every feature]** → It has a line break with a double barline in bar 33 and a page break in bar 36. The two sample files that mirror it were regenerated. The baseline layout test runs on a copy without breaks.

## Migration Plan

- Version `3.10` → `3.11`, `.default([])` in the schema, no migration step.
- Rollback: an older build drops the unknown field on load. Bars are whole, so no music is lost.
