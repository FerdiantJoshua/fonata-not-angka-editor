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

A dotted note retains the overline count of its base duration. Notes with overline count 0 are never part of a beam group. Rests with overline count > 0 ARE included in beam groups.

#### Scenario: Duration to overline count mapping
- **WHEN** a note has duration `"sixteenth"`
- **THEN** its overline count is 2

#### Scenario: Dotted eighth retains overline count 1
- **WHEN** a note has duration `"eighth"` and `dotted: true`
- **THEN** its overline count is 1

---

### Requirement: Dynamic measure division and tickOffset

Each note in a measure is assigned a `tickOffset: number` — its position in ticks from the start of the measure. The `division` (ticks per quarter note) is computed per measure as `lcm(60, all_tuplet_denominators_in_measure)`.

**Tick offset formula for a note at position `p` (sum of all preceding note durations in ticks):**
- Non-tuplet note, duration `d`: base ticks = `4 × division / denominator(d)` where whole=1/1, half=1/2, quarter=1/4, eighth=1/8, sixteenth=1/16, thirtysecond=1/32.
- Tuplet note with ratio `{actual, normal}`: ticks = `base_ticks × normal / actual`.
- Dotted note: total duration = `base_ticks × 1.5`. BUT the dot occupies a separate tick slot — the note's `tickOffset` is the note's start; the dot slot offset = `tickOffset + base_ticks`.

`NoteLayout.tickOffset` replaces the former `beatSlot` field. The unit changes from "32nd-note index" to "division ticks from measure start".

#### Scenario: Quarter note tickOffset in 4/4
- **WHEN** a 4/4 measure has division=60 and the first note is a quarter note starting at the beginning
- **THEN** the first note has `tickOffset = 0`, the second quarter note has `tickOffset = 60`

#### Scenario: Triplet note tickOffset
- **WHEN** three triplet quarter notes start at the beginning of a measure (division adjusted to lcm(60,3)=60)
- **THEN** their tickOffsets are 0, 40, 80 (each = `60 × 2/3`)

#### Scenario: Septuplet triggers higher division
- **WHEN** a measure contains septuplet notes
- **THEN** `division = lcm(60, 7) = 420`

---

### Requirement: Beat-group formation

Notes in a measure are partitioned into **beam groups** based on two rules:

**Rule 1 — Normal notes (no tuplet):** Group by beat boundary. Beat boundaries are at `k × beat_ticks` for k=0,1,2,... where `beat_ticks` = `division` (for simple meters with quarter beat) or `3 × division / 2` (for compound meters with dotted-quarter beat). Notes with `tickOffset` in `[k × beat_ticks, (k+1) × beat_ticks)` belong to the same group.

**Rule 2 — Tuplet notes:** Notes with `tuplet !== null` whose tuplet group (all notes with matching position sequence: start→middle→end) ALWAYS form a single beam group regardless of beat boundaries. A septuplet spanning 3 beats has one group.

**Priority:** If a note has `tuplet !== null`, Rule 2 applies. Rule 1 only applies to notes with `tuplet === null`.

Only notes with `overlineCount > 0` are included in any group.

#### Scenario: Tuplet overline ignores beat boundary
- **WHEN** a triplet spans across a beat boundary (e.g. two eighth triplets finish before the beat, one after)
- **THEN** all three triplet notes are in one beam group, producing a single connected primary overline

#### Scenario: Non-tuplet notes still group by beat
- **WHEN** a 4/4 measure has four eighth notes (no tuplet) with division=60
- **THEN** notes at tickOffsets 0 and 30 are in group 1; notes at 60 and 90 are in group 2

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

### Requirement: Overlines stack top-down (level 1 = topmost)

**Stacking direction is top-down.** Level 1 (primary, shared by all notes in the group) is the TOPMOST overline — furthest from the numeral. Higher level numbers are positioned progressively closer to the numeral (larger y values in SVG coordinates = visually lower = closer to the note).

For a group with `maxLevel` levels:
- Level k y-center = `note_top_y − bottom_gap − (maxLevel − k) × (strokeWidth + interGap)`

Where:
- `bottom_gap` = 3px (gap between numeral top and the bottom-most overline center)
- `strokeWidth` = 1.5px
- `interGap` = 2px (gap between adjacent overlines)

**Derived positions (maxLevel=3):**
- Level 3 y-center = `note_top_y − 3` (closest to numeral)
- Level 2 y-center = `note_top_y − 3 − 3.5` = `note_top_y − 6.5`
- Level 1 y-center = `note_top_y − 3 − 7` = `note_top_y − 10` (furthest from numeral, topmost)

**Visual result:** For a dotted-eighth + sixteenth beat group:
- Level 1 (primary) spans both notes at the top
- Level 2 (secondary, partial) spans only the sixteenth, below the primary = closer to the note

#### Scenario: Primary overline is topmost
- **WHEN** a beat group contains eighth and sixteenth notes (maxLevel=2)
- **THEN** the level-1 SVG line has smaller y value (higher on screen) than the level-2 SVG line

#### Scenario: Single-level group (all eighths)
- **WHEN** a beat group contains only eighth notes (maxLevel=1)
- **THEN** only one overline is drawn at `note_top_y − 3`

#### Scenario: 32nd note produces three overlines top-down
- **WHEN** a note with overlineCount=3 is rendered alone in its beat
- **THEN** three lines appear: level 1 at `note_top_y − 10`, level 2 at `note_top_y − 6.5`, level 3 at `note_top_y − 3`

---

### Requirement: Primary overline per beam group

For each beam group, the algorithm SHALL draw a **primary overline** (level 1) spanning from the left edge of the first note's tick slot to the right edge of the last note's tick slot. The y-position is determined by the top-down stacking formula above, using `maxLevel` of the group.

#### Scenario: Primary spans the whole group
- **WHEN** a beat group has three eighth notes
- **THEN** one line spans from left edge of note 1 to right edge of note 3 at level-1 y

#### Scenario: Single note gets its own overline
- **WHEN** a single eighth note occupies a beat alone
- **THEN** the primary overline spans from its left to its right edge

---

### Requirement: Secondary overlines for mixed-level groups

For overline level L ≥ 2, find contiguous sub-spans where every note has `overlineCount ≥ L`, then draw one line per sub-span at level-L y-position (closer to numeral than level L-1).

A "contiguous sub-span" = consecutive notes in the group (by tickOffset) all satisfying `overlineCount ≥ L`, with no notes with `overlineCount < L` between them.

#### Scenario: Dotted eighth + sixteenth — partial secondary at bottom
- **WHEN** a group has [dotted_eighth (count=1), sixteenth (count=2)]
- **THEN** level 1 spans both (topmost), level 2 spans only the sixteenth (below level 1, closer to numeral)

#### Scenario: Eighth + two sixteenths on one beat
- **WHEN** a beat group contains [eighth (1), sixteenth (2), sixteenth (2)]
- **THEN** level 1 spans all three; level 2 spans only the two sixteenths

#### Scenario: Four sixteenth notes on one beat (homogeneous group)
- **WHEN** a beat group contains four sixteenth notes
- **THEN** level 1 spans all four; level 2 also spans all four (same extent)

#### Scenario: 32nd note in a mixed group
- **WHEN** a beat group contains [sixteenth (2), thirtysecond (3)]
- **THEN** level 1 spans both; level 2 spans both; level 3 spans only the thirtysecond

#### Scenario: Non-contiguous sixteenths — two separate secondary overlines
- **WHEN** a group has [sixteenth, eighth, sixteenth] (the eighth breaks contiguity for level 2)
- **THEN** level 2 produces two separate short lines: one for the first sixteenth, one for the last

---

### Requirement: Overline stroke properties

All overlines SHALL be rendered as SVG `<line>` elements:
- `stroke`: `#1a1a1a`
- `stroke-width`: `1.5`
- `stroke-linecap`: `"butt"`
- `fill`: `"none"`

#### Scenario: Overline stroke is hardcoded black
- **WHEN** the score renders an eighth note
- **THEN** the overline SVG element has `stroke="#1a1a1a"`, not a CSS variable or `currentColor`

---

### Requirement: Tuplet bracket sits above level-1 overline

Tuplet bracket position: `level1_y − 4` (4px above the primary overline). Bracket shape: horizontal line from first note center to last note center with short vertical descenders (⌐ ¬). Numeral (`2` through `7`) centered above the bracket. Stroke: `#1a1a1a`, stroke-width: 1.

The tuplet bracket is drawn AFTER all overline levels to guarantee it clears them.

#### Scenario: Triplet bracket above primary overline
- **WHEN** three triplet eighth notes are rendered
- **THEN** the bracket appears above the primary (level-1) overline, not between it and the numeral

#### Scenario: Triplet of quarter notes — bracket with no overlines
- **WHEN** three quarter notes form a triplet group (overline count 0 — no overlines drawn)
- **THEN** a bracket with numeral `3` is drawn above the notes at `note_top_y − 3 − 4`

---

### Requirement: OverlineRenderer input — measure-first grouping

The OverlineRenderer SHALL receive a `MeasureOverlineData[]` — a flat array ordered by measureIndex, each element describing one measure:

```typescript
interface MeasureOverlineData {
  measureIndex: number
  division: number               // dynamic ticks-per-quarter for this measure
  parts: Record<string, NoteLayout[]>  // partId → notes in this measure (ordered by tickOffset)
}

interface NoteLayout {
  noteId: string
  partId: string
  measureIndex: number
  tickOffset: number             // ticks from measure start (replaces beatSlot)
  x: number                     // left edge of the note's tick slot (absolute SVG x)
  width: number                 // width of the tick slot
  y: number                     // top edge of the numeral bounding box
  overlineCount: number          // 0 for whole/half/quarter, 1 for eighth, 2 for sixteenth, 3 for 32nd
  voice: number                  // 1-based voice within part
  tuplet: Note["tuplet"]         // null or tuplet descriptor
}
```

**Why measure-first:** `division` is a per-measure property computed from all parts' notes together. Measure-first grouping avoids duplicating it per-part and aligns with the row-by-row rendering pipeline. The OverlineRenderer iterates `data.parts` for each measure to find beam groups per (partId, measureIndex).

#### Scenario: NoteLayout has tickOffset, not beatSlot
- **WHEN** the overline renderer processes a NoteLayout
- **THEN** it reads `noteLayout.tickOffset` and there is no `beatSlot` field

#### Scenario: Division is per measure in input
- **WHEN** the OverlineRenderer receives MeasureOverlineData for measure 3
- **THEN** `data.division` gives the LCM-computed division for that specific measure's notes

#### Scenario: Overline renderer receives post-layout positions
- **WHEN** the layout engine places note 1 at x=120 and note 2 at x=148
- **THEN** the overline for the group spans from x=120 to x=148 + note2.width

#### Scenario: Overline renderer is independent of note type
- **WHEN** the overline renderer processes a beam group
- **THEN** it uses only `NoteLayout` data — it does not re-read the `Note` object for degree or accidentals
