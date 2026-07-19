# score-data-model — Delta Spec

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

// Mid-score key change carried on a Measure. The tonic mode is part of the
// change itself — a key change never rewrites Score.tonicMode.
interface KeyChange {
  key: string          // major tonic name, e.g. "Db" (same vocabulary as the bidirectional key name mapping)
  tonicMode: TonicMode
}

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
}

interface Measure {
  index: number
  notes: Note[]
  barlineEnd: BarlineType
  timeSignatureChange: { numerator: number; denominator: number } | null
  keyChange: KeyChange | null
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

> **M6 change:** `Part.sharedLyricsWith` has been removed. Shared lyrics (S→A, T→B carrier convention) will not be implemented — the same printed result is achieved by entering lyrics only under the preferred carrier part. Previously persisted scores containing the field load unchanged; the extra key is ignored.

> **select-mode-editing-and-layout-fixes change:** `Measure.keyChange` was previously `string | null` (the key name alone); it is now the `KeyChange` object so each key change carries its own `tonicMode`. Persisted scores saved with the string shape SHALL be normalized once at localStorage hydration: a legacy string value `s` becomes `{ key: s, tonicMode: score.tonicMode }`. All renderers and mutations assume the object shape after hydration.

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

#### Scenario: No sharedLyricsWith anywhere
- **WHEN** searching the model, App, and demo score for `sharedLyricsWith`
- **THEN** no occurrence exists, and constructing a `Part` requires no shared-lyrics field

#### Scenario: Stale persisted score loads cleanly
- **WHEN** a localStorage score saved before M6 (containing `sharedLyricsWith`) is hydrated
- **THEN** the score loads without error and the extra key has no effect

#### Scenario: Key change carries its own tonic mode
- **WHEN** a measure carries `keyChange: { key: "Eb", tonicMode: "la" }`
- **THEN** the change is self-contained — `Score.tonicMode` is not consulted or modified for that change's display

#### Scenario: Legacy string keyChange is normalized at hydration
- **WHEN** a persisted score whose measure has `keyChange: "Db"` (pre-change string shape) is hydrated with `score.tonicMode: "do"`
- **THEN** the measure loads as `keyChange: { key: "Db", tonicMode: "do" }` and no error is thrown
