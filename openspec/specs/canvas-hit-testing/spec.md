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

Pointer client coordinates SHALL be converted to score coordinates via an SVG's current transformation matrix (`getScreenCTM().inverse()`), so hit testing is correct under any zoom level and scroll position.

With the score rendered as one `<svg>` per page, the conversion SHALL use the correct page's `<svg>`, determined as follows:

- For a **discrete gesture** (click, double-click, context menu), the conversion SHALL use the `<svg>` the event was dispatched on. It SHALL NOT use a single stored reference to one `<svg>`, which would resolve to an arbitrary page.
- For a **pointer interaction under pointer capture**, the conversion SHALL use the `<svg>` of the page containing the pointer's current position, resolved from the pointer's client coordinates. It SHALL NOT assume the capturing element's page is the page under the pointer: pointer capture retargets subsequent events to the capturing element, so the capturing page and the page under the pointer diverge as soon as the pointer crosses a page boundary. When the pointer is outside every page, the nearest page SHALL be used.

Because each page's `<svg>` exposes that page's band of the score's absolute coordinate space, the converted result is a score coordinate directly, and hit resolution itself is unchanged.

#### Scenario: Zoomed canvas
- **WHEN** the canvas zoom is not 100% and the user clicks a note
- **THEN** the resolved region matches the note under the pointer, not the note at the unscaled coordinates

#### Scenario: Click on a later page resolves correctly
- **WHEN** the user clicks a note on page 3
- **THEN** the resolved region is that note, converted through page 3's `<svg>`

#### Scenario: Drag crossing a page boundary tracks the pointer
- **WHEN** a pointer interaction begins on one page and the pointer moves onto the next page while captured
- **THEN** the converted coordinates follow the pointer's true position, rather than being offset by the distance between the capturing page and the current one

#### Scenario: Pointer outside every page
- **WHEN** the pointer is dragged beyond the last page
- **THEN** conversion falls back to the nearest page and produces a coordinate that hit resolution can reject cleanly

#### Scenario: Pageless view is unaffected
- **WHEN** the editor is in pageless view
- **THEN** there is a single `<svg>` and coordinate conversion behaves exactly as before pagination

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

### Requirement: Volta brackets are a hit target

A rendered volta bracket SHALL carry a declarative hit attribute resolving to that volta's id, in
the same form slurs and annotations already use, so a click on a bracket selects the volta directly
rather than requiring the user to find it through one of its measures.

Where a volta is split into segments across a row or page boundary, every segment SHALL carry the
hit attribute for the same volta, so clicking any segment selects the whole bracket.

The hit region SHALL be widened beyond the drawn stroke, matching how slur arcs are given a corridor,
because a bracket is a thin line and is otherwise hard to click.

#### Scenario: Clicking a bracket resolves to its volta
- **WHEN** the user clicks a volta bracket
- **THEN** the hit resolves to that volta's id

#### Scenario: Any segment selects the whole volta
- **WHEN** a volta is split across two rows and the user clicks the second segment
- **THEN** the hit resolves to the same volta as clicking the first segment would

#### Scenario: Bracket has a widened corridor
- **WHEN** the user clicks a few pixels above or below a bracket's stroke
- **THEN** the hit still resolves to that volta

### Requirement: A shared repeat boundary resolves to the measure on its left

A click on a measure boundary SHALL continue to resolve to the measure on the boundary's left,
including where that boundary renders a combined back-to-back repeat drawn from both neighbours'
properties.

Keeping one rule means the existing boundary-click contract is unchanged by the introduction of
marks that depend on two measures.

#### Scenario: Combined repeat boundary resolves left
- **WHEN** the user clicks the boundary between measure 6 and measure 7 where a combined back-to-back repeat renders
- **THEN** measure 6 is selected

#### Scenario: Plain boundary is unaffected
- **WHEN** the user clicks a boundary carrying only an ordinary barline
- **THEN** the measure on its left is selected, exactly as before this change

### Requirement: Hit testing follows each row's shown parts

Hit testing SHALL resolve part bands only among the parts shown in that row (the row's part set, see score-renderer). A part hidden in a row has no band there.

- A click at that height resolves to the neighbouring shown part's band, or to empty space, using the existing band rules.
- A click in a row's system annotation band SHALL resolve to that row's first shown part, not to the score's first visible part.

#### Scenario: Hidden part cannot be clicked

- **WHEN** Alto is hidden in row 3 and the user clicks in row 3 between the Soprano and Tenor bands
- **THEN** the click resolves to Soprano or Tenor (whichever band contains the point), never to Alto

#### Scenario: System band follows the row's first shown part

- **WHEN** Soprano is hidden in row 3 and the user clicks row 3's system annotation band
- **THEN** the click resolves against Alto, the row's first shown part

#### Scenario: Shown parts are unaffected

- **WHEN** no part is hidden in a row
- **THEN** hit testing in that row behaves exactly as before

### Requirement: Running head and footer areas resolve to the header region

On every page, a click inside the page's left and right margins that falls above that page's first row or below that page's last row SHALL resolve to the `header` region. This covers the running head on pages after the first and the footer area (footer text, watermark, page number) on every page. A click outside the left or right margin SHALL stay dead space. The gap between two rows SHALL stay dead space.

#### Scenario: Click on a running head

- **WHEN** the user clicks the running head text on page 3
- **THEN** hit testing returns the `header` region

#### Scenario: Click on the footer

- **WHEN** the user clicks the footer text or the page number on any page
- **THEN** hit testing returns the `header` region

#### Scenario: Click below the last row of a short page

- **WHEN** the last page has two rows and the user clicks the empty area below them, inside the margins
- **THEN** hit testing returns the `header` region

#### Scenario: Gap between rows is still dead space

- **WHEN** the user clicks between two rows of the same page
- **THEN** hit testing returns dead space

#### Scenario: Score Settings reachable from any page

- **WHEN** the right panel shows note properties and the user clicks the footer on page 5
- **THEN** the right panel shows Score Settings

### Requirement: A note hit reports the voice line

When hit testing resolves a click to a note, the result SHALL also name a voice line of that note: the existing line whose numeral is vertically nearest to the click. For a note with one line the result SHALL be line 1. Hit testing SHALL NOT report an empty line.

#### Scenario: Lower numeral

- **WHEN** the user clicks on the lower numeral of a two-line note
- **THEN** the hit resolves to that note with voice line 2

#### Scenario: Between two numerals

- **WHEN** the user clicks between line 1 and line 2 of a note, slightly nearer to line 1
- **THEN** the hit resolves to voice line 1

#### Scenario: Unsplit note

- **WHEN** the user clicks an unsplit note, or the empty space of its slot
- **THEN** the hit resolves to voice line 1

#### Scenario: Stack is inside the part's band

- **WHEN** the user clicks the top numeral of a three-line soprano note
- **THEN** the hit resolves to the soprano part, not to the annotation band or the part above
