# Proposal: m7-5-mouse-editing — Mouse Editing Conveniences (M7.5)

## Why

Every editing flow (M2–M7) is keyboard-first by design, but the spec (§5.2, §3.7, §8 M7.5 row) has always promised mouse complements — today the canvas click handler is a stub (`onNoteClick("", -1, "")` on any click) that actively breaks state (`panelMode: "note"` with `cursorPosition: null`, `activePart: ""`), and score settings becomes unreachable after the first focus change. All 12 open interaction questions were resolved in the 2026-07-05 exploration (`openspec/explore/2026-07-04-m7-layout-editing-and-m75-mouse.md`, Decisions 13–24), so M7.5 is ready to build.

## What Changes

- **Hit testing** (spec §4.5): a pure inverse-lookup function over `LayoutPlan` — no DOM bounding-box tracking — resolving a canvas (x, y) to a region: note slot, empty measure space, collapsed block, slur arc, annotation glyph, lyric syllable, line-break marker, score header, or dead space.
- **Note interaction** (§5.2): single click → cursor + select mode; double click (note or rest) → input mode; empty measure space → input mode at the slot under the click x (clamped to the measure's last note); `Shift+Click` → range selection within the anchor's part, **rejected with a toast when crossing parts** (Decision 19).
- **Slur-arc click** (§3.7): new `EditorState.selectedSlurId` field (mirrors `selectedAnnotationId`); `Delete` branches on it before the note delete-to-rest path and removes only the slur (Decision 16).
- **Annotation mouse support** (§3.11): click an existing annotation → select + enter annotation mode; drag → re-anchor with slot snapping horizontally and band change (system ↔ part) vertically. **No click-to-create** — unpopulated bands reserve no space, creation stays keyboard-first (Decisions 17, 22).
- **Lyric syllable click**: enters lyrics mode at that slot/verse — mouse twin of `Ctrl+Alt+L` (Decision 14).
- **Score header click**: re-selects score settings (`panelMode: "score"`), replacing the stub + dead `handleCanvasClick` (Decision 24).
- **Collapsed multi-rest block** (§3.15): single click selects (cursor on group head), double click expands, one undo step (Decision 18).
- **`↵` line-break marker** (§3.13): plain click toggles the break off immediately, undoable (Decision 21).
- **Right-click context menu** (§5.2): Radix `ContextMenu` with insert measure after / delete measure / duplicate measure / collapse-expand multi-rest / force-remove line break, reusing the M7 mutations + `resolveCollapseAction` toast-reject path (Decision 15).
- **Voice-panel drag-and-drop reorder**: the decorative grip handle becomes functional; reorder mutation keeps cursor/selection/`activePart` coherent.
- **Product spec v20 → v21** refinement turn fixing exploration inconsistencies 7–11 (§5.2 rewrite, §4.5 hit-test wording, §3.7 `selectedSlurId`, §8 M7.5 row wording incl. dropping "click-to-place annotations").

## Capabilities

### New Capabilities

- `canvas-hit-testing`: pure (x, y) → region resolution over `LayoutPlan`, covering all clickable region kinds and boundary/rounding rules.
- `mouse-editing`: click / double-click / Shift+Click / drag / right-click behaviors on the score canvas and their state transitions.

### Modified Capabilities

- `editor-state-management`: adds `selectedSlurId: string | null` (transient, outside undo history).
- `slur-input`: slur-arc click-to-select; `Delete` removes the selected slur.
- `annotation-input`: click-select existing annotations; drag re-anchor/re-band; explicitly no click-to-create.
- `lyric-input`: syllable click enters lyrics mode at that slot/verse.
- `layout-control`: line-break marker click-to-remove.
- `multi-rest-collapse`: block single-click select / double-click expand.
- `part-management`: drag-and-drop part reorder with editor-state repair.
- `keyboard-input`: `Delete` gains the selected-slur branch; `Escape` clears `selectedSlurId`.

## Non-Goals

- Marquee drag-select (Decision 13 — `Shift+Click` covers ranges; post-v1).
- Cross-part selection (rejected with toast; future work).
- Click-to-create annotations and free-pixel `xOffset` positioning (v2).
- Touch/mobile input (out of scope for v1, spec §6).

## Impact

- New: `src/renderer/hit-testing.ts` (or similar), context-menu component.
- Modified: `ScoreCanvas.tsx` (event wiring), `src/App.tsx` (stub removal), `src/store/useEditorStore.ts`, `src/model/mutations/` (selection/parts), `src/hooks/useKeyboardHandler.ts` (Delete/Escape branches), `components/editor/voice-panel.tsx`, `not-angka-editor-spec-v20.md` → v21, `openspec/specs/*` deltas above.
- No new dependencies (Radix `ContextMenu` already vendored in `components/ui/`).
