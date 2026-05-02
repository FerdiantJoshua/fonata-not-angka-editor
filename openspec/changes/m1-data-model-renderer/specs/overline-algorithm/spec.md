## ADDED Requirements

### Requirement: Overline level definition

Each note duration has an **overline count** — the number of overlines drawn above the numeral:

| Duration | Overline count |
|---|---|
| whole | 0 |
| half | 0 |
| quarter | 0 |
| eighth | 1 |
| sixteenth | 2 |
| thirtysecond | 3 |

A dotted note retains the overline count of its base duration (a dotted eighth still has 1 overline).

Notes with overline count 0 (whole, half, quarter) SHALL NOT be part of any beam group and SHALL receive no overline.

#### Scenario: Duration to overline count mapping
- **WHEN** a note has duration `"eighth"`
- **THEN** its overline count is 1

#### Scenario: Dotted note retains base overline count
- **WHEN** a note has duration `"eighth"` and `dotted: true`
- **THEN** its overline count is 1 (same as a plain eighth)

#### Scenario: Quarter note is excluded from beam groups
- **WHEN** a measure contains only quarter notes
- **THEN** the overline renderer draws no overline segments

---

### Requirement: Beat-group formation

Notes in a measure are partitioned into **beat groups** according to the active time signature. A beat group contains all consecutive notes (with overline count > 0) that start on the same beat.

**Beat size** is derived from the time signature:
- Simple meters (2/4, 3/4, 4/4, 2/2): beat = denominator unit. In 4/4, beat = quarter note = 4 × (1/16).
- Compound meters (6/8, 9/8, 12/8): beat = dotted quarter = 3 eighth notes = 6 × (1/16).
- Odd meters (5/4, 7/8): beat = as defined; in 5/4 default grouping is 2+3 or 3+2 quarter beats unless a user override exists. Use 2+3 as default for 5/4.

**Beat boundary** positions are computed in 32nd-note units (the smallest duration in the system). A 4/4 measure has 32 32nd-note slots; beats fall at slots 0, 8, 16, 24.

**Group membership rule:**
- A note starts a new group if its start slot falls on a beat boundary.
- A note joins the current group if its start slot is within the current beat span.
- A note with overline count 0 is never grouped; it acts as a group separator.
- A rest (`type: "rest"`) with overline count > 0 IS included in groups — rests receive overlines in not angka notation.

#### Scenario: Four eighth notes in 4/4 form two groups
- **WHEN** a 4/4 measure contains four consecutive eighth notes
- **THEN** the algorithm produces two groups: [note1, note2] and [note3, note4] (beats 1+2 and beats 3+4 respectively)

#### Scenario: Six eighth notes in 6/8 form two groups
- **WHEN** a 6/8 measure contains six consecutive eighth notes
- **THEN** the algorithm produces two groups of three: [n1, n2, n3] and [n4, n5, n6]

#### Scenario: Quarter note in the middle breaks grouping
- **WHEN** a 4/4 measure contains: eighth, eighth, quarter, eighth, eighth
- **THEN** the algorithm produces two groups: [e1, e2] (beat 1) and [e3, e4] (beats 3+4), with the quarter note not in any group

#### Scenario: Rest within a group is included
- **WHEN** a beat group contains: eighth note, eighth rest, eighth note
- **THEN** all three are in the same group and all three receive the primary overline

---

### Requirement: Primary overline per beam group

For each beam group, the algorithm SHALL draw a **primary overline** (overline level 1) spanning from the left edge of the first note in the group to the right edge of the last note in the group. The primary overline is a single horizontal `<line>` element in SVG.

The y-position of the primary overline is: `note_top_y - overline_gap - 0` where `overline_gap` is a configurable constant (default 3px) above the top of the numeral area.

#### Scenario: Two eighth notes produce one spanning overline
- **WHEN** a beat group contains two eighth notes
- **THEN** one `<line>` is drawn from the left edge of note 1 to the right edge of note 2, at level 1

#### Scenario: Three eighth notes in 6/8 produce one spanning overline
- **WHEN** a beat group in 6/8 contains three eighth notes
- **THEN** one `<line>` spans all three notes

#### Scenario: Beat group of one note gets its own overline
- **WHEN** a single eighth note occupies an entire beat (e.g., beat 3 in 4/4 where beats 1-2 were a half note)
- **THEN** the single eighth note receives a primary overline from its left to its right edge

---

### Requirement: Secondary overlines for mixed-level groups

When a beat group contains notes of different overline counts, the algorithm SHALL draw additional overline levels for the higher-count notes only.

**For overline level L (from 2 to max_overline_count_in_group):**

1. Find all notes in the group with `overline_count >= L`.
2. Partition them into **contiguous sub-spans** — consecutive notes (by position) with no gap between them that all satisfy `overline_count >= L`. A note with `overline_count < L` between two qualifying notes breaks the span.
3. For each sub-span, draw an overline at level L spanning from the left edge of the first note in the sub-span to the right edge of the last note.

The y-position of level L is: `primary_y - (L - 1) × (overline_thickness + overline_gap_between_levels)`.

#### Scenario: Dotted eighth + sixteenth on one beat
- **WHEN** a beat group contains [dotted_eighth (overline 1), sixteenth (overline 2)]
- **THEN** the algorithm draws:
  - Level 1: one overline spanning both notes
  - Level 2: one overline spanning only the sixteenth (short, on the right)

#### Scenario: Eighth + two sixteenths on one beat
- **WHEN** a beat group contains [eighth (1), sixteenth (2), sixteenth (2)]
- **THEN** the algorithm draws:
  - Level 1: one overline spanning all three notes
  - Level 2: one overline spanning the two sixteenths

#### Scenario: Four sixteenth notes on one beat (homogeneous group)
- **WHEN** a beat group contains four sixteenth notes
- **THEN** the algorithm draws:
  - Level 1: one overline spanning all four
  - Level 2: one overline spanning all four (same span as level 1)

#### Scenario: 32nd note in a mixed group
- **WHEN** a beat group contains [sixteenth (2), thirtysecond (3)]
- **THEN** the algorithm draws:
  - Level 1: spanning both
  - Level 2: spanning both
  - Level 3: spanning only the thirtysecond

#### Scenario: Non-contiguous sixteenths within a group
- **WHEN** a beat group contains [sixteenth, eighth, sixteenth] (the eighth breaks contiguity for level 2)
- **THEN** level 2 produces TWO separate short overlines — one for the first sixteenth and one for the last sixteenth, since the eighth in the middle has overline count 1 which is < 2

---

### Requirement: Overline stroke properties

All overlines SHALL be rendered as SVG `<line>` elements with these properties:
- `stroke`: `#1a1a1a` (near-black — must be visually distinct from any background)
- `stroke-width`: `1.5` (primary). Same width for all levels.
- `stroke-linecap`: `"butt"` (flat ends, not rounded)
- `fill`: `"none"`

Overline y-positions stack upward:
- Level 1: `note_top_y - 3`
- Level 2: `note_top_y - 3 - (1.5 + 2)` = `note_top_y - 8.5`
- Level 3: `note_top_y - 3 - 2 × (1.5 + 2)` = `note_top_y - 14`

Where `note_top_y` is the y-coordinate of the top of the numeral text bounding box.

#### Scenario: Overline is visually black
- **WHEN** the score canvas renders an eighth note
- **THEN** the overline SVG element has `stroke="#1a1a1a"`, not a CSS variable or `currentColor`

#### Scenario: Overlines stack upward with consistent spacing
- **WHEN** a sixteenth note is rendered
- **THEN** level 2 overline is exactly `(stroke-width + gap)` above level 1 overline

---

### Requirement: Tuplet bracket placement above overlines

When a group of notes has a `tuplet` field set, the renderer SHALL draw a bracket above all overlines of the group.

- Bracket shape: a horizontal line from the first note's center to the last note's center, with short vertical descenders at each end (like: `⌐ ¬`).
- The tuplet numeral (e.g., `3` for triplet, `5` for quintuplet) sits centered above the bracket.
- Bracket y-position: `highest_overline_y - 4` (4px above the highest overline in the group).
- Bracket `stroke`: `#1a1a1a`, `stroke-width: 1`.

The tuplet bracket SHALL be drawn in a dedicated pass **after** all overline levels are drawn, so it always clears them.

#### Scenario: Triplet bracket appears above group overlines
- **WHEN** three quarter notes form a triplet group (overline count 0 — no overlines drawn)
- **THEN** a bracket with numeral `3` is drawn above the notes at `note_top_y - 4`

#### Scenario: Triplet of eighths — bracket above overlines
- **WHEN** three eighth notes form a triplet group (each has 1 overline)
- **THEN** the bracket is drawn above the level-1 overline, not below it

---

### Requirement: Overline renderer is a separate pass

The overline renderer SHALL execute **after** the note renderer has determined the final x-position and width of every note. It reads note bounding boxes from the layout plan, not from note objects directly.

Input to the overline renderer:
```typescript
interface NoteLayout {
  noteId: string
  x: number          // left edge of the note cell
  width: number      // width of the note cell
  y: number          // top edge of the numeral text
  overlineCount: number
  beatSlot: number   // 0-based 32nd-note slot within the measure
  voiceId: string
  measureIndex: number
  tuplet: Note["tuplet"]
}
```

The overline renderer groups `NoteLayout` objects by `(voiceId, measureIndex)` → beat group, then draws overlines.

#### Scenario: Overline renderer receives post-layout positions
- **WHEN** the layout engine places note 1 at x=120 and note 2 at x=148
- **THEN** the overline for the group spans from x=120 to x=148 + note2.width

#### Scenario: Overline renderer is independent of note type
- **WHEN** the overline renderer processes a beat group
- **THEN** it uses only `NoteLayout` data — it does not re-read the `Note` object for degree or accidentals
