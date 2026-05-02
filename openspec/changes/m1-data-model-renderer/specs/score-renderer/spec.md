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
  cursorPosition: { voiceId: string; measureIndex: number; noteIndex: number } | null
  onNoteClick: (voiceId: string, measureIndex: number, noteId: string) => void
}
```

In M1, `selectedNoteId` and `cursorPosition` are always `null` and `onNoteClick` is always a no-op. These props are included in the interface now so M2 doesn't require a prop signature change.

#### Scenario: Same score renders identically on re-render
- **WHEN** `ScoreCanvas` is rendered twice with the same `score` prop
- **THEN** the SVG output is identical (no random IDs, no timestamps in SVG elements)

#### Scenario: No internal state
- **WHEN** `ScoreCanvas` is inspected at runtime
- **THEN** it has no `useState` or `useReducer` hooks

---

### Requirement: Rendering pipeline — five passes in order

The renderer SHALL execute five passes in this order, using the output of each pass as input to the next:

1. **Layout pass** → produces `LayoutPlan`
2. **Note draw pass** → renders numerals, octave dots, accidentals, articulations; outputs `NoteLayout[]`
3. **Overline pass** → renders overlines using `NoteLayout[]` (see overline-algorithm spec)
4. **Barline pass** → renders vertical barlines across all voices for each measure boundary
5. **Header pass** → renders score title, subtitle, composer/lyricist/arranger, tempo, key

These passes are implemented as pure functions called within the component body. They write SVG elements into separate `<g>` (group) elements for visual layering.

#### Scenario: Overlines always appear above note numerals visually
- **WHEN** the SVG is rendered
- **THEN** the overline `<g>` element appears after the note `<g>` element in the SVG DOM (later = higher z-order in SVG)

---

### Requirement: Layout engine — beat-column grid

The layout engine SHALL compute `LayoutPlan` — the horizontal and vertical position of every note cell in the score.

**`LayoutPlan` structure:**
```typescript
interface LayoutPlan {
  rows: RowLayout[]
}

interface RowLayout {
  rowIndex: number
  y: number                        // top of first voice row in this system row
  measures: MeasureLayout[]
}

interface MeasureLayout {
  measureIndex: number
  x: number                        // left edge of the measure content (after voice label + barline)
  width: number                    // total measure width
  beatColumns: BeatColumn[]        // one per beat slot, in order
}

interface BeatColumn {
  beatSlot: number                 // 0-based 32nd-note slot at which this column starts
  x: number                       // x offset from measure left edge
  width: number                   // width of this beat column
}
```

**Beat column width algorithm:**
1. For each measure, build a map: `beatSlot → max(note_natural_width)` across all voices.
2. A note's `natural_width` = `base_note_width + accidental_extra + dotted_extra`, where:
   - `base_note_width` = `font_size × 0.9` (approximately the numeral glyph width)
   - `accidental_extra` = `font_size × 0.4` if accidental is present, else 0
   - `dotted_extra` = `font_size × 0.25` if dotted
3. Beat column x-offset accumulates left to right: `col[i].x = sum of col[0..i-1].width + measure_left_padding`.
4. Measure total width = `sum of all beat column widths + measure_left_padding + measure_right_padding`.
5. Minimum measure width = `4 × base_note_width` (a measure is never narrower than 4 note slots even if empty).

**Row assignment:** Measures are assigned to rows using `score.measuresPerRow` as the target. Each row starts with a new system (voice labels + bar number box on the left).

#### Scenario: Beat alignment across two voices
- **WHEN** voice 1 has [quarter, quarter, quarter, quarter] and voice 2 has [half, eighth, eighth, eighth, eighth] in the same 4/4 measure
- **THEN** beat 1 of voice 1 (the first quarter) and beat 1 of voice 2 (the start of the half note) share the same x position; beat 3 of voice 1 and beat 3 of voice 2 also align

#### Scenario: Measure width expands to fit widest beat
- **WHEN** voice 1 has a sharp-accidental note on beat 2 that needs extra horizontal space
- **THEN** the beat-2 column is wide enough for the accidental, and voice 2's beat-2 note is right-padded with the same column width even if it has no accidental

---

### Requirement: Note draw pass — numeral, octave dots, accidentals, articulations

For each note in each voice, the note draw pass SHALL render:

1. **Numeral**: SVG `<text>` element showing the degree (1–7) or `0` for rest. Font: `EB Garamond`, size = `ScoreDisplaySettings.fontSize`. Fill: `#1a1a1a`. Baseline-aligned to the voice row's note baseline.

2. **Octave dots**: SVG `<circle>` elements.
   - One dot above the numeral for `octave = +1`. Two dots (side by side or stacked) for `octave = +2`.
   - One dot below for `octave = -1`. Two dots for `octave = -2`.
   - Dot radius: `2px`. Fill: `#1a1a1a`.
   - Dot y-position above: `numeral_top_y - 3` (center). Below: `numeral_bottom_y + 3` (center).
   - Two dots above: both at `numeral_top_y - 3`, spaced `5px` apart horizontally, centered on the numeral.

3. **Accidental**: SVG `<text>` element immediately to the right of the numeral. Characters: `#` (sharp), `b` (flat), `♮` (natural). Font size: `fontSize × 0.65`. Fill: `#1a1a1a`. Baseline raised slightly (`dy="-0.3em"`).

4. **Articulations** (from `note.articulations`):
   - `accent` (`>`): SVG `<text>` `>` character centered above the note, at `numeral_top_y - 8`. Font size: `fontSize × 0.8`.
   - `staccato` (dot): SVG `<circle>` radius `2px`, centered above the numeral, at `numeral_top_y - 6`.
   - `fermata`: SVG `<text>` `𝄐` (U+1D110) centered above the note, at `numeral_top_y - 10`. Font size: `fontSize`.
   - Multiple articulations stack upward in the listed order (accent lowest, fermata highest).

5. **Tie arc**: If `note.tied = true`, draw a thin cubic Bézier arc from the right edge of this note to the left edge of the next note (or across the barline to the next measure). Arc bulges downward (`control points below the baseline`). Stroke: `#1a1a1a`, stroke-width: `1`.

#### Scenario: Degree 5 renders numeral "5"
- **WHEN** a note has `degree: 5`
- **THEN** an SVG `<text>` element with content `"5"` is present in the output

#### Scenario: Rest renders numeral "0"
- **WHEN** a note has `type: "rest"`
- **THEN** an SVG `<text>` element with content `"0"` is present (degree is irrelevant for rests)

#### Scenario: Octave +2 renders two dots above
- **WHEN** a note has `octave: 2`
- **THEN** two `<circle>` elements appear above the numeral

#### Scenario: Accidental renders to the right of numeral
- **WHEN** a note has `accidental: "sharp"`
- **THEN** a `<text>` element with `#` appears to the right of the numeral, smaller in size

#### Scenario: Articulation stacking — accent below fermata
- **WHEN** a note has `articulations: ["accent", "fermata"]`
- **THEN** the accent `>` appears lower (closer to the numeral) than the fermata symbol

---

### Requirement: Barline renderer — vertical lines across all visible voices

The barline renderer SHALL draw vertical `<line>` elements at measure boundaries. Each barline spans from the top of the first visible voice row to the bottom of the last visible voice row in that system.

- Normal barline: single `<line>`, stroke `#1a1a1a`, stroke-width `1`.
- Double barline: two parallel `<line>` elements, 2px apart, both stroke-width `1`.
- Final barline: thin `<line>` + thick `<line>` (stroke-width `3`), 3px apart.
- Repeat open (`|:`): thick line + thin line + two dots. Repeat close (`:|`): dots + thin line + thick line.
- Barlines are drawn at the end of each measure (at `measure_x + measure_width`).

Bar number boxes:
- A bordered rectangle with the measure number is drawn at the left of each system row, above the first voice row, to the left of the voice label area.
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

### Requirement: Score header renderer

The score header SHALL appear above the first system row and render the following elements:

- **Title**: centered horizontally. Font: `EB Garamond`, size `fontSize × 2.2`, weight bold. Fill: `#1a1a1a`.
- **Subtitle**: centered, below title. Font size `fontSize × 1.1`, not bold.
- **Lyricist** (if not null): left-aligned below subtitle. Font size `fontSize × 0.85`. Format: `<lyricist value>`.
- **Composer** (if not null): right-aligned, same baseline as lyricist. Format: `<composerLabel> <composer>` (if `composerLabel` is null, show only `composer`).
- **Arranger** (if not null): right-aligned, one line below composer. Font size `fontSize × 0.85`. Format: `<arranger>`.
- **Key + Time + Tempo line**: left-aligned below the composer block. Format: `Do = <key>  <numerator>/<denominator>  <tempoLabel> (♩= <bpm>)`. Font size `fontSize`.

Footer text (if not null) is rendered at the bottom of the last page, centered. Font size `fontSize × 0.75`. Fill: `#555`.

#### Scenario: Title is centered
- **WHEN** the score has `title: "Indonesia Pusaka"`
- **THEN** a centered `<text>` element with that value appears in the header

#### Scenario: Composer and lyricist on same baseline
- **WHEN** both `composer` and `lyricist` are set
- **THEN** the composer text is right-aligned and lyricist is left-aligned, both at the same y coordinate

#### Scenario: Header with no subtitle skips subtitle line
- **WHEN** `subtitle` is `null`
- **THEN** no subtitle `<text>` element is rendered and the spacing adjusts accordingly

---

### Requirement: Inline key change annotation

When a measure has `keyChange` set to a non-null key string, the renderer SHALL display a `(Do = <key>)` label above the measure, before the first note. Style: italic, font size `fontSize × 0.75`, fill `#1a1a1a`. Positioned at `measure_x`, `voice_row_top_y - 4`.

#### Scenario: Key change label appears at the correct measure
- **WHEN** measure 5 has `keyChange: "Eb"`
- **THEN** the text `(Do = Eb)` appears above the start of measure 5 on the canvas

---

### Requirement: Voice label rendering

Each voice row SHALL have a voice label at the left of each system row. The label is the `voice.name` string (e.g., `"S"`, `"A"`, `"T"`, `"B"`, `"Dsc."`). Labels longer than 4 characters are truncated with an ellipsis in the display only (the full name is preserved in data).

Label style: font size `fontSize × 0.8`, fill `#1a1a1a`, vertically centered within the voice row. A colored left border (2px, `voice.color`) is drawn alongside each voice row to identify it visually.

Voices with `visible: false` SHALL be omitted from rendering entirely (no row, no label, no barlines for that voice).

#### Scenario: Hidden voice has no row in the canvas
- **WHEN** a voice has `visible: false`
- **THEN** no SVG elements for that voice appear in the output

#### Scenario: Long voice name is truncated in label
- **WHEN** a voice has `name: "Descant"`
- **THEN** the label displays `"Desc…"` (max 4 chars + ellipsis) in the SVG text element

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
