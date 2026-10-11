# Tasks

## 1. Data model and file format

- [x] 1.1 Add `hideWhenEmpty: boolean` to `Part` in `src/model/types.ts`, add `showAllPartsOnFirstSystem: boolean` to `ScoreDisplaySettings`, and set `DEFAULT_DISPLAY_SETTINGS.showAllPartsOnFirstSystem = false` in `src/model/constants.ts`. Default `hideWhenEmpty: false` in `addPart` (`parts.ts`) and `createNewScore` (`new-score.ts`). Add the field to `demo-score.ts` and `sample/demo-score-sample.json` (keep both in sync) and to the ~12 test fixtures that build literal `Part` objects. Verify: `pnpm tsc --noEmit` passes and the existing vitest suite is green.
- [x] 1.2 Add `toggleHideWhenEmpty(score, partId)` to `src/model/mutations/parts.ts`, mirroring `toggleHideEmptyVerses`, and export it via the mutations barrel. Verify: a new unit test in `parts.test.ts` shows it flips only the target part and returns a new score object.
- [x] 1.3 In `src/io/score-schema.ts`: `partSchema.hideWhenEmpty: z.boolean().default(false)` and the display-settings `showAllPartsOnFirstSystem: z.boolean().default(false)`. Bump `CURRENT_VERSION` to `"3.1"`. Verify with new tests in `notangka-file.test.ts` / `round-trip.test.ts`:
  - a 3.0 file without the fields loads with both `false` and no migration step
  - a round trip preserves `true` values
  - a non-boolean `hideWhenEmpty` fails validation
  - (file-io and score-data-model spec scenarios)
- [x] 1.4 Bump the product spec to v32 and update it:
  - `git mv not-angka-editor-spec-v31.md not-angka-editor-spec-v32.md`
  - header: `Version:` `0.31` → `0.32`, and `Last updated:` set to the implementation date
  - closing footer: `End of Specification v0.32`
  - content: §4.3 Part and ScoreDisplaySettings get the new fields, §3.18 gets format `3.1`, and §2.6 / §3.8 / §3.14 / §4.5 get the part-hiding behavior (per-row part set, navigation skip, layout computed in `App`)
  - fix every `spec-v31` reference in `openspec/config.yaml` (3 places) and `CLAUDE.md` (1 place)
  - Verify: `grep -rn "spec-v31" CLAUDE.md openspec/config.yaml` returns nothing, the v32 file's header and footer both say `0.32`, and grep finds both field names in §4.3.

## 2. Layout: per-row part sets (Pass 1, §4.5)

- [x] 2.1 Add `partOrder: string[]` to `RowLayout` in `src/renderer/layout.ts`. In the row loop, set it to all visible parts for now, and thread it into `computePartHeightBudgets`, `computeRowPositions` and `buildMeasureLayout` in place of the score-wide `visibleParts` / `partOrder` (design D1, D2). Verify: a new regression test asserts the demo score's plan is deep-equal to the pre-change plan, apart from the new field.
- [x] 2.2 Implement `isPartEmptyInRange(...)` in `layout.ts` (design D3). It checks rests and rest-dots in all voices, point annotations, overlapping span annotations and overlapping slurs. Collapsed blocks count as empty. Verify: unit tests cover each score-renderer "Emptiness rule" scenario:
  - rests and rest-dots only
  - voice-2 note
  - dynamic over rests
  - hairpin passing through the row
  - multi-rest block
- [x] 2.3 Compute each row's part set in the row loop:
  - flagged parts that are empty in the row are dropped
  - row 0 override when `showAllPartsOnFirstSystem` is on
  - zero-part fallback to the first visible part
  - prelim measures, invalid-measure detection and row packing stay on all visible parts
  - Verify: layout tests cover the score-renderer scenarios for the per-row part set, zero-part fallback, first-system setting and "hiding is vertical only" (rows hold the same measures and widths with flags on or off).
- [x] 2.4 Make the first-part anchors row-local: bar-number box padding, system annotation band, volta band top, `barlineTop`, key/meter label band, and `rowContentBottom` as the last shown part. Verify: a layout test with Soprano hidden in a row carrying a volta and a tempo mark asserts those anchors sit above Alto's content top.
- [x] 2.5 Add `buildPartShownLookup(plan)` in `layout.ts`. It returns a `PartShownLookup` (type defined in the model layer and exported from `@/src/model`, design D5) backed by a `Map<measureIndex, Set<partId>>` that covers every measure inside collapsed blocks. Verify: unit test on a plan with a hidden middle row, including a collapsed-block row.

## 3. Render passes read the row's part set

- [x] 3.1 Pass 5 barlines (`barline-renderer.tsx`) and Pass 6 part labels (`header-renderer.tsx`): iterate `row.partOrder` instead of `plan.partOrder`. Verify:
  - unit tests for "Barline spans only the row's shown parts" and "Part hidden in one row has no label there"
  - `grep -n "plan.partOrder" src/renderer/barline-renderer.tsx src/renderer/header-renderer.tsx` returns nothing
- [x] 3.2 Pass 2 notes (`note-renderer.tsx`) and Pass 10 lyrics (`lyric-renderer.tsx`):
  - use `row.partOrder`
  - lyrics drops its inline `score.parts.filter(p => p.visible)`, and the draft-caret "next part" fallback uses the row's set
  - Verify: unit tests show no note or lyric elements for a part in a row where it's hidden, and grep finds no `plan.partOrder` or inline visible filter in either file.
- [x] 3.3 Pass 7 cursor (`cursor-renderer.tsx`): look up the "next part" in `row.partOrder`. Draw no cursor, active-part bar or selection highlight for a part missing from its row's part set (design D8). Verify: unit tests for "Cursor disappears with its part" (the position is unchanged) and "Selection highlight skips hidden measures".
- [x] 3.4 Hit-testing (`hit-testing.ts`):
  - resolve part bands from `row.partOrder`
  - resolve the system band to the row's first shown part
  - Verify: unit tests for the three canvas-hit-testing scenarios, and `grep -n "plan.partOrder" src/renderer/` shows only row-independent uses.

## 4. Lift layout into `App` (design D4)

- [x] 4.1 Create `src/hooks/useLayoutPlan.ts`. Move `usePrintDetection` and the `computeLayout` memo out of `ScoreCanvas.tsx`, using the same memo keys, and return `{ plan, isPrinting }`. Change `ScoreCanvasProps` to take `plan` and `isPrinting`, and remove its own layout and print hook. Wire both in `src/App.tsx`. Verify:
  - `pnpm tsc --noEmit` passes
  - in the browser preview the demo score renders identically in page view, pageless view and print preview
  - no console errors
- [x] 4.2 In `App.tsx`, memoize `buildPartShownLookup(plan)` on `plan` and add it to the `useKeyboardHandler({...})` slice as `isPartShownAt` (the `StoreSlice` type gains an optional field). Verify: `tsc` passes and existing keyboard handler tests stay green without passing the field.
- [x] 4.3 Update `CLAUDE.md`:
  - File Map: the new `src/hooks/useLayoutPlan.ts`, and `ScoreCanvas` no longer runs Pass 1
  - Data Model Invariants: the `Part.hideWhenEmpty` line
  - Verify: both entries are present and §Rendering still matches the code.

## 5. Navigation skips hidden spots (design D5–D7)

- [x] 5.1 Add `nextShownMeasure(score, partId, fromIndex, direction, lookup)` to `src/model/mutations/navigation.ts` (it honors collapsed-group heads). Give `moveCursor` an optional `PartShownLookup`:
  - `←`/`→` jump to the nearest shown measure, or stay put if there is none
  - `↑`/`↓` filter candidate parts by the lookup at the cursor's measure
  - Verify: unit tests for the keyboard-input scenarios "Down skips a hidden part", "No shown part below", "Right arrow jumps over a hidden row", "Left arrow lands on the last shown note" and "Nothing shown ahead". Existing `moveCursor` tests pass unchanged.
- [x] 5.2 Add the optional lookup to `moveToNextMeasure` / `moveToPrevMeasure`, `extendSelection` (skip on the moving end, keep hidden notes in the selection) and `cursorSlotStep` (annotation and lyric stepping). Verify: unit tests per primitive, including "Selection extension skips the hidden row but still covers it". Existing tests pass unchanged.
- [x] 5.3 In `src/hooks/useKeyboardHandler.ts`:
  - pass `isPartShownAt` to every navigation call (input/select arrows, `Tab`/`Shift+Tab`, `Shift+arrows`, annotation and lyric stepping)
  - filter the inline annotation-band `↑`/`↓` by it
  - post-process the cursor after note, rest and paste entry with the forward skip (design D7)
  - Verify: handler tests for "Annotation band navigation skips the hidden part" and "Entering the last note of a row".
- [x] 5.4 Add the navigation invariant test. Build a fixture with a flagged part hidden in its middle row, drive every navigation key in every mode from positions around it, and assert the cursor never ends on a part hidden in its row unless the score changed. Also cover the "Delete then retype", "Undo brings the part back" and "Moving away makes the spot unreachable" scenarios. Verify: the test passes, and fails if any one call site drops the lookup (check by temporarily removing one).

## 6. UI controls

- [x] 6.1 In `components/editor/voice-panel.tsx`, add the "Hide part when empty in row" `DropdownMenuCheckboxItem` next to "Hide empty verses per row". It's always enabled. Wire `onToggleHideWhenEmpty` from `App.tsx` to `toggleHideWhenEmpty` as one `setScore` call. Verify in the browser preview:
  - on the demo score with Alto emptied in one row, checking hides Alto there
  - `Ctrl+Z` restores it
  - the checkbox stays enabled with only one visible part
- [x] 6.2 In `components/editor/properties-panel.tsx`, add an "Always show every part on the first system" checkbox next to "Show Bar Numbers", bound through `onDisplayChange({ showAllPartsOnFirstSystem })`. Verify in the browser preview: with a part hidden in row 0, checking it brings the part back on row 0 only, and it's unchecked on a new score.
- [x] 6.3 Record the change in `decision-history.md` (why `hideWhenEmpty` is a plain boolean, why layout moved to `App`, the cursor-kept behavior). Verify: the entry exists and links to `openspec/explore/2026-10-04-hide-empty-part-per-row.md`.

## 7. Integration check

- [x] 7.1 End-to-end in the browser preview:
  1. Open a sample SATB score and flag every part.
  2. Confirm rows drop empty parts, multi-rest-only rows fall back to the first part, barlines, labels and volta/tempo anchors follow the first shown part, and print preview matches the screen.
  3. Navigate across hidden rows with arrows, `Tab`, `Shift+arrows` and annotation mode.
  4. Delete the last note of a part in a row, then retype it.
  5. Save, reopen and confirm the flags persist and the file version is `3.1`.
  - Verify: screenshots of the flagged score and print preview, and the full vitest suite is green.
