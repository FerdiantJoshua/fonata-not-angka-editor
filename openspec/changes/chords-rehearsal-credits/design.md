# Design: Chord symbols, rehearsal marks, arranger credit cleanup

## Context

See proposal.md, "Why". Exploration record: `openspec/explore/2026-11-15-chords-rehearsal-credits.md`.

Current state that shapes the approach:

- **Tick slots.** Pass 1 (`computeLayout`, `src/renderer/layout.ts` ~line 460-545) builds `MeasureLayout.tickSlots` per measure. These are the union of note start ticks across all visible parts. Each slot's width = the widest of its notes and its lyric syllables.
- **Division varies per measure.** `computeDivision(notes)` starts at `DEFAULT_DIVISION = 120` ticks per quarter and takes the LCM with every tuplet's `actual` count. A measure with a septuplet uses 840, other measures use 120. So a layout tick is not a stable address.
- **Cursor.** `CursorPosition = { partId, measureIndex, noteIndex }` (`src/store/useEditorStore.ts:110`). It always points at a note in one part.
- **Lyrics mode** is the model for keystream entry: `handleLyricsModeKey` in `src/hooks/useKeyboardHandler.ts`, `commitLyricDraft` in `src/model/mutations/modes.ts`, the lyric clipboard kind in `ClipboardContent`.
- **Top band stack** (`layout.ts` ~line 998): `bandStackTop` → label band → volta band → system annotation band → first part's annotation band → notes. The bar-number box sits beside it in the gutter.
- **Navigation marks** (`type: "navigation"`) are already measure-anchored annotations (`noteId: null`, `partId: null`). Rehearsal marks reuse that anchoring.
- **Credits.** `creditColumns()` (`layout.ts:282`) already stacks the arranger under the composer. `ARRANGER_PREFIX` (`layout.ts:260`) and `ARRANGER_FONT_SCALE` (`header-renderer.tsx:16`) are what change.

## Goals / Non-Goals

**Goals:**
- One source of truth for "which chord slots exist in measure N", shared by layout, Chord Mode navigation and the clipboard.
- Chord anchors that survive every note edit, including adding and removing tuplets.
- No reflow when entering or leaving Chord Mode (same rule as annotation mode).

**Non-Goals:**
- Chord grammar parsing. The text is free, and only `b` / `#` are substituted at draw time.
- Making the model import the renderer. Slot computation lives in the model; layout consumes it.

## Decisions

### D1. Chord position stored in a fixed unit derived from the shared constants

`ChordSymbol = { id, measureIndex, tickOffset, text }`. `tickOffset` is measured in `CHORD_TICKS_PER_QUARTER` ticks per quarter note.

- **New constants**, each defined once in `src/model/constants.ts`:
  - `MIN_TUPLET_ACTUAL = 2`
  - `MAX_TUPLET_ACTUAL = 11`
- **Shared math:** `gcd` / `lcm` move out of `layout.ts` (where they are private today) into `src/model/accessors/ticks.ts`, exported once. `computeDivision` in `layout.ts` imports them, so no copy is left behind.
- **Derived unit:** `CHORD_TICKS_PER_QUARTER` is computed, not written as a literal, in `src/model/accessors/ticks.ts` next to `lcm`. Its value is `lcm(DEFAULT_DIVISION, MIN_TUPLET_ACTUAL, ..., MAX_TUPLET_ACTUAL)`, which is 27720 today (`2^3 * 3^2 * 5 * 7 * 11`). Changing `DEFAULT_DIVISION` or the bounds changes it automatically. The 27720 number appears only in comments and test expectations, never as a constant.
- **Why it converts exactly:** a measure's layout division is `lcm(DEFAULT_DIVISION, its tuplets' actual sizes)`. With every `actual` inside the bounds, that division always divides `CHORD_TICKS_PER_QUARTER`. So `chordTick = layoutTick * (CHORD_TICKS_PER_QUARTER / division)` is always a whole number, and the reverse conversion lands exactly on the layout's slot ticks. The schema enforces the bounds (file-io "Tuplet sizes are validated"), so no file can break this.
- **Tuplet creation is unchanged:** `TUPLET_RATIOS` in `tuplets.ts` (`Alt+2` to `Alt+7`) stays as it is. The 2-11 limit is what the data model and file loader accept, so 8- to 11-tuplets from files or future entry keys still work.
- **Alternatives:**
  - The measure's layout tick: the chord moves when a tuplet is added or removed.
  - A rational `{ numerator, denominator }` of a whole note: future-proof for any tuplet, but heavier for every comparison and sort.
  - A hard-coded `DEFAULT_DIVISION * 7`: breaks silently if the default or the allowed tuplets change. Rejected by the user in favour of deriving it.
- Raising `MAX_TUPLET_ACTUAL` later changes the unit, so stored `tickOffset` values must be rescaled in a migration (see Risks).

### D2. Chord slots computed in the model, consumed by layout

A pure accessor `chordSlotTicks(score, measureIndex): number[]` in `src/model/accessors/` returns the sorted, de-duplicated ticks (in `CHORD_TICKS_PER_QUARTER` units) of:
- every note, dot and rest start in every `visible` part,
- plus every chord tick in that measure that is before the measure's content end.

"Content end" = the longest part's total ticks in that measure. A chord at or past it is neither drawn nor reachable. Mutations that shorten a measure's expected length delete such chords (spec: "Chords follow measure edits").

- Layout, when `showChords` is on, merges the chord ticks (converted to the measure's layout division) into `sortedTicks` before building `tickSlots`. That gives an orphaned chord its own slot, per the spec "A chord keeps its slot after its notes change".
- When `showChords` is off, layout ignores chords entirely. The page is identical to a score without chords (WYSIWYG).
- Navigation (D4) and the clipboard walk `chordSlotTicks` across measures.
- **Alternative:** compute slots inside layout and read them from the plan. Rejected: navigation would depend on the renderer, which breaks the model import rule.

### D3. Chord band in the band stack

- New band between the system annotation band and the first shown part's annotation band.
- Reserved only in rows with at least one chord, and only when `showChords` is on.
- Height: `chordFontSize + CHORD_BAND_BOTTOM_GAP`.
- `RowLayout.chordBandTop: number | null` (baseline y), so the chord pass and the cursor overlay don't re-derive geometry.
- Only the row's first shown part (`RowLayout.partOrder[0]`) carries it. Other parts' geometry is unchanged.
- The chord text width (measured on the formatted glyph runs from D6, plus `2 × CHORD_SLOT_GAP`) feeds the same per-tick `max()` as `lyricWidthAtTick`.
- New named constants in `layout.ts`: `CHORD_FONT_SCALE`, `CHORD_BAND_BOTTOM_GAP`, `CHORD_SLOT_GAP`. Chords are upright and regular weight, so they read apart from italic annotations.

### D4. Chord Mode uses the one cursor plus `chordTickOffset`

- `EditorState` gains `chordTickOffset`, `chordDraft` and `chordSelectionAnchor`. The mode union gains `"chord"`.
- **Entry:** `enterMode("chord")` in `modes.ts` sets `chordTickOffset` = the start tick (chord unit) of the note under `cursorPosition`, or the first slot of measure 0. With `showChords` off it refuses, returning a rejection that App/keyboard turn into a toast.
- **Movement:** a pure `chordSlotStep(score, { measureIndex, tickOffset }, "next" | "prev")` in `navigation.ts` walks `chordSlotTicks` across measures and skips collapsed blocks.
- **Sync:** after each move, `soundingNoteAt(score, partId, measureIndex, tick)` (accessor) finds the active part's note that covers the tick, and `cursorPosition.noteIndex` is set to it. So leaving the mode needs no extra step.
- **Saving:** `commitChordDraft` (twin of `commitLyricDraft`) calls `setChord(score, measureIndex, tickOffset, text)` in the new `src/model/mutations/chords.ts`. An empty text removes the chord. An unchanged text returns the same score, so it adds no undo entry.
- **Alternative:** a separate `chordCursor`. Rejected by the user: it splits position state across modes.

### D5. Chord mutations follow measure ops

`src/model/mutations/chords.ts` holds `setChord`, `clearChordsInRange` and `shiftChordsForMeasureInsert/Delete`. `measure-ops.ts` and the meter / partial-length setters call these, the same way they already shift `annotations`. `duplicateMeasure` copies the source measure's chords with new ids.

### D6. Accidental substitution as a pure formatter

`formatChordText(text): { text: string; kind: "plain" | "flat" | "sharp" }[]` lives next to `cue-syntax.ts` in `src/renderer/`. Both measurement and drawing use it, so width and glyphs can't drift (same pattern as `parseCue`). The rules are in the spec. The stored text is never changed.

### D7. Chord render pass

- New `src/renderer/chord-renderer.tsx`, composed in `ScoreCanvas` after the annotation pass. It is Pass 12, and §4.5's pass list gains it.
- It draws the chords, plus the Chord Mode draft, caret and range highlight as non-printing overlays (as `lyric-renderer` does for the lyric draft).
- `hit-testing.ts` gains a `chord` hit kind, so a click enters Chord Mode at that slot.

### D8. Rehearsal mark as an annotation with its own band

- `AnnotationType` gains `"rehearsal"`, anchored like navigation marks.
- `packSpanLevels` and the system-band depth count skip it.
- Layout reserves a rehearsal band at `bandStackTop` (above the label band) in rows that have a mark. Its height is the box height: font size plus vertical padding.
- `annotation-renderer.tsx` (Pass 11) draws a bold text plus a `<rect>` border. The left edge is at the measure's left barline plus the same offset segno uses. It claims no horizontal layout budget (like barline glyphs).
- **Toolbar:** a Rehearsal mark button in the annotation group calls `addRehearsalMark(score, measureIndex)` in `annotations.ts`. That either selects the existing mark or creates one with `suggestRehearsalText(score, measureIndex)`.
- **Panel:** the annotation context, with `maxLength={4}`, no presets and no italic/bold toggles for this type.

### D9. Clipboard kind for chords

`ClipboardContent` gains `ChordClipboard = { kind: "chords"; entries: (string | null)[] }`. Copy, cut and paste live in `clipboard-ops.ts` beside the lyric ones and walk `chordSlotTicks`. Paste stops at the score's last slot. It is one undo step.

### D10. Collapse rejection reasons

- `collapseMeasures` gains two reject reasons: `"rehearsal"` (carrying the mark's value and bar number) and `"chords"`.
- `COLLAPSE_REJECT_MESSAGE` in `App.tsx` becomes a function of the reason, so the rehearsal message can name the mark and bar: `Can't collapse across rehearsal mark "B" (bar 12). Collapse each side separately.`
- A mark on the range's first measure passes.

### D11. Arranger

- Delete `ARRANGER_PREFIX` and `ARRANGER_FONT_SCALE`. Arranger lines draw at `ATTR_FONT_SCALE`.
- `arrangerStart` stays only for the React key names.
- No schema or migration change.

### D12. Format 3.8

- `CURRENT_VERSION = "3.8"`.
- Tuplet `ratio.actual` becomes an integer between `MIN_TUPLET_ACTUAL` and `MAX_TUPLET_ACTUAL`, imported from the model constants (no literal bounds in the schema).
- `score-schema.ts`:
  - `chords` is optional and defaults to `[]`.
  - `showChords` is optional and defaults to `true`.
  - The annotation `type` enum gains `"rehearsal"`.
  - The `.superRefine` checks chord bounds and uniqueness, rehearsal null anchors, length 1–4, and one mark per measure.
- No migration step (MINOR).

## Risks / Trade-offs

- [The chord unit depends on `DEFAULT_DIVISION` and `MAX_TUPLET_ACTUAL`] → Derived in one place (D1). Changing either one changes the meaning of stored `tickOffset` values, so that change must ship with a migration that rescales `Score.chords`. A unit test pins the derived value, so the change can't happen unnoticed.
- [The schema now rejects tuplets outside 2-11] → The editor can only create 2-7, so only a hand-edited file could fail. The failure goes through the existing two-tier error message. Accepted as a MINOR-version tightening.
- [Orphaned chord slot changes spacing slightly] → Accepted by the user. The slot disappears once the chord is removed.
- [Chord band and annotation cursor share space] → The annotation cursor already handles an empty system band and an empty part band sharing a y position. The chord band sits between them only when populated, so in that case the cursor target stays unambiguous by y.
- [Many band kinds above the first part grow the first row] → Each band is reserved only when populated, so rows without chords or marks are unchanged (spec scenarios cover this).
- [Rehearsal box wider than a collapsed block] → It sits in its own band, and only one mark is allowed per measure, so it can only touch the next measure's mark. Accepted.
- [Older app opening a 3.8 file] → Version gating already treats a newer MINOR per the file-io spec, so no new behavior is needed.

## Migration Plan

- No data migration. Older files load with no chords, chords shown, and the arranger text as stored (the `Arr. ` prefix just disappears).
- Rollback = revert the change. Files saved at 3.8 would then hit the older app's version gate.

## Open Questions

- Exact values for `CHORD_FONT_SCALE`, `CHORD_SLOT_GAP` and the rehearsal box padding. Tune visually during implementation, with no spec impact.
