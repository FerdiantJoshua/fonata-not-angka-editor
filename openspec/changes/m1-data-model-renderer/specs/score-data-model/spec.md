## ADDED Requirements

### Requirement: Canonical Score type hierarchy

The system SHALL define all score data types in `src/model/types.ts` as the single source of truth. These types are exported from `src/model/index.ts` and imported by all other modules. No other file shall define competing score data types.

The Part/Voice terminology SHALL follow MusicXML: `Part` = a staff/instrument row (Soprano, Alto, etc.); `voice` = sub-voice number within a Part (MusicXML `<voice>` element).

The canonical types are:

```typescript
type Duration = "whole" | "half" | "quarter" | "eighth" | "sixteenth" | "thirtysecond"
type Accidental = "sharp" | "flat" | "natural"
type ArticulationMark = "accent" | "staccato" | "fermata"
type AnnotationType = "dynamic" | "text" | "keyChange" | "modulationCue" | "tempoChange"
type BarlineType = "normal" | "double" | "final" | "repeatOpen" | "repeatClose"
type DynamicValue = "pp" | "p" | "mp" | "mf" | "f" | "ff" | "sfz"
type LayoutMode = "onePerRow"

// Key signature: circle-of-fifths position (MusicXML <fifths> concept, split into direction + magnitude)
interface KeySignature {
  type: "fifths" | "fourths" | null  // null = C (no accidentals)
  value: number                       // 0 for C, 1-6 for keys with accidentals
}

// Tonal mode: which scale degree is "home" for display purposes.
// Controls score header prefix: "Do = C", "La = A", "Sol = G", etc.
// v1 implements "do" and "la". Others are data-model-reserved for future extension.
type TonicMode = "do" | "la" | "sol" | "mi" | "re" | "fa" | "ti"

// Bidirectional key name mapping (keyed by type+value, values are major tonic names):
// null/0→"C"  fifths/1→"G"  fifths/2→"D"  fifths/3→"A"  fifths/4→"E"  fifths/5→"B"  fifths/6→"F#"
// fourths/1→"F"  fourths/2→"Bb"  fourths/3→"Eb"  fourths/4→"Ab"  fourths/5→"Db"  fourths/6→"Gb"
// Both directions (name→KeySignature and KeySignature→name) MUST be exported as constants.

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
  keySignature: KeySignature             // replaces `key: string`
  tonicMode: TonicMode                   // replaces the implied "Do = ..." convention
  timeSignature: { numerator: number; denominator: number }
  tempo: { bpm: number; label: string | null }
  parts: Part[]                          // replaces `voices: Voice[]`
  layoutMode: LayoutMode
  measuresPerRow: number
  lineBreaks: number[]                   // sorted array of measure indices with forced line breaks
  slurs: Slur[]
  annotations: Annotation[]
  displaySettings: ScoreDisplaySettings
  createdAt: string
  updatedAt: string
}

interface Part {                         // renamed from Voice
  id: string
  name: string                           // e.g. "S", "A", "T", "B", "Dsc."
  color: string                          // hex color for left-border indicator and UI panels
  visible: boolean                       // false = hidden from canvas and print output
  measures: Measure[]
  lyricLines: LyricLine[]
  sharedLyricsWith: string | null        // partId of the part whose lyrics this part displays
}

interface Measure {
  index: number
  notes: Note[]
  barlineEnd: BarlineType
  timeSignatureChange: { numerator: number; denominator: number } | null
  keyChange: string | null               // new key at this measure, expressed as tonic name e.g. "E"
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
  voice: number                          // 1-based voice within the part (default 1)
  tuplet: {
    type: "duplet" | "triplet" | "quadruplet" | "quintuplet" | "sextuplet" | "septuplet"
    position: "start" | "middle" | "end"
    ratio: { actual: number; normal: number }  // e.g. triplet = { actual: 3, normal: 2 }
  } | null
  articulations: ArticulationMark[]
}

interface Slur {
  id: string
  partId: string                         // replaces voiceId
  startNoteId: string
  endNoteId: string
  direction: "above" | "below"
}

interface Annotation {
  id: string
  partId: string | null                  // replaces voiceId; null = above all parts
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
  lineSpacing: number                    // extra gap between part rows in px, default 6
  voiceRowHeight: number                 // part row height in px, default 32
  voiceLabelWidth: number                // part label column width in px, default 28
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

#### Scenario: `parts` replaces `voices` throughout
- **WHEN** code accesses the list of Soprano/Alto/etc. rows
- **THEN** it reads `score.parts`, not `score.voices`

#### Scenario: KeySignature maps bidirectionally
- **WHEN** `keySignatureToName({ type: "fifths", value: 1 })` is called
- **THEN** it returns `"G"`

#### Scenario: KeySignature maps bidirectionally (reverse)
- **WHEN** `nameToKeySignature("Bb")` is called
- **THEN** it returns `{ type: "fourths", value: 2 }`

#### Scenario: C has type null
- **WHEN** the score key is C major
- **THEN** `score.keySignature` equals `{ type: null, value: 0 }`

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

### Requirement: Note has voice field for sub-part splits

`Note.voice: number` SHALL be a 1-based integer defaulting to 1. It represents the MusicXML `<voice>` concept — which sub-voice within a Part this note belongs to. In typical scores, all notes have `voice: 1`. When a Part divides (e.g., Soprano splits into S1 and S2 for several measures), notes use `voice: 1` (S1) and `voice: 2` (S2) on the same Part — no new Part is required.

M1 renderer renders `voice: 1` only. Notes with `voice > 1` are ignored in M1.

#### Scenario: Default voice is 1
- **WHEN** a new Note is created without specifying voice
- **THEN** `note.voice === 1`

#### Scenario: Voice 2 note is valid in data model
- **WHEN** two notes in the same measure have `voice: 1` and `voice: 2`
- **THEN** TypeScript accepts both without error

---

### Requirement: Note tuplet expanded to duplet through septuplet

The `Note.tuplet` field SHALL support all tuplet types from duplet to septuplet, with a `ratio` field that encodes the actual time modification:

| Type | ratio.actual | ratio.normal | Common description |
|---|---|---|---|
| duplet | 2 | 3 | 2 in the space of 3 |
| triplet | 3 | 2 | 3 in the space of 2 |
| quadruplet | 4 | 3 | 4 in the space of 3 |
| quintuplet | 5 | 4 | 5 in the space of 4 |
| sextuplet | 6 | 4 | 6 in the space of 4 |
| septuplet | 7 | 4 | 7 in the space of 4 |

Tick duration of a tuplet note = `base_duration_ticks × ratio.normal / ratio.actual`.

#### Scenario: Triplet ratio is 3:2
- **WHEN** a note has `tuplet: { type: "triplet", position: "start", ratio: { actual: 3, normal: 2 } }`
- **THEN** its tick duration = `quarter_ticks × 2/3 = division × 2/3`

#### Scenario: Septuplet ratio is 7:4
- **WHEN** a note has `tuplet: { type: "septuplet", ratio: { actual: 7, normal: 4 } }`
- **THEN** its tick duration = `quarter_ticks × 4/7`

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
- **WHEN** an `mf` dynamic is placed at the start of bar 5 on the Soprano part
- **THEN** `Score.annotations` contains one entry with `type: "dynamic"`, `value: "mf"`, `measureIndex: 4` (0-based), `partId: <soprano-id>`, and `noteId` pointing to the first note of that measure

#### Scenario: Global tempo change annotation
- **WHEN** a tempo annotation `rit.` appears above all parts
- **THEN** `Score.annotations` contains an entry with `partId: null`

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

A hardcoded demo score SHALL be defined in `src/model/demo-score.ts` and exported as `DEMO_SCORE: Score`. It SHALL include at minimum:

- All six note durations (whole, half, quarter, eighth, sixteenth, thirtysecond)
- Dotted notes (dotted quarter, dotted eighth)
- Octave up (1 and 2 dots above) and octave down (1 dot below)
- All three accidentals (sharp, flat, natural)
- All three articulations (accent, staccato, fermata)
- All four barline types (normal, double, final, one of repeatOpen/repeatClose)
- At least **three** tied note pairs
- At least one key change annotation
- At least **three** text annotations (e.g., `cresc.`, `unis.`, `rit.`)
- At least **three** dynamic annotations (e.g., `p`, `mf`, `f`)
- At least two parts (e.g., Soprano and Alto)
- Mixed-duration beat groups for overline testing (dotted eighth + sixteenth)
- **Four** tuplet groups:
  1. Triplet on a single beat
  2. Triplet spanning more than 2 beats (cross-beat)
  3. Quintuplet on a single beat
  4. Septuplet spanning 3 beats
- `version: "1.0"`, `keySignature`, `tonicMode`, `parts` (not `voices`)
- All `Slur` objects in `Score.slurs` (not on Note), all annotations in `Score.annotations`

#### Scenario: Demo score has no TypeScript type errors
- **WHEN** the demo score is compiled
- **THEN** TypeScript reports zero errors

#### Scenario: Demo score is version "1.0"
- **WHEN** `DEMO_SCORE.version` is read
- **THEN** the value is `"1.0"`

#### Scenario: Demo score contains four tuplet groups
- **WHEN** `DEMO_SCORE.parts` is searched for notes with `tuplet !== null`
- **THEN** at least four distinct tuplet groups (each with position "start", "middle", "end" notes) are found

#### Scenario: Demo score uses `parts` not `voices`
- **WHEN** `DEMO_SCORE` is inspected
- **THEN** `DEMO_SCORE.parts` exists and `DEMO_SCORE.voices` does not
