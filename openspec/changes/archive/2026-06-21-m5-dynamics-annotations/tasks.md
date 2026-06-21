# M5 — Dynamics & Annotations: Implementation Tasks

> Renderer passes referenced per §4.5. Data-model/state touches must keep the product spec in sync — the spec is bumped to **v17** in task 1.1 (per the spec-refinement rule in CLAUDE.md), and later tasks edit v17. Decisions trace to `openspec/explore/2026-06-20-m5-dynamics-annotations.md`.

## 1. Spec & data-model foundations

- [x] 1.1 Rename `not-angka-editor-spec-v16.md` → `v17` via `git mv`; bump `Version:` and `Last updated:` (2026-06-20); update the closing footer and references in `openspec/config.yaml` and `CLAUDE.md`.
- [x] 1.2 In v17, rewrite §3.11 to the keyboard-first flow (`Ctrl+Alt+K` annotation mode; band navigation; dynamic palette + right-panel text editing; `Delete`; `Ctrl+K` key change → `Measure.keyChange`); move mouse click/drag to a v2 non-goal. Update §2.6 (two annotation bands: system + per-part), §4.3 (`AnnotationType` drops `keyChange`; key change stays on `Measure.keyChange`), §4.6 (editor state: `mode:"annotation"`, `selectedAnnotationId`), §4.5 (add annotation render pass), §8 (M5 row).
- [x] 1.3 In `src/model/types.ts`, change `AnnotationType` to `"dynamic" | "text" | "modulationCue" | "tempoChange"` (remove `"keyChange"`). Confirm `Measure.keyChange` is unchanged.
- [x] 1.4 In `src/store/useEditorStore.ts`, add `"annotation"` to `EditorState.mode` and add `selectedAnnotationId: string | null` (initialize `null`). Confirm zundo still partializes on `score` only.
- [x] 1.5 In `src/model/demo-score.ts`, delete the redundant `ann-key-9` annotation; keep the `{ keyChange:"Db" }` on the index-9 measures. Confirm tsc passes.

## 2. Mutations (pure, in `src/model/mutations.ts`)

- [x] 2.1 `createAnnotation(score, { partId, measureIndex, noteId, type, value, italic }) → { score, id }` — appends a new `Annotation` with a generated `id` (uses internal `makeId()`, the established id helper in mutations.ts; `uuid()` does not exist in `lib/utils.ts`).
- [x] 2.2 `upsertDynamic(score, { partId, measureIndex, noteId, value }) → { score, id }` — replace the `value` of an existing `dynamic` at the same `{ partId, measureIndex, noteId }`, else create one.
- [x] 2.3 `updateAnnotation(score, id, { value?, italic? }) → { score }` and `deleteAnnotation(score, id) → { score }` — pure, by id.
- [x] 2.4 `setMeasureKeyChange(score, measureIndex, keyName | null) → { score }` — write/clear `Measure.keyChange` on every part's measure at that index; never touches `score.annotations`.
- [x] 2.5 `annotationCursorStep(score, cursorPosition, direction) → CursorPosition` — one slot fwd/back over the all-slots ordered sequence (reuses `resolveNoteSequence` + `stepInSequence`), clamped at boundaries.

## 3. Annotation input — keyboard handler (`src/hooks/useKeyboardHandler.ts`)

- [x] 3.1 `Ctrl+Alt+K` enters annotation mode at the current `cursorPosition` (or first slot if null); set `mode:"annotation"`. Branch on `mode === "annotation"` BEFORE all note-entry/lyrics handling.
- [x] 3.2 In annotation mode: `←`/`→` call `annotationCursorStep` (current band); `↑`/`↓` move between bands (system band ↔ each part band), updating the cursor's `partId` context (system band → `null` via `annotationBand`). Landing on a slot with an annotation sets `selectedAnnotationId`.
- [x] 3.3 `Delete`/`Backspace` → `deleteAnnotation(selectedAnnotationId)`, clear selection. `Enter`/`Escape` exit to `select` mode.
- [x] 3.4 `Ctrl+K` (any of select/input/annotation) opens the key-change dialog at the cursor measure; call `preventDefault()`. Note-entry keys never fire while in annotation mode (the mode branch consumes all keys and returns).

## 4. Layout engine — annotation bands (`src/renderer/layout.ts`, Pass 1)

- [x] 4.1 Reserve a per-part annotation band ABOVE each part's `maxAbove` when that part has annotations in the row (mirror of the per-part lyric band reservation below); push `partTops` down accordingly.
- [x] 4.2 Reserve a full-width system annotation band at the row top when any `partId:null` annotation falls in the row; order top-down: system band → key-change/bar-number row → first part's band → first part's notes (compose with `firstPartNaturalAbove`/`barlineTop`, no double-count).
- [x] 4.3 Expose `systemAnnotationTop: number` and `partAnnotationTops: Record<partId, number>` on `RowLayout`; recompute `partTops`, `partBaselines`, `rowContentBottom`, barline span. Confirm `assertTickAlignment` still passes.

## 5. Annotation render pass (new `src/renderer/annotation-renderer.tsx`, Pass 10)

- [x] 5.1 `renderAnnotations(plan, score, editorState) → ReactElement[]`: for each `dynamic|text|modulationCue|tempoChange` annotation, resolve anchor x via `{ measureIndex, noteId }` and band y via `systemAnnotationTop` (partId null) or `partAnnotationTops[partId]`.
- [x] 5.2 Glyph styling: dynamics bold-italic serif; text/modulationCue italic per `Annotation.italic`; `tempoChange` rendered with a `♩=` prefix (presentation-only, not stored in `value`).
- [x] 5.3 Annotation cursor as a transient on-the-fly overlay (no reserved space): system band → full-width guide labeled `ALL` at row top; part band → localized caret labeled with the part name just above that part's notes. Add the selection highlight for `selectedAnnotationId` (only in annotation mode). Confirm entering/exiting annotation mode does not reflow the score, and `keyChange` is never handled here.

## 6. Canvas composition (`src/components/editor/ScoreCanvas.tsx`)

- [x] 6.1 Add Pass 10 `renderAnnotations` after the lyric pass, wrapped in `useMemo` keyed on `score.annotations`, `editorState`, and `plan`. Keep `renderKeyChangeLabels` as its own pass (unchanged).

## 7. UI surfaces

- [x] 7.1 `components/editor/toolbar.tsx`: add a dynamics palette (`pp p mp mf f ff sfz`) and a text-annotation button group; in annotation mode, palette places/replaces a `dynamic` at the cursor (`upsertDynamic`).
- [x] 7.2 `components/editor/properties-panel.tsx`: flesh out the `"annotation"` panel mode — show the selected annotation's type, an editable value field with presets (`cresc.`, `decresc.`, `a tempo`, `rit.`, `unis.`, `div.`), an italic toggle, and a delete button (wired to the mutations).
- [x] 7.3 Key-change dialog component: combined key + `tonicMode` selector; on confirm calls `setMeasureKeyChange`. Reuse the new-score-dialog/Radix dialog pattern.

## 8. Verification

- [x] 8.1 `pnpm tsc --noEmit` (strict) and `pnpm build` pass.
- [x] 8.2 In-browser: place dynamics + text in both the system band and a per-part band; verify rendering, no collisions with overlines/articulations/slurs/bar-number/key-change; verify `tempoChange` shows `♩=`.
- [x] 8.3 Verify `Ctrl+K` key change writes `Measure.keyChange` and the existing inline label renders; verify select + `Delete` removes an annotation and undo/redo restores it.
- [x] 8.4 Update `CLAUDE.md` M5 status section (what was built, files touched, known limitations); mark this change ready for `opsx:archive`.
