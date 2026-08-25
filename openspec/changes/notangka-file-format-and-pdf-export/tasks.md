## 1. Data model foundation

- [x] 1.1 Add `pageSize: "A4" | "Letter" | "A3"` and `showBarNumbers: boolean` to `ScoreDisplaySettings` in `src/model/types.ts`, add their defaults (`"A4"`, `true`) to `DEFAULT_DISPLAY_SETTINGS` in `src/model/constants.ts`, and bump `CURRENT_VERSION` to `"1.1"`. Verify `pnpm build` type-checks clean and every existing call site compiles without change.
- [x] 1.2 Update `not-angka-editor-spec-v25.md` §4.3 (`ScoreDisplaySettings` shape), §3.18 (`.notangka` envelope + version `1.1`), §3.20 (print settings persist in the score) and §7.5, then `git mv` it to `not-angka-editor-spec-v26.md`, bump the `Version:` header and `Last updated:`, refresh the closing footer, and update the references in `openspec/config.yaml` and `CLAUDE.md`. Verify no file still references `v25`.

## 2. Parse pipeline

- [x] 2.1 Create `src/io/score-schema.ts` — a Zod schema mirroring `Score` from `types.ts`, with `.default()` on `pageSize` and `showBarNumbers`. Add a compile-time assertion that `z.infer<typeof scoreSchema>` is assignable to `Score` (design decision 7). Verify the assertion fails when a field is deliberately removed from the schema, then restore it.
- [x] 2.2 Create `src/io/migrations.ts` — the ordered `Migration[]` registry (shipping empty), the version comparator, and the chain resolver that refuses a version newer than `CURRENT_VERSION` or one with no path to it. Move `normalizeKeyChange` out of `useEditorStore.ts` into this module as an unconditional legacy pre-pass, not a registered migration (design decision 3). Verify unit tests: a `2.0` fixture is refused, a `1.0` fixture resolves to an empty chain, a legacy string `keyChange` normalises.
- [x] 2.3 Create `src/io/notangka-file.ts` — `parseNotangka(text)` returning a discriminated result (hard failure / soft failure with score + issues / success), running JSON parse → shape disambiguation → migrate → validate. Implement all three input shapes as positive discriminators in the order given in design decision 2, with the storage-dump unwrap bounded to one level. Verify unit tests: one fixture per accepted shape, one matching none, one malformed JSON.
- [x] 2.4 Add `serializeNotangka(score, exportPrefs)` to `src/io/notangka-file.ts`, building the envelope `{ format, version, score, exportPrefs, savedAt }` and stamping `CURRENT_VERSION`. Verify a round-trip test: `parseNotangka(serializeNotangka(DEMO_SCORE, {}))` returns a `Score` deeply equal to `DEMO_SCORE`.

## 3. Store integration

- [x] 3.1 Rewrite `loadScore()` in `src/store/useEditorStore.ts` to call `parseNotangka`, applying the hydration policy from the design's decision-1 table: hard failure falls back to `DEMO_SCORE`, soft failure loads anyway with a non-blocking warning. Make `debouncedSaveScore` stamp `CURRENT_VERSION`. Verify a test that the same content loaded via hydration and via `parseNotangka` yields the same `Score`.
- [x] 3.2 Add `currentFilename: string`, `isDirty: boolean`, `printSettingsDialogOpen: boolean` and `validationWarningOpen: boolean` to `UiState`, and set `isDirty` on every score-modifying store write. Verify `isDirty` flips true on an edit and the existing zundo undo/redo behaviour is unaffected.
- [x] 3.3 Add `exportPrefs` to the store, defaulted to `{}`, read from the envelope on open and written on save. Nothing consumes it in this change (design decision 4). Verify it survives a save/open round-trip with a non-empty test value.

## 4. File actions in the UI

- [x] 4.1 Implement `onSaveFile` in `src/App.tsx` — serialize, trigger an anchor download named from `currentFilename` or the score title, then set `currentFilename` and clear `isDirty`. Verify saving produces a `.notangka` download and the top bar's modified indicator clears.
- [x] 4.2 Implement `onOpenFile` in `src/App.tsx` — `<input type="file">` accepting `.notangka` and `.json`, feeding `parseNotangka` with the file-open policy: hard failure toasts and leaves the score untouched, soft failure opens the validation-warning dialog. Verify each of the three accepted shapes opens, and that a wrong-type file reports "not a recognised score file" rather than listing missing fields.
- [x] 4.3 Build the unsaved-changes confirmation dialog and gate both `onOpenFile` and `onNewFile` behind it when `isDirty` is true. Verify no prompt appears when `isDirty` is false, and that declining leaves the current score untouched.
- [x] 4.4 Build the validation-warning dialog listing the Zod issues with load-anyway and cancel actions. Verify cancelling leaves the current score untouched and that New Score still works after loading an invalid file.
- [x] 4.5 Wire `currentFilename` and `isDirty` into `components/editor/top-bar.tsx`, replacing the faked `filename={score.title}` at `src/App.tsx:666` with the real filename plus a modified marker, falling back to the score title when no filename is known. Verify the marker appears on edit and clears on save.
- [x] 4.6 Add `Ctrl+S` and `Ctrl+O` to `src/hooks/useKeyboardHandler.ts`, preventing the browser defaults. Verify both fire the same handlers as the menu items and that the browser's own save-page dialog does not open.

## 5. Print and PDF export

- [x] 5.1 Thread `showBarNumbers` from `score.displaySettings` into `computeLayout` (Pass 1, §4.5) so hiding bar numbers reclaims `BAR_NUMBER_BOX_WIDTH` from the row's left offset rather than leaving a gutter, and into the barline renderer (Pass 5, §4.5) so the boxes are not drawn. Verify existing layout tests still pass with the default `true`, and add a test that the `false` path shifts measure content left by exactly `BAR_NUMBER_BOX_WIDTH`.
- [ ] 5.2 Add the print stylesheet to `src/index.css` — `@media print` hiding top bar, toolbar and panels. **Amended 2026-08-25 by `print-pagination` task 0.2:** row-safe pagination is out of scope here — `break-inside: avoid` cannot work on system rows because they are SVG content, not CSS boxes, so `@page` sizing and the structural page-break guarantee are handled entirely by the `print-pagination` change (its tasks 4.1-4.3). This task is chrome-hiding only. Verify via the browser's print preview that only the score appears (top bar, toolbar and panels hidden).
- [ ] 5.3 Suppress the cursor, selection highlight and active-part bar (Pass 7, §4.5) in print output. Verify print preview shows none of them while a cursor is placed and a range is selected.
- [ ] 5.4 Build `components/editor/print-settings-dialog.tsx` with controls for page size, margins, font size, measures per row and bar numbers, writing straight to the score so changes preview live on canvas. Wire it to `onExportPdf`, replacing the bare `window.print()` at `src/App.tsx:670`; confirming the dialog calls `window.print()`. Verify each control re-lays out the canvas immediately and that the settings survive a save/open round-trip.

## 6. Migration of existing artifacts

- [x] 6.1 Convert `sample/demo-score-sample.json` and `sample/bagimu-negri-sample.json` from storage dumps into real `.notangka` envelope files. Verify both open through the File menu and render identically to before.
- [x] 6.2 Add a note to `export-import-data-manually.md` marking it a fallback now that File → Save/Open exists. Keep the file. Verify the documented console snippets still work against the current `LOCALSTORAGE_KEY`.

## 7. Verification

- [x] 7.1 Add round-trip tests over `DEMO_SCORE` and both sample scores covering every model feature — tuplets, dots, slurs, ties, lyrics, annotations, key/time changes, collapsed multi-rests, line breaks — asserting deep equality after `serialize → parse`. Verify `pnpm test` passes.
- [x] 7.2 Add version-gate tests that assert the gate rather than the outcome (design risk note): a `2.0` fixture is refused, and a `1.0` fixture loads with `pageSize: "A4"` *present*, proving defaulting ran rather than the field merely being absent. Verify `pnpm test` passes.
- [ ] 7.3 End-to-end pass in the browser: edit → modified marker appears → save → marker clears → New Score → open the saved file → score matches, then export PDF with a non-default page size and bar numbers off. Verify against the scenarios in `specs/file-io/spec.md` and `specs/print-export/spec.md`.
