## 1. State model — selectionAnchor

- [ ] 1.1 Add `selectionAnchor: CursorPosition | null` field to the `EditorState` interface in `src/model/types.ts`; update `not-angka-editor-spec-v15.md` §4.6 to document the new field and clarify that `selection: string[]` now holds a range of note IDs
- [ ] 1.2 Initialize `selectionAnchor: null` in `src/store/useEditorStore.ts` alongside the existing `editorState` defaults

## 2. Selection range mutations

- [ ] 2.1 Add `resolveNoteSequence(score, partId, voice) → string[]` to `src/model/mutations.ts` — ordered flat list of note IDs for the given part + voice across all measures
- [ ] 2.2 Add `extendSelection(score, editorState, direction: "left" | "right") → Partial<EditorState>` to `src/model/mutations.ts` — moves cursor and recomputes `selection` array from anchor to new cursor
- [ ] 2.3 Add `collapseSelection(editorState) → Partial<EditorState>` to `src/model/mutations.ts` — clears `selectionAnchor` and `selection` to `null`

## 3. Slur mutation

- [ ] 3.1 Add `toggleSlurOnSelection(score, selection, partId) → { score }` to `src/model/mutations.ts` — trim endpoints to `type:"note"`, check toggle-off rule (remove if all covered), else create new `Slur { id: uuid(), partId, startNoteId, endNoteId, direction: "above" }` and append to `score.slurs`

## 4. Keyboard handler — range selection and slur toggle

- [ ] 4.1 In `src/hooks/useKeyboardHandler.ts`, remove `Shift+←` and `Shift+→` from the M7 no-op block; wire them to `extendSelection` (dispatch result via `setEditorState`)
- [ ] 4.2 Collapse the selection on plain `←` / `→` / `↑` / `↓` / `Tab` / `Shift+Tab` navigation — call `collapseSelection` before applying the existing cursor movement
- [ ] 4.3 Collapse the selection before note entry (pitch keys `1–7` and `0`) — call `collapseSelection` before `insertNoteAtCursor` / `insertRestAtCursor`
- [ ] 4.4 Wire `Shift+↑` / `Shift+↓` to collapse the selection then move the cursor to the adjacent part (same as plain `↑`/`↓`)
- [ ] 4.5 Add `Ctrl+Shift+S` handler — call `toggleSlurOnSelection`, then dispatch `setScore`; no-op when `selection` is `null` or has fewer than 2 entries

## 5. Stale cleanup — isSlurActive and toolbar

- [ ] 5.1 Remove `isSlurActive` local state flag and the `"Real slur creation is M4"` comment from `src/App.tsx`
- [ ] 5.2 In `components/editor/toolbar.tsx`, wire the Slur button to call `toggleSlurOnSelection` over the current selection; compute the button's active state from whether every note in `selection` is inside an existing slur on `activePart`

## 6. Cursor pass — multi-note selection highlight (Pass 7)

- [ ] 6.1 Extend `renderCursor` in `src/renderer/cursor-renderer.tsx` to iterate `editorState.selection` and render a light-background rect over each selected note's `NoteLayout` bounding box; render the cursor rect over the cursor note on top with its existing distinct appearance
- [ ] 6.2 Update `src/components/editor/ScoreCanvas.tsx` to pass `editorState` (already threaded to Pass 7) — no prop change needed; verify Pass 7 receives the updated selection array

## 7. Tie arc row-split fix (Pass 2)

- [ ] 7.1 In `src/renderer/note-renderer.tsx`, extend `renderTieArc` to detect when the two tied-note endpoints are in different rows (by resolving row membership from `LayoutPlan.rows`); add a helper `noteRowIndex(plan, measureIndex) → number` to look up the row containing a given measure
- [ ] 7.2 When endpoints are in different rows, render a start-row segment (note center → row right content edge) and an end-row segment (row left content edge → note center) instead of the single diagonal Bézier; keep the single-row path unchanged

## 8. Slur renderer — Pass 8

- [ ] 8.1 Create `src/renderer/slur-renderer.tsx` with `renderSlurs(plan, score) → ReactElement[]`; for same-row slurs, render a single quadratic Bézier `<path>` above the notes using a naïve fixed clearance above the row's `partTop` (placeholder before the slur band is wired in task 9)
- [ ] 8.2 Implement row-split geometry in `renderSlurs`: for slurs crossing one row break produce two arc segments clamped to the row's left/right content edges; for 3+ row spans add a full-width shallow arc on each interior row
- [ ] 8.3 Add `renderSlurs` as Pass 8 in `src/components/editor/ScoreCanvas.tsx`: compose after Pass 7 (cursor), pass `plan` and `score`; wrap in `useMemo` keyed on `score.slurs` and `plan`

## 9. Layout — per-row slur band reservation (Pass 1)

- [ ] 9.1 Add `slurBandTop: number` to the `RowLayout` interface in `src/renderer/layout.ts` and `not-angka-editor-spec-v15.md` §4.5; update `LayoutPlan` type exports
- [ ] 9.2 In `computeLayout`, after computing per-note `aboveSpaceForNote`, iterate `score.slurs`; for each row, find all notes under any slur's horizontal span and compute `slurBandHeight = max(aboveStack for those notes) + SLUR_CLEARANCE_GAP + ARC_STROKE_THICKNESS`; add the band to the row's `maxAbove` so that `rowLayout.height` and all `partTops` below it are correct
- [ ] 9.3 Replace the naïve fixed clearance in `renderSlurs` (task 8.1) with `rowLayout.slurBandTop` so arcs are placed precisely above all score content
