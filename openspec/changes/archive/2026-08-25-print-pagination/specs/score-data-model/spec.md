# score-data-model — Delta Spec

## ADDED Requirements

### Requirement: Page breaks stored as array on Score

Forced page breaks SHALL be stored in `Score.pageBreaks: number[]` — a sorted array of measure indices (0-based) where a page break is forced **before** that measure. This mirrors the existing `Score.lineBreaks` convention. The `Measure` interface SHALL NOT gain a page-break field.

A forced page break implies a row boundary: the measure it precedes SHALL begin a new system row as well as a new page.

#### Scenario: Forced page break before measure 17
- **WHEN** the user forces a page break before measure 17
- **THEN** `Score.pageBreaks` contains `17`

#### Scenario: No forced page breaks
- **WHEN** no forced page breaks have been set
- **THEN** `Score.pageBreaks` is an empty array `[]`

#### Scenario: A page break also breaks the row
- **WHEN** `Score.pageBreaks` contains `17` and measure 17 would otherwise sit mid-row
- **THEN** measure 17 starts a new row, and that row starts a new page

#### Scenario: Page breaks are independent of line breaks
- **WHEN** a measure index appears in `Score.lineBreaks` but not `Score.pageBreaks`
- **THEN** it starts a new row without starting a new page

---

### Requirement: Margins are stored in millimetres

`Score.displaySettings.margins` SHALL hold millimetre values. Consumers SHALL convert to rendering units at the point of use rather than treating the stored numbers as pixels.

The stored values and their defaults are unchanged by this requirement — only their interpretation is now enforced, matching what the field has always been documented to mean.

#### Scenario: Stored value is a millimetre measurement
- **WHEN** `margins.top` is 15
- **THEN** it denotes 15 millimetres, and rendering insets the content by that physical measurement

#### Scenario: Older scores are not rewritten
- **WHEN** a score saved before this change is loaded
- **THEN** its margin numbers are unchanged in the file and are interpreted as millimetres

---

### Requirement: Adding page breaks is an additive format change

Introducing `Score.pageBreaks` SHALL be an additive change under the `.notangka` versioning convention: the format's MINOR version increments, and a score saved at any earlier MINOR revision of the same MAJOR version SHALL load without a migration step, taking an empty array as its default.

#### Scenario: Older score loads with an empty default
- **WHEN** a score saved before `Score.pageBreaks` existed is loaded
- **THEN** it loads successfully and `Score.pageBreaks` is `[]`

#### Scenario: Version increments without a migration step
- **WHEN** this change ships
- **THEN** the format's MINOR version increases and no migration function is registered for it

#### Scenario: Newly saved scores carry the new version
- **WHEN** a score is saved after this change
- **THEN** its version field is the new current format version
