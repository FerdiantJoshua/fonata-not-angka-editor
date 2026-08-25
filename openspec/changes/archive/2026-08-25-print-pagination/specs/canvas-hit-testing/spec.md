# canvas-hit-testing — Delta Spec

## MODIFIED Requirements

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
