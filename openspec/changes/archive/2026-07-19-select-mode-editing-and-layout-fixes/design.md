# Design: select-mode-editing-and-layout-fixes

## Context

Select mode is currently read-only in practice: `handleNotePropertyChange` in `src/App.tsx` is a stub, all toolbar note buttons carry `disabled={editorMode != "input"}`, and pitch/rest/duration keys are gated behind `mode === "input"` in `handleNoteEntryModeKey`. Meanwhile the per-note toggle shortcuts (`Shift+S/F`, `N`, `Shift+A/D/E`, `-`, `Ctrl+↑/↓`) *already* work in select mode — they only require a `cursorPosition` — so the keyboard and the toolbar disagree about what select mode can do.

`replaceInPlaceAtCursor` (`src/model/mutations/entry.ts`) was deliberately built and left uncalled in the post-M7.5 session, reserved for exactly this select-mode ("edit mode") split.

Three independent defects ride along:

- **Line break on a collapsed block**: `toggleLineBreakAfterMeasure(head)` stores `head+1`, an index *inside* the group. `pmHasForcedBreak` (layout.ts) treats any interior index as "break before the group," while `drawLineBreakMarkers` renders the `↵` at the block's right edge — the marker says "after," the reflow says "before," and after a later expand the stored index breaks the row mid-former-block.
- **Key-change tonic mode**: `Measure.keyChange` is `string | null`; the dialog writes `tonicMode` to the whole `Score`, so a "La = A" change at bar 20 silently relabels the opening "Do = C" header.
- **Label overlap**: `renderKeyChangeLabels` draws at `barNumberBoxBottom - KEY_CHANGE_Y_GAP`. The first part's above-baseline budget only guarantees the *numeral* clears the bar-number box (`minAboveForBox`); when overline stacks/tuplet brackets dominate `aboveH`, their top reaches the row top and collides with the label band.

## Goals / Non-Goals

**Goals:**

- Select mode edits the cursor note: pitch replace in place, duration re-place with insert-identical tick resolution, both leaving the cursor where it is.
- Toolbar and properties panel reflect the cursor note's state and mutate it immediately; one dispatch vocabulary shared by keyboard, toolbar, and panel.
- Remove the pre-armed accidental/articulation entry state (single source of truth: the note itself).
- Line-break toggle on a collapsed block = break before the block, marker at block start.
- Tonic mode localized per key change; header keeps `Score.tonicMode`.
- Rows with key/meter-change labels reserve label height; rows without them are pixel-identical to today.

**Non-Goals:**

- Batch range edits (duration/pitch replace is cursor-note-only).
- "Break after block" gesture; a new distinct edit mode; persisted-data migration tooling beyond tolerant reads.

## Decisions

### D1 — Select-mode pitch replace goes through `replaceInPlaceAtCursor`; its cursor no longer advances

`1`–`7` in select mode calls `replaceInPlaceAtCursor` building a `type:"note"` from the existing slot (spread) + new degree. The function's `newCursor` changes from `moveCursor(score, cursor, "right")` to `cursor` (behavior change to the existing exported function, per user direction — no current caller depends on the advance since it is uncalled today). `0` in select mode replaces with a rest the same way. Slot `duration`/`tuplet`/`voice` are preserved, which makes pitch replace tuplet-safe for free.

*Alternative considered*: routing through `placeSequence` at `activeDuration` — rejected; that is input-mode consume semantics, and select mode must not resize the slot on a pitch edit.

### D2 — Duration re-place is a new mutation `replaceDurationAtCursor(score, cursor, duration)` in entry.ts

Implementation: take the note at cursor (head note; reject/no-op on `type:"dot"`? — see D3), build `insertSeq` exactly as `insertNoteAtCursor` would for the new duration (whole/half expand to quarter+dots; rests expand via `expandRest`) but **seeded from the existing note's identity** (degree/octave/accidental/articulations/tied for notes; rest stays rest), then run it through `handleBeatCrossing` + `placeSequence` from the same cursor. Discard the returned `newCursor`; keep `cursor` (clamped if the slot count shrank). Tuplet members route through `insertIntoTupletGroup` instead, mirroring `insertNoteAtCursor`'s existing branch. `placeSequence`'s `over-wide` warning surfaces as a toast.

*Alternative considered*: mutate `note.duration` in place — rejected; it breaks the measure's tick sum, which is the whole reason the insert engine exists.

### D3 — Dot slots and rests under duration re-place

- Cursor on a `type:"rest"`: re-place as a rest of the new duration (consume/fill as usual).
- Cursor on a `type:"dot"`: no-op with a toast ("select the note, not its sustain dot") — a dot has no independent identity to re-place.

### D4 — Toolbar becomes mode-dependent; one dispatcher in App.tsx

`App.tsx` grows a single `applyNoteEdit(property, value)` dispatcher (degree | rest | duration | octaveShift | accidental | articulation | tie) that resolves `selectedNoteId → noteIdToCursorPosition` and calls the matching mutation. `handleNotePropertyChange` and every toolbar `onX` handler route through it; the keyboard handler keeps calling mutations directly (it already has the cursor and its own collapsed-block `scoreForEdit` guard — App's dispatcher applies the same expand-first guard).

Toolbar props change from entry-state to a `noteState` snapshot (the existing `noteProperties` memo) plus `editorMode`:

- **Select mode**: all buttons enabled iff a note/rest is under the cursor; `active` derives from the note (`duration === value`, `accidental === x`, `articulations.includes(x)`, `tied`, octave up active when `octave > 0`, down when `< 0`). Pitch-only buttons (accidental/octave/tie/articulation) disabled on rests and dots; duration buttons disabled on dots.
- **Input mode**: duration buttons keep reflecting/setting `activeDuration` (deferred until insert — unchanged). Accidental/articulation/octave/tie buttons apply to the cursor note immediately (identical to their shortcuts, which already behave this way in input mode).

### D5 — `activeAccidental` / `activeArticulations` removed from EditorState

`insertNoteAtCursor` always inserts with `accidental: null, articulations: []`; `InsertNoteOptions` drops both fields. Store, keyboard handler, toolbar props, and `App.tsx` references are removed. `activeOctaveShift` **stays** — octave is part of pitch entry ergonomics (consecutive entries in the same octave), unlike accidentals which are per-note exceptions. Persisted `EditorState` is not in localStorage (only `score` is), so no data concern.

*Alternative considered*: keeping pre-armed accidentals alongside note-state display — rejected as a hidden-mode UX (two sources of truth on the same button); matches the enter-plain-then-modify convention of mainstream notation editors.

### D6 — Block-aware line break: map the target to the group head

`toggleLineBreakAfterMeasure` gains block awareness: if the target measure (or the measure *after* it, i.e. stored index `N+1`) falls inside a collapsed group, the stored index becomes the group's **first** measure index (`groupHeadAndSize`), meaning "this block starts a new row." `drawLineBreakMarkers` needs no change for the break-before case (stored `head`, marker anchors at `head − 1`'s right edge — the measure before the block, visually at the block's start boundary). The context-menu label check in `App.tsx` (`lineBreaks.includes(measureIndex + 1)`) is updated with the same mapping so toggle-off works. `toggleLineBreak` (raw stored-index primitive, marker click-to-remove) is unchanged.

### D7 — `Measure.keyChange` becomes `{ key: string; tonicMode: TonicMode } | null`

- `setMeasureKeyChange(score, measureIndex, change: { key, tonicMode } | null)` — signature widened; still writes across every part, never touches `Score.tonicMode`.
- New accessor `effectiveTonicMode(score, measureIndex): TonicMode` (walk `keyChange` marks from 0, falling back to `Score.tonicMode`) — dialog seed and any future consumers.
- `renderKeyChangeLabels` formats with the change's own `tonicMode`; the header keeps `score.tonicMode`.
- **Tolerant read**: a single `normalizeKeyChange(value): { key, tonicMode } | null` guard applied at the store's localStorage hydration point (one pass over measures), treating a legacy `string` as `{ key: value, tonicMode: score.tonicMode }`. Renderers and mutations then assume the new shape.
- `demo-score.ts` + `sample/demo-score-sample.json` updated together (the two Db entries at measure index 9).

*Alternative considered*: sibling field `keyChangeTonicMode` — rejected; the pair is atomic (a change without a mode is meaningless) and the object keeps set/clear one field.

### D8 — Conditional label band in layout, annotation-band pattern

In `computePartHeightBudgets` (or its call site), detect per row whether any measure in the row group carries `keyChange` or `timeSignatureChange`. If so, add `labelBandH = fontSize × KEY_CHANGE_FONT_SCALE + gap` into the first part's above-budget the same way `sysAnnotationBandH` is folded in (labels sit between `barNumberBoxBottom` and the system annotation band; system annotations shift down below the label band in rows that have both). `renderKeyChangeLabels` keeps its current anchor expression — the band guarantees clearance rather than moving the label. One shared band serves both label kinds (they already render side-by-side on one baseline). Rows without such labels get `labelBandH = 0` → pixel-identical output (WYSIWYG/print unaffected).

*Alternative considered*: pushing labels above the row into inter-row spacing — rejected; inter-row spacing is a user display setting and print output must stay deterministic.

## Risks / Trade-offs

- [D2's placeSequence reuse can consume a following note when lengthening] → intended and identical to insert semantics; the user asked for exactly this resolution. Undo is one step.
- [Removing entry accidental state changes input-mode muscle memory] → the shortcuts already worked post-hoc; only the toolbar's pre-arm behavior disappears. Flag in spec §7.1.
- [Cursor kept after duration re-place may point at a different note object (same index)] → acceptable; index-based `CursorPosition` semantics are unchanged elsewhere. Clamp when the measure's note count shrank.
- [Legacy `keyChange` strings in localStorage] → normalized once at hydration (D7); demo/sample regenerated. Export paths (M8 MusicXML) not yet built, so no external format concern.
- [Label band shifts vertical layout of affected rows] → deliberate; that is the fix. Rows without labels are untouched, verified by comparing layout output on a label-free score.
- [Toolbar `active` deriving from `noteProperties` re-renders on every cursor move] → `noteProperties` is already memoized in App.tsx; toolbar is cheap.

## Open Questions

- None blocking. (Whether `0` in select mode should replace-with-rest via D1 is assumed yes — it is the natural dual of `1`–`7`; flag at review if unwanted.)
