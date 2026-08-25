# score-renderer — Delta Spec

## MODIFIED Requirements

### Requirement: Renderer is a pure function component

`ScoreCanvas` SHALL be a React functional component (`React.FC<ScoreCanvasProps>`) that renders the score as SVG. Given identical props, it SHALL always produce identical output. All score data flows in through props; the component never reads from a store or context directly.

`ScoreCanvas` SHALL render **one `<svg>` element per page**, each wrapped in a block-level container element that carries the page-break properties. Each page's `<svg>` SHALL expose the page's own band of the score's absolute coordinate space, so that elements need no coordinate translation between the layout plan and the page they are drawn in.

The page-break properties SHALL be applied to the wrapping block-level element, not to the `<svg>` itself, because SVG is a replaced element and fragmentation behaviour on it is not reliable across browsers.

Page containers SHALL be laid out contiguously, with no gap between them in the document. Any visible page separation SHALL be drawn inside a page's own `<svg>`.

`ScoreCanvas` MAY hold transient interaction state (such as an in-progress drag), but SHALL hold no score state: the same `score` prop always yields the same score rendering.

#### Scenario: Same score renders identically on re-render
- **WHEN** `ScoreCanvas` is rendered twice with the same `score` prop
- **THEN** the SVG output is identical (no random IDs, no timestamps in SVG elements)

#### Scenario: One svg per page
- **WHEN** a score occupies three pages
- **THEN** three `<svg>` elements are rendered, each showing that page's band of the score

#### Scenario: Break properties live on the wrapper
- **WHEN** a page is rendered
- **THEN** its page-break properties are set on the wrapping block-level element, not on the `<svg>`

#### Scenario: Pages are contiguous
- **WHEN** consecutive pages are rendered on screen
- **THEN** there is no document-level gap between their containers, and any visible page separation is drawn within a page's own `<svg>`

#### Scenario: No internal state
- **WHEN** `ScoreCanvas` is inspected at runtime
- **THEN** it holds no score state — no note, measure, layout or selection data is stored in the component; only transient interaction state such as an in-progress drag, which never affects how the `score` prop renders

#### Scenario: cursorPosition references partId
- **WHEN** the renderer receives a `cursorPosition` value
- **THEN** the field is named `partId`, not `voiceId`

## ADDED Requirements

### Requirement: Layout plan is page-structured

The layout plan SHALL present the score as an ordered list of pages, each owning the ordered list of system rows placed on it. Rows SHALL NOT be exposed as a single flat list independent of pages.

Each page SHALL carry its index, its position and extent in the score's absolute coordinate space, and its rows.

**Pageless presentation SHALL be expressed as exactly one page** whose extent is the full height of the score's content, rather than as a separate mode, absent page structure, or a branch in any render pass. Every consumer of the layout plan therefore reads the same structure in both view modes.

#### Scenario: Pages own their rows

- **WHEN** the layout plan is produced for a three-page score
- **THEN** it exposes three pages, and every row belongs to exactly one of them

#### Scenario: Pageless is one page

- **WHEN** the layout plan is produced for pageless presentation
- **THEN** it exposes exactly one page whose extent covers the whole score, containing every row

#### Scenario: Row geometry is unchanged by page structure

- **WHEN** the same score is laid out pageless and the rows are compared to the pre-pagination layout
- **THEN** every row's position and internal geometry is identical

#### Scenario: No pass branches on view mode

- **WHEN** any render pass processes the layout plan
- **THEN** it reads pages and their rows uniformly, without testing which view mode produced the plan

---

### Requirement: Render passes emit output grouped by page

Every render pass SHALL return its rendered output grouped by the page each element belongs to, rather than as one flat collection.

Each pass SHALL remain a **whole-score function invoked once per render**. A pass SHALL NOT be invoked once per page or per row: passes that resolve an element to its row by searching the layout — slur endpoint resolution and annotation anchoring — scan every row per lookup, so invoking them per container would make rendering quadratic in score size.

Element coordinates SHALL be unchanged by this grouping: every element keeps the absolute coordinates it would have had in a single unpaginated rendering.

The data contracts *between* passes SHALL remain ungrouped where they are keyed by note rather than by page.

#### Scenario: Each element appears on exactly one page

- **WHEN** a score is rendered across several pages
- **THEN** every rendered element appears in exactly one page's output, so the total element count is unchanged from an unpaginated rendering

#### Scenario: Passes run once per render

- **WHEN** a score of any page count is rendered
- **THEN** each pass is invoked once, not once per page

#### Scenario: Coordinates are untouched by grouping

- **WHEN** an element on page 3 is inspected
- **THEN** its coordinates are the same absolute values it would have in a single unpaginated rendering

#### Scenario: An element spanning two pages is split across their outputs

- **WHEN** a slur's start note is on one page and its end note is on the next
- **THEN** its start segment is emitted into the first page's output and its end segment into the second, using the existing split-arc geometry

---

### Requirement: Margins are converted from millimetres at the layout boundary

The layout engine SHALL interpret `Score.displaySettings.margins` as **millimetres** and convert them to rendering units at the point of use, rather than consuming the stored numbers directly as pixels.

#### Scenario: Millimetre margins produce the stated physical inset

- **WHEN** a score's margins are 15mm and it is printed
- **THEN** the content is inset 15 physical millimetres from each page edge

#### Scenario: Existing scores keep their stored values

- **WHEN** a score saved before this change is opened
- **THEN** its stored margin numbers are unchanged, and are now rendered as the millimetre measurements they were always documented to be

---

### Requirement: Bar numbers and page structure

Bar number boxes SHALL continue to appear at the left of each system row per the barline renderer's existing rules, independently of which page a row falls on. A row that begins a page SHALL show its bar number on the same terms as a row that continues one.

#### Scenario: First row of a page shows its bar number

- **WHEN** a page begins with a row starting at measure 24 and bar numbers are enabled
- **THEN** that row shows bar number 24, exactly as it would mid-page
