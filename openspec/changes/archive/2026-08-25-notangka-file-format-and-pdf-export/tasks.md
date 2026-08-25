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
- [x] 5.2 **Fix the print output to include every page.** Add stable class hooks to the two shell elements in `src/App.tsx` — the outer `div.flex.h-screen.flex-col` (~`:772`) and the canvas row `div.flex.flex-1.overflow-hidden` (~`:816`) — then release them in `@media print` in `src/index.css`: `height: auto`, `overflow: visible`, `display: block` on both, plus `html, body { height: auto; overflow: visible }` and `flex: none` on `.score-canvas-container`.

  **This is not a CSS-only change.** Both ancestors are styled with utility classes only and have no stable selector today, which is why the existing rule at `src/index.css:224` (`.score-canvas-container { height: auto !important }`) has no effect — the container is `flex: 1 1 0%`, so its flex parent assigns the height regardless. Do not attempt to fix this from the stylesheet alone.

  **Root cause, measured 2026-08-25** on `DEMO_SCORE` (3 pages, 3369px of content) at a 1280×720 viewport: `.score-canvas-container` reports `scrollHeight: 3369` but computed `height: 628px`; its parent clips at 628px with `overflow: hidden`; the shell is `height: 100vh` = 720px; `document.body.scrollHeight` is therefore **720** — one viewport, so one page prints. **Fix verified** by injecting the rules above live: `body.scrollHeight` went 720 → 4803 with all three pages placed at y = 337 / 1460 / 2583 (exactly 1123px apart).

  **Amended 2026-08-25 by `print-pagination` task 0.2:** `@page` sizing and the structural page-break guarantee belong entirely to `print-pagination` (its tasks 4.1-4.3) — do not re-declare `@page` or `break-inside` here. **Re-amended 2026-08-25:** that amendment shrank this task to "chrome-hiding only", which was wrong — the shell release above is structural, not chrome, and is the actual fix for the missing pages.

  Verify in print preview that a 3-page score shows all 3 pages.

  **Firefox blank-page bug — history (fixed in Chrome each time, Firefox unverified — no Firefox automation available):**
  1. Thought: `break-after` + `break-inside:avoid` doubles at exact page-height. Fix: switch to `break-before`. **Didn't work.**
  2. Thought: svg vs wrapper size mismatch. Fix: hard-cap `.score-page` height/width, `overflow:hidden`. **Didn't work** — also regressed screen scrolling (see 5.5 note).
  3. Thought: `<style>@page{...}</style>` not in `<head>` might not fully apply in Firefox. Fix: portal it to `document.head`. **Unverified.**
  4. **Root cause, found via user's scale test** (bug vanishes <100%, worsens >100% = box is a hair too tall at 100%): `PAGE_PIXEL_SIZES` rounds A4 height / A3 width *up* ~0.5px from the true mm→96dpi value. Chrome tolerates it, Firefox's fragmentation doesn't. Fix: `PRINT_HEIGHT_GUARD_PX = 1` trims `.score-page`'s CSS height below the svg's real height (svg/viewBox untouched, no distortion). Verified in Chrome (no clipping, correct total height). **Still unverified in real Firefox.**

- [x] 5.3 **Close the remaining chrome holes** in the `@media print` block of `src/index.css`. Currently covered: `header`, `.toolbar-btn`, `[data-slot="tooltip"]`, `[role="dialog"]`, `.panel-transition`, `.screen-only`. Add: the toolbar *container* (`components/editor/toolbar.tsx:143` — needs a stable class, it is a bare utility-class `<div>`, so today only its buttons hide and an empty 44px bordered band prints); the toast viewport (`<Toaster />` at `src/App.tsx:973` — not matched by `[role="dialog"]`); popover and context-menu content (they portal outside `header` and `.panel-transition`); and the Radix dialog **overlay**, which is a sibling of the dialog content, so `[role="dialog"]` leaves a grey wash. Verify print preview with a toast visible and a context menu open shows neither, and no empty band above the score.

  **Amended 2026-08-25.** File/Edit/View dropdown menus also portal outside `header` — same issue as popovers. Added `[data-slot="dropdown-menu-content"]`/`dropdown-menu-sub-content` to the hide list. Matters now that Print lives in the File menu (5.6).

- [x] 5.4 **Suppress the cursor, selection highlight and active-part bar** (Pass 7, §4.5) in print, plus the annotation drag ghost. Add a stable class to the per-page `<g id="cursor">` at `src/components/editor/ScoreCanvas.tsx:344` (which already contains all three, courtesy of `print-pagination` task 3.3) and to the drag ghost at `:363`, then hide those classes in `@media print`.

  **Do not use an id selector** — `id="cursor"` is duplicated across pages, as are `#notes`, `#header` and the rest.

  **Delete the two existing dead rules** at `src/index.css:233-237` while you are here: `.score-cursor` matches nothing in the live renderer (it exists only in the orphaned `components/editor/score-canvas.tsx:413`), and `[fill="var(--score-selection)"]` never matches because the selection rect uses the literal `rgba(59, 130, 246, 0.12)` from `SELECTION_FILL` (`src/renderer/cursor-renderer.tsx:9`), not the CSS var.

  **Verify by actually printing**, not by reading the stylesheet: place a cursor, select a range, make a part active, then check the print preview shows none of the three. The current CSS looks like an implementation and is inert — reading it will mislead you.

  **Amended 2026-08-25.** Also hid a 4th screen-only overlay: the orange measure-duration-validation border (`INVALID_MEASURE_COLOR` in `barline-renderer.tsx`) — flags wrong beat count, editing aid only. Given the existing `.screen-only` class. Spec bullet extended to name it.

  **Amended 2026-08-25.** Dropdown menus (File/Edit/View) also portal outside `header` — same fix as above, see 5.3's note.

  **Amended 2026-08-25 — canvas width/background (found in the same pass, unrelated to chrome-hiding).** Two bugs: (a) container painted paper color across its whole width, bleeding past the real page edge; (b) the Firefox `overflow:hidden` attempt above broke horizontal scroll on A3 — page got silently clipped instead of scrollable, only workaround was zooming out. Fix: `.score-page` gets an explicit CSS width matching the svg exactly (no more clipping) and the paper background; container gets a new dark `--score-canvas-workspace` token instead. `.score-page` also got `mx-auto` — centers when narrower than the viewport, scrolls correctly to both edges when wider (block auto-margins don't have flexbox's centered-overflow trap). Verified: A3 scrolls to its true right edge, A4 shows workspace color evenly on both sides.

- [x] 5.5 **Add `pageSize` and `showBarNumbers` to the score section of `components/editor/properties-panel.tsx`**, next to the existing measures-per-row (`:323-328`), font size (`:368-372`) and margins (`:420-455`) controls, writing straight to the score so changes preview live on the canvas. Note the two write targets: `showBarNumbers` and `pageSize` go to `score.displaySettings`, while `measuresPerRow` is on `Score` itself (`types.ts:43`). These are the only two model fields with no UI at all today — `print-pagination` task 9.4 had to set `pageSize` from the console. Verify each control re-lays out the canvas immediately and that both survive a save/open round-trip.

  **Also remove the now-dead `printSettingsDialogOpen` from `UiState`** (`src/store/useEditorStore.ts:107`, initialised `:154`). Task 3.2 added it for the dialog that this revision drops; nothing reads it, and leaving it will mislead the next reader into thinking a dialog is half-wired. Verify `pnpm build` type-checks clean after removal.

- [x] 5.6 **Add a print action to the File menu** in `components/editor/top-bar.tsx`, as a "Print / Export PDF..." item between Save and Import MusicXML, invoking `onExportPdf` — the same handler already wired to the top bar's Export PDF button. Keep `onExportPdf` as the single code path; it stays `window.print()` at `src/App.tsx` (locate by symbol, not line — it has moved across sessions). No settings dialog is interposed — the settings now live in the properties panel and are already applied to the visible score. Verify both entry points open the browser print flow.

  **Amended 2026-08-25:** moved from a toolbar button to the File menu (user request — belongs with the other export actions, not the note-editing tools). Spec's toolbar requirement rewritten to File menu.

- [x] 5.7 **Wire the top bar's settings button to open Score Settings.** It is currently a rendered gear button bound to a no-op (`onOpenSettings={() => {}}` at `src/App.tsx:788`, button at `components/editor/top-bar.tsx:185`). Point it at `setUiState({ panelMode: "score" })`. Without this, the score settings panel — now the only home for page size, margins, font size, measures per row and bar numbers — is reachable **only** by clicking the score header, and only while no note, lyric or annotation has focus (§5). Verify the panel opens to the score section while a note is selected.

## 6. Migration of existing artifacts

- [x] 6.1 Convert `sample/demo-score-sample.json` and `sample/bagimu-negri-sample.json` from storage dumps into real `.notangka` envelope files. Verify both open through the File menu and render identically to before.
- [x] 6.2 Add a note to `export-import-data-manually.md` marking it a fallback now that File → Save/Open exists. Keep the file. Verify the documented console snippets still work against the current `LOCALSTORAGE_KEY`.

## 7. Verification

- [x] 7.1 Add round-trip tests over `DEMO_SCORE` and both sample scores covering every model feature — tuplets, dots, slurs, ties, lyrics, annotations, key/time changes, collapsed multi-rests, line breaks — asserting deep equality after `serialize → parse`. Verify `pnpm test` passes.
- [x] 7.2 Add version-gate tests that assert the gate rather than the outcome (design risk note): a `2.0` fixture is refused, and a `1.0` fixture loads with `pageSize: "A4"` *present*, proving defaulting ran rather than the field merely being absent. Verify `pnpm test` passes.
- [x] 7.3 End-to-end pass in the browser: edit → modified marker appears → save → marker clears → New Score → open the saved file → score matches. Then, from the properties panel, set a non-default page size and turn bar numbers off, confirm the canvas repaginates, and print — checking that every page reaches the preview, that no interface chrome or editing affordance appears, and that the settings survive a save/open round-trip. Verify against the scenarios in `specs/file-io/spec.md` and `specs/print-export/spec.md`.

  **If the print preview cannot be captured by the available browser tooling**, follow the precedent set by `print-pagination` task 9.3: verify structurally instead — assert the computed styles that the print rules produce (released ancestor heights, `overflow: visible`, hidden chrome and cursor classes) and record explicitly in the task that no rendered print-preview pixel check was performed.

  **Verified 2026-08-25** via `chrome-devtools` MCP against the dev server (`window.print()` opens a native dialog, so used the structural fallback, not a real print-preview screenshot):
  - Print button/menu item confirmed to call `window.print()`.
  - `@media print` rules re-applied via CSSOM with cursor/selection/active-part/toast/context-menu all showing: `body.scrollHeight` 674 → 3369 (all 3 pages), full-page screenshot confirms no chrome/overlays anywhere.
  - Page settings (`pageSize: Letter`, `showBarNumbers: false`) repaginate live, then round-tripped through the real UI: Save → New Score → Open — both settings came back unchanged.
