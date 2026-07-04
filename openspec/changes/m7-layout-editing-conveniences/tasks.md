# Tasks: m7-layout-editing-conveniences

## 1. Spec refinement v19 → v20

- [x] 1.1 `git mv not-angka-editor-spec-v19.md not-angka-editor-spec-v20.md`; bump `Version:` header, `Last updated:`, closing footer; update references in `openspec/config.yaml` and `CLAUDE.md`
- [x] 1.2 Rewrite §8 M7 row to the remaining scope (drop already-shipped bar numbers / `Shift+←→` selection / measures-per-row setting; note layout-side line breaks shipped earlier); fix §3.11 "deferred to v2" annotation-mouse references → M7.5; reword §2 per-voice collapse → measure-column; add the M7/M7.5 boundary note to §3.15 (keyboard/toolbar in M7, context menu in M7.5)
- [x] 1.3 Write the full copy/paste/cut/select-all/duplicate semantics into §3.8 (payload fidelity, auto-expansion, overwrite-paste, target cleanup, clipboard mirror) and add `Ctrl+Shift+M` + line-break/collapse behavior details to §3.13/§3.15, matching the delta specs

## 2. Clipboard engine (model layer)

- [x] 2.1 Add `ClipboardPayload` type (+ `schemaVersion: 1`) and `src/model/clipboard.ts` module-level singleton with `setClipboard`/`getClipboard` and best-effort system-mirror write/read helpers (JSON, `schemaVersion` guard, console.warn + toast-callback on deviation)
- [x] 2.2 Implement `normalizeSelectionForClipboard` (auto-expand to whole tuplet groups and note+dot runs) + unit-style fixture checks (mid-tuplet, leading dot, plain run)
- [x] 2.3 Implement `buildClipboardPayload` (notes as-is with original IDs, fully-inside slurs, anchored part annotations, per-verse syllables, tickLength)
- [x] 2.4 Implement shared helpers `remapIds(payload)` and `detachNotes(score, noteIds)` in `src/model/mutations.ts`
- [x] 2.5 Implement `pasteAtCursor` — overwrite-from-cursor via the existing greedy-consume rules (cross-measure, auto-append, atomic tuplet groups with reject+reason), target-side `detachNotes`, payload attachment via `idMap`, lazy verse creation, `{ score, newCursor }` in one undo step
- [x] 2.6 Implement `cutSelection` (copy + delete-to-rest + detach, one undo step) and verify measure completeness after cut on fixtures

## 3. Editing convenience mutations

- [x] 3.1 Extract the index-shift bookkeeping from the existing insert-measure mutation into a shared helper (measure indices, `lineBreaks`, annotation `measureIndex` anchors)
- [x] 3.2 Implement `duplicateMeasure` (column-wise clone via `remapIds`; copies `barlineEnd`/lyrics/fully-inside slurs/anchored annotations; excludes `keyChange`/`timeSignatureChange`; uses the shared shift helper)
- [x] 3.3 Implement `toggleLineBreak` (sorted insert/remove; measure 0 no-op)
- [x] 3.4 Implement `collapseMeasures`/`expandMeasures` with the all-rest column precondition (rest-only voice 1 in every part; no keyChange/timeSignatureChange in range; no non-regular `barlineEnd` except on the last measure) returning reason codes on rejection

## 4. Keyboard + toolbar wiring

- [x] 4.1 Wire `Ctrl+C`/`Ctrl+X`/`Ctrl+V` in `src/hooks/useKeyboardHandler.ts` (select/input modes only, `preventDefault`, cursor-note fallback when no selection, toast on paste rejection/mirror deviations)
- [x] 4.2 Wire `Ctrl+A` (select whole part via `resolveNoteSequence`, `preventDefault`) and `Ctrl+D` (duplicate measure, `preventDefault`)
- [x] 4.3 Wire `Ctrl+Shift+Enter` (toggle line break; keep plain `Ctrl+Enter` insert-measure intact) and `Ctrl+Shift+M` (collapse selection columns / expand block)
- [x] 4.4 Add toolbar buttons: collapse/expand multi-rest (enabled per selection/cursor state) in `components/editor/toolbar.tsx`

## 5. Layout + rendering (passes §4.5)

- [x] 5.1 Layout engine (Pass 1, `src/renderer/layout.ts`): collapsed-group pseudo-measure — fixed `COLLAPSED_BLOCK_WIDTH`, counts as one measure for row packing, never splits rows, no TickSlots for hidden measures, `lineBreaks`-inside-group snaps to group start, `computeInvalidMeasures` skips collapsed measures; expose block geometry on `LayoutPlan`
- [x] 5.2 Barline pass (Pass 5, `src/renderer/barline-renderer.tsx`): render collapsed blocks — edge barlines, thick bar per visible part band, measure count above the first part's band
- [x] 5.3 Barline pass (Pass 5): render `↵` line-break markers at forced-break measures, screen-only (excluded in print mode), zero layout footprint
- [x] 5.4 Cursor pass (Pass 7, `src/renderer/cursor-renderer.tsx`): cursor overlay spans a collapsed block's full x-extent when the cursor is on it

## 6. Navigation + auto-expand behavior

- [x] 6.1 Navigation helpers in `src/model/mutations.ts`: collapsed block is a single stop (land on group first measure/note 0; next step skips past the group) for `←`/`→`/`Tab`/`Shift+Tab`
- [x] 6.2 Content-changing keys on a collapsed block: run `expandMeasures` first (own undo step), then apply the edit normally

## 7. Verification

- [x] 7.1 Fixture checks (throwaway `tsx` script): copy/paste round-trips with slurs/annotations/lyrics remapped and no ID collisions; paste-at-end auto-append; tuplet-reject path; cut completeness; duplicate-measure shift bookkeeping vs `insertMeasure`
- [x] 7.2 Manual verification against the demo score in the browser: full clipboard flow across parts, Ctrl+A/Ctrl+D, line-break toggle + marker, collapse/expand of the rest-filled Tenor/Bass skeleton region (M0–M20), undo/redo granularity, print-mode exclusion of markers
- [x] 7.3 Update `CLAUDE.md` with the M7 implementation status section
