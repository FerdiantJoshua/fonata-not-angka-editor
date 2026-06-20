## MODIFIED Requirements

### Requirement: Rendering pipeline — passes in order, with explicit data contracts

The renderer SHALL execute its passes in order. Each pass's input and output types are the contract between passes. With Pass 8 added in M3, the pipeline runs Layout → Note draw → Overline → Articulation → Barline → Header → Cursor → **Slur**, the slur pass rendered last so arcs sit above every other layer.

```
Score + canvasWidth
  │
  ▼ Pass 1: Layout
LayoutPlan
  │                     Score
  ▼ Pass 2: Note draw ◄──────
React.ReactElement[] (SVG)   +   MeasureOverlineData[]
                                  │
                                  ▼ Pass 3: Overline
                              React.ReactElement[] (SVG)  +  articulationAnchors: Map<string, number>
                                                                │            LayoutPlan + Score
                                                                ▼ Pass 3b: Articulation ◄──────────
                                                            React.ReactElement[] (SVG)

LayoutPlan + Score
  │
  ▼ Pass 4: Barline
React.ReactElement[] (SVG)

Score + LayoutPlan
  │
  ▼ Pass 5: Header
React.ReactElement[] (SVG)

LayoutPlan + editorState
  │
  ▼ Pass 7: Cursor + Selection Highlight
React.ReactElement[] (SVG)   ← renders cursor rect and multi-note selection highlight

LayoutPlan + Score
  │
  ▼ Pass 8: Slur
React.ReactElement[] (SVG)   ← rendered last, above all other layers
```

**Pass-to-pass contracts:**

| Pass | Function signature | Output |
|---|---|---|
| 1 — Layout | `computeLayout(score, canvasWidth): LayoutPlan` | `LayoutPlan` |
| 2 — Note draw | `renderNotes(plan, score): { elements, measureData }` | `ReactElement[]` + `MeasureOverlineData[]` |
| 3 — Overline | `renderOverlines(data): { elements, articulationAnchors }` | `ReactElement[]` + `Map<string, number>` |
| 3b — Articulation | `renderArticulations(plan, score, articulationAnchors): ReactElement[]` | `ReactElement[]` |
| 4 — Barline | `renderBarlines(score, plan): ReactElement[]` | `ReactElement[]` |
| 5 — Header | `renderHeader(score, plan): ReactElement[]` | `ReactElement[]` |
| 7 — Cursor | `renderCursor(plan, score, editorState): ReactElement[]` | `ReactElement[]` |
| 8 — Slur | `renderSlurs(plan, score): ReactElement[]` | `ReactElement[]` |

**How Pass 2 uses LayoutPlan:**
For each note in `score.parts[p].measures[m].notes`:
1. Find the `RowLayout` whose `measures` array contains measure `m`.
2. Get `partTop = rowLayout.partTops[partId]` — the absolute SVG y of this part's note baseline row.
3. Find `slot = measureLayout.tickSlots.find(s => s.tickOffset === note.tickOffset)`.
4. Render the note centered at `(slot.x + slot.width / 2, partTop + noteBaselineOffset)`. Store this center x in `NoteLayout.x` for use by the overline pass.

**How Pass 3 uses LayoutPlan:**
Check the dedicated spec for the overline pass.

**How Pass 3b uses articulationAnchors:**
For each note with `articulations.length > 0`, look up `articulationAnchors.get(note.id)` to find the y ceiling above which articulations start. Place the first symbol at `anchor − 2` and stack upward.

**How Pass 4 uses LayoutPlan:**
For each measure boundary: barline x = `measureLayout.x + measureLayout.width`. Barline spans from `rowLayout.partTops[firstVisiblePartId]` to `rowLayout.partTops[lastVisiblePartId] + voiceRowHeight`.

**How Pass 7 uses LayoutPlan and editorState:**
Detailed in the cursor and selection highlight requirement below.

**How Pass 8 uses LayoutPlan and Score:**
For each `Slur` in `score.slurs`, resolve endpoint note layouts, determine row membership from `plan.rows`, and render single or split Bézier arc segments above `rowLayout.slurBandTop`. See slur-renderer for full geometry specification.

#### Scenario: Overlines always appear above note numerals visually

- **WHEN** the SVG is rendered
- **THEN** the overline `<g>` element appears after the note `<g>` in the SVG DOM

#### Scenario: Articulations always appear above overlines visually

- **WHEN** the SVG is rendered
- **THEN** the articulation `<g>` element appears after the overline `<g>` in the SVG DOM

#### Scenario: Cursor overlay is rendered above all other layers except slurs

- **WHEN** the SVG is rendered with a non-null `cursorPosition`
- **THEN** the cursor `<g>` element appears after every other layer group except the slur group in the SVG DOM

#### Scenario: Slur arcs are rendered above all other layers

- **WHEN** the SVG is rendered with non-empty `score.slurs`
- **THEN** the slur `<g>` element is the last child of the root SVG group

## ADDED Requirements

### Requirement: Cursor pass — multi-note selection highlight

Pass 7 (`renderCursor` in `src/renderer/cursor-renderer.tsx`) SHALL render a selection highlight for every note in `editorState.selection`, in addition to the cursor rect over the current cursor note. The selection highlight is visually distinct from the cursor — lighter opacity or a different shade — so the cursor note stands out within the selection.

- When `selection` is `null` → render only the cursor rect (existing behavior).
- When `selection` is non-null → render a light background rect over each note in `selection`, then render the cursor rect over the cursor note on top.

#### Scenario: Single cursor renders only the cursor rect

- **WHEN** `editorState.selection` is `null`
- **THEN** `renderCursor` produces exactly one rect element at the cursor note position

#### Scenario: Multi-note selection renders highlight for each selected note

- **WHEN** `editorState.selection` contains 4 note IDs
- **THEN** `renderCursor` produces 4 light-background rects plus 1 cursor rect at the cursor note (5 elements total, or 4 if the cursor note's rect merges into the highlight)

#### Scenario: Cursor note is visually distinct within the selection

- **WHEN** the cursor is within a multi-note selection
- **THEN** the cursor note's visual treatment (fill or border) differs from the other highlighted notes so it is identifiable as the current editing position
