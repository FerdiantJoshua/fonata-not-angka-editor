# overline-algorithm Specification

## Purpose
TBD - created by archiving change m1-data-model-renderer. Update Purpose after archive.

## Requirements

### Requirement: Overline level definition

Each note duration SHALL have an **overline count** — the number of overlines drawn above the numeral:

| Duration | Overline count |
|---|---|
| whole | 0 |
| half | 0 |
| quarter | 0 |
| eighth | 1 |
| sixteenth | 2 |
| thirtysecond | 3 |

The `Duration` type contains all six values, but with a tuplet-only carve-out for `whole` and `half`: the data model invariant requires `Note.duration ∈ { whole, half }` only when `Note.tuplet !== null`. See the score-data-model spec. From the renderer's perspective, `whole` and `half` are visually indistinguishable from `quarter` — they render as a numeral with no overline. The tuplet bracket above the group conveys the duration relationship.

Outside tuplets, musical half/whole durations are stored as `[note quarter, dot quarter, ...]` runs, and each element of the run uses one of the four sub-tuplet-allowed durations (quarter or shorter).

A dot note (`type: "dot"`) follows the same duration-to-overline-count mapping as all other notes. Its `duration` field determines its overline count.

Notes with overline count 0 are never part of a beam group. Rests with overline count > 0 ARE included in beam groups. Dot notes with overline count > 0 ARE included in beam groups.

#### Scenario: Duration to overline count mapping
- **WHEN** a note has duration `"sixteenth"`
- **THEN** its overline count is 2

#### Scenario: Dot note overline count follows its duration
- **WHEN** a note has `type: "dot"` and `duration: "eighth"`
- **THEN** its overline count is 1 (the same as any other note with `duration: "eighth"`)

#### Scenario: Dot note with duration "sixteenth" has overline count 2
- **WHEN** a note has `type: "dot"` and `duration: "sixteenth"`
- **THEN** its overline count is 2

---

### Requirement: Beat-group formation

Notes in a measure SHALL be partitioned into **beam groups** based on two rules. `tickOffset` and `division` values arrive pre-computed from the layout pass (Pass 1) via `NoteLayout`. The overline renderer does NOT compute tick offsets itself.

**Rule 1 — Normal notes (tuplet === null):** Group by beat boundary. Beat boundaries are at `k × beat_ticks` for k=0,1,2,... where:
- Simple meters (2/4, 3/4, 4/4): `beat_ticks = division`
- Compound meters (6/8, 9/8): `beat_ticks = 3 × division / 2`

Notes with `tickOffset` in `[k × beat_ticks, (k+1) × beat_ticks)` belong to the same group.

A pickup is the *end* of a bar, so in bar 0 when it has a non-null `partialLength`, beat boundaries SHALL be counted from the bar's end: each note's `tickOffset` is shifted by `fullBarTicks − partialTicks` before bucketing. Every other bar, including a closing partial bar (which is the *start* of a bar), counts from its start as before.

**Rule 2 — Tuplet notes (tuplet !== null):** All notes whose tuplet sequence (start→middle→end) spans the same contiguous range form one beam group, regardless of beat boundaries. A septuplet spanning 3 beats has one group.

**Priority:** Rule 2 takes precedence over Rule 1. Notes with `tuplet !== null` always use Rule 2.

Only notes with `overlineCount > 0` are included in any group. Notes without overlines are excluded.

**Algorithm complexity:**
- **Time:** O(N) per (partId, measureIndex), where N = notes in the group.
- **Fast when:** Always fast — a single linear pass.
- **Slow when:** Not applicable. Even at N=64 notes/measure: negligible.
- **Bottleneck:** None.
- **Improvement (future):** Memoize beat boundary positions per (division, timeSignature) pair across measures — trivial cache.

#### Scenario: Eighth-note pickup in 6/8 groups with the bar end
- **WHEN** a 6/8 score has bar 0 with `partialLength: {1,8}` holding one eighth note
- **THEN** that eighth is its own beam group, aligned as the last eighth of a compound beat

#### Scenario: Whole-beat pickup groups unchanged
- **WHEN** a 4/4 score has bar 0 with `partialLength: {2,4}` holding four eighth notes
- **THEN** they form two beam groups of two, the same as in beats 3 and 4 of a full bar

#### Scenario: Tuplet overline ignores beat boundary
- **WHEN** a triplet spans across a beat boundary
- **THEN** all three triplet notes are in one beam group

#### Scenario: Non-tuplet notes group by beat
- **WHEN** a 4/4 measure has four eighth notes (no tuplet) with division=120
- **THEN** notes at tickOffsets 0 and 60 are in group 1; notes at 120 and 180 are in group 2

#### Scenario: Dot note participates in beam group when its overline count is > 0
- **WHEN** a measure contains [eighth, dot(duration=sixteenth), sixteenth] in the same beat
- **THEN** all three notes are in the same beam group
- **THEN** the eighth has overlineCount=1, the dot has overlineCount=2, the sixteenth has overlineCount=2

#### Scenario: Rest within a group is included
- **WHEN** a beat group contains: eighth note, eighth rest, eighth note
- **THEN** all three are in the same group and receive the primary overline

### Requirement: Overlines stack top-down (level 1 = topmost)

**Stacking direction SHALL be top-down.** Level 1 (primary) is the TOPMOST overline. Higher levels are progressively closer to the numeral.

For a group with `maxLevel` levels:
```
level_k_y = note_top_y − bottom_gap − (maxLevel − k) × (strokeWidth + interGap)
```
- `bottom_gap` = 3px (gap between numeral top and the bottom-most overline center)
- `strokeWidth` = 1.5px
- `interGap` = 2px (gap between adjacent overlines)

**Derived positions (maxLevel=3):**
- Level 3 y-center: `note_top_y − 3` (closest to numeral)
- Level 2 y-center: `note_top_y − 6.5`
- Level 1 y-center: `note_top_y − 10` (topmost)

#### Scenario: Primary overline is topmost
- **WHEN** a beat group contains eighth and sixteenth notes (maxLevel=2)
- **THEN** level-1 line has a smaller y value (higher on screen) than level-2

#### Scenario: 32nd note produces three overlines top-down
- **WHEN** a note with overlineCount=3 is rendered alone
- **THEN** three lines: level 1 at `note_top_y − 10`, level 2 at `note_top_y − 6.5`, level 3 at `note_top_y − 3`

---

### Requirement: Primary overline per beam group

For each beam group, the renderer SHALL draw one primary overline (level 1) spanning from the center x of the first note (`group[0].x`) to the center x of the last note (`group[last].x`), at the level-1 y position.

#### Scenario: Primary spans the whole group
- **WHEN** a beat group has three eighth notes
- **THEN** one line spans all three at level-1 y

#### Scenario: Single note gets its own overline
- **WHEN** a single eighth note occupies a beat alone
- **THEN** a primary overline is drawn above it at level-1 y, with both endpoints at the note's center x

---

### Requirement: Secondary overlines for mixed-level groups

For overline level L ≥ 2, the renderer SHALL find contiguous sub-spans where every note has `overlineCount ≥ L`, then draw one line per sub-span at level-L y.

**Algorithm complexity:**
- **Time:** O(N × L_max) per group, where L_max ≤ 3. Effectively O(N).
- **Fast when:** Always fast.
- **Bottleneck:** None.
- **Improvement:** None needed. L_max is hardcoded to 3.

#### Scenario: Dotted eighth + sixteenth — partial secondary
- **WHEN** a group has [eighth (overlineCount=1), dot(duration=sixteenth, overlineCount=2), sixteenth (overlineCount=2)]
- **THEN** level 1 spans all three notes (from the eighth's center x to the sixteenth's center x)
- **THEN** level 2 spans only the dot and the sixteenth (the contiguous sub-span where overlineCount ≥ 2)

#### Scenario: Eighth + two sixteenths on one beat
- **WHEN** a beat group contains [eighth (1), sixteenth (2), sixteenth (2)]
- **THEN** level 1 spans all three; level 2 spans only the two sixteenths

#### Scenario: Four sixteenth notes on one beat (homogeneous group)
- **WHEN** a beat group contains four sixteenth notes
- **THEN** level 1 spans all four; level 2 also spans all four (same extent)

#### Scenario: 32nd note in a mixed group
- **WHEN** a beat group contains [sixteenth (2), thirtysecond (3)]
- **THEN** level 1 spans both notes
- **THEN** level 2 spans both notes (both have overlineCount ≥ 2)
- **THEN** level 3 spans only the thirtysecond (only it has overlineCount ≥ 3)

#### Scenario: Non-contiguous sixteenths — two separate secondary overlines
- **WHEN** a beam group contains [sixteenth, eighth, sixteenth]
- **THEN** level 2 produces two separate short lines: one for each sixteenth (the eighth in the middle has overlineCount=1, breaking the contiguous sub-span)

#### Scenario: Four sixteenth notes (homogeneous group)
- **WHEN** a group contains four sixteenths
- **THEN** level 1 spans all four; level 2 also spans all four

#### Scenario: Single-note secondary overline has non-zero width
- **WHEN** a secondary overline sub-span contains exactly one note (e.g., a lone sixteenth in a dotted-eighth + sixteenth pattern)
- **THEN** the secondary overline SHALL extend `slotWidth / 2` to the left and right of the note center
- **THEN** the rendered `<line>` SHALL have `x1 < x2`

#### Scenario: Adjacent beat groups have a visible horizontal gap
- **WHEN** a 4/4 measure contains eight consecutive eighth notes
- **THEN** the primary overlines SHALL form four separate segments
- **THEN** each segment SHALL have a visible gap to its neighbor (gap ≈ `slotWidth / 2` on each side)
- **THEN** no two adjacent segments SHALL share an x-endpoint (i.e., right end of group N < left end of group N+1)

---

### Requirement: Overline stroke properties

All overlines SHALL use SVG `<line>` with `stroke: #1a1a1a`, `stroke-width: 1.5`, `stroke-linecap: "butt"`, `fill: "none"`.

#### Scenario: Overline stroke is hardcoded black
- **WHEN** the score renders an eighth note
- **THEN** the overline SVG element has `stroke="#1a1a1a"`, not a CSS variable or `currentColor`

---

### Requirement: Tuplet bracket sits above level-1 overline

The tuplet bracket SHALL be positioned at `level1_y − 4` (4px above the primary overline). Bracket shape: horizontal line from first note center to last note center with short vertical descenders (⌐ ¬). Numeral (`2` through `7`) centered above the bracket. Stroke: `#1a1a1a`, stroke-width: 1.

The tuplet bracket is drawn AFTER all overline levels to guarantee it clears them.

#### Scenario: Triplet bracket above primary overline
- **WHEN** three triplet eighth notes are rendered
- **THEN** the bracket appears above the primary (level-1) overline, not between it and the numeral

#### Scenario: Triplet of quarter notes — bracket with no overlines
- **WHEN** three quarter notes form a triplet group (overline count 0 — no overlines drawn)
- **THEN** a bracket with numeral `3` is drawn above the notes at `note_top_y − 3 − 4`

---

### Requirement: OverlineRenderer input — measure-first grouping

The OverlineRenderer SHALL receive `MeasureOverlineData[]` — produced by the note draw pass (Pass 2). All `tickOffset`, `x`, `y`, `width`, and `overlineCount` values are pre-computed by earlier passes and arrive ready to use.

```typescript
interface MeasureOverlineData {
  measureIndex: number
  division: number               // ticks-per-quarter for this measure (from LayoutPlan, dynamic)
  parts: Record<string, NoteLayout[]>  // partId → notes in this measure ordered by tickOffset
}

interface NoteLayout {
  noteId: string
  partId: string
  measureIndex: number
  tickOffset: number             // ticks from measure start (replaces beatSlot, pre-computed by layout pass)
  x: number                     // center x of the note numeral (absolute SVG x)
  width: number                 // width of the TickSlot
  y: number                     // top y of all visual elements above the note baseline,
                                 // including octave dots (see score-renderer spec — note draw pass topY formula)
  overlineCount: number          // 0 for whole/half/quarter/rest; for dot notes, follows the duration field (same mapping)
                                 // 1 for eighth, 2 for sixteenth, 3 for 32nd
  voice: number
  tuplet: Note["tuplet"]
}
```

The overline renderer iterates `data.parts` for each measure, forms beam groups, draws overlines, and produces `articulationAnchors`.

**`articulationAnchors` output (produced by `renderOverlines`):**

`renderOverlines` SHALL return `{ elements: React.ReactElement[], articulationAnchors: Map<string, number> }`.

For each note processed:
- If the note belongs to a beam group: `articulationAnchors.set(note.noteId, groupTopAnchor)` where `groupTopAnchor` is:
  - Tuplet group: `bracketY` (the tuplet bracket horizontal bar y)
  - Non-tuplet group: `level1Y` (the primary overline y)
- If the note does NOT belong to any beam group (filtered out as singleton non-tuplet, or overlineCount=0): `articulationAnchors.set(note.noteId, note.y)` (the pre-corrected topY from Pass 2)

All notes in `MeasureOverlineData` SHALL have an entry in `articulationAnchors`, regardless of whether they have overlines.

**Algorithm complexity:**
- **Time:** O(M × P × N) for the full pass, where M = measures, P = parts, N = avg notes/measure.
- **Fast when:** Always fast — pure computation, no DOM access.
- **Bottleneck:** None.

#### Scenario: NoteLayout has tickOffset, not beatSlot, and pre-computed
- **WHEN** the overline renderer processes a NoteLayout
- **THEN** it reads `noteLayout.tickOffset` directly — it does NOT compute tick offsets itself

#### Scenario: Division is per measure in input
- **WHEN** the OverlineRenderer receives MeasureOverlineData for measure 3
- **THEN** `data.division` gives the LCM-computed division for that measure

#### Scenario: Overline renderer receives post-layout positions
- **WHEN** the layout engine places note 1 at x=120 and note 2 at x=148
- **THEN** the overline for the group spans from note1.x=120 to note2.x=148 (note centers)

#### Scenario: Overline renderer uses only NoteLayout data
- **WHEN** the overline renderer processes a beam group
- **THEN** it uses only `NoteLayout` fields — it does not re-read `Score` or `Note` objects

#### Scenario: articulationAnchors covers every note
- **WHEN** `renderOverlines` finishes processing a measure
- **THEN** every `noteId` that appeared in `MeasureOverlineData.parts` for that measure has an entry in `articulationAnchors`

#### Scenario: Beam-group note anchor is the group's topmost element y
- **WHEN** a note belongs to a non-tuplet beam group with maxLevel=2
- **THEN** its `articulationAnchors` entry equals the level-1 (primary) overline y for that group

#### Scenario: Tuplet note anchor is the bracket y
- **WHEN** a note belongs to a tuplet beam group
- **THEN** its `articulationAnchors` entry equals the tuplet bracket horizontal bar y

#### Scenario: Unbeamed note anchor is its topY
- **WHEN** a quarter note (overlineCount=0, no tuplet) is processed
- **THEN** its `articulationAnchors` entry equals `note.y` (the topY value from Pass 2, including octave-dot correction)
