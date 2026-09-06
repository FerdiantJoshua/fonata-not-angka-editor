## 1. Data model and product spec

- [ ] 1.1 Change `BarlineType` in `src/model/types.ts` to `"normal" | "double" | "final" | "heavy" | "double-heavy"`, removing `repeatOpen`/`repeatClose`; verify `pnpm tsc --noEmit` lists every call site that must change (the failures are the work inventory for tasks 1.2–1.4)
- [ ] 1.2 Add `repeatStart: boolean`, `repeatEnd: boolean`, `repetitionCount: number | null` to `MeasureProperty`, and add the `Volta` interface plus `Score.voltas: Volta[]`; verify type-check passes once `createMeasureProperty` and `createNewScore` supply the new fields
- [ ] 1.3 Extend `createMeasureProperty` in `src/model/accessors/factory.ts` to emit the three new fields at their defaults (`false`, `false`, `null`); verify a unit test asserts a fresh entry has no repeat state
- [ ] 1.4 Reset `voltas: []` in `createNewScore` (`src/model/mutations/new-score.ts`) alongside the existing `lineBreaks`/`pageBreaks`/`slurs`/`annotations` resets; verify a unit test creates a new score from one carrying voltas and asserts `voltas` is empty — this is the `{ ...score }` inheritance trap from the 2.0 refactor
- [ ] 1.5 Bump `CURRENT_VERSION` to `"3.0"`; verify the version-gate test for a mismatched major still reports correctly
- [ ] 1.6 `git mv` the product spec to `not-angka-editor-spec-v31.md`, updating §3.1/§3.4/§3.18 for the new fields, `Score.voltas`, and the 3.0 format version; bump the `Version:`/`Last updated:` headers and closing footer, and update the references in `openspec/config.yaml` and `CLAUDE.md`; verify no file still references `v30`

## 2. IO — schema and migration

- [ ] 2.1 Update `barlineTypeSchema` and `measurePropertySchema` in `src/io/score-schema.ts` for the new enum and three fields, with `repetitionCount` as null-or-positive-integer; verify unit tests reject `"repeatOpen"`, `repetitionCount: 0`, and a negative count
- [ ] 2.2 Add `voltaSchema` and `Score.voltas` to the score schema, with a `.superRefine` enforcing `startIndex <= endIndex`, in-range indices, and no overlap between any two voltas; verify unit tests reject an inverted range, an out-of-range `endIndex`, and an overlapping pair
- [ ] 2.3 Register the 2.x → 3.0 migration in `src/io/migrations.ts`, matched by MAJOR version: coerce `"repeatOpen"`/`"repeatClose"` to `"normal"` with one `issues[]` entry naming the measure, and default missing `voltas` to `[]`; verify a test opens a 2.0 fixture containing both retired values and asserts the coercion, the issue text, and that no repeat mark was inferred
- [ ] 2.4 Regenerate the `sample/` fixtures to 3.0, keeping one untouched 2.0 file carrying `repeatOpen` as a permanent migration regression case (mirroring how `Score_001.notangka` was kept at 1.4); verify `samples.test.ts` passes over the regenerated set
- [ ] 2.5 Verify a round-trip test saves and reopens a score with repeat marks, a repetition count, and two adjacent voltas, asserting every field and both ranges survive unchanged

## 3. Mutations

- [ ] 3.1 Add repeat setters for `repeatStart`, `repeatEnd`, `repetitionCount` in a new `src/model/mutations/repeats.ts`, leaving `barlineEnd` untouched when `repeatEnd` flips; verify a test sets `barlineEnd: "double"`, toggles `repeatEnd` on then off, and asserts the barline value survived both transitions
- [ ] 3.2 Add volta CRUD (`addVolta`, `removeVolta`, `setVoltaText`, `setVoltaRange`) in a new `src/model/mutations/voltas.ts`, rejecting overlaps and inverted ranges with a machine-readable reason code like `collapseMeasures` does; verify unit tests cover accept, overlap-reject, inverted-reject, and default text `"3."` when two voltas already exist
- [ ] 3.3 Add `resolveVoltaAction(score, editorState)` returning `remove` / `add` / `none`, deriving the measure range from the note selection exactly as `resolveCollapseAction` (`measure-ops.ts:362`) does, falling back to the cursor's measure; verify unit tests cover a two-measure note selection, cursor-only, cursor-inside-an-existing-volta, and nothing-selected
- [ ] 3.4 Extend `shiftMeasureIndicesForInsert` and `shiftMeasureIndicesForDelete` in `measure-ops.ts` to shift volta ranges, with delete-clamping that narrows a containing range and drops a range that would become empty (mirroring `shiftAnnotationsForDelete`); verify tests cover insert-before, insert-inside, delete-inside, and delete-the-only-measure
- [ ] 3.5 Update `duplicateMeasure` to reset `repeatStart`/`repeatEnd`/`repetitionCount` on the copy and to change volta ranges only through the shared shift helper; verify a test asserts the duplicate carries no repeat marks and that the volta shift equals what `insertMeasureAfterCursor` produces at the same index
- [ ] 3.6 Extend the `collapseMeasures` structural guard (`measure-ops.ts:393`) to reject a range containing `repeatStart`/`repeatEnd` or overlapped by any volta, reusing the existing `structural-event-in-range` reason; verify tests cover a repeat mark inside the range and a volta overlapping it

## 4. Renderer — barline pass (§4.5 Pass 5)

- [ ] 4.1 Create `src/renderer/barline-glyphs.ts` with `GlyphPart` and `resolveBoundaryGlyph(left, right, position)` covering the five barline values, both repeat booleans, and the three positions; verify a table-driven test enumerates every left/right/position combination and asserts the returned parts, with no DOM involved
- [ ] 4.2 Refactor `renderBarlines` to iterate the row's N+1 boundaries instead of its measures, deriving each boundary's left index from a collapsed block's *last* underlying measure and its right from the next block's *first*; verify existing barline snapshot/behaviour tests still pass and a new test covers a collapsed block adjacent to a repeat
- [ ] 4.3 Move `drawCollapsedBlock` and `drawInvalidMeasureBorders` into a separate per-row measure loop, and emit the hit corridor for every boundary except `rowStart` so today's behaviour is reproduced exactly; verify a test asserts a boundary click still resolves to the measure on its left, including at a combined repeat
- [ ] 4.4 Replace the hardcoded row-opening line (`barline-renderer.tsx:295-306`) with the `rowStart` boundary's resolved glyph, so a row-initial `repeatStart` renders at `row.contentX`; verify a test lays out a score whose row begins with `repeatStart` and asserts the opening mark, not a plain line
- [ ] 4.5 Draw the `3x` repetition-count label at boundaries where the left measure has `repeatEnd` and a non-null count, positioned from the layout plan's volta band; verify a test asserts the label renders for a repeat with no volta present and does not render when the count is null or `repeatEnd` is false

## 5. Renderer — volta pass and layout (§4.5)

- [ ] 5.1 Reserve a conditional volta band in `computeLayout`, above the annotation band and level with the bar-number box, only on rows a volta touches, at a constant depth-1 height; verify a test asserts a row with no volta has identical height to the same score with no voltas, and that a touched row's band sits above the annotation band
- [ ] 5.2 Create `src/renderer/volta-renderer.tsx` as a pure pass drawing brackets with a downward hook at both ends, splitting a range across row and page boundaries with text on the first segment only; verify tests cover a single-row volta, a two-row split, and that both segments carry the same volta's hit value
- [ ] 5.3 Add `voltaHitValue`/`{ kind: "volta"; voltaId }` to `src/renderer/hit-testing.ts` with a widened corridor matching the slur-arc treatment, and compose the volta pass into `ScoreCanvas`; verify a test resolves a click a few pixels off the stroke to the volta, and that clicking either segment of a split volta resolves to the same id

## 6. Edit surface

- [ ] 6.1 Extend `MeasureForm` in `components/editor/properties-panel.tsx` with `repeatStart`, `repeatEnd`, `repetitionCount`, and `barlineEnd` controls, disabling (not blanking) `barlineEnd` while `repeatEnd` is true and hiding the count control while `repeatEnd` is false; verify by selecting a measure with `barlineEnd: "double"` and `repeatEnd` on, and confirming the control shows `double` and is disabled
- [ ] 6.2 Add `VoltaForm` to the properties panel, mirroring `SlurForm` (line 688), with an editable text field and numeric start/end controls routed through `setVoltaRange`; verify changing the end measure updates the bracket and that an overlapping range is rejected with a toast
- [ ] 6.3 Add a tri-state volta toolbar button beside the collapse button (`toolbar.tsx:335-344`) with `voltaState: "add" | "remove" | "disabled"`, `onVoltaToggle`, and `shortcut="Ctrl+Shift+B"`, wired to `resolveVoltaAction`; verify the button is disabled with no cursor and no selection, and reads "remove" when the cursor is inside a volta
- [ ] 6.4 Bind `Ctrl+Shift+B` in `src/hooks/useKeyboardHandler.ts` to the same `resolveVoltaAction`, with `preventDefault`; verify a test asserts the shortcut and the toolbar button produce an identical score from the same editor state

## 7. Shortcuts reference

- [ ] 7.1 Correct the four wrong entries in `components/editor/keyboard-shortcuts-modal.tsx` — duration keys to the sequential `Shift+1`–`Shift+6` scheme, remove the unimplemented `Ctrl+N`, and restate the sustain dot as inserting an independent dot note rather than toggling a dotted flag; verify each remaining listed binding, when pressed, does what the entry says
- [ ] 7.2 Add the ~19 missing entries: `Shift+3`/`Shift+5`, `/` and `\` accidental alternates, `Ctrl+K`, `Ctrl+Shift+K`, `Ctrl+Shift+M`, `Ctrl+Alt+K`, `Ctrl+Shift+H`, `Alt+↑/↓`, selected-slur `x` and `Delete`, `Shift+↑/↓`, `Enter`/`i`, `Escape`, `Ctrl+Shift+Z`, the lyrics `_` and verse-navigation keys, and `Ctrl+Shift+B`; verify every binding in `useKeyboardHandler.ts` appears in the modal

## 8. Fixtures and documentation

- [ ] 8.1 Update `src/model/demo-score.ts` (M0/M4 currently use the retired barline values) to use `repeatStart`/`repeatEnd`, and add a volta pair plus a repetition count to the feature-coverage fixtures; regenerate `sample/demo-score-sample.json` in the same commit and verify the two match
- [ ] 8.2 Update `CLAUDE.md` current-state sections — file map for `barline-glyphs.ts` and `volta-renderer.tsx`, the `MeasureProperty` and `Score.voltas` invariants, the spec filename, and a known-limitation note that the composite repeat glyph fits the boundary pads with only ~3px spare; verify no current-state claim in `CLAUDE.md` contradicts the shipped code
- [ ] 8.3 Update the `repeat-system` entry in `decision-history.md` from "decisions locked, implementation pending" to a shipped write-up, noting anything the implementation forced to change; verify the entry describes what was built rather than what was planned

## 9. Verification

- [ ] 9.1 Run the full suite (`pnpm test`, `pnpm tsc --noEmit`, `pnpm build`) and verify all pass with no new warnings
- [ ] 9.2 Verify in the browser: create a repeat with a count, a back-to-back repeat, and two adjacent voltas; force a line break through the composite boundary and through a volta, and confirm the split renders as a closing mark then an opening mark, and as two hooked bracket segments
- [ ] 9.3 Verify print mode renders repeats, counts, and voltas identically to screen (WYSIWYG), including a volta split across a page break
