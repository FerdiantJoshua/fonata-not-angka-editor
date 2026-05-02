## ADDED Requirements

### Requirement: Canonical Score type hierarchy

The system SHALL define all score data types in `src/model/types.ts` as the single source of truth. These types are exported from `src/model/index.ts` and imported by all other modules. No other file shall define competing score data types.

The canonical types are (from spec §4.3):

```typescript
type Duration = "whole" | "half" | "quarter" | "eighth" | "sixteenth" | "thirtysecond"
type Accidental = "sharp" | "flat" | "natural"
type ArticulationMark = "accent" | "staccato" | "fermata"
type AnnotationType = "dynamic" | "text" | "keyChange" | "modulationCue" | "tempoChange"
type BarlineType = "normal" | "double" | "final" | "repeatOpen" | "repeatClose"
type DynamicValue = "pp" | "p" | "mp" | "mf" | "f" | "ff" | "sfz"
type LayoutMode = "onePerRow"

interface Score {
  id: string
  version: string                        // ".notangka" format version, e.g. "1.0"
  title: string
  subtitle: string | null
  composer: string | null
  composerLabel: string | null           // free-form attribution prefix
  lyricist: string | null
  arranger: string | null
  footerText: string | null
  key: string                            // tonic, e.g. "C", "Eb"
  timeSignature: { numerator: number; denominator: number }
  tempo: { bpm: number; label: string | null }
  voices: Voice[]
  layoutMode: LayoutMode
  measuresPerRow: number
  lineBreaks: number[]                   // measure indices where a forced line break precedes
  slurs: Slur[]
  annotations: Annotation[]
  displaySettings: ScoreDisplaySettings
  createdAt: string
  updatedAt: string
}

interface Voice {
  id: string
  name: string
  color: string                          // hex color for UI indicators
  visible: boolean
  measures: Measure[]
  lyricLines: LyricLine[]
  sharedLyricsWith: string | null        // voice ID whose lyrics this voice displays
}

interface Measure {
  index: number
  notes: Note[]
  barlineEnd: BarlineType
  timeSignatureChange: { numerator: number; denominator: number } | null
  keyChange: string | null
  collapsed: boolean
  collapseGroupSize: number | null
}

interface Note {
  id: string
  type: "note" | "rest"
  degree: 1 | 2 | 3 | 4 | 5 | 6 | 7 | null
  octave: number                         // 0 = reference, +1 = dot above, -1 = dot below
  accidental: Accidental | null
  duration: Duration
  dotted: boolean
  tied: boolean
  tuplet: { type: "triplet" | "quintuplet"; position: "start" | "middle" | "end" } | null
  articulations: ArticulationMark[]
}

interface Slur {
  id: string
  voiceId: string
  startNoteId: string
  endNoteId: string
  direction: "above" | "below"
}

interface Annotation {
  id: string
  voiceId: string | null
  measureIndex: number
  noteId: string | null
  type: AnnotationType
  value: string
  italic: boolean
}

interface LyricLine {
  verseNumber: number
  syllables: Record<string, Syllable>    // noteId → Syllable (Map serializes to Record in JSON)
}

interface Syllable {
  text: string
  connector: "hyphen" | "extend" | "none"
}

interface ScoreDisplaySettings {
  fontSize: number                       // base numeral size in px, default 16
  lineSpacing: number                    // extra gap between voice rows in px, default 6
  voiceRowHeight: number                 // voice row height in px, default 32
  voiceLabelWidth: number                // voice label column width in px, default 28
  margins: { top: number; right: number; bottom: number; left: number }  // in mm
}

// Stored in localStorage only — not in the .notangka file
interface UserViewState {
  zoom: number                           // default 1.0
}
```

#### Scenario: Model file is the single import source
- **WHEN** any component or module needs a score data type
- **THEN** it imports from `src/model` (or `src/model/index.ts`), never from `App.tsx` or any other file

#### Scenario: All fields are present in a freshly constructed Score
- **WHEN** a new Score is created programmatically
- **THEN** it has all required fields including `version: "1.0"`, `displaySettings` with all sub-fields populated to defaults, and `lineBreaks: []`, `slurs: []`, `annotations: []`

---

### Requirement: Note duration values cover whole through 32nd

The `Duration` type SHALL include exactly six values: `"whole"`, `"half"`, `"quarter"`, `"eighth"`, `"sixteenth"`, `"thirtysecond"`. No other duration values are valid.

#### Scenario: All six duration values are assignable
- **WHEN** a Note is created with any of the six duration strings
- **THEN** TypeScript accepts it without error

#### Scenario: Invalid duration is rejected at compile time
- **WHEN** code assigns `"sixtyFourth"` or `"quarter-note"` to `Note.duration`
- **THEN** TypeScript emits a type error

---

### Requirement: Articulations stored as array, not separate booleans

The `Note.articulations` field SHALL be an array of `ArticulationMark` values. The fields `accent`, `staccato`, and `fermata` as separate booleans SHALL NOT exist on the Note interface. An empty array means no articulations.

#### Scenario: Note with multiple articulations
- **WHEN** a Note has both accent and staccato
- **THEN** `note.articulations` equals `["accent", "staccato"]`

#### Scenario: Note with no articulations
- **WHEN** a Note has no articulations applied
- **THEN** `note.articulations` equals `[]`

---

### Requirement: Slurs stored at Score level, not on Note

Slurs SHALL be stored in `Score.slurs: Slur[]`. The `Note` interface SHALL NOT have `slurStart`, `slurEnd`, or `slurPosition` fields. A slur is identified by its `startNoteId` and `endNoteId` which reference Note UUIDs.

#### Scenario: Slur connects notes across measures
- **WHEN** a slur spans from a note in measure 2 to a note in measure 4
- **THEN** a single `Slur` object in `Score.slurs` holds both `startNoteId` and `endNoteId`, spanning the measure boundary

#### Scenario: No slurs
- **WHEN** a score has no slurs
- **THEN** `Score.slurs` is an empty array `[]`

---

### Requirement: Annotations stored at Score level, not on Note

All dynamics, text annotations, key changes, and modulation cues SHALL be stored in `Score.annotations: Annotation[]`. The `Note` interface SHALL NOT have `dynamic` or `textAbove` fields.

Each annotation is anchored by `measureIndex` and optionally `noteId` for precise horizontal positioning.

#### Scenario: Dynamic marking on a specific note
- **WHEN** an `mf` dynamic is placed at the start of bar 5 on the Soprano voice
- **THEN** `Score.annotations` contains one entry with `type: "dynamic"`, `value: "mf"`, `measureIndex: 4` (0-based), `voiceId: <soprano-id>`, and `noteId` pointing to the first note of that measure

#### Scenario: Global tempo change annotation
- **WHEN** a tempo annotation `rit.` appears above all voices
- **THEN** `Score.annotations` contains an entry with `voiceId: null`

---

### Requirement: Line breaks stored as array on Score, not on Measure

Forced line breaks SHALL be stored in `Score.lineBreaks: number[]` — a sorted array of measure indices (0-based) where a line break is forced **before** that measure. The `Measure` interface SHALL NOT have a `lineBreakAfter` field.

#### Scenario: Forced break before measure 8
- **WHEN** the user forces a line break before measure 8
- **THEN** `Score.lineBreaks` contains `8`

#### Scenario: No forced line breaks
- **WHEN** no forced line breaks have been set
- **THEN** `Score.lineBreaks` is an empty array `[]`

---

### Requirement: ScoreDisplaySettings captures per-score print settings

`Score.displaySettings: ScoreDisplaySettings` SHALL exist and hold all settings that affect the printed/PDF layout of the score. It is persisted in the `.notangka` file.

Default values:
- `fontSize`: 16
- `lineSpacing`: 6
- `voiceRowHeight`: 32
- `voiceLabelWidth`: 28
- `margins`: `{ top: 15, right: 15, bottom: 15, left: 15 }` (in mm)

#### Scenario: Display settings persist with the file
- **WHEN** a score is saved to `.notangka` and reloaded
- **THEN** `displaySettings` values are preserved unchanged

#### Scenario: Zoom is NOT in the file
- **WHEN** a score file is inspected
- **THEN** there is no `zoom` field in the JSON — zoom lives only in `UserViewState` in localStorage

---

### Requirement: Demo score exercises all rendering features

A hardcoded demo score SHALL be defined in `src/model/demo-score.ts` and exported as `DEMO_SCORE: Score`. It SHALL include at least one example of each of the following:

- All six note durations (whole, half, quarter, eighth, sixteenth, thirtysecond)
- Dotted notes (dotted quarter, dotted eighth)
- Octave up (1 and 2 dots above) and octave down (1 dot below)
- All three accidentals (sharp, flat, natural)
- All three articulations (accent, staccato, fermata)
- All four barline types (normal, double, final, repeatClose or repeatOpen)
- At least one tied note pair
- At least one key change annotation
- At least one text annotation (e.g., `cresc.`)
- At least one dynamic annotation (e.g., `mf`)
- At least two voices (e.g., Soprano and Alto)
- Mixed-duration beat groups for overline algorithm testing (dotted eighth + sixteenth)
- One tuplet group (triplet)

#### Scenario: Demo score has no TypeScript type errors
- **WHEN** the demo score is compiled
- **THEN** TypeScript reports zero errors

#### Scenario: Demo score is version "1.0"
- **WHEN** `DEMO_SCORE.version` is read
- **THEN** the value is `"1.0"`
