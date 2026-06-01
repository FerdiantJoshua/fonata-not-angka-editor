## Why

Articulations (accent `>`, staccato dot, fermata) are rendered inside the note pass — before overlines — so they sit **below** overlines in SVG DOM order. Separately, `OverlineNoteInfo.topY` is computed from the numeral top only, ignoring octave dots; this lets overlines overlap octave dots on notes with `octave ≠ 0`. The correct visual stack, bottom to top, is: **numeral → octave dots → overlines → articulations**.

## What Changes

- **`note-renderer.tsx`**: Remove the `renderArticulations` call from `renderNotes`. Fix `OverlineNoteInfo.topY` to include the octave-dot zone (the actual top of all elements above the numeral baseline).
- **`overline-renderer.tsx`**: `renderOverlines` returns both SVG elements and a new `articulationAnchors: Map<string, number>` (noteId → topmost y after overlines and tuplet brackets for that note).
- **New `src/renderer/articulation-renderer.tsx`**: Pure function `renderArticulations(plan, score, articulationAnchors)` that produces articulation SVG elements, using anchors from the overline pass to place symbols above overlines.
- **`ScoreCanvas.tsx`**: Add `articulationElements` useMemo pass after `overlineElements`; add `<g id="articulations">` after `<g id="overlines">` in the SVG.
- **`score-renderer` spec**: Update pipeline to show the new articulation pass; update the note draw pass description; update `OverlineNoteInfo.topY` definition.

## Capabilities

### New Capabilities

_(none — articulation rendering already exists; it is being moved to its own pass, not introduced)_

### Modified Capabilities

- `score-renderer`: Rendering pipeline gains Pass 3b (articulation pass after overlines). Note draw pass no longer renders articulations. `OverlineNoteInfo.topY` definition changes to include octave-dot height above the numeral.

## Impact

- `src/renderer/note-renderer.tsx` — remove articulation call; fix `topY` formula
- `src/renderer/overline-renderer.tsx` — extend return type to include `articulationAnchors`
- `src/renderer/articulation-renderer.tsx` — new file
- `src/components/editor/ScoreCanvas.tsx` — wire new pass
- `openspec/specs/score-renderer/spec.md` — delta spec for pipeline and topY changes

## Non-Goals

- No changes to which articulation symbols exist or their visual appearance
- No new articulation types
- No changes to the overline grouping algorithm or beat-group logic
