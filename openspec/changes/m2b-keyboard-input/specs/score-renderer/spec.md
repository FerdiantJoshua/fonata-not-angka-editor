## MODIFIED Requirements

### Requirement: Rendering pipeline — five passes in order, with explicit data contracts

The renderer SHALL execute its passes in order. Each pass's input and output types are the contract between passes. With the cursor overlay added in M2, the pipeline runs Layout → Note draw → Overline → Articulation → Barline → Header → **Cursor**, the cursor pass rendered last so it sits above every other layer.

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
  ▼ Pass 7: Cursor
React.ReactElement[] (SVG)   ← rendered last, on top of all layers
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
Detailed in the dedicated cursor-pass requirement below.

#### Scenario: Overlines always appear above note numerals visually
- **WHEN** the SVG is rendered
- **THEN** the overline `<g>` element appears after the note `<g>` in the SVG DOM

#### Scenario: Articulations always appear above overlines visually
- **WHEN** the SVG is rendered
- **THEN** the articulation `<g>` element appears after the overline `<g>` in the SVG DOM

#### Scenario: Cursor overlay is rendered above all other layers
- **WHEN** the SVG is rendered with a non-null `cursorPosition`
- **THEN** the cursor `<g>` element appears after every other layer group in the SVG DOM

## ADDED Requirements

### Requirement: Cursor overlay pass

A new `renderCursor(plan, score, editorState)` pass (`src/renderer/cursor-renderer.tsx`) SHALL draw a highlight around the `NoteLayout` bounding box at `editorState.cursorPosition`. It SHALL be the final pass in SVG DOM order. When `cursorPosition` is `null`, it SHALL render nothing.

The lookup path SHALL be:

```
cursorPosition { partId, measureIndex, noteIndex }
  → score.parts[partId].measures[measureIndex].notes[noteIndex]
  → note.id
  → the matching NoteLayout in plan (via row → measure → note)
  → NoteLayout { x, slotX, slotWidth, topY, ... }
  → rect from (slotX, topY) to (slotX + slotWidth, baseline + descender)
```

The cursor SHALL render differently by mode:
- **Input mode (`mode: "input"`):** a solid, filled highlight rectangle (e.g. blue tint).
- **Select mode (`mode: "select"`):** an outline-only rectangle (border, no fill).

Because measures are pre-populated with rests, every cursor position resolves to a real `NoteLayout`; there is no empty-cell special case.

#### Scenario: Input-mode cursor is a solid highlight
- **WHEN** `mode` is `input` and `cursorPosition` points at a note
- **THEN** a filled highlight rectangle is drawn around that note's layout box

#### Scenario: Select-mode cursor is an outline
- **WHEN** `mode` is `select` and `cursorPosition` points at a note
- **THEN** an outline-only rectangle is drawn around that note's layout box

#### Scenario: No cursor when position is null
- **WHEN** `cursorPosition` is `null`
- **THEN** the cursor pass renders no elements
