# canvas-hit-testing — Delta

## ADDED Requirements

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
