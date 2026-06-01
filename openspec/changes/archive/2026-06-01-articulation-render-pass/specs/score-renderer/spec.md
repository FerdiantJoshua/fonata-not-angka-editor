## MODIFIED Requirements

### Requirement: Rendering pipeline — five passes in order, with explicit data contracts

The renderer SHALL execute six passes in order. Each pass's input and output types are the contract between passes.

```
Score + canvasWidth
  │
  ▼ Pass 1: Layout
LayoutPlan
  │                     Score
  ▼ Pass 2: Note draw ◄──────
React.ReactElement[] (SVG)   +   MeasureOverlineData[]
                                  │
                                  ▼ Pass 3: Overline
                              React.ReactElement[] (SVG)  +  articulationAnchors: Map<string, number>
                                                                │            LayoutPlan + Score
                                                                ▼ Pass 3b: Articulation ◄──────────
                                                            React.ReactElement[] (SVG)

LayoutPlan + Score
  │
  ▼ Pass 4: Barline
React.ReactElement[] (SVG)

Score + LayoutPlan
  │
  ▼ Pass 5: Header
React.ReactElement[] (SVG)
```

**Pass-to-pass contracts:**

| Pass | Function signature | Output |
|---|---|---|
| 1 — Layout | `computeLayout(score, canvasWidth): LayoutPlan` | `LayoutPlan` |
| 2 — Note draw | `renderNotes(plan, score): { elements, measureData }` | `ReactElement[]` + `MeasureOverlineData[]` |
| 3 — Overline | `renderOverlines(data): { elements, articulationAnchors }` | `ReactElement[]` + `Map<string, number>` |
| 3b — Articulation | `renderArticulations(plan, score, articulationAnchors): ReactElement[]` | `ReactElement[]` |
| 4 — Barline | `renderBarlines(score, plan): ReactElement[]` | `ReactElement[]` |
| 5 — Header | `renderHeader(score, plan): ReactElement[]` | `ReactElement[]` |

**How Pass 2 uses LayoutPlan:**
For each note in `score.parts[p].measures[m].notes`:
1. Find the `RowLayout` whose `measures` array contains measure `m`.
2. Get `partTop = rowLayout.partTops[partId]` — the absolute SVG y of this part's note baseline row.
3. Find `slot = measureLayout.tickSlots.find(s => s.tickOffset === note.tickOffset)`.
4. Render the note centered at `(slot.x + slot.width / 2, partTop + noteBaselineOffset)`. Store this center x in `NoteLayout.x` for use by the overline pass.

**How Pass 3 uses LayoutPlan:**
Check the dedicated spec for the overline pass.

**How Pass 3b uses articulationAnchors:**
For each note with `articulations.length > 0`, look up `articulationAnchors.get(note.id)` to find the y ceiling above which articulations start. Place the first symbol at `anchor − 2` and stack upward.

**How Pass 4 uses LayoutPlan:**
For each measure boundary: barline x = `measureLayout.x + measureLayout.width`. Barline spans from `rowLayout.partTops[firstVisiblePartId]` to `rowLayout.partTops[lastVisiblePartId] + voiceRowHeight`.

#### Scenario: Overlines always appear above note numerals visually
- **WHEN** the SVG is rendered
- **THEN** the overline `<g>` element appears after the note `<g>` in the SVG DOM

#### Scenario: Articulations always appear above overlines visually
- **WHEN** the SVG is rendered
- **THEN** the articulation `<g>` element appears after the overline `<g>` in the SVG DOM

---

### Requirement: Note draw pass — numeral, octave dots, accidentals, articulations

For each note in each part (voice 1 only in M1), the note draw pass SHALL render based on `note.type`:

**`type: "note"`:**
1. **Numeral:** `<text>` with degree 1–7. Font: EB Garamond, `fontSize`. Fill: `#1a1a1a`.
2. **Octave dots:** `<circle>` r=1.5px above (octave>0) or below (octave<0). Two dots for ±2. First dot sits `6px + r` above the numeral top; additional dots stack upward with step=5px (`step = r×2 + 2`).
3. **Accidental:** Sharp = `/` line (bottom-left to top-right of numeral box); Flat = `\` line (top-left to bottom-right). Stroke `#1a1a1a`, stroke-width 1.5, linecap `"round"`. Natural = `<text>` `♮` to the right of the numeral, baseline-aligned; x = `noteLayout.x + numeralHalfWidth + 2`, y = `noteLayout.y`, text-anchor `"start"`, `fontSize × 0.65`.
4. **Tie arc:** If `tied: true`, cubic Bézier from right edge to next note's left edge, bulging downward. Stroke `#1a1a1a`, stroke-width 1.

Articulations are NOT rendered in this pass. They are rendered in Pass 3b (after overlines).

**`type: "rest"`:**
- Numeral `<text>` `"0"`. Same font and position as a note numeral.

**Visual identity of `whole`, `half`, and `quarter` durations:**

The renderer SHALL render `duration: "whole"`, `duration: "half"`, and `duration: "quarter"` identically — a numeral with no overline, no special glyph. The only context in which `whole` and `half` appear is on tuplet members (`Note.tuplet !== null`), and the tuplet bracket above the group is the visual signal that conveys the duration relationship. This rule simplifies the note-draw pass: it does not branch on `whole` vs. `half` vs. `quarter`.

**`type: "dot"`:**
- `<circle>` radius 2px, fill `#1a1a1a`, centered in the dot TickSlot's x-range and at `note_baseline_y − 2`. No numeral. No accidentals. Overlines are rendered based on the `duration` field, same as all other notes (e.g., a dot with `duration: "eighth"` contributes to a level-1 overline).
- If the dot has a syllable in any active lyric line, the syllable is rendered below the dot baseline using the same lyric-rendering path as note syllables (full lyric layout is M4 work; for M1 the slot width must be correct so the M4 layer drops in cleanly).

**`OverlineNoteInfo.topY` — includes octave dots:**

The `topY` value stored in `OverlineNoteInfo` (the `y` field consumed by the overline renderer) SHALL be the actual top y of all visual elements above the note baseline — not just the numeral top:

```
numeralTop = noteBaseline − numeralCapHeight
if note.octave > 0:
  topY = numeralTop − 6 − r − (octave − 1) × step − r
       = numeralTop − 9 − (octave − 1) × 5      [with r=1.5, step=5]
else:
  topY = numeralTop
```

Where `r = 1.5` and `step = 5` are the octave-dot constants also used in `renderOctaveDots`. A shared helper function SHALL derive `topY` from `(noteBaseline, octave, fontSize)` to avoid duplicating these constants.

#### Scenario: Degree 5 renders numeral "5"
- **WHEN** a note has `degree: 5`
- **THEN** an SVG `<text>` element with content `"5"` is present in the output

#### Scenario: Rest renders numeral "0"
- **WHEN** a note has `type: "rest"`
- **THEN** an SVG `<text>` element with content `"0"` is present (degree is irrelevant for rests)

#### Scenario: Half tuplet member renders identically to a quarter
- **WHEN** a Note has `type: "note"`, `duration: "half"`, and `tuplet: { ratio: { actual: 3, normal: 2 }, position: "start" }`
- **THEN** the rendered SVG contains the numeral with no overline (overline count for `"half"` is 0, same as `"quarter"`); no special glyph distinguishes it from a quarter note. The tuplet bracket above the group is what conveys the duration context.

#### Scenario: Whole tuplet member renders identically to a quarter
- **WHEN** a Note has `type: "note"`, `duration: "whole"`, and `tuplet !== null`
- **THEN** the rendered SVG contains the numeral with no overline; the tuplet bracket conveys the duration context.

#### Scenario: Octave +2 renders two dots above
- **WHEN** a note has `octave: 2`
- **THEN** two `<circle>` elements appear above the numeral

#### Scenario: topY accounts for octave-2 dots
- **WHEN** a note with `octave: 2` is laid out at `fontSize = 16`
- **THEN** the `OverlineNoteInfo.topY` for that note SHALL be at least 14px above `noteBaseline − numeralCapHeight` (i.e., above the top of the uppermost octave dot)

#### Scenario: Sharp renders as a forward-slash line
- **WHEN** a note has `accidental: "sharp"`
- **THEN** a `<line>` element is drawn diagonally from bottom-left to top-right of the numeral bounding box; no `<text>` with `#` is present

#### Scenario: Flat renders as a backslash line
- **WHEN** a note has `accidental: "flat"`
- **THEN** a `<line>` element is drawn diagonally from top-left to bottom-right of the numeral bounding box

#### Scenario: Natural renders as ♮ text
- **WHEN** a note has `accidental: "natural"`
- **THEN** a `<text>` element with `♮` appears to the right of the numeral at the same baseline, not a diagonal line

#### Scenario: Natural glyph is to the right of the numeral
- **WHEN** a note with `accidental: "natural"` is rendered
- **THEN** the `♮` text element SHALL have x ≥ `noteLayout.x` (i.e. right-of-center)
- **THEN** the `♮` text element SHALL have y equal to the numeral's y (same baseline)

#### Scenario: Natural glyph does not overlap overlines
- **WHEN** a note with `accidental: "natural"` also has `overlineCount ≥ 1`
- **THEN** the `♮` glyph SHALL NOT intersect any overline `<line>` element

#### Scenario: Natural glyph fits within the slot
- **WHEN** a note with `accidental: "natural"` is rendered at `fontSize = 16`
- **THEN** the `♮` glyph right edge SHALL be at or before the slot's right edge (`slotX + slotWidth`)

#### Scenario: Dot note renders as circle with optional overline
- **WHEN** a note has `type: "dot"` and `duration: "quarter"` (or longer)
- **THEN** a `<circle>` appears in the dot TickSlot with no numeral and no overline (overlineCount=0 for quarter)
- **WHEN** a note has `type: "dot"` and `duration: "eighth"` (or shorter)
- **THEN** a `<circle>` appears in the dot TickSlot and its overline is drawn (overlineCount ≥ 1)

#### Scenario: Dot after rest renders as dot circle (no override)
- **WHEN** a dot note appears after a rest note in the data model
- **THEN** the renderer draws the dot `<circle>` as-is — it does NOT draw `0` or any rest-style override

#### Scenario: Note draw pass does not render articulations
- **WHEN** a note with `articulations: ["accent"]` is processed in Pass 2
- **THEN** no articulation SVG element appears inside the `<g id="notes">` group — articulation output is deferred to Pass 3b

---

## ADDED Requirements

### Requirement: Articulation pass — dedicated pass after overlines

Pass 3b SHALL render articulation symbols for all notes that have `articulations.length > 0`. It runs after Pass 3 (overline) and uses the `articulationAnchors` map produced by that pass.

**`articulationAnchors` map contract (produced by Pass 3):**
- For every note that participates in a beam group (overline group or tuplet group): anchor = the topmost y of that group's rendered stack:
  - Tuplet group: `bracketY` (the y of the bracket horizontal bar)
  - Non-tuplet group with overlines: `level1Y` (the primary overline y)
- For all other notes (no beam group, overlineCount=0, no tuplet): anchor = `note.topY` from `MeasureOverlineData` (the corrected topY including octave dots, from Pass 2)

**Articulation rendering per note:**

Starting from `artY = articulationAnchor − 2` (2px clearance above the anchor), for each articulation in `note.articulations` in order:
- `"accent"`: `<text>` `>` centered at `(noteLayout.x, artY)`. Font: EB Garamond, `fontSize × 0.9`.
- `"staccato"`: `<circle>` at `(noteLayout.x, artY − 2)`, r=2.
- `"fermata"`: `<text>` `𝄐` centered at `(noteLayout.x, artY)`. Font: EB Garamond, `fontSize × 1.1`.

After each symbol, advance: `artY −= 14` (stack upward).

**`renderArticulations` function signature:**
```typescript
renderArticulations(
  plan: LayoutPlan,
  score: Score,
  articulationAnchors: Map<string, number>,
): React.ReactElement[]
```

#### Scenario: Articulation sits above overlines
- **WHEN** a note has `overlineCount ≥ 1` and `articulations: ["accent"]`
- **THEN** the accent `<text>` element SHALL have a y value strictly less than the primary overline's y value for that note's beam group (i.e. visually above the overline)

#### Scenario: Articulation sits above octave dots
- **WHEN** a note has `octave: 2` and `articulations: ["accent"]` with no overlines
- **THEN** the accent SHALL appear above both octave dots (y < top of uppermost dot)

#### Scenario: Articulation stacking — accent below fermata
- **WHEN** a note has `articulations: ["accent", "fermata"]`
- **THEN** the accent `>` appears lower (closer to the numeral) than the fermata symbol

#### Scenario: Articulations with tuplet bracket clear the bracket
- **WHEN** a tuplet note has `articulations: ["staccato"]`
- **THEN** the staccato dot SHALL appear above the tuplet bracket

#### Scenario: Articulation anchor falls back to topY for unbeamed notes
- **WHEN** a quarter note (overlineCount=0, no tuplet) has `articulations: ["fermata"]`
- **THEN** the fermata is positioned above the note's topY (numeral top, adjusted for octave dots) with a 2px clearance gap
