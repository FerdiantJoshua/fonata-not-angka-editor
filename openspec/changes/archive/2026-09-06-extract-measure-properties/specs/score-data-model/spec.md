## MODIFIED Requirements

### Requirement: Canonical Score type hierarchy

The system SHALL define all score data types in `src/model/types.ts` as the single source of truth. These types are exported from `src/model/index.ts` and imported by all other modules. No other file shall define competing score data types.

The Part/Voice terminology SHALL follow MusicXML: `Part` = a staff/instrument row (Soprano, Alto, etc.); `voice` = sub-voice number within a Part (MusicXML `<voice>` element).

Measure-level attributes that are score-wide by nature — barline, meter change, key change, and multi-rest collapse state — SHALL be stored once per measure index on the `Score`, not once per `Part`. See the "Measure properties are a score-wide single source" Requirement below.

The canonical types are:

```typescript
type Duration = "whole" | "half" | "quarter" | "eighth" | "sixteenth" | "thirtysecond"
// Invariant (see "Tuplet-only whole/half" Requirement below):
//   - duration ∈ {"whole", "half"} requires Note.tuplet !== null
//   - duration ∈ {"quarter", "eighth", "sixteenth", "thirtysecond"} is always allowed
// The invariant applies uniformly to Note.type values "note" | "rest" | "dot".
type Accidental = "sharp" | "flat" | "natural"
type ArticulationMark = "accent" | "staccato" | "fermata"
type AnnotationType = "dynamic" | "text" | "modulationCue" | "tempoChange" | "hairpin" | "navigation"
type BarlineType = "normal" | "double" | "final" | "repeatOpen" | "repeatClose"
type DynamicValue = "pp" | "p" | "mp" | "mf" | "f" | "ff" | "sfz"
type LayoutMode = "onePerRow"
type PageSize = "A4" | "Letter" | "A3"

// Key signature: circle-of-fifths position (MusicXML <fifths> concept)
interface KeySignature {
  type: "fifths" | "fourths" | null  // null = C (no accidentals)
  value: number                       // 0 for C, 1-6 for keys with accidentals
}

// Tonal mode: which scale degree is "home" for display purposes.
// Controls score header prefix: "Do = C", "La = A", etc.
// v1 implements "do" and "la". Others reserved for future extension.
type TonicMode = "do" | "la" | "sol" | "mi" | "re" | "fa" | "ti"

// Mid-score key change carried on a MeasureProperty. The tonic mode is part of the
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
  version: string                        // ".notangka" format version, e.g. "2.0"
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
  measureProperties: MeasureProperty[]   // one entry per measure index; length is the authoritative measure count
  layoutMode: LayoutMode
  measuresPerRow: number             // maximum measures per row (layout may use fewer)
  lineBreaks: number[]               // sorted measure indices with forced line breaks
  pageBreaks: number[]               // sorted measure indices with forced page breaks; implies a row break too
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
  hideEmptyVerses: boolean | null        // per-row: hide a verse with no syllable on any note in that row. false = show all (default for new parts). null only appears transiently on read of a pre-1.3 file — normalizeHideEmptyVerses (src/io/migrations.ts) maps it to true before the score is used, so mutations and renderers never see null.
}

// A bar's note content for one part. Position in Part.measures IS the measure index —
// there is no `index` field to fall out of sync with it.
interface Measure {
  notes: Note[]
}

// Score-wide attributes of one measure index, shared by every part at that index.
// Position in Score.measureProperties IS the measure index.
interface MeasureProperty {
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
  endNoteId: string | null               // non-null = span annotation (e.g. hairpin) from noteId to endNoteId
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
  pageSize: PageSize                     // printed page geometry, default "A4"
  showBarNumbers: boolean                // default true
}

// Stored in localStorage only — not in the .notangka file
interface UserViewState {
  zoom: number                           // default 1.0
  viewMode: "page" | "pageless"          // default "page"
}
```

> **M6 change:** `Part.sharedLyricsWith` has been removed. Shared lyrics (S→A, T→B carrier convention) will not be implemented — the same printed result is achieved by entering lyrics only under the preferred carrier part. Previously persisted scores containing the field load unchanged; the extra key is ignored.

> **select-mode-editing-and-layout-fixes change:** `keyChange` was previously `string | null` (the key name alone); it is now the `KeyChange` object so each key change carries its own `tonicMode`. Persisted scores saved with the string shape are normalized during the 1.4 → 2.0 migration, which is the last point at which the pre-2.0 shape is in hand. All renderers and mutations assume the object shape thereafter.

> **extract-measure-properties change:** `Measure` previously carried `index`, `barlineEnd`, `timeSignatureChange`, `keyChange`, `collapsed`, and `collapseGroupSize` alongside `notes`, duplicated identically across every part. The five attribute fields moved to `Score.measureProperties`; `index` was dropped as a denormalization of array position. This delta also corrects pre-existing drift in this type block, which had not been updated for `Score.pageBreaks`, `Annotation.endNoteId`, the `hairpin`/`navigation` annotation types, `ScoreDisplaySettings.pageSize`/`showBarNumbers`, or `UserViewState.viewMode`.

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
- **THEN** it has `version: "2.0"`, `displaySettings` fully populated to defaults, `measureProperties` with one entry per measure, and `lineBreaks: []`, `pageBreaks: []`, `slurs: []`, `annotations: []`

#### Scenario: No sharedLyricsWith anywhere
- **WHEN** searching the model, App, and demo score for `sharedLyricsWith`
- **THEN** no occurrence exists, and constructing a `Part` requires no shared-lyrics field

#### Scenario: Stale persisted score loads cleanly
- **WHEN** a localStorage score saved before M6 (containing `sharedLyricsWith`) is hydrated
- **THEN** the score loads without error and the extra key has no effect

#### Scenario: Key change carries its own tonic mode
- **WHEN** a measure's property entry carries `keyChange: { key: "Eb", tonicMode: "la" }`
- **THEN** the change is self-contained — `Score.tonicMode` is not consulted or modified for that change's display

#### Scenario: Legacy string keyChange is normalized at hydration
- **WHEN** a persisted score at version 1.4 or earlier, whose measure has `keyChange: "Db"` (pre-change string shape), is loaded with `score.tonicMode: "do"`
- **THEN** the 1.4 → 2.0 migration produces `measureProperties[i].keyChange === { key: "Db", tonicMode: "do" }` and no error is thrown

#### Scenario: Measure carries only notes
- **WHEN** any code inspects a `Measure`
- **THEN** `notes` is its only field — there is no `index`, `barlineEnd`, `timeSignatureChange`, `keyChange`, `collapsed`, or `collapseGroupSize` on it

#### Scenario: Measure index is array position
- **WHEN** measures are inserted, deleted, or reordered within a part
- **THEN** no index field is repaired afterwards, because a measure's index is its position in `Part.measures`

## ADDED Requirements

### Requirement: Measure properties are a score-wide single source

Barline, meter change, key change, and multi-rest collapse state SHALL be stored exactly once per measure index, in `Score.measureProperties`, and SHALL NOT be duplicated onto any `Part`. Every reader SHALL consult `Score.measureProperties[i]`; no reader may derive these values from a particular part.

`Score.measureProperties.length` SHALL equal the measure count of every part. It is the authoritative measure count for the score.

This length invariant SHALL hold after **every** action that produces a score, including actions that replace the score wholesale rather than mutating it — New Score, file open, and localStorage hydration. An action that rebuilds `Score.parts` SHALL rebuild `Score.measureProperties` to match, and SHALL NOT allow the previous score's entries to survive into the new one.

This makes cross-part divergence of these attributes unrepresentable, replacing an invariant that was previously maintained by convention — each writer fanning out across every part, and each reader trusting `score.parts[0]`.

#### Scenario: A property is stored once, not per part
- **WHEN** a key change is set at measure 9 of a four-part score
- **THEN** exactly one value is written, at `score.measureProperties[9].keyChange`, and no `Part` is modified

#### Scenario: Every part observes the same measure properties
- **WHEN** any part is consulted for the barline, meter change, key change, or collapse state at measure 9
- **THEN** the answer comes from `score.measureProperties[9]` and is identical regardless of which part prompted the question

#### Scenario: Hidden first part does not change what is read
- **WHEN** `score.parts[0]` is hidden (`visible: false`) and the score is laid out
- **THEN** measure properties render identically to when it is visible, because no reader selects a part to read them from

#### Scenario: Measure count comes from the property list
- **WHEN** code needs the number of measures in the score
- **THEN** it reads `score.measureProperties.length` rather than the measure count of any particular part

#### Scenario: New Score resets measure properties

- **WHEN** the user creates a new 16-measure score while the current score has 40 measures carrying key changes, meter changes, non-default barlines, and a collapsed block
- **THEN** the resulting score has exactly 16 default `measureProperties` entries — no key change, no meter change, `barlineEnd` per the new score's own structure, `collapsed: false`, `collapseGroupSize: null` — and none of the previous score's entries survive

#### Scenario: New Score satisfies the length invariant

- **WHEN** a new score is created with any measure count from the New Score dialog
- **THEN** `measureProperties.length` equals that count and equals every part's measure count, so the score saves without a validation issue

#### Scenario: Adding a part copies no measure attributes
- **WHEN** a new part is added to a score that has key changes, meter changes, and collapsed blocks
- **THEN** the new part receives only rest-filled measures, and all four attribute kinds continue to apply to it because they were never per-part
