# Design: m7-5-mouse-editing

## Context

All editing flows are keyboard-first; the canvas's only mouse affordance is a stub — `ScoreCanvas.tsx:137` fires `onNoteClick("", -1, "")` on any click, which `src/App.tsx:96` turns into broken state (`panelMode: "note"`, `cursorPosition: null`, `activePart: ""`), while the intended `handleCanvasClick` (`src/App.tsx:107`) is dead code. `LayoutPlan` already carries full geometry (`NoteLayout.slotX/slotWidth/topY/x/y`, `RowLayout.partTops/partContentTops/rowContentBottom/partAnnotationTops/systemAnnotationTop`), so click resolution can be derived from data the renderer already computes. All interaction semantics were decided in the exploration (`openspec/explore/2026-07-04-m7-layout-editing-and-m75-mouse.md`, Decisions 13–24); this design covers only the *how*.

## Goals / Non-Goals

**Goals:**

- One coherent pointer pipeline on the canvas: coordinate conversion → region resolution → state dispatch, with `ScoreCanvas` staying a pure renderer (it reports hits; `App`/handlers own state changes).
- Mouse behaviors per Decisions 13–24: click/double-click/Shift+Click, slur-arc select via `selectedSlurId`, annotation click-select + drag re-anchor/re-band, lyric-syllable click, header click, collapsed-block click/double-click, `↵`-marker click-remove, right-click context menu, voice-panel drag reorder.
- Product spec v20 → v21 folding in exploration inconsistencies 7–11.

**Non-Goals:**

- Marquee drag-select, cross-part selection (toast-reject only), click-to-create annotations, free-pixel annotation offsets, touch input — all per proposal Non-Goals.
- Any change to keyboard flows beyond the `Delete`/`Escape` selected-slur branches.

## Decisions

### D1 — Hybrid hit testing: geometric plan lookup for bands/slots, declarative `data-hit` attributes for overlay glyphs

Regions with rectangular extents fully described by `LayoutPlan` (note slots, empty measure space, collapsed blocks, part bands, header, dead space) resolve via a pure function `hitTest(x, y, plan, score): HitRegion` in a new `src/renderer/hit-testing.ts` — row by y (`rowY`…`rowContentBottom`), part band by `partContentTops`, measure by x-extent, slot by `slotX`/`slotWidth` (empty-space clicks clamp to the measure's last slot, Decision 20).

Thin or text-shaped overlay elements — slur arc paths, annotation glyphs, lyric syllables, `↵` markers — instead carry `data-hit="slur:<id>"`-style attributes on the SVG elements the existing passes already render; the pointer handler checks `event.target.closest("[data-hit]")` **first**, then falls back to the geometric lookup. Rationale: the browser's SVG hit testing on the actual rendered Bézier path (with a widened invisible stroke for a ~6px tolerance corridor) is strictly more accurate than re-implementing distance-to-curve math, and text glyph widths are not in the plan (they'd need `measureText` re-derivation). This is *not* bounding-box tracking (no refs, no DOM measurement — purely declarative attributes emitted by the same pure passes), but §4.5's v21 wording must describe the hybrid honestly.

**Alternative considered:** fully geometric resolution including Bézier sampling and font-metric text boxes — rejected: duplicates renderer math, worse accuracy, no benefit since the attributes are declarative output of pure passes anyway.

**Priority order** (first hit wins): `data-hit` overlay target → line-break marker zone → note slot → collapsed block → empty measure space → header block → dead space.

### D2 — Coordinate conversion at the SVG boundary

The canvas is fixed 794px A4 width scaled by `zoom` via CSS transform. The pointer handler converts `clientX/Y` to SVG user units with `svg.getScreenCTM().inverse()` — one call site, robust against zoom/scroll, no manual arithmetic.

### D3 — Single pointer pipeline on the `<svg>`, dispatch in App

`ScoreCanvas` gains `onHit(region: HitRegion, gesture: { kind: "click" | "dblclick" | "contextmenu", shiftKey: boolean })` plus drag callbacks (D5); all `setEditorState`/`setScore`/`setUiState` dispatch lives in `App`-level handlers (replacing `handleNoteClick`/`handleCanvasClick`), keeping the renderer pure. Single click applies immediately (cursor + select mode); double click *upgrades* the same position to input mode — the actions compose, so no click-delay debouncing is needed. Collapsed-block double click calls `expandMeasures` (one undo step, Decision 18); rest double click behaves as note (Decision 23).

### D4 — `selectedSlurId` lifecycle

New transient `EditorState.selectedSlurId: string | null` (outside zundo history, like `selectedAnnotationId`). Set only by slur-arc click; cleared by `Escape`, by any cursor/selection/mode change, and after deletion. In `useKeyboardHandler`, the `Delete`/`Backspace` branch checks `selectedSlurId` **before** the note delete-to-rest path and removes the slur by id (`score.slurs` filter — one undo step). Cursor overlay (or slur pass) renders the selected arc in the selection color.

### D5 — Drag = pointerdown on a `data-hit` annotation + movement threshold

A drag starts when the pointer moves > 4px from a pointerdown on an annotation glyph (below that, pointerup is a click-select); `setPointerCapture` for reliable tracking. During the drag a translucent ghost of the glyph follows the pointer (transient overlay, no layout reflow); on drop, the target slot comes from the geometric lookup at the drop x and the target band from the drop y (system band vs part bands — Decision 22), applied as one re-anchor mutation (one undo step). Escape or dropping on dead space cancels.

### D6 — Context menu via Radix `ContextMenu` wrapping the canvas

`onContextMenu` runs the same hit test and stashes the region in a ref before Radix opens the menu; items (insert/delete/duplicate measure, collapse/expand, force/remove line break — Decision 15) call the existing M7 mutations (`insertMeasureAfterCursor`, `deleteMeasureAtCursor`, `duplicateMeasure`, `resolveCollapseAction`, `toggleLineBreak`) against the stashed region, reusing the M7 toast-reject path. Items disable per region (e.g. collapse only when the selection/column qualifies).

### D7 — Voice reorder: native HTML5 drag on panel rows + new pure mutation

`reorderParts(score, fromPartId, toIndex)` in `src/model/mutations/parts.ts` — splice on `score.parts` only. Part IDs are stable, so `cursorPosition`/`selection`/`activePart`/slurs/annotations all remain valid; first-part-derived layout (bar-number box, system band) follows array order automatically. The panel uses native `draggable` rows with a drop indicator (no new dependency; the list is short and same-container only). The grip handle finally earns its keep.

### D8 — Spec refinement lands first

Task 1 is the v20 → v21 bump (per the Spec Refinement Phase Workflow: `git mv`, version header, footer, `openspec/config.yaml` + `CLAUDE.md` references), rewriting §5.2 (all decided gestures incl. lyric/header clicks, annotation select-only), §4.5 (hybrid hit-test wording), §3.7 (`selectedSlurId` delete path), §3.13 (marker click-remove gesture), §3.15 (block mouse semantics), §8 M7.5 row (drop "click-to-place annotations").

## Risks / Trade-offs

- [Slur arcs are thin; clicks near crossings of ties/overlines may mis-target] → widened invisible stroke corridor (~6px) on the slur path only; ties deliberately get no `data-hit` (they're note properties, toggled via `-`).
- [`data-hit` couples pass output to hit testing] → attribute names centralized as constants in `hit-testing.ts`; each pass imports them (no string drift).
- [Click vs drag ambiguity on annotations] → 4px movement threshold + pointer capture (D5); below threshold always a click-select.
- [Context-menu region staleness if the score changes while the menu is open] → region ref stores `(partId, measureIndex)` identifiers, not object references; handlers re-validate through accessors before mutating (no-op + toast if gone).
- [Native HTML5 DnD quirks (ghost image, cross-browser)] → acceptable for a short same-container list; fallback is pointer-event DnD if QA finds issues — isolated inside `voice-panel.tsx`.
- [Empty-space click entering input mode may surprise users who only wanted to focus the app] → per spec §5.2 as decided; dead space (margins, between rows) deliberately maps to header-like "no-op + score settings" only for the header block, plain no-op elsewhere.

## Open Questions

*(none — Decisions 13–24 in the exploration doc resolve all interaction semantics)*
