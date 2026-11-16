# score-renderer Specification

## Purpose
TBD - created by archiving change m1-data-model-renderer. Update Purpose after archive.

## Requirements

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

### Requirement: Rendering pipeline — passes in order, with explicit data contracts

The renderer SHALL execute its passes in order. Each pass's input and output types are the contract between passes. With Pass 8 added in M3, the pipeline runs Layout → Note draw → Overline → Articulation → Barline → Header → Cursor → **Slur**, the slur pass rendered last so arcs sit above every other layer.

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

LayoutPlan + editorState
  │
  ▼ Pass 7: Cursor + Selection Highlight
React.ReactElement[] (SVG)   ← renders cursor rect and multi-note selection highlight

LayoutPlan + Score
  │
  ▼ Pass 8: Slur
React.ReactElement[] (SVG)   ← rendered last, above all other layers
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
| 7 — Cursor | `renderCursor(plan, score, editorState): ReactElement[]` | `ReactElement[]` |
| 8 — Slur | `renderSlurs(plan, score): ReactElement[]` | `ReactElement[]` |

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

**How Pass 7 uses LayoutPlan and editorState:**
Detailed in the cursor and selection highlight requirement below.

**How Pass 8 uses LayoutPlan and Score:**
For each `Slur` in `score.slurs`, resolve endpoint note layouts, determine row membership from `plan.rows`, and render single or split Bézier arc segments above `rowLayout.slurBandTop`. See slur-renderer for full geometry specification.

#### Scenario: Overlines always appear above note numerals visually

- **WHEN** the SVG is rendered
- **THEN** the overline `<g>` element appears after the note `<g>` in the SVG DOM

#### Scenario: Articulations always appear above overlines visually

- **WHEN** the SVG is rendered
- **THEN** the articulation `<g>` element appears after the overline `<g>` in the SVG DOM

#### Scenario: Cursor overlay is rendered above all other layers except slurs

- **WHEN** the SVG is rendered with a non-null `cursorPosition`
- **THEN** the cursor `<g>` element appears after every other layer group except the slur group in the SVG DOM

#### Scenario: Slur arcs are rendered above all other layers

- **WHEN** the SVG is rendered with non-empty `score.slurs`
- **THEN** the slur `<g>` element is the last child of the root SVG group

### Requirement: Layout engine — TickSlot grid with dynamic division and multi-part support

One `LayoutPlan` SHALL cover all parts. TickSlots are shared across parts (cross-part alignment). Part row Y-positions are included in `LayoutPlan`.

**`LayoutPlan` structure:**
```typescript
interface LayoutPlan {
  canvasWidth: number
  canvasHeight: number              // total SVG height
  rows: RowLayout[]
  partOrder: string[]               // visible partIds in render order
}

interface RowLayout {
  rowIndex: number
  y: number                         // absolute SVG y of this system row top
  height: number                    // total height (all visible parts + spacing)
  partTops: Record<string, number>  // partId → absolute SVG y of that part's note row top
  partContentTops: Record<string, number>  // partId → absolute SVG y of the part's visual content top (own annotation band + notes); for the first part this excludes the bar-number box row and the system annotation band
  measures: MeasureLayout[]
}

interface MeasureLayout {
  measureIndex: number
  x: number                         // absolute SVG x of measure content left edge (after part label + barline)
  width: number                     // total allocated measure width
  division: number                  // dynamic ticks-per-quarter for this measure
  tickSlots: TickSlot[]             // one per distinct tick position, in order
}

interface TickSlot {
  tickOffset: number
  x: number                         // absolute SVG x of slot left edge
  width: number                     // allocated measure width
}
```

**Dynamic division per measure:**
`division = lcm(DEFAULT_DIVISION, ...tuplet_ratio_denominators_in_measure)`

Where `DEFAULT_DIVISION = 120` (= 2³×3×5, natively covers 32nds, triplets, quintuplets). Tuplet denominators = `note.tuplet.ratio.actual` for each tuplet note in the measure.

**Tick duration formulas:**
- Non-tuplet note, duration `d`: `ticks = 4 × division / denominator(d)` where denominator(whole)=1, (half)=2, (quarter)=4, (eighth)=8, (sixteenth)=16, (thirtysecond)=32.
- Tuplet note: `ticks = baseDuration_ticks × ratio.normal / ratio.actual`.
- Dot note: `ticks = baseDuration_ticks` where `baseDuration` = the dot note's own `duration` field.

**Tick offset:** Each note's `tickOffset` = sum of all preceding notes' tick durations within the measure (same voice, same part). Computed once in Pass 1.

**TickSlot construction (per measure):**
1. Collect all `tickOffset` values from all visible parts (voice 1 only for M1) for this measure.
2. Sort and deduplicate → one `TickSlot` per distinct tickOffset.
3. Each slot's `width` = `max(slotWidth(note))` across all notes at that tickOffset, across all parts, where `slotWidth(note)` is defined as:
   - For all note types (`"note"`, `"rest"`, `"dot"`): `slotWidth = max(BASE_NOTE_WIDTH + accidental_extra, lyric_syllable_width_at_note)`
   - `BASE_NOTE_WIDTH = fontSize × 0.9`
   - `accidental_extra`: 0 for sharp/flat, dot notes, or no accidental; `fontSize × 0.5` for natural
   - `lyric_syllable_width_at_note`: width of the widest syllable anchored to this note (or dot) across all lyric lines and all parts at this tickOffset (see Lyric Width section below). Dot notes can carry syllables — typically `-` or `_`, but any text — and contribute to this term identically to notes and rests.
4. Slot x-offsets accumulate: `slot[i].x = measure.x + sum(slot[0..i-1].width) + MEASURE_LEFT_PAD`.
5. `measureLayout.width = sum(all slot widths) + MEASURE_LEFT_PAD + MEASURE_RIGHT_PAD`. When `measure.barlineEnd === "repeatClose"`, `REPEAT_EXTRA_PAD` is additionally added to the right-side total (accommodates the dot cluster of the repeat barline).

**Part row Y-positions (per RowLayout):**
```
rowLayout.y = sum of all preceding rows' heights + SYSTEM_GAP
partTops[partId] = rowLayout.y + partIndex × (voiceRowHeight + lineSpacing) + HEADER_RESERVE
```
Where `partIndex` = index in `partOrder` (visible parts only).

**Algorithm complexity:**

Using the same variable names defined under the Row Packing section below: M = measures, P = visible parts, N = avg notes per (part, measure), S = avg syllables per note position across verses, U = unique syllable strings.

- **Time:** O(P × N log N) per measure for tickOffset collect+sort. Across all measures: O(M × P × N log N) for the slot grid. Lyric width pass: O(M × P × N × S) syllable occurrences uncached, O(U) cached. Total: **O(M × P × N log N + U)** with caching, **O(M × P × N log N + M × P × N × S)** without.
- **Fast when:** No tuplets (DEFAULT_DIVISION used directly), no lyrics, uniform note density.
- **Slow when:** Many parts with dense tuplets; many *unique* lyric syllables (the cache deduplicates repeats).
- **Bottleneck:** `measureText()` for lyric widths — browser DOM overhead. The M1 cache (see below) makes the cost O(U).
- **Improvement (M1 — REQUIRED):** Pre-compute all lyric syllable widths in one pass before TickSlot construction; cache by syllable string. This is the cache the row-packing complexity analysis assumes.
- **Improvement (future):** Memoize `computeDivision()` results per unique set of tuplet ratios.

#### Scenario: Beat alignment across two parts via tickOffset
- **WHEN** part 1 has [quarter, quarter] and part 2 has [half] in the same measure
- **THEN** the tickOffset=0 TickSlot is shared; both parts' first notes have the same x position

#### Scenario: Dot note generates its own TickSlot
- **WHEN** a measure has a quarter note at tickOffset=0 (division=120) followed by a dot with `duration: "eighth"`
- **THEN** two TickSlots exist: tickOffset=0 (the quarter) and tickOffset=120 (the dot, width=`BASE_NOTE_WIDTH` when no syllable is attached)

#### Scenario: Dot TickSlot widens to fit a wide syllable
- **WHEN** a dot note at tickOffset=120 carries the syllable `"Hal-"` and `measureText("Hal-")` returns width 22px while `BASE_NOTE_WIDTH` resolves to 14.4px at 16px font
- **THEN** the dot's TickSlot width is 22px (the lyric width wins because it exceeds `BASE_NOTE_WIDTH`)

#### Scenario: Double-dotted quarter produces three consecutive TickSlots
- **WHEN** a measure begins with `[note quarter, dot eighth, dot sixteenth]` (division=120, Western-equivalent total = 1.75 quarters)
- **THEN** three TickSlots exist at tickOffsets 0, 120, and 180 — one for the quarter note, one for each dot, in order

#### Scenario: Musical half-note equivalent produces two consecutive TickSlots
- **WHEN** a measure begins with `[note quarter, dot quarter]` (division=120, total = 2 quarters)
- **THEN** two TickSlots exist at tickOffsets 0 and 120 — the quarter note slot and the quarter-duration dot slot

#### Scenario: LayoutPlan is shared across all parts
- **WHEN** two parts exist in the score
- **THEN** both parts use `row.partTops[partId]` from the same `LayoutPlan` — there is no separate LayoutPlan per part

#### Scenario: BeatColumn and beatSlot are absent
- **WHEN** the layout engine is inspected
- **THEN** no `BeatColumn` type or `beatSlot` field exists — only `TickSlot` and `tickOffset`

#### Scenario: Left padding creates breathing room from left barline
- **WHEN** any measure is rendered
- **THEN** the first note slot's left edge starts at least `MEASURE_LEFT_PAD` pixels to the right of the measure's left barline x

#### Scenario: Right padding creates breathing room from right barline
- **WHEN** any measure is rendered
- **THEN** the last note slot's right edge ends at least `MEASURE_RIGHT_PAD` pixels to the left of the measure's right barline x

#### Scenario: Repeat close barline dots do not overlap note content
- **WHEN** a measure ends with a `repeatClose` barline
- **THEN** the repeat-barline dot cluster SHALL NOT overlap the last note slot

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

### Requirement: Row packing — measuresPerRow is a maximum, with two distinct row-closing triggers

`score.measuresPerRow` SHALL be treated as a **maximum** — the layout engine may place fewer measures in a row when they don't fit. Two triggers close a row, with intentionally different mechanics: a hard cap (count reached `measuresPerRow`) and a width overflow (count below the cap but accumulated width exceeded `maxRowWidth`).

**Maximum row content width:**
```
maxRowWidth = canvasWidth - displaySettings.margins.left - displaySettings.margins.right
              - voiceLabelWidth - BAR_NUMBER_BOX_WIDTH
```

Where `canvasWidth` defaults to A4 width in CSS pixels at 96dpi (794px). Future milestones may parameterize canvas size.

**Minimum measure width:** The minimum width a measure can occupy = sum of all its TickSlot widths (using the slot width formula above, which already incorporates lyric widths and dot syllable widths). This is the same width computed during TickSlot construction.

**Row packing algorithm:**

The two triggers are handled separately. The hard cap is checked **before** appending a measure (we already know the row is full so we don't need to append-then-pop). Width overflow is checked **after** appending (we can only know the new total width once we have added the candidate measure). Forced breaks are consulted before each measure.

```
currentRow = []
for each measure m (in order):
  // 1. Forced break — close current row if requested.
  if m.index ∈ score.lineBreaks and currentRow non-empty:
    emit row(currentRow)
    currentRow = []
  // 2. Hard cap — if currentRow already holds measuresPerRow, close it before appending.
  if length(currentRow) == measuresPerRow:
    emit row(currentRow)
    currentRow = []
  // 3. Append the candidate.
  currentRow.append(m)
  // 4. Width overflow — only meaningful when count < measuresPerRow (the cap path
  //    above already split rows when count == measuresPerRow). Pop and retry,
  //    unless the row holds a single measure that still doesn't fit.
  if sum(minWidth(c) for c in currentRow) > maxRowWidth:
    if length(currentRow) == 1:
      emit row(currentRow)        // single measure too wide — emit anyway, no retry
      currentRow = []
    else:
      emit row(currentRow[:-1])   // pop last and retry — popped measure starts the next row
      currentRow = [m]
if currentRow non-empty: emit row(currentRow)
```

**Why two triggers instead of one:** An earlier draft used `if count >= measuresPerRow OR sum(minWidth) > maxRowWidth` after each append, which always pop-and-retried. That pattern is needlessly indirect for the hard-cap case, since we already know the row is full *before* the next append. Splitting the triggers keeps the code straightforward: the hard cap is a pre-append check, width overflow is a post-append check, and pop-and-retry runs only when width overflow surfaces below the cap.

**Lyric width is factored in Pass 1:** The `slotWidth` formula already accounts for lyric syllable widths (including syllables on dot notes), so row packing automatically considers them.

**Algorithm complexity:**

Variables used in this analysis:
- **M** — total measures in the score.
- **P** — number of visible parts.
- **N** — average notes per `(part, measure)` pair (including `type: "dot"` notes). Dense scores: N ≈ 16; typical: N ≈ 4–8.
- **S** — average syllables per note position, summed across all lyric lines (verses) and parts. Most positions have 0 or 1 syllables; positions with 2+ verses can push it higher.
- **U** — number of *unique* syllable strings in the score (after deduplication). U ≪ M × P × N × S in practice because lyric vocabularies are small relative to the position count.

The two cost contributors are independent:

1. **Row-packing control flow** — the loop over measures plus pop-and-retry on width overflow. Time complexity is O(M) average and O(M × measuresPerRow) worst case when overflow retries cascade. Hard-cap closures are O(1) per row (no pop). This part touches no DOM.
2. **`measureText()` for lyric syllable widths** — the dominant real-world cost. Without caching, `measureText` is invoked once per syllable occurrence; the total occurrence count is O(M × P × N × S). With the M1-required string cache, it is invoked once per unique string, so the count drops to O(U). The earlier draft of this spec wrote `O(M × N × S)` and elided P — that was loose; the corrected expression is `O(M × P × N × S)` for occurrences, `O(U)` for cached calls.

- **Fast when:** Uniform note density, no overflow, few unique lyric strings (or no lyrics at all). Hitting the hard cap is O(1) per row.
- **Slow when:** Highly variable measure density causes cascading width-overflow retries; thousands of unique syllable strings stress `measureText`.
- **Bottleneck:** `measureText()` calls. Uncached: O(M × P × N × S) calls; cached by string (M1 requirement): O(U) calls.
- **Improvement (M1 — required, not optional):** Cache syllable widths by string before TickSlot construction. This makes the bottleneck O(U) rather than O(M × P × N × S).
- **Improvement (future):** Binary search for optimal measure count per row instead of pop-and-retry on width overflow.

#### Scenario: Hard cap reached — next measure starts a new row directly
- **WHEN** `measuresPerRow == 4` and the current row already contains 4 measures, and measure 5 is about to be processed
- **THEN** the algorithm emits the 4-measure row first (without ever appending measure 5 to it), then begins a new row containing measure 5 — no pop-and-retry occurs

#### Scenario: Width overflow with multiple measures triggers pop-and-retry
- **WHEN** `measuresPerRow == 8` and the row already contains 3 measures, and appending a 4th measure would cause `sum(minWidth) > maxRowWidth`
- **THEN** the algorithm emits the first 3 measures as a row and starts a new row containing the 4th measure

#### Scenario: Single measure always placed even if too wide
- **WHEN** a single measure is too wide for one row on its own
- **THEN** it is placed in its own row (no infinite retry)

#### Scenario: Forced break respected regardless of width
- **WHEN** measure 5 is in `score.lineBreaks`
- **THEN** a new row begins at measure 5 even if the previous row had room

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

### Requirement: Barline renderer — vertical lines across all visible parts

Barlines SHALL span from `row.partTops[firstVisiblePartId]` to `row.partTops[lastVisiblePartId] + voiceRowHeight`, where the first and last part are taken from **that row's part set** (see "Each row has its own set of shown parts"). A part hidden in a row does not extend that row's barlines.

- Normal: single `<line>`, stroke `#1a1a1a`, stroke-width 1.
- Double: two parallel `<line>`, 2px apart.
- Final: thin + thick (stroke-width 3), 3px apart.
- Repeat open/close: thick line + dots.

Bar number boxes:
- A bordered rectangle with the measure number is drawn at the left of each system row, above the first part row, to the left of the part label area.
- The box SHALL NOT reserve vertical space of its own. It sits in the left gutter, where nothing else is drawn at that height, so it shares height with the row's top bands (key/meter-change label band, volta band, system annotation band, and the first part's annotation band):
  - The height reserved above the first part's note content (numerals, octave dots and articulations) SHALL be the larger of the box height and the combined band height, not their sum.
  - The bands SHALL sit at the bottom of that reserved region, directly above the notes, keeping their current distance to the notes.
  - The box SHALL sit at the top of that reserved region. So when the bands are at least as tall as the box, the box's top is level with the top of the highest band. When they are shorter, or absent, the box's bottom rests on the first part's note content.
  - The box SHALL never extend below the top of the first part's note content.
- Style: `fill: white`, `stroke: #1a1a1a`, `stroke-width: 0.75`. Text inside: `fontSize × 0.7`, fill `#1a1a1a`.
- The first row always shows its number. Every row shows its starting bar's display number: 1-based (`index + 1`) normally, 0-based (`index`) when the score has a pickup (bar 0 has a non-null `partialLength`). So with a pickup the first row shows 0. The same display number SHALL be used everywhere a bar number appears (see the anacrusis capability).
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

#### Scenario: Box is level with the top-most annotation
- **WHEN** a row has a volta band and a system annotation band, together at least as tall as the box, and bar numbers are shown
- **THEN** the bar-number box's top is level with the volta band's top, and the row is no taller than the same row with bar numbers hidden

#### Scenario: A short band does not push the box into the notes
- **WHEN** a row's only top band is the first part's single-line `mf` dynamic, shorter than the box
- **THEN** the box's bottom rests on the first part's note content, the `mf` sits in its usual place above its note, and the box does not overlap the notes

#### Scenario: Box sits above the notes when the row has no annotations
- **WHEN** a row has no key/meter label, no volta, and no annotations, and bar numbers are shown
- **THEN** the bar-number box sits directly above the first part's notes and articulations without overlapping them, and the row reserves only the box height above that content

#### Scenario: Box does not add to a tall band stack
- **WHEN** a row has a volta band and a system annotation band whose combined height exceeds the box height
- **THEN** the height above the first part's notes equals the band stack alone; the box adds nothing

#### Scenario: Bar number box on first measure of each row
- **WHEN** a new system row begins and `showBarNumbers` is true
- **THEN** a `<rect>` + `<text>` combination appears at the left margin showing the measure number

#### Scenario: Pickup shifts the numbering
- **WHEN** bar 0 has a non-null `partialLength`, row 0 starts at bar 0, and row 1 starts at bar index 4
- **THEN** row 0's box shows 0 and row 1's box shows 4

#### Scenario: Bar numbers hidden when the setting is off
- **WHEN** `score.displaySettings.showBarNumbers` is false
- **THEN** no bar number box is drawn on any system row

#### Scenario: Hiding bar numbers reclaims the space
- **WHEN** `showBarNumbers` is switched from true to false
- **THEN** measure content shifts left to use the reclaimed width, leaving no empty gutter

#### Scenario: Setting applies in print
- **WHEN** `showBarNumbers` is false and the score is printed
- **THEN** the printed output also has no bar number boxes

### Requirement: Score header renderer — modality-aware key line

The score header SHALL appear above the first system row and render the following elements:

- **Title**: centered horizontally. Font: `EB Garamond`, size `fontSize × 2.2`, weight bold. Fill: `#1a1a1a`.
- **Subtitle**: centered, below title. Font size `fontSize × 1.1`, not bold.
- **Lyricist** (if not null): left-aligned below subtitle. Font size `fontSize × 0.85`.
- **Composer** (if not null): right-aligned, same baseline as lyricist. Format: `<composerLabel> <composer>` (if `composerLabel` is null, show only `composer`).
- **Arranger** (if not null): right-aligned, one line below composer. Font size `fontSize × 0.85`.
- **Key / time / tempo block**: left-aligned below the composer block, rendered as **two lines**:
  - Line 1 (key and meter): `<modeLabel> = <tonic>` followed by whitespace and `<numerator>/<denominator>`, for example `Do = G    4/4`.
  - Line 2 (tempo): `♩ = <bpm>`, followed by whitespace and `<tempoLabel>` when `score.tempo.label` is not null, for example `♩ = 120  Moderato`. When the label is null, line 2 is just `♩ = <bpm>`.
  - The two lines SHALL be separated only by whitespace and line position. No `|` separator characters SHALL appear, since in a numeral score they read as barlines.
  - The header's total height SHALL include both lines, so the first system row starts below line 2.

**Header key display algorithm:**
1. Resolve the major key tonic name from `score.keySignature` using the bidirectional lookup table.
2. If `score.tonicMode === "do"`: display `"Do = <major_tonic>"` (e.g., `"Do = G"`).
3. If `score.tonicMode === "la"`: compute the relative minor tonic (major tonic is 3 semitones above the minor tonic) and display `"La = <minor_tonic>"` (e.g., for C major → `"La = A"`).
4. Other `tonicMode` values: fall back to `"Do = <major_tonic>"` for M1.

This logic SHALL be implemented as a pure function `formatKeyLabel(keySignature: KeySignature, tonicMode: TonicMode): string` to enable reuse and future extension.

Footer (if set): centered, bottom of last page, `fontSize × 0.75`, fill `#555`.

#### Scenario: Title is centered
- **WHEN** the score has `title: "Indonesia Pusaka"`
- **THEN** a centered `<text>` element with that value appears in the header

#### Scenario: Do mode shows major tonic
- **WHEN** `keySignature = { type: "fifths", value: 1 }` and `tonicMode = "do"`
- **THEN** key line starts with `"Do = G"`

#### Scenario: La mode shows relative minor
- **WHEN** `keySignature = { type: null, value: 0 }` and `tonicMode = "la"`
- **THEN** key line starts with `"La = A"`

#### Scenario: Header with no subtitle skips subtitle line
- **WHEN** `subtitle` is `null`
- **THEN** no subtitle `<text>` element is rendered and the spacing adjusts accordingly

#### Scenario: Key and meter share line 1, tempo sits on line 2
- **WHEN** the score is in Do = G, 4/4, with tempo 120 and label "Moderato"
- **THEN** line 1 reads `Do = G` and `4/4` with no `|` between them
- **AND** line 2, directly below, reads `♩ = 120` followed by `Moderato`

#### Scenario: Tempo without a label
- **WHEN** `score.tempo.label` is null
- **THEN** line 2 reads only `♩ = <bpm>`

#### Scenario: First row clears the two-line block
- **WHEN** the header renders its key/time/tempo block
- **THEN** the first system row's top lies below the tempo line, with no overlap

### Requirement: Inline key change annotation — modality-aware format

The annotation SHALL use format `(<modeLabel> = <tonic>)` via `formatKeyLabel`, formatted with the key change's **own** `tonicMode` (from the `KeyChange` object on the measure), not `score.tonicMode`. Font style follows the key change's own style (see "Change labels follow their per-change style"), `fontSize × 0.75`. Position: `measure_x`, `row.partTops[firstPartId] − 4`.

#### Scenario: Key change label is modality-aware
- **WHEN** measure 5 has `keyChange: { key: "Eb", tonicMode: "la" }`
- **THEN** the label above measure 5 reads `(La = C)` (C minor is the relative minor of Eb major), regardless of `score.tonicMode`

#### Scenario: Key change label format matches header format
- **WHEN** both the header and a key-change annotation use the same `tonicMode`
- **THEN** both use the same `<modeLabel>` string for that `tonicMode`

#### Scenario: A localized key change does not relabel the header
- **WHEN** `score.tonicMode` is `"do"` and a mid-score key change carries `tonicMode: "la"`
- **THEN** the header still reads `Do = <tonic>` while only the inline label reads `(La = …)`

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

### Requirement: Vite scaffold migration

Before M1 implementation, the project SHALL be migrated from Next.js 16.2 to Vite + React 19.

- New scaffold: `pnpm create vite@latest . --template react-ts`
- Tailwind CSS v4 with `@tailwindcss/vite` plugin (NOT PostCSS approach).
- `components/` directory retained as-is. `app/` directory contents moved to `src/`.
- `src/main.tsx` replaces `app/layout.tsx` as the entry point.
- Next.js-specific files deleted: `next.config.mjs`, `next-env.d.ts`, `app/layout.tsx`.
- `pnpm dev` starts the Vite dev server (default port 5173).
- `pnpm build` produces a static bundle in `dist/`.

#### Scenario: App starts with Vite
- **WHEN** `pnpm dev` is run after migration
- **THEN** the Vite dev server starts and serves the app at `localhost:5173`

#### Scenario: No Next.js imports remain
- **WHEN** the codebase is searched for `"next/"` imports
- **THEN** zero results are found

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

---

### Requirement: Cursor overlay pass

A new `renderCursor(plan, score, editorState)` pass (`src/renderer/cursor-renderer.tsx`) SHALL draw a highlight around the `NoteLayout` bounding box at `editorState.cursorPosition`. It SHALL be the final pass in SVG DOM order. When `cursorPosition` is `null`, it SHALL render nothing.

The lookup path SHALL be:

```
cursorPosition { partId, measureIndex, noteIndex }
  → score.parts[partId].measures[measureIndex].notes[noteIndex]
  → note.id
  → the matching NoteLayout in plan (via row → measure → note)
  → NoteLayout { x, slotX, slotWidth, topY, ... }
  → rect from (slotX, topY) to (slotX + slotWidth, baseline + descender)
```

The cursor SHALL render differently by mode:
- **Input mode (`mode: "input"`):** a solid, filled highlight rectangle (e.g. blue tint).
- **Select mode (`mode: "select"`):** an outline-only rectangle (border, no fill).

Because measures are pre-populated with rests, every cursor position resolves to a real `NoteLayout`; there is no empty-cell special case.

#### Scenario: Input-mode cursor is a solid highlight
- **WHEN** `mode` is `input` and `cursorPosition` points at a note
- **THEN** a filled highlight rectangle is drawn around that note's layout box

#### Scenario: Select-mode cursor is an outline
- **WHEN** `mode` is `select` and `cursorPosition` points at a note
- **THEN** an outline-only rectangle is drawn around that note's layout box

#### Scenario: No cursor when position is null
- **WHEN** `cursorPosition` is `null`
- **THEN** the cursor pass renders no elements

### Requirement: Cursor pass — multi-note selection highlight

Pass 7 (`renderCursor` in `src/renderer/cursor-renderer.tsx`) SHALL render a selection highlight for every note in `editorState.selection`, in addition to the cursor rect over the current cursor note. The selection highlight is visually distinct from the cursor — lighter opacity or a different shade — so the cursor note stands out within the selection.

- When `selection` is `null` → render only the cursor rect (existing behavior).
- When `selection` is non-null → render a light background rect over each note in `selection`, then render the cursor rect over the cursor note on top.

#### Scenario: Single cursor renders only the cursor rect

- **WHEN** `editorState.selection` is `null`
- **THEN** `renderCursor` produces exactly one rect element at the cursor note position

#### Scenario: Multi-note selection renders highlight for each selected note

- **WHEN** `editorState.selection` contains 4 note IDs
- **THEN** `renderCursor` produces 4 light-background rects plus 1 cursor rect at the cursor note (5 elements total, or 4 if the cursor note's rect merges into the highlight)

#### Scenario: Cursor note is visually distinct within the selection

- **WHEN** the cursor is within a multi-note selection
- **THEN** the cursor note's visual treatment (fill or border) differs from the other highlighted notes so it is identifiable as the current editing position

### Requirement: Layout engine — per-part lyric bands

The layout engine SHALL reserve vertical space for lyrics **per part**, directly below that part's note content, rather than as a single block at the bottom of the row. For each visible part, after its note content (its below-baseline budget), the layout advances the next part's top by the part's reserved lyric-band height, so each part's verses sit immediately under its own notes and push subsequent parts down.

Which verses count toward that reserved height is governed by `Part.hideEmptyVerses` (`boolean | null`; see the score-data-model spec):

- **`false`** (the default for a newly-created part): all-or-nothing per row. If **any** verse of the part has a syllable (text or connector) on some note in this row, the layout reserves height for **every** verse (`part.lyricLines.length × LYRIC_LINE_H`, plus a gap); if none do, it reserves nothing.
- **`true`**: per-verse. The layout reserves height only for the verses that individually have a syllable on some note in this row — a verse with no content anywhere in the row is hidden for that row and reserves no height.
- **`null`** never reaches the layout engine — a score read from a file has already been normalized to a concrete boolean by `normalizeHideEmptyVerses` before rendering (see score-data-model spec).

`RowLayout` SHALL expose per-part, per-verse lyric baselines so the lyric pass and the editing caret can position text without re-deriving geometry — e.g. a `partLyricTops: Record<partId, Record<verseIndex, number>>` (or equivalent), where a verse absent from the inner map is hidden in this row. Baselines are assigned in verse order, but compacted: the *n*-th non-hidden verse (0-indexed) of a part renders at `firstBaseline + n × LYRIC_LINE_H`, so hidden verses leave no gap.

`LYRIC_LINE_H` and the gap from a part's content bottom to its first verse baseline SHALL scale with the resolved lyric font size (`displaySettings.lyricFontSize`, or `fontSize × 0.82` when it is `null`). At the default size (`fontSize` 16, `lyricFontSize: null`) they keep today's values, and they SHALL never drop below today's values, so no existing score gets tighter verse spacing. Syllable widths used for slot widths SHALL be measured at the same resolved lyric size the lyric pass renders at. Today they are measured smaller than they render, so scores with lyrics get slightly wider slots where a syllable is wider than its note.

Derived row geometry SHALL be recomputed from the per-part bands: `partTops`, `partBaselines`, `rowContentBottom`, and barline spans (barlines run from the first visible part's top to `rowContentBottom`) all account for the inserted lyric height. Horizontal lyric handling is unchanged: `TickSlot` widths already incorporate syllable widths (see the existing layout requirements).

This replaces the M1 simplification of a single row-bottom lyric block. Per-part lyric bands are the **final** lyric placement model: the formerly reserved `displaySettings` hook for grouping all parts' lyrics under the bottom-most part has been dropped along with shared lyrics (M6 decision) — users achieve carrier-style layouts by entering lyrics only under the part of their choice.

#### Scenario: Each part's lyrics sit under its own notes

- **WHEN** a row has Soprano (with one verse) above Alto, and Soprano carries lyrics
- **THEN** the Soprano verse renders between the Soprano notes and the Alto notes, and Alto is pushed down to make room

#### Scenario: Larger lyric size widens verse spacing

- **WHEN** a part has 2 verses with lyrics in a row and `lyricFontSize` is raised from `null` (13.12px at `fontSize` 16) to 20
- **THEN** the distance between the two verse baselines grows in proportion, so the verses never overlap, and the row height grows to match

#### Scenario: Default lyric size keeps verse spacing

- **WHEN** a score has `fontSize` 16 and `lyricFontSize: null`
- **THEN** the gap from each part's content bottom to its first verse, and between verses, is identical to the layout produced before `lyricFontSize` existed

#### Scenario: Measured syllable width matches rendered width

- **WHEN** a syllable is wider than its note at the resolved lyric size
- **THEN** its slot is at least as wide as the rendered syllable plus side margins, so neighbouring syllables never touch

#### Scenario: Verse count drives reserved height per part

- **WHEN** a part has 2 verses, both with a syllable somewhere in this row
- **THEN** the layout reserves `2 × LYRIC_LINE_H` (plus gap) below that part's notes before the next part's top, regardless of `hideEmptyVerses`

#### Scenario: hideEmptyVerses off — one populated verse keeps every verse's band reserved

- **WHEN** a part has `hideEmptyVerses: false`, verse 1 has lyrics in this row, and verse 2 has no syllable on any note in this row (though verse 2 has content elsewhere in the score)
- **THEN** the layout still reserves `2 × LYRIC_LINE_H` for the row — `partLyricTops[partId]` has an entry for both verse indices — matching the pre-toggle behavior

#### Scenario: hideEmptyVerses on — a verse with no content anywhere in the row is hidden for that row

- **WHEN** a part has `hideEmptyVerses: true`, verse 1 has lyrics in this row, and verse 2 has no syllable on any note in this row (though verse 2 has content elsewhere in the score)
- **THEN** the layout reserves height for verse 1 only, `partLyricTops[partId]` has an entry for verse 1's index but not verse 2's, and the next part's top follows immediately after verse 1's line — verse 2 leaves no blank line in this row

#### Scenario: Editing an empty, hidden verse still shows a draft caret without reflowing the row

- **WHEN** the user places the lyrics cursor on a note whose verse is hidden in the current row (no reserved baseline) — only possible with `hideEmptyVerses: true`
- **THEN** the lyric pass computes a fallback baseline for the draft text — stacked directly below the part's last reserved verse line if any verses are reserved, otherwise below the next part's top — without changing the row's committed layout

#### Scenario: Barline span accounts for lyric bands

- **WHEN** a part above another carries lyric lines
- **THEN** `rowContentBottom` and the barline bottom extend below the lower part's content, with the per-part lyric height included in the row height

#### Scenario: A part with no verses reserves no lyric height

- **WHEN** a visible part has `lyricLines: []`
- **THEN** the layout reserves no lyric height for that part and the next part follows immediately below its note content

### Requirement: Layout engine — annotation bands above the staff

The layout engine SHALL reserve vertical space for annotations in two kinds of band per system
row, both positioned ABOVE note content (mirroring the per-part lyric bands that sit below):

- A full-width **system annotation band** at the top of the row, reserved when any `partId: null`
  annotation falls in that row. It holds score-wide annotations (`unis.`, `rit.`, modulation cues,
  score-wide tempo). Rehearsal marks are not part of it: they have their own band.
- A **per-part annotation band** above each visible part's note content, reserved when that part
  has annotations in the row. Each part's band adds to that part's above-baseline budget and
  pushes the part's top (and all subsequent parts) down.

`RowLayout` SHALL expose the band y-coordinates so the annotation render pass and the annotation
cursor can position text without re-deriving geometry — e.g. `systemAnnotationTop: number` and
`partAnnotationTops: Record<partId, number>`. It SHALL likewise expose the rehearsal band and
chord band positions when those bands are reserved.

The reserved top region SHALL compose with — not double-count — the rehearsal band, the
key-change label band, the volta band and the chord band, in a defined top-down order:
rehearsal band → key/meter-change label band → volta band → system annotation band → chord band →
first part's annotation band → first part's notes. Here "first part" is the row's first shown part.
The bar-number box is not a
row in this stack: it shares height with the stack in the left gutter (see "Barline renderer —
vertical lines across all visible parts"). Derived row
geometry (`partTops`, `partBaselines`, `rowContentBottom`, barline spans) SHALL account for the
inserted band heights.

A band SHALL reserve vertical space ONLY when it is populated by at least one annotation (or, for
the chord band, at least one shown chord) in that
row; an empty band SHALL reserve nothing. The layout SHALL NOT reserve any space for the annotation
cursor or the chord cursor — both are transient, non-printing overlays drawn on the fly (see the
annotation-renderer cursor requirement). Consequently, entering or exiting `annotation` mode or
Chord Mode SHALL
NOT change any row's geometry or the page pagination; row positions depend only on the annotations
and chords that actually exist, not on the editor mode.

#### Scenario: System band reserved for an above-all-parts annotation

- **WHEN** a row contains a `partId: null` `rit.` annotation
- **THEN** the layout reserves a full-width system band at the row top and exposes `systemAnnotationTop`, pushing the first part's content down

#### Scenario: Per-part band reserved above a part's notes

- **WHEN** the Soprano part has a `mf` dynamic in a row
- **THEN** the layout reserves a Soprano annotation band above the Soprano notes (exposed via `partAnnotationTops`) and pushes Alto down

#### Scenario: A part with no annotations reserves no band

- **WHEN** a visible part has no annotations in a row
- **THEN** the layout reserves no per-part annotation height for that part

#### Scenario: Entering annotation mode does not change pagination

- **WHEN** the user enters or exits `annotation` mode on a score with empty top regions
- **THEN** no band space is reserved for the cursor, every row keeps its position, and no row shifts onto a different page

#### Scenario: Top region composes with bar number and key change

- **WHEN** a row has both a system annotation and a key-change label at its first measure
- **THEN** the key-change label band, the system band, and the first part's band are stacked in that order without overlapping, and the bar-number box sits beside the stack in the gutter, its top level with the key-change label band's top when the stack is at least as tall as the box

#### Scenario: Full stack order

- **WHEN** a row has a rehearsal mark, a key-change label, a volta, a system `rit.`, chords and a soprano `mf`, with the soprano as the first shown part
- **THEN** from top to bottom the bands are rehearsal, key-change label, volta, system, chord, soprano annotation, then the soprano notes, none overlapping

#### Scenario: Rehearsal mark is not packed into the system band

- **WHEN** a row has a rehearsal mark and no other system annotation
- **THEN** the row reserves a rehearsal band and no system annotation band

### Requirement: Annotation render pass composed into the canvas

`ScoreCanvas` SHALL compose the annotation render pass (`renderAnnotations`) into the pipeline
after the lyric pass, memoized on `score.annotations` and the layout plan. The existing
`renderKeyChangeLabels` pass SHALL remain a separate pass driven by `Measure.keyChange`.

#### Scenario: Annotation pass is part of the pipeline

- **WHEN** `ScoreCanvas` assembles the render passes
- **THEN** the annotation pass output is included after the lyric pass, and key-change labels are still produced by their own pass

### Requirement: Active voice row highlight

The cursor overlay pass SHALL render a colored left-border indicator for the active part (`editorState.activePart`): a short vertical bar (approximately 3px wide) in the part's `color`, placed at the left margin of each row, spanning vertically the active part's band within that row (from the part's content top — `RowLayout.partContentTops` — to the next part's top, or to the row content bottom for the last part). Hidden parts are never highlighted.

A part's content top is the top of its own annotation band when one is present in the row, else the top of its note content zone. For the top-most part this deliberately excludes the bar-number box row and the system annotation band, so the bar starts at that part's own dynamics rather than at the row top.

The highlight is a transient editor overlay: it SHALL reserve no layout space, so changing the active part never reflows the score (same principle as the M5 annotation cursor).

#### Scenario: Active part shows the border in every row

- **WHEN** Alto is the active part and the score spans 3 rows
- **THEN** each of the 3 rows shows a colored vertical bar at the left margin spanning Alto's band, in Alto's part color

#### Scenario: Top-most part's bar excludes the bar-number box row

- **WHEN** the top-most part (e.g. Soprano) is active in a row that has a bar-number box and system annotations
- **THEN** the bar's top edge sits at Soprano's own annotation band (its dynamics), below the bar-number box and the system band — not at the row top

#### Scenario: Switching parts moves the highlight without reflow

- **WHEN** the user presses `↓` moving the cursor (and `activePart`) from Soprano to Alto
- **THEN** the highlight moves to Alto's band and no slot position, row height, or page break changes

### Requirement: Layout engine — collapsed-group pseudo-measure
`computeLayout` SHALL treat each collapsed group (per the multi-rest-collapse capability) as a single pseudo-measure of fixed width for row packing: it counts as one measure toward `measuresPerRow`, never splits across rows, and contributes no TickSlots for its hidden measures. `computeInvalidMeasures` SHALL skip collapsed measures. `LayoutPlan` SHALL expose enough geometry for the renderer to draw the block (x-extent per row, member measure range) — exact struct shape is an implementation choice, but consumers must not re-derive group membership from the score.

#### Scenario: Group counts once toward the row cap
- **WHEN** `measuresPerRow` is 4 and a row contains two normal measures and a 6-measure collapsed group
- **THEN** the row has capacity for one more measure

### Requirement: Collapsed multi-rest block render
The barline pass (or a dedicated helper within it) SHALL render each collapsed group as: normal barlines at both block edges, a thick horizontal bar spanning the block interior within every visible part's band, and the group's measure count above the first part's band. No note, overline, lyric, or annotation content renders inside the block.

#### Scenario: Block visual
- **WHEN** a 6-measure collapsed group renders
- **THEN** each visible part band shows one thick bar across the block and the numeral 6 appears above the top part's band

### Requirement: Line-break marker render
The barline pass SHALL render a `↵` marker near the start barline of each measure listed in `Score.lineBreaks`, at the top of the row, as a screen-only element excluded from print rendering and reserving no layout space.

#### Scenario: Marker excluded from print
- **WHEN** the score renders in print mode
- **THEN** no line-break markers appear, while barlines and content are unchanged

### Requirement: Layout and overline grouping honor the effective time signature

The layout engine SHALL compute an effective time signature per measure index by walking `Measure.timeSignatureChange` marks from measure 0 (a shared accessor SHALL provide this walk; `computeInvalidMeasures`, `createMeasure`-based construction paths, and `addPart` SHALL consume the same accessor instead of private copies). Beat-boundary computation for the TickSlot grid and overline beam grouping SHALL use each measure's effective time signature, not the score-level default — a measure under a 3/4 change groups overlines on 3 quarter-beat boundaries. `MeasureLayout` / `MeasureOverlineData` SHALL carry the effective time signature for the measure so downstream passes need no re-derivation. This closes the M1 limitation where the score-level `timeSignature` was used for all measures.

#### Scenario: Overlines regroup under a mid-score meter change

- **WHEN** a score in 4/4 has a `timeSignatureChange` to 3/4 at measure 17 with eighth-note content
- **THEN** measure 17's overline beam groups break on 3/4 beat boundaries (3 groups per measure of continuous eighths), while measures before 17 group on 4/4 boundaries

#### Scenario: Reverting change restores the original grouping

- **WHEN** measure 18 carries a `timeSignatureChange` back to 4/4
- **THEN** measure 18 onward group overlines on 4/4 boundaries again

### Requirement: Inline time signature change label

For each measure whose `timeSignatureChange` is non-null, the renderer SHALL draw a meter label (numerator and denominator, e.g. `3/4`) at that measure's start, alongside the existing inline key change labels (same pass and font conventions as `renderKeyChangeLabels`). When a measure carries both a `keyChange` and a `timeSignatureChange`, both labels SHALL render side by side without overlapping (key label first). The label appears in print output (it is score content, not a screen-only aid).

#### Scenario: Meter label at the change measure

- **WHEN** measure 17 has `timeSignatureChange: { numerator: 3, denominator: 4 }`
- **THEN** a `3/4` label renders at measure 17's start, on screen and in print

#### Scenario: Key change and meter change on the same measure

- **WHEN** a measure carries both `keyChange: "Db"` and a `timeSignatureChange` to 3/4
- **THEN** both the key label and the `3/4` label render side by side without overlap

### Requirement: Layout engine — key/meter-change label band

The layout engine SHALL reserve vertical space for inline key-change and time-signature-change labels so they can never overlap note content (overline stacks, tuplet brackets, octave dots):

- The reservation is per row and conditional, following the annotation-band pattern: a row reserves the label band ONLY when at least one measure in that row carries a `keyChange` or a `timeSignatureChange`. Rows without such labels SHALL be pixel-identical to the same layout without this feature.
- One shared band serves both label kinds (key-change and meter-change labels already render side by side on one baseline; a single band height clears both).
- The band height derives from the label font size (`fontSize × KEY_CHANGE_FONT_SCALE`) plus a clearance gap, and is folded into the first part's above-baseline budget the same way the system annotation band is — sitting at the top of the band stack, above the volta band and the system annotation band. The bar-number box no longer occupies a row of its own above this band; it shares height with the band stack (see "Barline renderer — vertical lines across all visible parts"). When a row has both the label band and system annotations, the system annotation band shifts down below the label band.
- The reservation applies identically on screen and in print (the labels are part of the printed score, not a screen-only aid), preserving WYSIWYG.

#### Scenario: Tall overlines no longer collide with a label

- **WHEN** a row contains a measure with a `timeSignatureChange` and the first part's notes in that row carry double overlines and a tuplet bracket
- **THEN** the label band pushes the note content down far enough that the `3/4` label and the overline/bracket tops do not overlap

#### Scenario: Label-free rows are unchanged

- **WHEN** a row contains no measure with a `keyChange` or `timeSignatureChange`
- **THEN** that row's part tops, baselines, and height are identical to the layout produced before this change

#### Scenario: Reservation appears in print

- **WHEN** a score with a mid-score key change is printed
- **THEN** the printed row reserves the same label band as the screen rendering — the label is present and un-overlapped in both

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

### Requirement: Barline pass resolves measure boundaries, not measure right edges

The barline pass SHALL iterate the **boundaries** of a row rather than its measures. A row of *N*
measures has *N+1* boundaries: one leading the row and one trailing each measure.

Each boundary SHALL be resolved by a pure function of three inputs — the properties of the measure
on its left, the properties of the measure on its right, and the boundary's position in the row
(row-leading, interior, or row-trailing) — returning the glyph to draw. That function SHALL contain
no rendering framework dependency, so the full resolution table is testable directly.

This replaces per-measure right-edge drawing plus a separately hardcoded row-leading line. The
row-leading line SHALL become the row-leading boundary's resolved glyph, not a special case handled
outside the loop.

Boundary resolution is what makes a mark that depends on **both** neighbours expressible: a closing
repeat meeting an opening repeat, and the same pair split across a row break.

#### Scenario: Row-leading line comes from boundary resolution
- **WHEN** a row's first measure carries no repeat mark
- **THEN** a plain vertical line renders at the row's content start, produced by the row-leading boundary rather than by separate code

#### Scenario: Resolution depends on both neighbours
- **WHEN** an interior boundary has a closing repeat on its left and an opening repeat on its right
- **THEN** the resolved glyph reflects both, rather than the left measure's barline alone

#### Scenario: Resolution table is testable without rendering
- **WHEN** the boundary resolution function is called with each combination of left properties, right properties, and boundary position
- **THEN** it returns the expected glyph description without any canvas or DOM being involved

### Requirement: Barline glyphs claim no horizontal layout budget

Barline glyphs, including the combined back-to-back repeat form, SHALL NOT reserve horizontal space
in the layout engine. They SHALL render within the padding that already exists on either side of a
measure boundary.

The layout engine SHALL remain unaware of barline styles: measure widths are a function of note
content and padding only.

The widest glyph this change introduces fits inside the existing boundary padding, so introducing a
width budget would add a layout dependency without changing any rendered result.

#### Scenario: Combined repeat does not widen a measure
- **WHEN** a combined back-to-back repeat renders at the boundary between two measures
- **THEN** both measures have the same width they would have with a plain barline there

#### Scenario: Layout is independent of barline style
- **WHEN** a measure's `barlineEnd` changes between any two values
- **THEN** the computed layout is byte-identical

### Requirement: Volta render pass composed into the canvas

The canvas SHALL compose a volta pass that draws volta brackets from `Score.voltas` and the layout
plan, in the same pure props-in/SVG-out form as every other pass.

The pass SHALL draw one bracket segment per row a volta's range touches, splitting a range that
crosses a row or page boundary, and SHALL emit a hit target per segment resolving to that volta.

The repetition-count label SHALL NOT be drawn by this pass. It belongs to the barline pass, because
a repetition count is a property of the repeat mark and exists with no volta present. Both passes
SHALL position their output from the same volta-band value in the layout plan, so neither needs to
know about the other.

#### Scenario: Volta pass is pure
- **WHEN** the volta pass is given a layout plan and a score
- **THEN** it returns SVG elements and holds no internal state

#### Scenario: Count label is not a volta responsibility
- **WHEN** a score has a repeat with a repetition count and no voltas at all
- **THEN** the count label still renders, drawn by the barline pass

#### Scenario: Both passes agree on vertical placement
- **WHEN** a row carries both a volta bracket and a repetition-count label
- **THEN** both are positioned from the layout plan's volta band and do not overlap

### Requirement: Layout engine reserves a volta band

The layout engine SHALL reserve a volta band above the topmost part's content on each row, ordered
above any annotation band and vertically level with the bar-number box.

The band SHALL be reserved only on rows whose measure range is touched by at least one volta, in the
same way the key/meter label band is reserved only where a label exists.

The band SHALL reserve height for exactly one bracket. No stacking calculation is required, because
volta ranges cannot overlap and every bracket has the same shape.

The layout plan SHALL expose the band's position per row so the barline and volta passes can both
place output against it.

#### Scenario: Untouched row reserves nothing
- **WHEN** a row contains no measure covered by any volta
- **THEN** the row's height is identical to what it would be with no voltas in the score

#### Scenario: Band sits above the annotation band
- **WHEN** a row carries a volta and system annotations
- **THEN** the volta band's vertical position is above the annotation band's

#### Scenario: Band height is constant
- **WHEN** a row is touched by a volta
- **THEN** the reserved band height is the same regardless of how many voltas touch that row, since they cannot overlap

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

### Requirement: Change labels follow their per-change style

An inline key change label and an inline meter change label SHALL each render italic and bold according to the style stored on that change. A missing value SHALL fall back to the default for that label kind:

- key change: italic, not bold
- meter change: italic and bold

When both labels sit on one measure, the gap between them SHALL be measured with the key label's actual style, so they never overlap.

#### Scenario: Styled key change

- **WHEN** a key change carries `italic: false` and `bold: true`
- **THEN** its label renders upright and bold

#### Scenario: Unstyled changes keep today's look

- **WHEN** a key change and a meter change carry no style values
- **THEN** the key label renders italic and not bold, and the meter label renders italic and bold

#### Scenario: Bold key label does not run into the meter label

- **WHEN** one measure has a bold key change label and a meter change label
- **THEN** the meter label starts after the full width of the bold key label plus the usual gap

#### Scenario: Print matches the screen

- **WHEN** a score with styled change labels is printed
- **THEN** the labels print with the same italic and bold as on screen

### Requirement: Credits render on multiple lines

The lyricist, composer and arranger texts SHALL each render one header line per line of the stored text, in order, split at line breaks. Alignment per credit is unchanged: lyricist left, composer right, arranger right. The composer label prefix SHALL appear on the first line of the composer credit only. The arranger SHALL be drawn exactly as typed, with no automatic prefix. The composer and arranger lines SHALL use the same font size. An empty line inside a credit SHALL keep its height. Trailing empty lines SHALL be ignored.

#### Scenario: Two-line lyricist

- **WHEN** the lyricist text is `Words: A` on one line and `Translation: B` on the next
- **THEN** the header shows two left-aligned lines, `Words: A` above `Translation: B`

#### Scenario: Prefix only on the first line

- **WHEN** the composer label is `Music` and the composer text has two lines, `Jane` and `John`
- **THEN** the header shows `Music: Jane` and, below it, `John`, both right-aligned

#### Scenario: Arranger is drawn as typed

- **WHEN** the arranger text has two lines, `SATB by Jane` and `John`
- **THEN** the header shows `SATB by Jane` and, below it, `John`, both right-aligned, with no `Arr. ` added

#### Scenario: Old file loses the automatic prefix

- **WHEN** a file saved before this change has the arranger `Jane`
- **THEN** the header shows `Jane`, not `Arr. Jane`, and no migration rewrites the stored text

#### Scenario: Arranger and composer share a font size

- **WHEN** a score has both a composer and an arranger
- **THEN** the arranger lines are drawn at the same font size as the composer lines

#### Scenario: Single-line credits are unchanged

- **WHEN** no credit contains a line break
- **THEN** the lyricist and composer share one baseline and the arranger sits one line below the composer, as before

### Requirement: Arranger follows the composer block

The arranger's first line SHALL sit directly below the composer's last line. With no composer, the arranger SHALL start on the first credits line.

#### Scenario: Arranger below a two-line composer

- **WHEN** the composer text has two lines and an arranger is set
- **THEN** the arranger's first line is the third line of the right-hand column

### Requirement: Header height counts every credit line

The header's reserved height SHALL cover the taller of the two credit columns: the lyricist lines on the left, and the composer lines plus arranger lines on the right. The key / time / tempo block SHALL start below that taller column, and the first system row SHALL start below the header with no overlap. This applies identically on screen and in print.

#### Scenario: Composer plus arranger

- **WHEN** a score has a one-line composer and a one-line arranger
- **THEN** the header reserves two credit lines, and the key line sits below the arranger line

#### Scenario: Long left column

- **WHEN** the lyricist has three lines and the composer has one
- **THEN** the key / time / tempo block starts below the lyricist's third line

#### Scenario: No credits

- **WHEN** lyricist, composer and arranger are all empty
- **THEN** the header reserves no credit lines

### Requirement: Split pitches stack around the part baseline

A note's voice lines SHALL be drawn as a vertical stack centred on the part's normal note baseline, at the note's own x:

- 2 lines: line 1 half a line step above the baseline, line 2 half a line step below.
- 3 lines: line 1 one line step above, line 2 on the baseline, line 3 one line step below.

Each line SHALL draw its own numeral, octave dots and accidental. A note with one line SHALL stay on the baseline, also when other notes in the same row are split. The line step SHALL be the same for every stack of one part in one row, and large enough that octave dots between two lines never touch either numeral.

#### Scenario: Two lines

- **WHEN** a note has pitches `5` and `3`
- **THEN** `5` is drawn half a step above the part baseline and `3` half a step below, at the same x

#### Scenario: Three lines

- **WHEN** a note has pitches `5`, `3` and `1`
- **THEN** `3` is on the part baseline, `5` one step above and `1` one step below

#### Scenario: Neighbours do not move

- **WHEN** a row contains one split note among unsplit notes of the same part
- **THEN** the unsplit notes are drawn on the part baseline, exactly where they would be with no split in the row

#### Scenario: Inner octave dots fit

- **WHEN** line 1 has a dot below and line 2 has a dot above
- **THEN** both dots are drawn between the two numerals without touching each other or a numeral

### Requirement: Note-level marks are drawn once per stack

Overlines, articulations and tuplet brackets SHALL be drawn once for a split note, above its top line. An overline group that contains a split note SHALL be drawn as one straight line at the height of the tallest note in the group. Slurs and ties SHALL be drawn once per note: an `above` slur anchors above the top line, a `below` slur anchors below the bottom line.

#### Scenario: One overline for the stack

- **WHEN** an eighth note has two voice lines
- **THEN** one overline is drawn above the top numeral and none between the numerals

#### Scenario: Beam over split and unsplit notes

- **WHEN** two beamed eighth notes are an unsplit note and a two-line note
- **THEN** their shared overline is one straight line, above the two-line note's top numeral

#### Scenario: Below slur clears the bottom line

- **WHEN** a `below` slur ends on a two-line note
- **THEN** its endpoint sits below the bottom numeral and that numeral's lower octave dots

### Requirement: Part band grows only in rows with a split

A row SHALL reserve extra height above and below a part's baseline only when that part has a split note in that row. The extra height SHALL cover the tallest stack of that part in that row. Lyrics SHALL sit below the bottom line, and annotation bands above the top line, with their usual clearances. A row with no split note SHALL be pixel-identical to the same row before this feature. The reservation SHALL be the same on screen and in print.

#### Scenario: Unsplit rows are unchanged

- **WHEN** a score has a split note only in row 3
- **THEN** every other row has the same part tops, baselines and height as without the split

#### Scenario: Lyrics clear the stack

- **WHEN** a part with lyrics has a three-line note in a row
- **THEN** that row's lyric band starts below the lowest numeral of the stack, and the next part starts below the lyrics

#### Scenario: Other parts in the row are pushed, not squeezed

- **WHEN** the soprano has a split note in a row and the alto does not
- **THEN** the alto's band in that row keeps its own height and starts lower by the soprano's extra height

### Requirement: Cursor and selection show the voice line

The cursor SHALL be drawn on its voice line. When it rests on an empty line (the next line that could be added), it SHALL be drawn where that line's numeral would appear, without moving any other content. A range selection highlight SHALL cover the whole stack of each selected note.

#### Scenario: Cursor on line 2

- **WHEN** the cursor is on line 2 of a two-line note
- **THEN** the cursor mark is drawn at the lower numeral, not the upper one

#### Scenario: Cursor on an empty line

- **WHEN** the cursor rests on the empty line 2 of an unsplit note
- **THEN** the cursor mark is drawn below the note's numeral and no row changes height

#### Scenario: Selection covers the stack

- **WHEN** a range selection includes a three-line note
- **THEN** the highlight covers all three numerals
