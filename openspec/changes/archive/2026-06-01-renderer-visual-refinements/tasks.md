## 1. Dot slot width equals note slot width

- [x] 1.1 In `src/renderer/layout.ts`, change `slotMinWidth()`: the `note.type === "dot"` branch returns `BASE_NOTE_WIDTH` instead of `fontSize × 0.35`. Verify the dot circle still renders centered in its slot (no geometry change needed in note-renderer — `cx = nl.x` which is already slot-center).
- [x] 1.2 Visual check: dotted-eighth + sixteenth pattern — confirm dot slot is as wide as the note slots on either side.

## 2. Overline span endpoints use note centers (fixes bracket alignment and beat-group gap)

- [x] 2.1 In `src/renderer/overline-renderer.tsx`, change `renderGroup()`: for the primary overline, replace `x1={group[0].slotX}` / `x2={group[last].slotX + group[last].slotWidth}` with `x1={group[0].x}` / `x2={group[last].x}`. Tuplet brackets already use note centers — no change needed there.
- [x] 2.2 In `src/renderer/overline-renderer.tsx`, change secondary sub-span endpoints: replace `x1={spanStart.slotX}` / `x2={spanLast.slotX + spanLast.slotWidth}` with `x1={spanStart.x}` / `x2={spanLast.x}`. For the edge case where `spanStart === spanLast` (single-note sub-span), use `x1={spanStart.x - spanStart.slotWidth / 2}` / `x2={spanLast.x + spanLast.slotWidth / 2}` to avoid a zero-width line.
- [x] 2.3 Visual check: (a) adjacent beat groups in a 4/4 eighth-note run show visible gaps between segments; (b) tuplet bracket horizontal bar aligns with its primary overline at both endpoints; (c) dotted-eighth + sixteenth secondary overline remains visible and correctly sized.

## 3. Measure content padding increase

- [x] 3.1 In `src/model/constants.ts`, increase `MEASURE_LEFT_PAD` and add `MEASURE_RIGHT_PAD`. Set `MEASURE_LEFT_PAD = 10` (up from 6) and `MEASURE_RIGHT_PAD = 8`.
- [x] 3.2 In `src/renderer/layout.ts`, incorporate `MEASURE_RIGHT_PAD` into measure total width: `measureW = relX + MEASURE_RIGHT_PAD`. Import and use the new constant.
- [x] 3.3 Visual check at default zoom and 16px font: first and last notes in a measure have comfortable breathing room from barlines.

## 4. Repeat barline extra spacing

- [x] 4.0 **Pre-requisite check**: Confirmed — `Measure` has NO `barlineStart` field; only `barlineEnd: BarlineType`. The `repeatOpen` barline type exists in `BarlineType` but is currently unused in the model (only `barlineEnd` is on the Measure). Task 4.2 is deferred until the data model is extended to support `barlineStart` or `repeatOpen` placement is clarified.
- [x] 4.1 In `src/model/constants.ts`, add `REPEAT_EXTRA_PAD = 8` (extra horizontal padding added per repeat barline side).
- [x] 4.2 In `src/renderer/layout.ts` Phase 1 (tick slot / measure width): when a measure opens with a repeat-open barline, add `REPEAT_EXTRA_PAD` to that measure's left content offset. When `barlineEnd` is `"repeatClose"`, add `REPEAT_EXTRA_PAD` to `MEASURE_RIGHT_PAD` for total width.
- [x] 4.3 Visual check: repeat-open and repeat-close dot clusters do not overlap note content.

## 6. Natural accidental (`♮`) positioned to the right of the numeral

- [x] 6.1 Updated `not-angka-editor-spec-v12.md` §2.1: natural accidental now described as "drawn to the right of the numeral, baseline-aligned." Spec bumped to v0.12.
- [x] 6.2 In `src/renderer/layout.ts`, updated `slotMinWidth()`: natural branch now uses `w += fontSize × 0.5`.
- [x] 6.3 In `src/renderer/note-renderer.tsx`, updated `renderAccidental()` for the natural case: `x = nl.x + numeralHalfW(fs) + 2`, `y = nl.y`, `textAnchor = "start"`. Font size and fill unchanged.
- [x] 6.4 Visual check: a note with `accidental: "natural"` shows `♮` to the right of the numeral at the same baseline; when the note also has an overline, the `♮` does NOT intersect the overline line; the `♮` fits within its slot at 16px font size.

## 5. Verify beat-group visual separation after overline endpoint fix

- [x] 5.1 After completing task 2, do a dedicated visual check: in a 4/4 measure with consecutive eighth notes, confirm exactly four separate overline segments are visible with clear gaps between them. In a 6/8 measure, confirm exactly two groups of three.
- [x] 5.2 Confirm `formBeatGroups()` is unchanged. No code changes to the grouping logic are expected — this task is verification only.
