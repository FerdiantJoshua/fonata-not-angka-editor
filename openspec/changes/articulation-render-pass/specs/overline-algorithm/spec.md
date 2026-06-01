## MODIFIED Requirements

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
