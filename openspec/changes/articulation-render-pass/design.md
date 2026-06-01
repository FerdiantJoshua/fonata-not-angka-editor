## Context

The current 5-pass rendering pipeline is:

```
Pass 1: computeLayout     → LayoutPlan
Pass 2: renderNotes       → ReactElement[] + MeasureOverlineData[]
Pass 3: renderOverlines   → ReactElement[]
Pass 4: renderBarlines    → ReactElement[]
Pass 5: renderHeader      → ReactElement[]
```

Pass 2 (`renderNotes`) renders numerals, accidentals, octave dots, articulations, and tie arcs — all bundled into one `<g id="notes">` group. Pass 3 appends overlines inside `<g id="overlines">`. Because articulations are in the notes group, they appear **before** overlines in the SVG DOM, placing them visually below overlines.

A second bug: `OverlineNoteInfo.topY` is computed as `noteLayout.y - numeralCapH(fontSize)` — the numeral top — ignoring octave dots. On notes with `octave ≥ 1`, octave dots extend further above the numeral than `topY` records. This means `groupTopY` (the anchor the overline renderer uses) is lower than the actual top of the note's visuals, so overlines are drawn through octave dots.

## Goals / Non-Goals

**Goals:**
- Overlines always render visually above octave dots
- Articulations always render visually above overlines (and above tuplet brackets)
- The SVG DOM reflects the visual stack: notes → overlines → articulations
- Y-calculation for articulations uses the computed overline top as its anchor, not a static estimate

**Non-Goals:**
- No change to articulation symbol appearance, size, or relative stacking among themselves
- No new articulation types
- No changes to overline grouping algorithm or beat-group logic

## Decisions

### Decision 1 — Extract articulations to a dedicated renderer file

**Options considered:**
- A. New file `articulation-renderer.tsx` with `renderArticulations(plan, score, anchors)` **(chosen)**
- B. Move articulation elements from Pass 2 output to a separate array still inside `note-renderer.tsx`
- C. Fold articulation rendering into `overline-renderer.tsx`

**Rationale:** Option A keeps each file to one responsibility and matches the pattern of the other renderer files. Option B does not fix the DOM order problem because the articulation elements are still assembled in Pass 2 before overlines run. Option C mixes visual-layer concerns.

### Decision 2 — articulationAnchors map as the pass-2/3 → pass-4 contract

`renderOverlines` currently returns `ReactElement[]`. After this change it returns:
```typescript
{
  elements: React.ReactElement[]
  articulationAnchors: Map<string, number>  // noteId → first available y above overlines/brackets
}
```

The map is populated during `renderGroup` / `renderTupletBracket` for every note that participates in a beam group. Notes not in any group (whole/quarter notes whose singleton non-tuplet group was filtered out) are added using `note.topY` directly.

**Alternatives considered:**
- Recompute the overline-top formula inside `articulation-renderer.tsx` — duplicates formula logic and risks drift.
- Pass the entire `MeasureOverlineData` to the articulation renderer and recompute — equivalent to option above.

**Rationale:** One computation site, one producer. The anchors map is a thin, typed output of Pass 3 that Pass 4 consumes without needing to know anything about overline layout.

### Decision 3 — Fix topY by sharing octave-dot constants via a helper

`OverlineNoteInfo.topY` must account for the topmost octave dot. The octave-dot geometry uses r=1.5, step=5 (= r×2+2), base gap=6 — all currently local to `renderOctaveDots`. Extract a pure helper `noteTopY(noteLayout, octave, fontSize)` (in `note-renderer.tsx`) that both `renderOctaveDots` and the `topY` computation can reference. This avoids the dual-maintenance risk of encoding the same constants in two separate formulas.

**topY formula:**
```
if octave > 0:
  topY = noteLayout.y − numeralCapH − 6 − r − (octave − 1) × step − r
       = noteLayout.y − numeralCapH − 9 − (octave − 1) × 5
else:
  topY = noteLayout.y − numeralCapH
```

### Decision 4 — Articulation anchor value

For each note in a beam group, the anchor is the topmost y of the group's rendered elements:
- Tuplet group: `bracketY` (= level-1 y − 4)
- Non-tuplet group with overlines: `level1Y`

The articulation renderer places its first symbol at `anchor − 2px` (small clearance gap).

For notes not in any group (overlineCount=0, no tuplet), the anchor is `note.topY` from the anchors map (which is already the corrected top including octave dots).

## Risks / Trade-offs

- **topY constants live in two places**: The `noteTopY` helper mitigates this, but if octave-dot geometry changes in the future (different r or step), the helper must be updated. This is acceptable for a minor refactor.
- **articulationAnchors map allocation**: The map is allocated once per `renderOverlines` call and discarded after the articulation pass. No performance concern at typical score sizes.
- **Notes not in any group have no overline clearance**: For whole/quarter notes (overlineCount=0), the anchor is just `topY`. If such notes have both octave dots and articulations, the articulations start immediately above the octave dot zone with no overline buffer — which is correct, since there are no overlines to clear.
