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

---

### Requirement: Dot is a fully independent Note type — no "dotted note" concept in the data model

The data model SHALL have no concept of a "dotted note". A dot is a `type: "dot"` Note with its own `duration` field, sitting in `Part.measures[i].notes` like any other note. The dot extends the preceding note's musical duration by exactly the dot's own duration; there is no formula coupling the two. A traditional dotted quarter happens to be representable as `[{ type: "note", duration: "quarter" }, { type: "dot", duration: "eighth" }]`, but the data layer does not enforce or assume the `dot.duration === preceding.duration / 2` relationship.

The `Note.type` field SHALL include `"dot"` in its union. The `Note.dotted` boolean field SHALL NOT exist.

**Dot duration:** A dot's `duration` is any valid `Duration` value, independent of the preceding note. There is no mapping table.

**Rendering:** A dot note renders as a small `<circle>` (radius 2px, fill `#1a1a1a`) centered in its TickSlot. It produces no numeral and no accidentals. Its overline count is determined by its `duration` field using the same mapping as all other notes (e.g., a dot with `duration: "eighth"` has `overlineCount = 1`).

**Lyrics:** A dot note can carry a syllable. Common values are `-` and `_`, but `Syllable.text` accepts any string (same as a note's lyric). Dots participate in melisma `_` extender behavior. The dot's TickSlot widens to fit its syllable using the same `max(slotMinWidth, lyric_syllable_width)` formula as note slots — see `score-renderer` spec.

**Validation rules:**
- A dot note SHALL NOT appear at position 0 in a measure's notes array (no preceding note exists).
- A dot note SHALL NOT appear immediately after a `type: "rest"` note.
- A dot note MAY appear immediately after another dot note. This is required to represent double-dotted (and triple-dotted) notes — e.g., a double-dotted minim is `[half, dot quarter, dot eighth]`.
- The editor enforces the first two rules via keyboard input guards. The renderer renders the dot circle as-is for any input — it does not override invalid positions with rest style.

**Keyboard input:** Pressing `.` inserts a dot note immediately after the current note, carrying the **currently-active duration** (the same sticky duration mode used for `1`–`7` note input). The dot's duration is NOT auto-computed from the preceding note.

**MusicXML round-trip:** The MusicXML serializer is the only layer that recognizes the standard "dotted note" pattern.
- **Export.** A maximal run `[base, dot1, dot2, ...]` whose dot durations form the canonical halving sequence (`base.duration/2`, `base.duration/4`, ...) is serialized as a single `<note>` with N `<dot/>` elements (handles dotted, double-dotted, triple-dotted). Any non-canonical run is serialized as a chain of tied `<note>` elements instead — preserving the user's intended durations without inventing non-standard `<dot/>` semantics.
- **Import.** A `<note>` with N `<dot/>` is split into `[base, dot d/2, dot d/4, ..., dot d/(2^N)]`. Tied note chains are imported as-is and never re-coalesced into dot patterns.

#### Scenario: Standard dotted quarter = base note + dot note, both independent
- **WHEN** a measure contains the equivalent of a dotted quarter note
- **THEN** `measure.notes` contains two entries: `{ type: "note", duration: "quarter" }` followed by `{ type: "dot", duration: "eighth" }`, with the dot's `duration` stored as a plain field — no formula or runtime derivation

#### Scenario: Double-dotted minim is three independent notes
- **WHEN** a measure contains a double-dotted minim
- **THEN** `measure.notes` contains three entries: `{ type: "note", duration: "half" }`, `{ type: "dot", duration: "quarter" }`, `{ type: "dot", duration: "eighth" }`

#### Scenario: Non-standard dot duration is valid
- **WHEN** a measure contains `{ type: "note", duration: "quarter" }` followed by `{ type: "dot", duration: "sixteenth" }`
- **THEN** the data model accepts both notes without error — the dot's `duration` does not need to be half the preceding note's `duration`

#### Scenario: Dot note has no degree
- **WHEN** a Note has `type: "dot"`
- **THEN** `note.degree` is `null` and the renderer draws a circle, not a numeral

#### Scenario: Dot at position 0 is invalid — editor prevents creation
- **WHEN** the user tries to insert a dot note at the start of an empty measure
- **THEN** the editor rejects the input

#### Scenario: Dot after rest is invalid — editor prevents creation
- **WHEN** the user tries to insert a dot note immediately after a rest note via keyboard
- **THEN** the editor rejects the input; the renderer draws whatever is in the data model as-is (dot circle) without any override

#### Scenario: Dot after dot is allowed
- **WHEN** the user inserts a second dot note immediately after a first dot note
- **THEN** the editor accepts the input; the data model stores them as two independent `type: "dot"` Note objects in sequence

#### Scenario: Dot inserted with currently-active duration
- **WHEN** the active duration mode is `eighth` and the user presses `.` after a quarter note
- **THEN** the inserted dot has `duration: "eighth"` (matching the active mode), NOT `duration: "sixteenth"` because of any "half the preceding" rule

#### Scenario: Dot can carry a syllable
- **WHEN** a dot note has a syllable `"_"` in a lyric line
- **THEN** the dot's `Syllable` entry is stored under the dot's `noteId` in `LyricLine.syllables`, identically to how a note's syllable is stored

#### Scenario: No `dotted` field on Note
- **WHEN** TypeScript compiles code that accesses `note.dotted`
- **THEN** a type error is emitted — the field does not exist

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

### Requirement: Tuplet uses ratio only — no type enum

`Note.tuplet` SHALL use only `position` and `ratio` — the `type` enum (`"duplet" | "triplet" | ...`) is REMOVED. The bracket numeral displayed above the group = `ratio.actual`.

```typescript
tuplet: {
  position: "start" | "middle" | "end"
  ratio: { actual: number; normal: number }
} | null
```

**Standard ratios** applied by keyboard shortcuts:
| Shortcut | actual | normal | Common description |
|---|---|---|---|
| Ctrl+2 | 2 | 3 | 2 in the space of 3 |
| Ctrl+3 | 3 | 2 | 3 in the space of 2 |
| Ctrl+4 | 4 | 3 | 4 in the space of 3 |
| Ctrl+5 | 5 | 4 | 5 in the space of 4 |
| Ctrl+6 | 6 | 4 | 6 in the space of 4 |
| Ctrl+7 | 7 | 4 | 7 in the space of 4 |

**Septuplet across 3 beats:** `{ actual: 7, normal: 6 }` — 7 notes in the space of 6 eighth notes (= 3 quarter beats).

The layout engine computes tick duration as: `baseDuration_ticks × normal / actual`. The display bracket numeral is `ratio.actual`.

#### Scenario: Triplet has no type field
- **WHEN** a note has `tuplet: { position: "start", ratio: { actual: 3, normal: 2 } }`
- **THEN** TypeScript accepts it without error and there is no `type` field required

#### Scenario: Bracket numeral from ratio.actual
- **WHEN** a tuplet group has `ratio.actual = 5`
- **THEN** the rendered bracket shows the numeral `5`

#### Scenario: Septuplet ratio on 3 beat is 7:4
- **WHEN** a note has `tuplet: { ratio: { actual: 7, normal: 4 } }`
- **THEN** its tick duration = `baseDuration_ticks × 4/7`

#### Scenario: Septuplet across 3 beats
- **WHEN** a note has `tuplet: { ratio: { actual: 7, normal: 6 } }`
- **THEN** its tick duration = `baseDuration_ticks × 6/7`

---

### Requirement: Articulations stored as array, not separate booleans

`Note.articulations: ArticulationMark[]`. An empty array means no articulations.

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
- **THEN** `Score.slurs` is `[]`

---

### Requirement: Annotations stored at Score level

`Score.annotations: Annotation[]`. No `dynamic` or `textAbove` on Note.

#### Scenario: Dynamic marking on a specific note
- **WHEN** an `mf` dynamic is placed at the start of bar 5
- **THEN** `Score.annotations` has `{ type: "dynamic", value: "mf", measureIndex: 4, partId: <id> , noteId: <id>}`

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
- **THEN** there is no `zoom` field — zoom lives only in `UserViewState` in localStorage

---

### Requirement: Demo score exercises all rendering features

A hardcoded demo score SHALL be defined in `src/model/demo-score.ts` and exported as `DEMO_SCORE: Score`. It SHALL include at minimum:

- All six note durations (whole, half, quarter, eighth, sixteenth, thirtysecond)
- Standard dotted-pattern notes represented as `[note, dot]` pairs (dotted quarter, dotted eighth)
- At least one **double-dotted** note represented as `[note, dot, dot]` (e.g., double-dotted minim: `[half, dot quarter, dot eighth]`) — exercises the dot-after-dot path
- At least one dot note carrying a syllable (`-` or `_`) on the Soprano lyric line — exercises the dot-slot lyric width path
- Octave up (1 and 2 dots above) and octave down (1 dot below)
- All three accidentals (sharp, flat, natural)
- All three articulations (accent, staccato, fermata)
- All four barline types (normal, double, final, both of repeatOpen/repeatClose)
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
