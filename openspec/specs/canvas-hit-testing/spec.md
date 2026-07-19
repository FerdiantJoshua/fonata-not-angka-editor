# canvas-hit-testing Specification

## Purpose
TBD - created by archiving change m7-5-mouse-editing. Update Purpose after archive.
## Requirements
### Requirement: Hit testing is a pure resolution over LayoutPlan plus declarative overlay attributes
The system SHALL resolve a canvas pointer position to a typed `HitRegion` using a hybrid scheme:
- A pure function `hitTest(x, y, plan, score)` in a dedicated hit-testing module resolves all rectangular regions from `LayoutPlan` geometry alone: note slots (via `NoteLayout.slotX`/`slotWidth` and the part band's vertical extent), empty measure space, collapsed multi-rest blocks, the score header block, and dead space.
- Thin or text-shaped overlay elements — slur arc paths, annotation glyphs, lyric syllables, and `↵` line-break markers — SHALL carry declarative `data-hit` attributes emitted by their existing render passes; the pointer handler resolves these via `event.target.closest("[data-hit]")` before falling back to the geometric lookup.
- The scheme SHALL NOT use DOM bounding-box measurement, refs, or ResizeObserver-style tracking.

#### Scenario: Note slot resolution
- **WHEN** the pointer position falls inside a rendered note's slot x-range and its part band's vertical extent in a row
- **THEN** `hitTest` returns a note region carrying `partId`, `measureIndex`, `noteIndex`, and `noteId`

#### Scenario: Overlay element takes priority
- **WHEN** the click target (or an ancestor) carries a `data-hit` attribute (slur arc, annotation glyph, lyric syllable, line-break marker)
- **THEN** the pointer handler resolves that overlay region and the geometric lookup is not consulted

#### Scenario: Dead space
- **WHEN** the pointer position falls outside every row's content extent and outside the header block (page margins, inter-row gaps)
- **THEN** `hitTest` returns a dead-space region and the click has no effect

### Requirement: Empty measure space clamps to the slot under the click
When the pointer position is inside a measure's x-extent and a part band but not on any note slot, the system SHALL resolve to the note whose slot x-range contains the click x; a click x past the last slot's right edge SHALL clamp to the measure's last note in that part.

#### Scenario: Click between slot and barline
- **WHEN** the user clicks inside a measure after the last note slot's right edge, within a part band
- **THEN** the region resolves to that part's last note of the measure

### Requirement: Coordinate conversion at the SVG boundary
Pointer client coordinates SHALL be converted to SVG user units via the SVG's current transformation matrix (`getScreenCTM().inverse()`), so hit testing is correct under any zoom level and scroll position.

#### Scenario: Zoomed canvas
- **WHEN** the canvas zoom is not 100% and the user clicks a note
- **THEN** the resolved region matches the note under the pointer, not the note at the unscaled coordinates

### Requirement: Slur arcs get a widened invisible hit corridor
Each slur arc path SHALL be accompanied by (or styled with) an invisible widened stroke (~6px) that carries the `data-hit` attribute, so near-misses on the thin visible arc still resolve to the slur. Tie arcs SHALL NOT carry hit attributes (ties are note properties toggled via `-`, not clickable objects).

#### Scenario: Near-miss on a slur arc
- **WHEN** the user clicks within the widened corridor of a slur arc but not exactly on the visible stroke
- **THEN** the region resolves to that slur's `Slur.id`

#### Scenario: Tie arcs are not clickable
- **WHEN** the user clicks directly on a tie arc
- **THEN** resolution falls through to the underlying region (note slot or empty measure space)

### Requirement: Header block resolution
A click whose y falls above the first row's content top and inside the rendered header block (title, subtitle, composer/lyricist/arranger, key + time + tempo line) SHALL resolve to a `header` region.

#### Scenario: Click on the title
- **WHEN** the user clicks the score title text
- **THEN** `hitTest` returns the `header` region

### Requirement: Annotation glyphs get bounding-box hit targets

Each rendered annotation glyph SHALL be accompanied by an invisible bounding rectangle (transparent fill) drawn behind the glyph text, carrying the same `data-hit` annotation value as the glyph itself. The rectangle SHALL cover at least the glyph's measured text width and font-size height (with small padding), so that a click anywhere within the glyph's visual footprint resolves to that annotation via the `data-hit` overlay path — never falling through to the geometric `hitTest()` fallback (which resolves the annotation band to a note slot). Because each rectangle carries its own annotation id, clicking any member of a vertically stacked group SHALL resolve to exactly that member.

#### Scenario: Click within the glyph footprint selects the annotation

- **WHEN** the user clicks inside an annotation glyph's bounding box but between the painted strokes of its letters
- **THEN** the click resolves to `{ kind: "annotation", annotationId }` for that glyph, not to the note slot beneath the band

#### Scenario: Clicking a non-top member of a stack

- **WHEN** two annotations are stacked at the same slot and the user clicks the lower (closest-to-notes) glyph
- **THEN** the resolved region carries the lower annotation's id, not the top-of-stack id

#### Scenario: Hit rectangle also serves drag start

- **WHEN** the user presses the pointer down on an annotation's bounding rectangle and moves beyond the drag threshold
- **THEN** the existing annotation drag-to-reanchor gesture starts exactly as if the pointerdown had landed on the glyph ink

