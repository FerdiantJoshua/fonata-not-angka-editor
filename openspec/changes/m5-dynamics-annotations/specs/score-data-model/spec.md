## MODIFIED Requirements

### Requirement: Canonical Score type hierarchy

The system SHALL define all score data types in `src/model/types.ts` as the single source of truth. These types are exported from `src/model/index.ts` and imported by all other modules. No other file shall define competing score data types.

The Part/Voice terminology SHALL follow MusicXML: `Part` = a staff/instrument row (Soprano, Alto, etc.); `voice` = sub-voice number within a Part (MusicXML `<voice>` element).

The canonical types are:

```typescript
type Duration = "whole" | "half" | "quarter" | "eighth" | "sixteenth" | "thirtysecond"
// Invariant (see "Tuplet-only whole/half" Requirement below):
//   - duration ∈ {"whole", "half"} requires Note.tuplet !== null
//   - duration ∈ {"quarter", "eighth", "sixteenth", "thirtysecond"} is always allowed
// The invariant applies uniformly to Note.type values "note" | "rest" | "dot".
type Accidental = "sharp" | "flat" | "natural"
type ArticulationMark = "accent" | "staccato" | "fermata"
type AnnotationType = "dynamic" | "text" | "modulationCue" | "tempoChange"
type BarlineType = "normal" | "double" | "final" | "repeatOpen" | "repeatClose"
type DynamicValue = "pp" | "p" | "mp" | "mf" | "f" | "ff" | "sfz"
type LayoutMode = "onePerRow"

// Key signature: circle-of-fifths position (MusicXML <fifths> concept)
interface KeySignature {
  type: "fifths" | "fourths" | null  // null = C (no accidentals)
  value: number                       // 0 for C, 1-6 for keys with accidentals
}

// Tonal mode: which scale degree is "home" for display purposes.
// Controls score header prefix: "Do = C", "La = A", etc.
// v1 implements "do" and "la". Others reserved for future extension.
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
  keySignature: KeySignature
  tonicMode: TonicMode
  timeSignature: { numerator: number; denominator: number }
  tempo: { bpm: number; label: string | null }
  parts: Part[]                          // replaces `voices: Voice[]`
  layoutMode: LayoutMode
  measuresPerRow: number             // maximum measures per row (layout may use fewer)
  lineBreaks: number[]               // sorted measure indices with forced line breaks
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
  keyChange: string | null
  collapsed: boolean
  collapseGroupSize: number | null
}

interface Note {
  id: string
  type: "note" | "rest" | "dot"      // "dot" = independent dot note (no "dotted note" concept in the data model)
  degree: 1 | 2 | 3 | 4 | 5 | 6 | 7 | null  // null for rest and dot
  octave: number                     // irrelevant for dot and rest
  accidental: Accidental | null      // irrelevant for dot and rest
  duration: Duration                 // for "dot": the dot's own duration; independent of the preceding note (no formula)
  voice: number                      // 1-based voice within the part (default 1)
  tuplet: {
    position: "start" | "middle" | "end"
    ratio: { actual: number; normal: number }  // actual=notes in group, normal=beats they fill
                                               // e.g. triplet: {actual:3, normal:2}
                                               // septuplet over 3 beats: {actual:7, normal:6}
  } | null
  tied: boolean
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
- **THEN** it imports from `src/model`, never from `App.tsx` or any other file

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

#### Scenario: All fields present in a freshly constructed Score
- **WHEN** a new Score is created programmatically
- **THEN** it has `version: "1.0"`, `displaySettings` fully populated to defaults, and `lineBreaks: []`, `slurs: []`, `annotations: []`

### Requirement: Annotations stored at Score level

`Score.annotations` SHALL be `Annotation[]`. No `dynamic` or `textAbove` on Note. The
`AnnotationType` union SHALL be `"dynamic" | "text" | "modulationCue" | "tempoChange"`. It SHALL
NOT include `"keyChange"`: key changes are measure-boundary events stored on `Measure.keyChange`,
not as free-floating, note-anchored annotations.

#### Scenario: Dynamic marking on a specific note
- **WHEN** an `mf` dynamic is placed at the start of bar 5
- **THEN** `Score.annotations` has `{ type: "dynamic", value: "mf", measureIndex: 4, partId: <id> , noteId: <id>}`

#### Scenario: Global tempo change annotation
- **WHEN** a tempo annotation `rit.` appears above all parts
- **THEN** `Score.annotations` contains an entry with `partId: null`

#### Scenario: Key change is not an annotation type
- **WHEN** a key change is set at a measure
- **THEN** it is stored on `Measure.keyChange` and `Score.annotations` contains no entry of type `keyChange` (no such `AnnotationType` value exists)

### Requirement: Demo score exercises all rendering features

A hardcoded demo score SHALL be defined in `src/model/demo-score.ts` and exported as `DEMO_SCORE: Score`. It SHALL include at minimum:

- All four "always-allowed" note durations (`"quarter"`, `"eighth"`, `"sixteenth"`, `"thirtysecond"`) appearing on non-tuplet notes
- Standard dotted-pattern notes represented as `[note, dot]` pairs (dotted quarter as `[note quarter, dot eighth]`; dotted eighth as `[note eighth, dot sixteenth]`)
- At least one **double-dotted** note represented as `[note, dot, dot]` (e.g., double-dotted quarter: `[note quarter, dot eighth, dot sixteenth]`) — exercises the dot-after-dot path with non-quarter dot durations. (Note: this run cannot collapse to `<note><dot/><dot/>` on MusicXML export — the single-dot-max rule sends it to a tied chain instead.)
- At least one **musical half-note equivalent (non-tuplet)** as `[note quarter, dot quarter]` — exercises the dot-after-dot path with quarter-duration dots
- At least one **musical whole-note equivalent (non-tuplet)** as `[note quarter, dot quarter, dot quarter, dot quarter]` — exercises a long quarter-plus-dots run within a single measure (in 4/4)
- At least one **half-rest equivalent** as `[rest quarter, rest quarter]` and at least one **whole-rest equivalent** as 4× `rest quarter` — exercises the rest-expansion path (no dot-after-rest)
- At least one **half-note tuplet** (3 half-tuplet notes forming a half-note triplet, occupying 1 musical whole = 4 quarter-equivalents in 4/4): three `Note` objects with `duration: "half"`, `tuplet: { ratio: { actual: 3, normal: 2 }, position: "start" | "middle" | "end" }`. This is the **only** path by which `duration: "half"` appears in the demo score. Exercises the tuplet-only carve-out and the renderer's "render half/whole identically to quarter" rule.
- At least one dot note carrying a syllable (`-` or `_`) on the Soprano lyric line — exercises the dot-slot lyric width path
- Octave up (1 and 2 dots above) and octave down (1 dot below)
- All three accidentals (sharp, flat, natural)
- All three articulations (accent, staccato, fermata)
- All four barline types (normal, double, final, both of repeatOpen/repeatClose)
- At least **three** tied note pairs
- At least one key change on `Measure.keyChange` (NOT a `keyChange` annotation — that type no longer exists)
- At least **three** text annotations (e.g., `cresc.`, `unis.`, `rit.`)
- At least **three** dynamic annotations (e.g., `p`, `mf`, `f`)
- At least two parts (e.g., Soprano and Alto)
- Mixed-duration beat groups for overline testing (dotted eighth + sixteenth)
- **Five** tuplet groups:
  1. Triplet on a single beat (members likely `duration: "eighth"`)
  2. Triplet spanning more than 2 beats (cross-beat)
  3. Quintuplet on a single beat (members likely `duration: "sixteenth"`)
  4. Septuplet spanning 3 beats
  5. **Half-note triplet** — three `Note` objects with `duration: "half"` and `tuplet: { ratio: { actual: 3, normal: 2 }, position }`. This is the **only** path by which `duration: "half"` appears in the demo score, and exercises both the tuplet-only carve-out and the renderer's "render half identically to quarter" rule. (Listed both here and as a separate bullet above for emphasis — the same group satisfies both requirements.)
- `version: "1.0"`, `keySignature`, `tonicMode`, `parts` (not `voices`)
- All `Slur` objects in `Score.slurs` (not on Note), all annotations in `Score.annotations`
- No `Note.dotted` field anywhere in the demo score

#### Scenario: Demo score has no TypeScript type errors
- **WHEN** the demo score is compiled
- **THEN** TypeScript reports zero errors

#### Scenario: Demo score is version "1.0"
- **WHEN** `DEMO_SCORE.version` is read
- **THEN** the value is `"1.0"`

#### Scenario: Demo score uses ratio-only tuplets
- **WHEN** tuplet notes in DEMO_SCORE are inspected
- **THEN** every `note.tuplet` object has `position` and `ratio` fields, and NO `type` field

#### Scenario: Demo score dot notes are independent
- **WHEN** `DEMO_SCORE` is inspected for dotted-pattern notes
- **THEN** each appears as two or more consecutive Note objects (`type: "note"` followed by one or more `type: "dot"`), never as `dotted: true` on a single Note

#### Scenario: Demo score includes a double-dotted note
- **WHEN** `DEMO_SCORE` is inspected
- **THEN** at least one measure contains the sequence `[note, dot, dot]` with each dot carrying its own `duration` field

#### Scenario: Demo score includes a dot note with a syllable
- **WHEN** `DEMO_SCORE.parts[0].lyricLines[0].syllables` is inspected
- **THEN** at least one entry's key (`noteId`) corresponds to a Note with `type: "dot"`

#### Scenario: Demo score uses `parts` not `voices`
- **WHEN** `DEMO_SCORE` is inspected
- **THEN** `DEMO_SCORE.parts` exists and `DEMO_SCORE.voices` does not

#### Scenario: Demo score has no key change annotation
- **WHEN** `DEMO_SCORE.annotations` is inspected
- **THEN** no entry has `type: "keyChange"`, and the demo's key change is present on `Measure.keyChange` instead
