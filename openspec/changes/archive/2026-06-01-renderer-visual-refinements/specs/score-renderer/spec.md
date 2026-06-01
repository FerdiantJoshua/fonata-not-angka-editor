## MODIFIED Requirements

### Requirement: Slot minimum width formula
The layout engine SHALL compute slot minimum width as follows:
- `type: "dot"` notes: `BASE_NOTE_WIDTH` (same as note/rest without accidental)
- `type: "note" | "rest"` with `accidental: "natural"`: `BASE_NOTE_WIDTH + fontSize × 0.5`
- `type: "note" | "rest"` with `accidental: "sharp" | "flat"` or no accidental: `BASE_NOTE_WIDTH`

The previous rule (`fontSize × 0.35` for dot notes; `fontSize × 0.4` extra for natural) is replaced by the above.

#### Scenario: Dot note slot equals note slot width
- **WHEN** a `type: "dot"` note is laid out
- **THEN** its TickSlot width SHALL be at least `BASE_NOTE_WIDTH` pixels

#### Scenario: Natural accidental slot is wider than plain note
- **WHEN** a note with `accidental: "natural"` is laid out
- **THEN** its TickSlot width SHALL be at least `BASE_NOTE_WIDTH + fontSize × 0.5` pixels

#### Scenario: Sharp and flat accidentals do not widen slots
- **WHEN** a note with `accidental: "sharp"` or `accidental: "flat"` is laid out
- **THEN** its TickSlot width SHALL be `BASE_NOTE_WIDTH` (no extra width)

---

### Requirement: Measure content padding
The layout engine SHALL apply the following padding to each measure:
- A `MEASURE_LEFT_PAD` gap from the left barline to the first note slot's left edge.
- A `MEASURE_RIGHT_PAD` gap from the last note slot's right edge to the right barline.
- When a measure's closing barline is `repeatClose`, an additional `REPEAT_EXTRA_PAD` is added to `MEASURE_RIGHT_PAD` for that measure.

#### Scenario: Left padding creates breathing room from left barline
- **WHEN** any measure is rendered
- **THEN** the first note slot's left edge SHALL start at least `MEASURE_LEFT_PAD` pixels to the right of the measure's left barline x

#### Scenario: Right padding creates breathing room from right barline
- **WHEN** any measure is rendered
- **THEN** the last note slot's right edge SHALL end at least `MEASURE_RIGHT_PAD` pixels to the left of the measure's right barline x

#### Scenario: Repeat close barline dots do not overlap note content
- **WHEN** a measure ends with a `repeatClose` barline
- **THEN** the repeat-barline dot cluster SHALL NOT overlap the last note slot

---

### Requirement: Natural accidental glyph position
The note renderer SHALL render the `♮` natural glyph to the **right** of the numeral, baseline-aligned with the numeral.

- x position: `nl.x + numeralHalfWidth + 2` (right edge of numeral + 2px gap)
- y position: `nl.y` (same baseline as the numeral)
- text-anchor: `"start"`
- font size: `fontSize × 0.65`

The glyph SHALL NOT be placed above the numeral or above the octave-dot zone.

#### Scenario: Natural glyph is to the right of the numeral
- **WHEN** a note with `accidental: "natural"` is rendered
- **THEN** the `♮` text element SHALL have x ≥ `nl.x` (i.e. right-of-center)
- **THEN** the `♮` text element SHALL have y equal to the numeral's y (same baseline)

#### Scenario: Natural glyph does not overlap overlines
- **WHEN** a note with `accidental: "natural"` also has `overlineCount ≥ 1`
- **THEN** the `♮` glyph SHALL NOT intersect any overline `<line>` element

#### Scenario: Natural glyph fits within the slot
- **WHEN** a note with `accidental: "natural"` is rendered at `fontSize = 16`
- **THEN** the `♮` glyph right edge SHALL be at or before the slot's right edge (`slotX + slotWidth`)

---

### Requirement: Tuplet bracket endpoints match overline span
The overline renderer SHALL use slot boundaries — not note center x — for the horizontal extent of tuplet bracket lines.

- Left bracket endpoint x: `group[0].slotX`
- Right bracket endpoint x: `group[last].slotX + group[last].slotWidth`
- Descenders hang from those endpoints
- Numeral centered between those two x values

#### Scenario: Bracket left endpoint aligns with overline left endpoint
- **WHEN** a tuplet group is rendered
- **THEN** the bracket's left x SHALL equal the primary overline's `x1`

#### Scenario: Bracket right endpoint aligns with overline right endpoint
- **WHEN** a tuplet group is rendered
- **THEN** the bracket's right x SHALL equal the primary overline's `x2`
