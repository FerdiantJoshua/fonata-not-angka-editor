# Spec Delta

## ADDED Requirements

### Requirement: Each row has its own set of shown parts

The layout SHALL give every system row its own ordered list of shown parts (the row's part set). The list keeps the panel order and starts from the visible parts.

- A part with `hideWhenEmpty: true` that is empty in that row (see the emptiness rule) is left out, unless another requirement in this spec keeps it.
- The row's vertical positions, lyric bands and annotation bands are computed only for the parts in its set.

#### Scenario: Empty flagged part is left out of a row

- **WHEN** Soprano, Alto and Tenor are visible, Alto has `hideWhenEmpty: true`, and Alto is empty in row 3
- **THEN** row 3's part set is Soprano, Tenor, and Tenor's band starts directly below Soprano's (lyrics and line spacing included)

#### Scenario: Unflagged part always stays

- **WHEN** Alto has `hideWhenEmpty: false` and is empty in row 3
- **THEN** row 3 still contains an Alto band of rests

#### Scenario: Part reappears in rows where it has content

- **WHEN** Alto has `hideWhenEmpty: true`, is empty in row 3, and has notes in row 4
- **THEN** row 3 omits Alto and row 4 includes it

### Requirement: Emptiness rule for hiding a part in a row

A part SHALL be empty in a row only when all of these hold:

- Every note of the part in the row's measures, across all voices, is a rest, or a dot that follows a rest.
- No part-anchored annotation of the part is placed in the row.
- No slur or span annotation (e.g. a hairpin) of the part overlaps the row. This includes one that only passes through the row.

A collapsed multi-rest block counts as empty.

#### Scenario: Rests and rest-dots only is empty

- **WHEN** every Alto note in row 3 is a rest or a dot following a rest, and Alto has no annotation or span there
- **THEN** Alto is empty in row 3

#### Scenario: A voice-2 note blocks hiding

- **WHEN** Alto's voice 1 is all rests in row 3 but voice 2 has a note there
- **THEN** Alto is not empty in row 3

#### Scenario: A dynamic over rests blocks hiding

- **WHEN** Alto's notes in row 3 are all rests but an Alto `p` dynamic is anchored in row 3
- **THEN** Alto is not empty in row 3

#### Scenario: A span passing through blocks hiding

- **WHEN** an Alto hairpin starts in row 2 and ends in row 4, and Alto's notes in row 3 are all rests
- **THEN** Alto is not empty in row 3, so the hairpin's row-3 segment has a band to draw in

#### Scenario: Multi-rest block is empty

- **WHEN** row 5 contains only a collapsed multi-rest block
- **THEN** every part is empty in row 5

### Requirement: Zero-part rows fall back to the first visible part

If applying the hiding rules would leave a row with no parts, that row's part set SHALL contain the first visible part (in panel order) instead. This needs no UI guard and changes no data: it only affects that row's layout.

#### Scenario: Multi-rest row stays printable

- **WHEN** every visible part has `hideWhenEmpty: true` and row 5 holds only an 8-bar multi-rest block
- **THEN** row 5 renders with the first visible part's band, showing the multi-rest block and its count

#### Scenario: Fallback does not apply when any part remains

- **WHEN** every part except Tenor would hide in row 3
- **THEN** row 3's part set is Tenor alone, and the first visible part is not added back

### Requirement: First-system setting overrides hiding on row 0

When `displaySettings.showAllPartsOnFirstSystem` is `true`, the first system row (row 0) SHALL show every visible part, regardless of `hideWhenEmpty`. When it is `false`, row 0 follows the same hiding rules as every other row.

#### Scenario: Setting on keeps the full lineup on row 0

- **WHEN** Alto has `hideWhenEmpty: true`, is empty in rows 0 and 3, and `showAllPartsOnFirstSystem` is `true`
- **THEN** row 0 includes Alto, and row 3 omits it

#### Scenario: Setting off hides on row 0 too

- **WHEN** the same score has `showAllPartsOnFirstSystem: false`
- **THEN** both row 0 and row 3 omit Alto

### Requirement: Row-level anchors follow the row's first shown part

Every row element anchored to "the first part" SHALL anchor to the first part in that row's part set:

- the bar-number box
- the system annotation band
- the volta band
- the barline top
- key and meter change labels

The same applies to "the last part" anchors, such as the barline bottom.

#### Scenario: Soprano hidden moves the row's top anchors to Alto

- **WHEN** Soprano is hidden in row 3 and row 3 starts a volta and carries a tempo mark
- **THEN** row 3's bar-number box, volta bracket and tempo mark sit above Alto, and the barlines start at Alto's top

### Requirement: Hiding is vertical only

Measure widths, tick slots and row packing SHALL be computed from every visible part, whether or not a part is hidden in a given row. So hiding a part never changes which measures share a row, and cross-part tick alignment holds unchanged.

#### Scenario: Toggling a flag does not re-pack rows

- **WHEN** Alto's `hideWhenEmpty` is switched on
- **THEN** every row contains the same measures as before, with the same widths, and only row heights change

### Requirement: Cursor is not drawn on a part hidden in its row

When `editorState.cursorPosition` refers to a part that is not in the part set of the row containing that measure, the cursor overlay SHALL draw nothing for it. That includes the cursor highlight, the active-part bar and any selection highlight on that part in that row. The position is not changed or cleared.

#### Scenario: Cursor disappears with its part

- **WHEN** the cursor is on Alto in row 3 and an edit leaves Alto empty there while Alto has `hideWhenEmpty: true`
- **THEN** row 3 omits Alto, no cursor or active-part bar is drawn, and `cursorPosition` still points at the same Alto note

#### Scenario: Selection highlight skips hidden measures

- **WHEN** a selection spans rows 2–4 of Alto and Alto is hidden in row 3
- **THEN** highlights are drawn in rows 2 and 4 only, while the selection still contains row 3's notes

### Requirement: Layout plan is supplied to the canvas

The layout plan SHALL be computed outside `ScoreCanvas` and supplied to it as a prop. It is computed once per change of score, page size or effective view mode (print forces page view). The same plan SHALL be the source of row membership for every non-rendering consumer, such as keyboard navigation.

#### Scenario: One layout per score change

- **WHEN** the cursor moves without the score changing
- **THEN** no new layout is computed

#### Scenario: Navigation and canvas agree

- **WHEN** a part is hidden in row 3
- **THEN** the canvas omits it there and keyboard navigation treats it as hidden there, both reading the same plan

## MODIFIED Requirements

### Requirement: Renderer is a pure function component

`ScoreCanvas` SHALL be a React functional component (`React.FC<ScoreCanvasProps>`) that renders the score as SVG. Given identical props, it SHALL always produce identical output. All score data flows in through props; the component never reads from a store or context directly.

`ScoreCanvas` SHALL receive the layout plan as a prop alongside the score (see the "Layout plan is supplied to the canvas" requirement) and SHALL NOT compute the layout itself. It SHALL also receive whether the page is being printed, which forces page view and 1:1 zoom.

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

#### Scenario: Canvas does not compute layout
- **WHEN** `ScoreCanvas` renders
- **THEN** it draws from the layout plan it received as a prop and does not run the layout computation itself

### Requirement: Barline renderer — vertical lines across all visible parts

Barlines SHALL span from `row.partTops[firstVisiblePartId]` to `row.partTops[lastVisiblePartId] + voiceRowHeight`, where the first and last part are taken from **that row's part set** (see "Each row has its own set of shown parts"). A part hidden in a row does not extend that row's barlines.

- Normal: single `<line>`, stroke `#1a1a1a`, stroke-width 1.
- Double: two parallel `<line>`, 2px apart.
- Final: thin + thick (stroke-width 3), 3px apart.
- Repeat open/close: thick line + dots.

Bar number boxes:
- A bordered rectangle with the measure number is drawn at the left of each system row, above the first part row, to the left of the part label area.
- Style: `fill: white`, `stroke: #1a1a1a`, `stroke-width: 0.75`. Text inside: `fontSize × 0.7`, fill `#1a1a1a`.
- Bar 1 is always shown. Subsequent system rows show their starting measure number (1-based).
- Bar number boxes SHALL be drawn only when `score.displaySettings.showBarNumbers` is true. When it is false, no bar number box is drawn on any row, and the horizontal space the boxes would have occupied SHALL be reclaimed by the score content rather than left blank — so turning bar numbers off widens the usable measure area rather than leaving a gap.
- The setting applies identically on screen and in print, preserving WYSIWYG.

#### Scenario: Barline spans all visible part rows
- **WHEN** two parts are visible
- **THEN** the barline `<line>` starts at the top of the first part's row and ends at the bottom of the second

#### Scenario: Barline spans only the row's shown parts
- **WHEN** Soprano, Alto and Bass are visible and Bass is hidden in row 3
- **THEN** row 3's barlines end at the bottom of Alto's band

#### Scenario: Normal barline is a single vertical line
- **WHEN** a measure has `barlineEnd: "normal"`
- **THEN** one `<line>` is drawn at the end of the measure

#### Scenario: Final barline is thin + thick
- **WHEN** a measure has `barlineEnd: "final"`
- **THEN** two `<line>` elements are drawn: one with stroke-width 1 and one with stroke-width 3

#### Scenario: Bar number box on first measure of each row
- **WHEN** a new system row begins and `showBarNumbers` is true
- **THEN** a `<rect>` + `<text>` combination appears at the left margin showing the measure number

#### Scenario: Bar numbers hidden when the setting is off
- **WHEN** `score.displaySettings.showBarNumbers` is false
- **THEN** no bar number box is drawn on any system row

#### Scenario: Hiding bar numbers reclaims the space
- **WHEN** `showBarNumbers` is switched from true to false
- **THEN** measure content shifts left to use the reclaimed width, leaving no empty gutter

#### Scenario: Setting applies in print
- **WHEN** `showBarNumbers` is false and the score is printed
- **THEN** the printed output also has no bar number boxes

### Requirement: Part label rendering

Each **part** row SHALL have a part label at the left of each system row. The label is `part.name` (e.g., `"S"`, `"A"`, `"T"`, `"B"`, `"Dsc."`). Labels longer than 4 characters are truncated with an ellipsis in the display only (the full name is preserved in data).

Label style: font size `fontSize × 0.8`, fill `#1a1a1a`, vertically centered within the part row. A colored left border (2px, `part.color`) is drawn alongside each part row to identify it visually.

Parts with `visible: false` SHALL be omitted from rendering entirely (no row, no label, no barlines for that part).

A part that is visible but not in a given row's part set SHALL be omitted from that row only: no band, no label and no colored border in that row.

#### Scenario: Hidden part has no row in the canvas
- **WHEN** a part has `visible: false`
- **THEN** no SVG elements for that part appear in the output

#### Scenario: Part hidden in one row has no label there
- **WHEN** Alto is hidden in row 3 only
- **THEN** row 3 shows no "A" label and no Alto border, while every other row shows both

#### Scenario: Long part name is truncated in label
- **WHEN** a part has `name: "Descant"`
- **THEN** the label displays `"Desc…"` (max 4 chars + ellipsis) in the SVG text element

#### Scenario: Part color shown as left border
- **WHEN** a part has `color: "#4A90D9"`
- **THEN** a 2px vertical line or rect with fill/stroke `#4A90D9` appears at the left edge of that part's rows
