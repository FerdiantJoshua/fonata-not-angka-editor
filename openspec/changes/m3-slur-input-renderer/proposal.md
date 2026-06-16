## Why

M1 and M2 pre-delivered all M3 articulation and tie work. The one genuine gap is **slurs**: the `Slur` data model already exists, but no renderer, no input path, and no range selection mechanism are wired up. Additionally, the existing tie arc renderer breaks whenever two tied notes fall on different score rows (a diagonal smear across whitespace), which is a correctness defect that must be fixed before print-ready output is possible.

## What Changes

- **New Pass 8 slur renderer** (`src/renderer/slur-renderer.tsx`): Bézier arcs above all score content, with row-split geometry when a slur crosses a line break. Multi-row slurs get per-row arc segments clamped to row content edges.
- **Row-split fix for tie arcs** (`src/renderer/note-renderer.tsx`): `renderTieArc` is extended to split into two segments when the two tied notes are on different rows, matching the slur row-split approach.
- **Per-row slur band in layout** (`src/renderer/layout.ts`): Dedicated vertical space above the highest above-stack element (overlines + articulations) under any slur span, so arcs never overlap score content.
- **Minimal range selection** (`src/model/mutations.ts`, `src/hooks/useKeyboardHandler.ts`): `Shift+→`/`Shift+←` extend a contiguous note range anchored at the cursor within one part and one voice. Plain arrow collapses the selection. `Ctrl+Shift+S` applies or removes a slur over the trimmed selection.
- **Selection highlight** (`src/renderer/cursor-renderer.tsx`): Lighter highlight over every note in `selection[]`; cursor note still rendered distinctly on top.
- **`selectionAnchor` added to EditorState** (`src/store/useEditorStore.ts`): New `selectionAnchor: CursorPosition | null` field anchors the range while `selection: string[]` holds the in-range note ids.
- **Stale cleanup** (`src/App.tsx`, `components/editor/toolbar.tsx`): Remove fake `isSlurActive` flag and the "Real slur creation is M4" comment; wire toolbar Slur button to the real toggle.

## Capabilities

### New Capabilities

- `slur-input`: Keyboard-first slur creation — `Shift+←/→` range selection within one part+voice, `Ctrl+Shift+S` to apply/remove a slur over the selection, toggle-off rule (remove if all selected notes are inside an existing slur on that part).
- `slur-renderer`: Pass 8 SVG renderer — Bézier arcs, direction `"above"` only in M3, row-split geometry for cross-line slurs and ties, dedicated per-row slur band integrated into layout pass height computation.

### Modified Capabilities

- `keyboard-input`: Reclaim `Shift+←/→` from M7 no-ops for range selection; add `Ctrl+Shift+S` for slur toggle; collapse selection on plain arrow or note entry.
- `editor-state-management`: Add `selectionAnchor: CursorPosition | null` to `EditorState`; clarify that `selection: string[]` now holds the full in-range note ids for a range, not just one id.
- `score-mutations`: Add `toggleSlurOnSelection` pure mutation; add selection-range helpers (`extendSelection`, `collapseSelection`, `resolveNoteSequence`).
- `score-renderer`: Add Pass 8 (slurs) after Pass 7 (cursor) in the pipeline; extend cursor pass for multi-note selection highlight; note the per-row slur band in the layout pass; document tie arc row-split behavior.

## Impact

- **Spec sections touched:** §2.2.2 (Tied Notes — row-split), §2.3 (Slur), §3.7 (Slur Input), §3.8 (shortcut table — Shift+←/→ promoted to M3), §4.5 (renderer pipeline — Pass 8), §4.6 (editor state — selectionAnchor).
- **Files changed:** `src/renderer/slur-renderer.tsx` (new), `src/renderer/note-renderer.tsx`, `src/renderer/layout.ts`, `src/renderer/cursor-renderer.tsx`, `src/components/editor/ScoreCanvas.tsx`, `src/model/mutations.ts`, `src/hooks/useKeyboardHandler.ts`, `src/store/useEditorStore.ts`, `src/model/types.ts`, `components/editor/toolbar.tsx`, `src/App.tsx`.
- **No breaking changes** to the `Slur` data model (already canonical in `types.ts`). `EditorState` gains one field (additive).

## Non-Goals

- Slur direction other than `"above"` — M4.
- Slur properties panel — M4.
- Mouse/click interaction for slurs or selection (Shift+Click, click-arc-to-delete) — M7.
- `Ctrl+C/V/X`, `Ctrl+A`, `Ctrl+D` selection operations — M7.
- Tie direction change (ties remain downward as in M1) — not planned.
