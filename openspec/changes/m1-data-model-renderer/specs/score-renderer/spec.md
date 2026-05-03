## ADDED Requirements

### Requirement: Renderer is a pure function component

`ScoreCanvas` SHALL be a React functional component (`React.FC<ScoreCanvasProps>`) that renders an `<svg>` element. It SHALL have no internal state. Given identical props, it SHALL always produce identical SVG output. All score data flows in through props; the component never reads from a store or context directly.

```typescript
interface ScoreCanvasProps {
  score: Score
  displaySettings: ScoreDisplaySettings
  zoom: number
  // Interaction props (M1: not used — pass no-ops)
  selectedNoteId: string | null
  cursorPosition: { partId: string; measureIndex: number; noteIndex: number } | null
  onNoteClick: (partId: string, measureIndex: number, noteId: string) => void
}
```

In M1, `selectedNoteId` and `cursorPosition` are always `null` and `onNoteClick` is always a no-op. These props are included in the interface now so M2 doesn't require a prop signature change.

#### Scenario: Same score renders identically on re-render
- **WHEN** `ScoreCanvas` is rendered twice with the same `score` prop
- **THEN** the SVG output is identical (no random IDs, no timestamps in SVG elements)

#### Scenario: No internal state
- **WHEN** `ScoreCanvas` is inspected at runtime
- **THEN** it has no `useState` or `useReducer` hooks

#### Scenario: cursorPosition references partId
- **WHEN** the renderer receives a `cursorPosition` value
- **THEN** the field is named `partId`, not `voiceId`

---

### Requirement: Rendering pipeline — five passes in order

The renderer SHALL execute five passes in this order, using the output of each pass as input to the next:

1. **Layout pass** → produces `LayoutPlan`
2. **Note draw pass** → renders numerals, octave dots, accidentals, articulations; outputs `NoteLayout[]` grouped into `MeasureOverlineData[]`
3. **Overline pass** → renders overlines using `MeasureOverlineData[]` (see overline-algorithm spec)
4. **Barline pass** → renders vertical barlines across all parts for each measure boundary
5. **Header pass** → renders score title, subtitle, composer/lyricist/arranger, tempo, key

These passes are implemented as pure functions called within the component body. They write SVG elements into separate `<g>` (group) elements for visual layering.

#### Scenario: Overlines always appear above note numerals visually
- **WHEN** the SVG is rendered
- **THEN** the overline `<g>` element appears after the note `<g>` element in the SVG DOM (later = higher z-order in SVG)

---

### Requirement: Layout engine — TickSlot grid

The layout engine SHALL compute `LayoutPlan` — the horizontal and vertical position of every note cell in the score.

**`LayoutPlan` structure:**
```typescript
interface LayoutPlan {
  rows: RowLayout[]
}

interface RowLayout {
  rowIndex: number
  y: number                         // top of first part row in this system row
  measures: MeasureLayout[]
}

interface MeasureLayout {
  measureIndex: number
  x: number                         // left edge of measure content (after part label + barline)
  width: number                     // total measure width
  division: number                  // dynamic ticks-per-quarter for this measure
  tickSlots: TickSlot[]             // one per distinct tick position, in order
}

interface TickSlot {
  tickOffset: number                // tick position from measure start
  x: number                        // x offset from measure left edge
  width: number                    // width of this slot
}
```

**TickSlot construction algorithm:**
1. For each measure, compute `division = lcm(60, all_tuplet_ratio_denominators_in_measure)`. Default is 60 when no tuplets are present.
2. Collect every distinct `tickOffset` across all parts (voice 1 only for M1).
3. For dotted notes, add an additional tickOffset = `note.tickOffset + baseDuration_ticks` (the dot slot).
4. Sort all collected tickOffsets ascending → one `TickSlot` per distinct value.
5. Each slot's `width` = `max(note_natural_width)` across all notes whose `tickOffset` equals this slot's `tickOffset`. For dot slots (no associated note): `width = font_size × 0.35`.
6. Slot x-offsets accumulate left to right: `slot[i].x = sum of slot[0..i-1].width + measure_left_padding`.
7. Measure total width = `sum of all slot widths + measure_left_padding + measure_right_padding`.
8. Minimum measure width: the equivalent of 4 quarter-note slots.

**Note slot width formula:**
- `base_note_width` = `font_size × 0.9`
- `accidental_extra` = `font_size × 0.4` for natural accidental; `0` for slash accidentals (sharp/flat occupy the same bounding box as the numeral)
- Slot width = `base_note_width + accidental_extra` (dot occupies a separate slot, no `dotted_extra`)

**Row assignment:** Measures are assigned to rows using `score.measuresPerRow` as the target. Each row starts with a new system (part labels + bar number box on the left). Forced breaks from `score.lineBreaks` are respected.

#### Scenario: Beat alignment across two parts via tickOffset
- **WHEN** part 1 has [quarter, quarter, quarter, quarter] and part 2 has [half, eighth, eighth, eighth, eighth] in the same 4/4 measure
- **THEN** the tickOffset=0 TickSlot covers the first note of both parts; subsequent notes align correctly through shared tick positions

#### Scenario: Dotted note generates two TickSlots
- **WHEN** a measure has a dotted quarter note at tickOffset=0 (division=60)
- **THEN** two TickSlots are created: one at tickOffset=0 (the note) and one at tickOffset=60 (the dot), even if no other part has a note at tickOffset=60

#### Scenario: Measure width expands to fit widest slot
- **WHEN** a part has a natural accidental note on a given beat
- **THEN** the slot at that tickOffset is wide enough for the ♮ symbol, and all other parts at the same tickOffset share that column width

#### Scenario: BeatColumn and beatSlot are absent
- **WHEN** the layout engine is inspected
- **THEN** no `BeatColumn` type or `beatSlot` field exists in the output — only `TickSlot` and `tickOffset`

---

### Requirement: Note draw pass — numeral, octave dots, accidentals, articulations

For each note in each part, the note draw pass SHALL render:

1. **Numeral**: SVG `<text>` element showing the degree (1–7) or `0` for rest. Font: `EB Garamond`, size = `ScoreDisplaySettings.fontSize`. Fill: `#1a1a1a`. Baseline-aligned to the part row's note baseline.

2. **Octave dots**: SVG `<circle>` elements.
   - One dot above the numeral for `octave = +1`. Two dots (side by side) for `octave = +2`.
   - One dot below for `octave = -1`. Two dots for `octave = -2`.
   - Dot radius: `2px`. Fill: `#1a1a1a`.
   - Dot y-position above: `numeral_top_y - 3` (center). Below: `numeral_bottom_y + 3` (center).
   - Two dots above: both at `numeral_top_y - 3`, spaced `5px` apart horizontally, centered on the numeral.

3. **Accidental**: Rendered as SVG `<line>` elements **over the numeral** (not as text beside it).
   - **Sharp (`/`):** forward-diagonal line from `(numeral_x, numeral_bottom_y)` to `(numeral_x + numeral_width, numeral_top_y)`. Stroke `#1a1a1a`, stroke-width 1.5, stroke-linecap `"round"`.
   - **Flat (`\`):** backward-diagonal line from `(numeral_x, numeral_top_y)` to `(numeral_x + numeral_width, numeral_bottom_y)`. Same stroke properties.
   - **Natural (`♮`):** SVG `<text>` element centered above the numeral. Character: `♮` (U+266E). Font size: `fontSize × 0.65`. Fill: `#1a1a1a`.
   - Sharp and flat add no extra slot width (the slash fits within the numeral bounding box). Natural uses `accidental_extra = font_size × 0.4`.

4. **Augmentation dot (dotted notes):** A `<circle>` element rendered in the **dot tick slot** (the slot at `tickOffset + baseDuration_ticks`), NOT adjacent to the numeral glyph. Radius: `2px`. Fill: `#1a1a1a`. x-center: `dot_slot_x + dot_slot_width / 2`. y-center: `note_baseline_y − 2`.

5. **Articulations** (from `note.articulations`):
   - `accent` (`>`): SVG `<text>` `>` character centered above the note, at `numeral_top_y - 8`. Font size: `fontSize × 0.8`.
   - `staccato` (dot): SVG `<circle>` radius `2px`, centered above the numeral, at `numeral_top_y - 6`.
   - `fermata`: SVG `<text>` `𝄐` (U+1D110) centered above the note, at `numeral_top_y - 10`. Font size: `fontSize`.
   - Multiple articulations stack upward in the listed order (accent lowest, fermata highest).

6. **Tie arc**: If `note.tied = true`, draw a thin cubic Bézier arc from the right edge of this note to the left edge of the next note (or across the barline to the next measure). Arc bulges downward (control points below the baseline). Stroke: `#1a1a1a`, stroke-width: `1`.

#### Scenario: Degree 5 renders numeral "5"
- **WHEN** a note has `degree: 5`
- **THEN** an SVG `<text>` element with content `"5"` is present in the output

#### Scenario: Rest renders numeral "0"
- **WHEN** a note has `type: "rest"`
- **THEN** an SVG `<text>` element with content `"0"` is present (degree is irrelevant for rests)

#### Scenario: Octave +2 renders two dots above
- **WHEN** a note has `octave: 2`
- **THEN** two `<circle>` elements appear above the numeral

#### Scenario: Sharp renders as a forward-slash line
- **WHEN** a note has `accidental: "sharp"`
- **THEN** a `<line>` element is drawn diagonally from bottom-left to top-right of the numeral bounding box; no `<text>` with `#` is present

#### Scenario: Flat renders as a backslash line
- **WHEN** a note has `accidental: "flat"`
- **THEN** a `<line>` element is drawn diagonally from top-left to bottom-right of the numeral bounding box

#### Scenario: Natural renders as ♮ text
- **WHEN** a note has `accidental: "natural"`
- **THEN** a `<text>` element with `♮` appears centered above the numeral, not a diagonal line

#### Scenario: Dot renders in the slot to the right of the numeral
- **WHEN** a dotted quarter note is rendered
- **THEN** the augmentation dot `<circle>` x-center is within the dot tick slot (not immediately next to the numeral glyph)

#### Scenario: Articulation stacking — accent below fermata
- **WHEN** a note has `articulations: ["accent", "fermata"]`
- **THEN** the accent `>` appears lower (closer to the numeral) than the fermata symbol

---

### Requirement: Barline renderer — vertical lines across all visible parts

The barline renderer SHALL draw vertical `<line>` elements at measure boundaries. Each barline spans from the top of the first visible part row to the bottom of the last visible part row in that system.

- Normal barline: single `<line>`, stroke `#1a1a1a`, stroke-width `1`.
- Double barline: two parallel `<line>` elements, 2px apart, both stroke-width `1`.
- Final barline: thin `<line>` + thick `<line>` (stroke-width `3`), 3px apart.
- Repeat open (`|:`): thick line + thin line + two dots. Repeat close (`:|`): dots + thin line + thick line.
- Barlines are drawn at the end of each measure (at `measure_x + measure_width`).

Bar number boxes:
- A bordered rectangle with the measure number is drawn at the left of each system row, above the first part row, to the left of the part label area.
- Style: `fill: white`, `stroke: #1a1a1a`, `stroke-width: 0.75`. Text inside: `fontSize × 0.7`, fill `#1a1a1a`.
- Bar 1 is always shown. Subsequent system rows show their starting measure number (1-based).

#### Scenario: Normal barline is a single vertical line
- **WHEN** a measure has `barlineEnd: "normal"`
- **THEN** one `<line>` is drawn at the end of the measure

#### Scenario: Final barline is thin + thick
- **WHEN** a measure has `barlineEnd: "final"`
- **THEN** two `<line>` elements are drawn: one with stroke-width 1 and one with stroke-width 3

#### Scenario: Bar number box on first measure of each row
- **WHEN** a new system row begins
- **THEN** a `<rect>` + `<text>` combination appears at the left margin showing the measure number

---

### Requirement: Score header renderer — modality-aware key line

The score header SHALL appear above the first system row and render the following elements:

- **Title**: centered horizontally. Font: `EB Garamond`, size `fontSize × 2.2`, weight bold. Fill: `#1a1a1a`.
- **Subtitle**: centered, below title. Font size `fontSize × 1.1`, not bold.
- **Lyricist** (if not null): left-aligned below subtitle. Font size `fontSize × 0.85`.
- **Composer** (if not null): right-aligned, same baseline as lyricist. Format: `<composerLabel> <composer>` (if `composerLabel` is null, show only `composer`).
- **Arranger** (if not null): right-aligned, one line below composer. Font size `fontSize × 0.85`.
- **Key + Time + Tempo line**: left-aligned below the composer block. Format: `<modeLabel> = <tonic>  <numerator>/<denominator>  <tempoLabel> (♩= <bpm>)`. Font size `fontSize`. Where `<tempoLabel>` is omitted if `score.tempo.label` is null.

**Header key display algorithm:**
1. Resolve the major key tonic name from `score.keySignature` using the bidirectional lookup table.
2. If `score.tonicMode === "do"`: display `"Do = <major_tonic>"` (e.g., `"Do = G"`).
3. If `score.tonicMode === "la"`: compute the relative minor tonic (major tonic is 3 semitones above the minor tonic) and display `"La = <minor_tonic>"` (e.g., for C major → `"La = A"`).
4. Other `tonicMode` values: fall back to `"Do = <major_tonic>"` for M1.

This logic SHALL be implemented as a pure function `formatKeyLabel(keySignature: KeySignature, tonicMode: TonicMode): string` to enable reuse and future extension.

Footer text (if not null) is rendered at the bottom of the last page, centered. Font size `fontSize × 0.75`. Fill: `#555`.

#### Scenario: Title is centered
- **WHEN** the score has `title: "Indonesia Pusaka"`
- **THEN** a centered `<text>` element with that value appears in the header

#### Scenario: Do mode shows major tonic
- **WHEN** `keySignature = { type: "fifths", value: 1 }` and `tonicMode = "do"`
- **THEN** the header key line begins with `"Do = G"`

#### Scenario: La mode shows relative minor tonic
- **WHEN** `keySignature = { type: null, value: 0 }` (C major) and `tonicMode = "la"`
- **THEN** the header key line begins with `"La = A"`

#### Scenario: Header with no subtitle skips subtitle line
- **WHEN** `subtitle` is `null`
- **THEN** no subtitle `<text>` element is rendered and the spacing adjusts accordingly

---

### Requirement: Inline key change annotation — modality-aware format

When a measure has `keyChange` set to a non-null key string, the renderer SHALL display a modality-aware label above the measure, before the first note. Style: italic, font size `fontSize × 0.75`, fill `#1a1a1a`. Positioned at `measure_x`, `part_row_top_y − 4`.

**Format:** `(<modeLabel> = <tonic>)` computed using the same `formatKeyLabel` function as the header. Examples:
- `tonicMode = "do"`, key change to `"E"` → displays `(Do = E)`
- `tonicMode = "la"`, key change to `"Eb"` → displays `(La = C)`

#### Scenario: Key change label is modality-aware
- **WHEN** `score.tonicMode = "la"` and measure 5 has `keyChange: "Eb"`
- **THEN** the label above measure 5 reads `(La = C)` (C minor is the relative minor of Eb major)

#### Scenario: Key change label format matches header format
- **WHEN** both header and a key-change annotation reference the same key
- **THEN** both use the same `<modeLabel>` string for the same `tonicMode`

---

### Requirement: Part label rendering

Each **part** row SHALL have a part label at the left of each system row. The label is `part.name` (e.g., `"S"`, `"A"`, `"T"`, `"B"`, `"Dsc."`). Labels longer than 4 characters are truncated with an ellipsis in the display only (the full name is preserved in data).

Label style: font size `fontSize × 0.8`, fill `#1a1a1a`, vertically centered within the part row. A colored left border (2px, `part.color`) is drawn alongside each part row to identify it visually.

Parts with `visible: false` SHALL be omitted from rendering entirely (no row, no label, no barlines for that part).

#### Scenario: Hidden part has no row in the canvas
- **WHEN** a part has `visible: false`
- **THEN** no SVG elements for that part appear in the output

#### Scenario: Long part name is truncated in label
- **WHEN** a part has `name: "Descant"`
- **THEN** the label displays `"Desc…"` (max 4 chars + ellipsis) in the SVG text element

#### Scenario: Part color shown as left border
- **WHEN** a part has `color: "#4A90D9"`
- **THEN** a 2px vertical line or rect with fill/stroke `#4A90D9` appears at the left edge of that part's rows

---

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
