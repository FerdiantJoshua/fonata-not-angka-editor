# Tasks: m7-5-mouse-editing

## 1. Spec refinement (v20 → v21)

- [x] 1.1 `git mv not-angka-editor-spec-v20.md not-angka-editor-spec-v21.md`; bump `Version:` header, `Last updated:`, closing footer; update references in `openspec/config.yaml` and `CLAUDE.md`
- [x] 1.2 Rewrite §5.2 to the decided gestures: single/double click (note AND rest), empty-space click target (slot under click x, clamp to last note), Shift+Click same-part-only with toast reject, annotation click = select/edit-only (no click-to-create), lyric-syllable click → lyrics mode, header click → score settings, collapsed-block click/double-click, `↵`-marker click-remove, full context-menu item list (drop "etc.")
- [x] 1.3 Fix remaining inconsistencies: §4.5 hit-testing wording (hybrid LayoutPlan + `data-hit`, no DOM bbox tracking), §3.7 slur-arc click via `selectedSlurId`, §3.13 marker removal gesture, §3.15 block mouse semantics, §8 M7.5 row (drop "click-to-place annotations", reflect final scope)

## 2. Hit-testing foundation

- [x] 2.1 Create `src/renderer/hit-testing.ts`: `HitRegion` discriminated union + `hitTest(x, y, plan, score)` covering rows, part bands, note slots, empty-measure clamp, collapsed blocks, header block, dead space; export `data-hit` attribute-name constants
- [x] 2.2 Vitest unit tests for `hitTest` against a small fixture plan: slot hit, empty-space clamp, block hit, header hit, dead space, boundary rounding at slot edges and band seams
- [x] 2.3 Emit `data-hit` attributes from existing passes: slur arcs (plus invisible ~6px hit-corridor stroke; ties excluded) in slur-renderer, annotation glyphs in annotation-renderer, lyric syllables in lyric-renderer, `↵` markers in barline-renderer
- [x] 2.4 Pointer pipeline in `ScoreCanvas`: `getScreenCTM().inverse()` coordinate conversion, `closest("[data-hit]")` overlay check → geometric fallback, new `onHit(region, gesture)` prop; remove the `onNoteClick("", -1, "")` stub

## 3. Click behaviors (state dispatch in App)

- [x] 3.1 App-level `handleCanvasHit` replacing `handleNoteClick`/dead `handleCanvasClick`: single click note/rest (cursor + select mode + activePart + panelMode "note"), double click → input mode, empty-space click → input mode at clamped slot
- [x] 3.2 Shift+Click range selection reusing `extendSelection`-equivalent anchor logic; cross-part click → unchanged selection + toast
- [x] 3.3 Header region → `panelMode: "score"` + clear selection; dead space → no-op
- [x] 3.4 Collapsed block: single click selects group head (block-spanning cursor rect already exists), double click → `expandMeasures` (one undo step, no input mode)
- [x] 3.5 `↵` marker click → `toggleLineBreak` off immediately; click consumed (cursor/mode untouched)
- [x] 3.6 Lyric syllable click → enter lyrics mode at slot/verse/part (reuse `Ctrl+Alt+L` entry wiring + lyric cursor positioning)

## 4. Selected slur (state + keyboard + render)

- [x] 4.1 Add `EditorState.selectedSlurId: string | null` to store + types; clear on cursor move/selection change/mode change (per delta spec); no zundo impact
- [x] 4.2 Slur-arc click sets `selectedSlurId`; render the selected arc in selection color (slur-renderer Pass 8 reads the field)
- [x] 4.3 `useKeyboardHandler`: `Delete`/`Backspace` selected-slur branch BEFORE delete-to-rest; `Escape` clears; new slur-removal mutation (by id) in `src/model/mutations/selection.ts`; unit tests for the branch ordering

## 5. Annotation mouse support

- [x] 5.1 Annotation glyph click → select + enter annotation mode at its slot/band (reuse `findAnnotationAtSlot`/selection wiring)
- [x] 5.2 Drag re-anchor: pointerdown + 4px threshold + `setPointerCapture`, transient ghost overlay, drop resolves slot (x) + band (y), single-undo re-anchor mutation, Escape/dead-space cancel

## 6. Context menu

- [x] 6.1 Wrap canvas in Radix `ContextMenu`; `onContextMenu` hit test stashed as `(partId, measureIndex)` ref; items: insert after / delete / duplicate measure, collapse/expand, force/remove line break, enabled per region
- [x] 6.2 Wire items to existing M7 mutations (`insertMeasureAfterCursor`, `deleteMeasureAtCursor`, `duplicateMeasure`, `resolveCollapseAction`, `toggleLineBreak`) with accessor re-validation + toast on stale region

## 7. Voice-panel drag reorder

- [x] 7.1 `reorderParts(score, partId, toIndex)` in `src/model/mutations/parts.ts` + unit tests (order change, ID stability, no editor-state repair needed)
- [x] 7.2 Native HTML5 drag on voice rows with drop indicator; grip handle becomes the drag handle; drop outside list cancels; wire to `reorderParts` via App

## 8. Verification & docs

- [x] 8.1 In-browser QA sweep against the demo score: every gesture in §5.2 v21 (clicks, double clicks, Shift+Click incl. cross-part toast, slur select+delete, annotation click/drag incl. band change, lyric click, header click, block click/double-click, marker remove, context-menu items incl. collapse reject, part reorder), plus print view unaffected
- [x] 8.2 `pnpm build` + `pnpm test` clean; update `CLAUDE.md` with the M7.5 implementation status section
