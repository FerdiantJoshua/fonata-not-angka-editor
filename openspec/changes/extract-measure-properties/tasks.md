## 1. Phase 0 — Zod 4 upgrade

Separately committable. Acceptance bar for the whole group: full suite green, zero data-shape change.

- [ ] 1.1 Bump `zod` in `package.json` from `^3.24.1` to `^4`, run `pnpm install`, and verify the resolved version in `pnpm-lock.yaml` is 4.x
- [ ] 1.2 Update `src/io/score-schema.ts` for Zod 4 (it is the only file importing zod) and verify `pnpm tsc --noEmit` passes, including the existing `_ScoreSchemaMatchesScore` drift guard at the bottom of the file
- [ ] 1.3 Run the full test suite and verify every test passes with no change to any fixture or expected score shape

## 2. Model types and factories

- [ ] 2.1 In `src/model/types.ts`, add `MeasureProperty`, add `Score.measureProperties: MeasureProperty[]`, and reduce `Measure` to `{ notes: Note[] }`; verify `pnpm tsc --noEmit` now reports errors only at the call sites groups 3–8 will fix
- [ ] 2.2 Split `createMeasure(index, timeSignature, barlineEnd)` in `src/model/accessors/factory.ts` into a notes-only `createMeasure(timeSignature)` and a new `createMeasureProperty(barlineEnd)`; verify existing factory tests pass after updating their call signatures
- [ ] 2.3 Export both factories and `MeasureProperty` from the `src/model` and `src/model/accessors` barrels; verify no file imports below a barrel (CLAUDE.md model import rule)
- [ ] 2.4 Add a shared test factory for building a score with parts and matching `measureProperties`, so the six test files in group 9 stop constructing measure literals inline; verify it is used by at least one converted test

## 3. Accessors

- [ ] 3.1 Rewrite `effectiveTonicMode` and `effectiveTimeSignatures` in `src/model/accessors/access.ts` to walk `score.measureProperties`, deleting the `score.parts[0]` "SSOT copy" comments they no longer need; verify `access.test.ts` passes
- [ ] 3.2 Add a `measureCount(score)` accessor returning `score.measureProperties.length` and replace the five `score.parts[0]?.measures.length ?? 0` sites (`measure-ops.ts:29, 111, 182, 300`; `layout.ts:920`); verify no `parts[0]...measures.length` idiom remains via grep

## 4. Mutations — attribute writes

- [ ] 4.1 Rewrite `setMeasureKeyChange` and `setMeasureTimeSignatureChange` in `mutations/annotations.ts` to write one `measureProperties` entry and touch no part; verify `annotations.test.ts` passes and add a case asserting `score.parts` is referentially unchanged
- [ ] 4.2 Rewrite `collapseMeasures` and `expandMeasures` in `mutations/measure-ops.ts` to read and write `measureProperties`, keeping the all-rest precondition scanning every part; verify `measure-ops.test.ts` passes
- [ ] 4.3 Rewrite `groupHeadAndSize` and the collapsed-block cursor logic in `mutations/navigation.ts` to read `measureProperties`; verify navigation tests pass

## 5. Mutations — structural edits

- [ ] 5.1 Rewrite `insertMeasureAfterCursor` and `deleteMeasureAtCursor` in `mutations/measure-ops.ts` to splice `measureProperties` alongside the per-part measure splice, and delete the three `.map((m, i) => ({ ...m, index: i }))` re-index passes; verify insert/delete tests pass and `measureProperties.length` matches every part's measure count after each
- [ ] 5.2 Rewrite `duplicateMeasure` to insert one `measureProperties` entry copying `barlineEnd` and resetting `keyChange`, `timeSignatureChange`, `collapsed`, `collapseGroupSize`; verify the bookkeeping-shift test still matches `insertMeasure`
- [ ] 5.3 Strip the structural-attribute copying from `addPart` in `mutations/parts.ts` so it only builds rest-filled measures; verify `parts.test.ts` passes and add a case asserting `measureProperties` is referentially unchanged
- [ ] 5.4 Replace the duplicated `filter(...).map(m => m.index)` selection-range idiom at `App.tsx:512` and `measure-ops.ts:361` with position-based lookups; verify collapse-from-selection still resolves the same range

## 6. Mutations — `entry.ts` (highest-risk group)

- [ ] 6.1 Give `measureProperties` the same copy-on-write discipline as `partForWrite` in `mutations/entry.ts`, so no operation mutates the previous score's array; verify with a new test that undo after note entry restores the prior `measureProperties`
- [ ] 6.2 Update the auto-append loop at `entry.ts:387-396` to push one `MeasureProperty` per appended measure and to fix the previous last measure's `barlineEnd` on the single shared entry; verify with a test that enters a note run long enough to append several measures at once and asserts the length invariant holds
- [ ] 6.3 Delete the `Measure.index` repair block at `entry.ts:590-594`; verify `entry.test.ts` passes and grep confirms no `m.index` reads remain outside tests

## 7. Renderer

- [ ] 7.1 Update Pass 1 (`renderer/layout.ts`) — `buildPrelimMeasures` collapse lookup, `groupHasChangeLabel`, and the measure-count read — to consult `score.measureProperties` instead of `visibleParts[0]` / `parts[0]`; verify `layout.test.ts` passes
- [ ] 7.2 Update Pass 5 (`renderer/barline-renderer.tsx`) to read `barlineEnd` from `measureProperties`; verify barline rendering tests pass
- [ ] 7.3 Update Pass 6 (`renderer/header-renderer.tsx`) `renderKeyChangeLabels` to read `keyChange` and `timeSignatureChange` from `measureProperties`; verify key/meter labels render at the same positions
- [ ] 7.4 Update Pass 7 (`renderer/cursor-renderer.tsx`) collapsed-block cursor and `renderer/hit-testing.ts` collapsed-block resolution to read `measureProperties`; verify `hit-testing.test.ts` passes

## 8. IO — schema, migration, version

- [ ] 8.1 Add `measurePropertySchema` and `Score.measureProperties` to `src/io/score-schema.ts`, and remove the five fields and `index` from `measureSchema`; verify the `_ScoreSchemaMatchesScore` drift guard still type-checks
- [ ] 8.2 Add the `.superRefine` enforcing `measureProperties.length === parts[i].measures.length`; verify with tests that a mismatched score is a soft failure naming `measureProperties` and a matching one produces no issues
- [ ] 8.3 Bump `CURRENT_VERSION` in `src/model/constants.ts` from `"1.4"` to `"2.0"`; verify `version-gate.test.ts` still refuses a newer file and accepts an equal one
- [ ] 8.4 Write the `1.4 → 2.0` migration in `src/io/migrations.ts` per design.md's six steps and register it; verify with a unit test that a hand-built 1.4 raw score migrates to the expected 2.0 shape
- [ ] 8.5 Fold the legacy bare-string `keyChange` normalization into that migration and delete the standalone `normalizeKeyChange`; verify `migrations.test.ts` covers a legacy string reaching `measureProperties[i].keyChange` as an object, and grep confirms the function is gone
- [ ] 8.6 Implement the disagreeing-parts policy (`parts[0]` wins, divergence reported through the soft-failure issues channel); verify with a unit test on a hand-built raw score whose parts disagree on `barlineEnd`
- [ ] 8.7 Implement the ragged-measure-count policy (pad shorter parts with rest-filled measures); verify with a unit test that no notes are lost and the length invariant holds after migration

## 9. Fixtures, demo score, and tests

- [ ] 9.1 Restructure `src/model/demo-score.ts` — one `measureProperties` array replacing the per-part `opts`; verify the demo score loads and renders with the same 31 measures across 4 parts
- [ ] 9.2 Regenerate `sample/demo-score-sample.json` from `DEMO_SCORE` rather than hand-editing; verify the existing round-trip test passes. Keep the files in before_v2/ as is.
- [ ] 9.3 Regenerate eight of the nine `sample/` fixtures to 2.0 and **keep one at v1.4 permanently**; verify `samples.test.ts` opens all nine and that the v1.4 one exercises the migration path. Keep the files in before_v2/ as is.
- [ ] 9.4 Convert the six test files that build `Measure` literals inline (`clipboard-ops.test.ts`, `selection.test.ts`, `round-trip.test.ts`, `hit-testing.test.ts`, `useKeyboardHandler.test.ts`, `access.test.ts`) to the group 2.4 factory; verify all pass

## 10. Regression tests for the two corrected inconsistencies

- [ ] 10.1 Add a test that hides `score.parts[0]` and confirms collapsed blocks still render, covering the former `visibleParts[0]` vs `parts[0]` divergence at `layout.ts:346`
- [ ] 10.2 Add a test that exercises the `entry.ts` auto-append path on a multi-part score and confirms the previous last measure's barline is uniform across parts, covering the former `firstPart`-only write at `entry.ts:391`

## 11. App, store, and UI

- [ ] 11.1 Update `src/App.tsx` key-change and time-signature dialog seeding to read `measureProperties`; verify both dialogs open pre-filled with the existing value at the target measure
- [ ] 11.2 Reset `measureProperties` in the New Score handler (`App.tsx` `handleNewScore`, alongside the existing `lineBreaks: []` / `pageBreaks: []` / `slurs: []` / `annotations: []` resets) — it spreads `...score`, so an unlisted field is silently inherited from the previous score; verify with a test that creates a 16-measure score over a 40-measure one carrying key changes and a collapsed block, and asserts exactly 16 default entries with none of the old values surviving
- [ ] 11.3 Audit the `handleNewScore` spread for any other field that should be reset but is only inherited, and either reset it or add a comment saying why inheriting is correct; verify by listing every `Score` field against the handler's override list
- [ ] 11.4 Update `src/store/useEditorStore.ts` and `src/hooks/useKeyboardHandler.ts` collapsed-block guards to read `measureProperties`; verify `useKeyboardHandler.test.ts` passes
- [ ] 11.5 Run the app and verify by inspection that a demo score renders identically to `master` — key changes, meter changes, barlines, and collapsed blocks all in the same places

## 12. Documentation

Apply the `i-have-adhd` output shape to every artifact in this group — prose only, never code.

- [ ] 12.1 Update the data model section of `not-angka-editor-spec-v29.md` and bump it to v30 per the CLAUDE.md spec-refinement workflow (`git mv`, `Version:` header, `Last updated:`, closing footer, plus references in `openspec/config.yaml` and `CLAUDE.md`); verify no reference to `v29` remains via grep
- [ ] 12.2 Update spec §3.15 (Collapsed Multi-rest) and §3.18 (Save & File Management) for the new storage location and the 1.4 → 2.0 migration; verify both sections describe `measureProperties` rather than per-part fields
- [ ] 12.3 Update `CLAUDE.md` — Data Model Invariants, the File Map entries for `factory.ts` and `migrations.ts`, and Current Known Limitations; verify it describes `Measure { notes }` and `Score.measureProperties`
- [ ] 12.4 Add a `decision-history.md` entry covering why the extraction happened, the array-over-Record choice, and the Zod 4 prerequisite; verify it links to `openspec/explore/2026-09-05-measure-properties-extraction.md` rather than restating it
