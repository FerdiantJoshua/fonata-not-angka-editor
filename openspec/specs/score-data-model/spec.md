# score-data-model Specification

## Purpose
TBD - created by archiving change m1-data-model-renderer. Update Purpose after archive.

## Requirements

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

### Requirement: Dot is a fully independent Note type — no "dotted note" concept in the data model

The data model SHALL have no concept of a "dotted note". A dot is a `type: "dot"` Note with its own `duration` field, sitting in `Part.measures[i].notes` like any other note. The dot extends the preceding note's musical duration by exactly the dot's own duration; there is no formula coupling the two. A traditional dotted quarter happens to be representable as `[{ type: "note", duration: "quarter" }, { type: "dot", duration: "eighth" }]`, but the data layer does not enforce or assume the `dot.duration === preceding.duration / 2` relationship.

The `Note.type` field SHALL include `"dot"` in its union. The `Note.dotted` boolean field SHALL NOT exist.

**Dot duration:** A dot's `duration` is any valid `Duration` value, independent of the preceding note. There is no mapping table.

**Rendering:** A dot note renders as a small `<circle>` (radius 2px, fill `#1a1a1a`) centered in its TickSlot. It produces no numeral and no accidentals. Its overline count is determined by its `duration` field using the same mapping as all other notes (e.g., a dot with `duration: "eighth"` has `overlineCount = 1`).

**Lyrics:** A dot note can carry a syllable. Common values are `-` and `_`, but `Syllable.text` accepts any string (same as a note's lyric). Dots participate in melisma `_` extender behavior. The dot's TickSlot widens to fit its syllable using the same `max(slotMinWidth, lyric_syllable_width)` formula as note slots — see `score-renderer` spec.

**Validation rules:**
- A dot note SHALL NOT appear at position 0 in a measure's notes array (no preceding note exists).
- A dot note SHALL NOT appear immediately after a `type: "rest"` note.
- A dot note MAY appear immediately after another dot note. This is required for two cases: (1) representing double-dotted and triple-dotted notes — e.g., a double-dotted quarter is `[note quarter, dot eighth, dot sixteenth]`; (2) representing musical half/whole durations as `[note quarter, dot quarter, ...]` runs (see the no-whole-no-half Duration rule).
- The editor enforces the first two rules via keyboard input guards. The renderer renders the dot circle as-is for any input — it does not override invalid positions with rest style.

**Keyboard input:** Pressing `.` inserts a dot note immediately after the current note, carrying the **currently-active duration** (the same sticky duration mode used for `1`–`7` note input). The dot's duration is NOT auto-computed from the preceding note.

**MusicXML round-trip:** The MusicXML serializer is the only layer that recognizes the standard "dotted note" pattern.
- **Export.** A maximal run `[base, dot1, dot2, ...]` whose dot durations form the canonical halving sequence (`base.duration/2`, `base.duration/4`, ...) is serialized as a single `<note>` with N `<dot/>` elements (handles dotted, double-dotted, triple-dotted). Any non-canonical run is serialized as a chain of tied `<note>` elements instead — preserving the user's intended durations without inventing non-standard `<dot/>` semantics.
- **Import.** A `<note>` with N `<dot/>` is split into `[base, dot d/2, dot d/4, ..., dot d/(2^N)]`. Tied note chains are imported as-is and never re-coalesced into dot patterns.

#### Scenario: Standard dotted quarter = base note + dot note, both independent
- **WHEN** a measure contains the equivalent of a dotted quarter note
- **THEN** `measure.notes` contains two entries: `{ type: "note", duration: "quarter" }` followed by `{ type: "dot", duration: "eighth" }`, with the dot's `duration` stored as a plain field — no formula or runtime derivation

#### Scenario: Double-dotted quarter is three independent notes
- **WHEN** a measure contains a double-dotted quarter (Western-equivalent total = 1.75 quarters)
- **THEN** `measure.notes` contains three entries: `{ type: "note", duration: "quarter" }`, `{ type: "dot", duration: "eighth" }`, `{ type: "dot", duration: "sixteenth" }` — the dot-after-dot path is exercised, and no `duration: "half"` is required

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

### Requirement: `whole` and `half` durations are tuplet-only

The `Duration` type SHALL include all six values: `"whole"`, `"half"`, `"quarter"`, `"eighth"`, `"sixteenth"`, `"thirtysecond"`. However, `"whole"` and `"half"` are constrained by a runtime invariant: a Note SHALL have `duration ∈ { "whole", "half" }` **only when** `Note.tuplet !== null`. For non-tuplet notes (`Note.tuplet === null`), `Note.duration` SHALL be one of `"quarter"`, `"eighth"`, `"sixteenth"`, `"thirtysecond"`.

The invariant applies uniformly to all three `Note.type` values:
- `type: "note"` and `type: "rest"`: whole/half allowed only inside a tuplet group; outside a tuplet, those musical durations are stored as quarter-plus-dots (notes) or quarter-rest sequences (rests).
- `type: "dot"`: whole/half allowed only inside a tuplet group (same rule). In practice a dot inside a tuplet rarely uses whole/half, but it is permitted.

The not angka notation system has no whole-note or half-note glyph. Outside a tuplet, a half note is rendered `1 .` and stored as `[note quarter, dot quarter]`; a whole note is rendered `1 . . .` and stored as `[note quarter, dot quarter, dot quarter, dot quarter]`. Inside a tuplet, half/whole notes ARE used directly because they are needed to round-trip MusicXML tuplet constructs (e.g., a half-note triplet — 3 half-notes in the time of 2 — must store `duration: "half"` to import/export correctly).

The renderer SHALL render `whole` and `half` durations identically to `quarter` (numeral, no overline) — there is no separate glyph. The tuplet bracket above the group is the only visual distinguisher.

The editor MAY accept whole/half input keystrokes (`Shift+1`, `Shift+2`) as UI affordances. Outside a tuplet (the typical case during initial entry), the editor MUST atomically expand the input into a quarter-plus-dots run (notes) or a quarter-rest sequence (rests) before storing — see product spec §3.4. When a tuplet modifier is later applied to such an expanded run, the editor MUST coalesce each `[note quarter, dot quarter]` pair (or higher-order halving run) back into a single `Note` with `duration: "half"` (or `"whole"`) carrying the tuplet field — see product spec §3.4 *Tuplet input flow*.

#### Scenario: All six duration values are assignable to the type
- **WHEN** a Note is created with any of `"whole"`, `"half"`, `"quarter"`, `"eighth"`, `"sixteenth"`, `"thirtysecond"` AND the appropriate `tuplet` value
- **THEN** TypeScript accepts it without error

#### Scenario: Other invalid duration values are rejected at compile time
- **WHEN** code assigns `"sixtyFourth"` or `"quarter-note"` to `Note.duration`
- **THEN** TypeScript emits a type error

#### Scenario: Non-tuplet whole/half is invalid at runtime
- **WHEN** a Note has `duration: "half"` and `tuplet: null`
- **THEN** the data-model validator rejects the Note (returns an error/invalid state); the editor input guard prevents creating it; the demo score MUST NOT contain such an entry

#### Scenario: Tuplet whole/half is valid at runtime
- **WHEN** a Note has `duration: "half"` and `tuplet: { position: "start", ratio: { actual: 3, normal: 2 } }`
- **THEN** the data model accepts the Note — this is a half-note triplet member

#### Scenario: A musical half note (non-tuplet) is stored as quarter + quarter-dot
- **WHEN** the editor receives `Shift+2` then `5` (insert a half note on degree 5) outside any tuplet
- **THEN** the data model stores the run `[{ type: "note", degree: 5, duration: "quarter", tuplet: null }, { type: "dot", duration: "quarter", tuplet: null }]` — there is no Note with `duration: "half"`

#### Scenario: A musical whole note (non-tuplet) is stored as quarter + 3× quarter-dot
- **WHEN** the editor receives `Shift+1` then `5` (insert a whole note on degree 5) outside any tuplet
- **THEN** the data model stores `[note quarter (degree 5), dot quarter, dot quarter, dot quarter]` — four entries totalling 4 quarter-equivalents, all with `tuplet: null`, no `duration: "whole"` anywhere

#### Scenario: A half rest is stored as two quarter rests
- **WHEN** the editor receives `Shift+2` then `0` (insert a half rest)
- **THEN** the data model stores `[{ type: "rest", duration: "quarter" }, { type: "rest", duration: "quarter" }]` — two quarter rests, no dots, no Note with `duration: "half"`

#### Scenario: A whole rest is stored as four quarter rests
- **WHEN** the editor receives `Shift+1` then `0` (insert a whole rest)
- **THEN** the data model stores four `{ type: "rest", duration: "quarter" }` entries

#### Scenario: A half-note triplet stores three half-tuplet notes after coalescing
- **WHEN** the editor inserts 3 half-notes via `Shift+2` then 3 pitch keys (producing 6 entries: 3× `[note quarter, dot quarter]` pairs), then `Ctrl+3` is pressed with the 6 entries selected
- **THEN** the data model coalesces each pair into one Note with `duration: "half"` and `tuplet: { ratio: { actual: 3, normal: 2 }, position: "start" | "middle" | "end" }`; the result is 3 `Note` objects in `measure.notes`, all with `duration: "half"`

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

`Note.articulations` SHALL be `ArticulationMark[]`. An empty array means no articulations.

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

`Score.annotations` SHALL be `Annotation[]`. No `dynamic` or `textAbove` on Note. The
`AnnotationType` union SHALL be `"dynamic" | "text" | "modulationCue" | "tempoChange" | "hairpin" | "navigation" | "rehearsal"`. It SHALL
NOT include `"keyChange"`: key changes are measure-boundary events stored on `Measure.keyChange`,
not as free-floating, note-anchored annotations. A `"rehearsal"` annotation SHALL have `partId: null`,
`noteId: null` and `endNoteId: null`, and a value of 1 to 4 characters.

#### Scenario: Dynamic marking on a specific note
- **WHEN** an `mf` dynamic is placed at the start of bar 5
- **THEN** `Score.annotations` has `{ type: "dynamic", value: "mf", measureIndex: 4, partId: <id> , noteId: <id>}`

#### Scenario: Global tempo change annotation
- **WHEN** a tempo annotation `rit.` appears above all parts
- **THEN** `Score.annotations` contains an entry with `partId: null`

#### Scenario: Key change is not an annotation type
- **WHEN** a key change is set at a measure
- **THEN** it is stored on `Measure.keyChange` and `Score.annotations` contains no entry of type `keyChange` (no such `AnnotationType` value exists)

#### Scenario: Rehearsal mark is a measure-anchored annotation
- **WHEN** a rehearsal mark `A` is added at bar 9
- **THEN** `Score.annotations` has `{ type: "rehearsal", value: "A", measureIndex: 8, partId: null, noteId: null, endNoteId: null }`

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
- `pageSize`: `"A4"` — one of `"A4" | "Letter" | "A3"`. Controls printed page geometry.
- `showBarNumbers`: `true` — when false, bar number boxes are omitted from both the on-screen score and printed output.
- `showAllPartsOnFirstSystem`: `false` — when true, the first system row shows every visible part, even parts whose `hideWhenEmpty` flag would hide them there (see score-renderer).
- `lyricFontSize`: `null` — lyric text size in px. `null` means "follow the score font": the lyric size is `fontSize × 0.82`, so it keeps tracking the global font-size setting. A number sets the lyric size independently of `fontSize`.
- `showChords`: `true` — when false, chord symbols are omitted from both the on-screen score and printed output, and no chord band is reserved. The chords stay in `Score.chords`.

`pageSize` and `showBarNumbers` were introduced in format version `1.1` and are optional on read: a score saved at version `1.0` omits them and SHALL take the defaults above.

`showAllPartsOnFirstSystem` was introduced in format version `3.1` and is optional on read: a score saved at version `3.0` or earlier omits it and SHALL take the default above.

`lyricFontSize` was introduced in format version `3.3` and is optional on read: a score saved at version `3.2` or earlier omits it and SHALL take the default above, so its lyrics render at exactly the size they had before.

`showChords` was introduced in format version `3.8` and is optional on read: a score saved at version `3.7` or earlier omits it and SHALL take the default above.

#### Scenario: Display settings persist with the file
- **WHEN** a score is saved to `.notangka` and reloaded
- **THEN** `displaySettings` values are preserved unchanged

#### Scenario: Zoom is NOT in the file
- **WHEN** a score file is inspected
- **THEN** there is no `zoom` field — zoom lives only in `UserViewState` in localStorage

#### Scenario: Version 1.0 scores take defaults for the new fields
- **WHEN** a score saved at format version `1.0` is loaded
- **THEN** `pageSize` is `"A4"` and `showBarNumbers` is `true`

#### Scenario: New print fields survive a round-trip
- **WHEN** a score with `pageSize: "A3"` and `showBarNumbers: false` is saved and reloaded
- **THEN** both values are preserved unchanged

#### Scenario: Version 3.0 scores take the first-system default
- **WHEN** a score saved at format version `3.0` is loaded
- **THEN** `showAllPartsOnFirstSystem` is `false`

#### Scenario: Version 3.2 scores keep their lyric size
- **WHEN** a score saved at format version `3.2` is loaded
- **THEN** `lyricFontSize` is `null` and lyrics render at `fontSize × 0.82`

#### Scenario: Null lyric size follows the global font size
- **WHEN** `lyricFontSize` is `null` and the user changes `fontSize` from 16 to 20
- **THEN** the lyric text size changes from 13.12px to 16.4px

#### Scenario: Explicit lyric size is independent of the global font size
- **WHEN** `lyricFontSize` is 14 and the user changes `fontSize` from 16 to 20
- **THEN** lyric text stays at 14px and survives a save/reload unchanged

#### Scenario: Version 3.7 scores show chords
- **WHEN** a score saved at format version `3.7` is loaded
- **THEN** `showChords` is `true`

#### Scenario: Hidden chords survive a round-trip
- **WHEN** a score with `showChords: false` and two chords is saved and reloaded
- **THEN** `showChords` is still `false` and both chords are still in `Score.chords`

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

### Requirement: Page breaks stored as array on Score

Forced page breaks SHALL be stored in `Score.pageBreaks: number[]` — a sorted array of measure indices (0-based) where a page break is forced **before** that measure. This mirrors the existing `Score.lineBreaks` convention. The `Measure` interface SHALL NOT gain a page-break field.

A forced page break implies a row boundary: the measure it precedes SHALL begin a new system row as well as a new page.

#### Scenario: Forced page break before measure 17
- **WHEN** the user forces a page break before measure 17
- **THEN** `Score.pageBreaks` contains `17`

#### Scenario: No forced page breaks
- **WHEN** no forced page breaks have been set
- **THEN** `Score.pageBreaks` is an empty array `[]`

#### Scenario: A page break also breaks the row
- **WHEN** `Score.pageBreaks` contains `17` and measure 17 would otherwise sit mid-row
- **THEN** measure 17 starts a new row, and that row starts a new page

#### Scenario: Page breaks are independent of line breaks
- **WHEN** a measure index appears in `Score.lineBreaks` but not `Score.pageBreaks`
- **THEN** it starts a new row without starting a new page

---

### Requirement: Margins are stored in millimetres

`Score.displaySettings.margins` SHALL hold millimetre values. Consumers SHALL convert to rendering units at the point of use rather than treating the stored numbers as pixels.

The stored values and their defaults are unchanged by this requirement — only their interpretation is now enforced, matching what the field has always been documented to mean.

#### Scenario: Stored value is a millimetre measurement
- **WHEN** `margins.top` is 15
- **THEN** it denotes 15 millimetres, and rendering insets the content by that physical measurement

#### Scenario: Older scores are not rewritten
- **WHEN** a score saved before this change is loaded
- **THEN** its margin numbers are unchanged in the file and are interpreted as millimetres

---

### Requirement: Adding page breaks is an additive format change

Introducing `Score.pageBreaks` SHALL be an additive change under the `.notangka` versioning convention: the format's MINOR version increments, and a score saved at any earlier MINOR revision of the same MAJOR version SHALL load without a migration step, taking an empty array as its default.

#### Scenario: Older score loads with an empty default
- **WHEN** a score saved before `Score.pageBreaks` existed is loaded
- **THEN** it loads successfully and `Score.pageBreaks` is `[]`

#### Scenario: Version increments without a migration step
- **WHEN** this change ships
- **THEN** the format's MINOR version increases and no migration function is registered for it

#### Scenario: Newly saved scores carry the new version
- **WHEN** a score is saved after this change
- **THEN** its version field is the new current format version

### Requirement: Format version constant and MINOR-bump semantics

The application SHALL define a single current format version constant, and it SHALL be the only place the current `.notangka` format version is stated. Its value SHALL be `"3.11"`.

The `"MAJOR.MINOR"` convention (spec §3.18) SHALL have these enforceable consequences:

- A **MINOR** bump SHALL only ever add optional fields. A score at any older MINOR revision of the same MAJOR version SHALL load without a migration step, with newly added fields taking documented defaults.
- A **MAJOR** bump SHALL be reserved for a field being removed, renamed, or changed to an incompatible type, and SHALL require a registered migration step.
- Every score written by the application — to a file or to browser storage — SHALL carry this constant as its version.

#### Scenario: One source of truth for the version

- **WHEN** the format version is inspected anywhere in the application
- **THEN** it resolves to the single shared constant, not a literal repeated per call site

#### Scenario: Adding an optional field is a MINOR bump with no migration

- **WHEN** the format gains only new optional fields
- **THEN** the version's MINOR component increases and no migration step is registered for it

#### Scenario: Every written score carries the version

- **WHEN** a score is written to a file or to browser storage
- **THEN** its version field equals the current format version constant

#### Scenario: Part-hiding fields are a MINOR bump

- **WHEN** `Part.hideWhenEmpty` and `displaySettings.showAllPartsOnFirstSystem` are introduced
- **THEN** the version moves from `"3.0"` to `"3.1"` and no migration step is registered

#### Scenario: Change-label style fields are a MINOR bump

- **WHEN** the optional `italic` / `bold` fields on key changes and time signature changes are introduced
- **THEN** the version moves from `"3.5"` to `"3.6"` and no migration step is registered

#### Scenario: Split pitches are a MINOR bump

- **WHEN** the optional `Note.divisi` field is introduced
- **THEN** the version moves from `"3.6"` to `"3.7"` and no migration step is registered

#### Scenario: Chords and rehearsal marks are a MINOR bump

- **WHEN** `Score.chords`, `displaySettings.showChords` and the `"rehearsal"` annotation type are introduced
- **THEN** the version moves from `"3.7"` to `"3.8"` and no migration step is registered

#### Scenario: Mid-bar breaks are a MINOR bump

- **WHEN** the list of mid-bar breaks is introduced
- **THEN** the version moves from `"3.10"` to `"3.11"` and no migration step is registered

### Requirement: Measure properties are a score-wide single source

Barline, meter change, key change, multi-rest collapse state, and repeat marks SHALL be stored
exactly once per measure index, in `Score.measureProperties`, and SHALL NOT be duplicated onto any
`Part`. Every reader SHALL consult `Score.measureProperties[i]`; no reader may derive these values
from a particular part.

`MeasureProperty` SHALL carry, in addition to `barlineEnd`, `timeSignatureChange`, `keyChange`,
`collapsed`, and `collapseGroupSize`:

- `repeatStart: boolean` — the repeat opens at this measure's left edge
- `repeatEnd: boolean` — the repeat closes at this measure's right edge
- `repetitionCount: number | null` — total passes when `repeatEnd` is true; `null` means the
  conventional two and renders no label
- `partialLength: { numerator: number; denominator: number } | null` — this bar's expected
  length as a fraction of a whole note (e.g. `{2,4}` = two quarter beats), for a bar that is
  intentionally shorter than its time signature. `null` means the bar is expected to fill its
  effective time signature. A pickup is bar 0 with a non-null `partialLength` (see the anacrusis
  capability)

Volta brackets are deliberately **not** among these fields: a volta covers a measure range rather
than a single index, so it is stored as a span on the `Score` — see the "Volta spans are stored on
the Score" Requirement.

`Score.measureProperties.length` SHALL equal the measure count of every part. It is the
authoritative measure count for the score.

This length invariant SHALL hold after **every** action that produces a score, including actions
that replace the score wholesale rather than mutating it — New Score, file open, and localStorage
hydration. An action that rebuilds `Score.parts` SHALL rebuild `Score.measureProperties` to match,
and SHALL NOT allow the previous score's entries to survive into the new one. The same applies to
`Score.voltas`: an action that rebuilds the score SHALL reset it rather than let the previous
score's spans survive.

This makes cross-part divergence of these attributes unrepresentable, replacing an invariant that
was previously maintained by convention — each writer fanning out across every part, and each reader
trusting `score.parts[0]`.

#### Scenario: A property is stored once, not per part
- **WHEN** a key change is set at measure 9 of a four-part score
- **THEN** exactly one value is written, at `score.measureProperties[9].keyChange`, and no `Part` is modified

#### Scenario: A repeat mark is stored once, not per part
- **WHEN** `repeatEnd` is set at measure 9 of a four-part score
- **THEN** exactly one value is written, at `score.measureProperties[9].repeatEnd`, and no `Part` is modified

#### Scenario: Every part observes the same measure properties
- **WHEN** any part is consulted for the barline, meter change, key change, collapse state, or repeat marks at measure 9
- **THEN** the answer comes from `score.measureProperties[9]` and is identical regardless of which part prompted the question

#### Scenario: Hidden first part does not change what is read
- **WHEN** `score.parts[0]` is hidden (`visible: false`) and the score is laid out
- **THEN** measure properties render identically to when it is visible, because no reader selects a part to read them from

#### Scenario: Measure count comes from the property list
- **WHEN** code needs the number of measures in the score
- **THEN** it reads `score.measureProperties.length` rather than the measure count of any particular part

#### Scenario: New Score resets measure properties

- **WHEN** the user creates a new 16-measure score while the current score has 40 measures carrying key changes, meter changes, non-default barlines, repeat marks, and a collapsed block
- **THEN** the resulting score has exactly 16 default `measureProperties` entries — no key change, no meter change, `barlineEnd` per the new score's own structure, `collapsed: false`, `collapseGroupSize: null`, `repeatStart: false`, `repeatEnd: false`, `repetitionCount: null` — and none of the previous score's entries survive

#### Scenario: New Score resets voltas

- **WHEN** the user creates a new score while the current score carries volta brackets
- **THEN** the resulting score has `voltas: []`, and none of the previous score's spans survive

#### Scenario: New Score satisfies the length invariant

- **WHEN** a new score is created with any measure count from the New Score dialog
- **THEN** `measureProperties.length` equals that count and equals every part's measure count, so the score saves without a validation issue

#### Scenario: Adding a part copies no measure attributes
- **WHEN** a new part is added to a score that has key changes, meter changes, repeat marks, and collapsed blocks
- **THEN** the new part receives only rest-filled measures, and all attribute kinds continue to apply to it because they were never per-part

#### Scenario: partialLength defaults to a full bar
- **WHEN** a measure property entry is created by any mutation, New Score, or file load without the field
- **THEN** its `partialLength` is `null`

#### Scenario: partialLength travels with its bar
- **WHEN** bar 0 has `partialLength: {2,4}` and the user inserts a measure after bar 3
- **THEN** bar 0 still has `partialLength: {2,4}` and the inserted bar has `null`

### Requirement: Barline vocabulary carries no repeat values

`BarlineType` SHALL be `"normal" | "double" | "final" | "heavy" | "double-heavy"`.

`"repeatOpen"` and `"repeatClose"` SHALL be removed from it. A repeat is not a barline style: an
open repeat belongs at a measure's left edge while `barlineEnd` renders at its right, so encoding
one as a value of the other makes a wrong position representable. Repeats are booleans on the
measure property entry — see the repeat-structure capability.

This supersedes the `BarlineType` line in the "Canonical Score type hierarchy" Requirement's type
listing. No separate `barlineStart` field SHALL be introduced: the only start-of-measure mark with
semantic weight is the open repeat, and a section-opening double bar is already expressible as the
preceding measure's `barlineEnd`.

`Score.version` SHALL become `"3.0"` — a MAJOR bump, because removing enum values is breaking.

#### Scenario: Repeat values are not assignable
- **WHEN** any code or file attempts to set `barlineEnd` to `"repeatOpen"` or `"repeatClose"`
- **THEN** it is not a valid `BarlineType` value

#### Scenario: Extended end vocabulary is available
- **WHEN** a measure's `barlineEnd` is set to `"heavy"` or `"double-heavy"`
- **THEN** the value is valid and renders as its corresponding barline form

#### Scenario: No start-of-measure barline field exists
- **WHEN** the canonical types are inspected
- **THEN** `MeasureProperty` has no `barlineStart` field

### Requirement: Volta spans are stored on the Score

`Score` SHALL carry `voltas: Volta[]`, where a `Volta` is
`{ id: string; startIndex: number; endIndex: number; text: string }` with an inclusive measure
range.

Voltas SHALL live on the `Score`, not on any `Part` and not on `MeasureProperty`, for the same
reason `slurs`, `annotations`, `lineBreaks`, and `pageBreaks` do: a volta covers a measure range,
and this model stores per-index facts on the measure property entry while storing spans on the
score.

`Score.voltas` SHALL be an array with no ordering guarantee. Ranges SHALL NOT overlap, and
`startIndex` SHALL be less than or equal to `endIndex`.

#### Scenario: Voltas are score-level, not part-level
- **WHEN** a volta is created over measures 5-7 in a four-part score
- **THEN** exactly one entry is added to `score.voltas` and no `Part` is modified

#### Scenario: Voltas are not measure properties
- **WHEN** `MeasureProperty` is inspected
- **THEN** it carries no volta field, and volta membership is determined only by a range in `score.voltas`

#### Scenario: Empty by default
- **WHEN** a score is created with no repeat structure
- **THEN** `score.voltas` is an empty array, never null or undefined

### Requirement: Part carries a hide-when-empty flag

`Part` SHALL carry `hideWhenEmpty: boolean`. When it is `true`, the renderer omits that part from any row where the part is empty (see score-renderer). When it is `false`, the part renders in every row, as before.

- It is a plain boolean, never `null`. There is no earlier rendering to preserve, so a missing value always means `false`.
- It is independent of `visible` and of `hideEmptyVerses`.

#### Scenario: New parts default to false

- **WHEN** a part is created by `addPart` or by a new score
- **THEN** its `hideWhenEmpty` is `false`

#### Scenario: Flag is independent of visibility

- **WHEN** a part has `visible: false` and `hideWhenEmpty: true`
- **THEN** the part is omitted everywhere because it is not visible, and its `hideWhenEmpty` value is preserved unchanged for when it is made visible again

### Requirement: Key and meter changes carry an optional label style

A key change and a time signature change SHALL each accept two optional boolean fields, `italic` and `bold`, describing how that change's label is drawn. The fields SHALL be optional and SHALL stay absent when a file does not have them: loading and saving an older score SHALL NOT add them. Readers SHALL resolve an absent value through one shared rule with these defaults:

- key change: `italic` true, `bold` false
- time signature change: `italic` true, `bold` true

#### Scenario: Absent fields stay absent

- **WHEN** a score whose key change has no `italic` or `bold` is loaded and saved again
- **THEN** the saved key change still has neither field

#### Scenario: Defaults differ per kind

- **WHEN** a time signature change has no `bold` value
- **THEN** it resolves to bold, while a key change with no `bold` value resolves to not bold

#### Scenario: Stored values win

- **WHEN** a time signature change carries `bold: false`
- **THEN** it resolves to not bold

### Requirement: Note carries optional split pitches

A `Note` SHALL accept an optional `divisi` field: an ordered list of one or two split pitches. Each split pitch has a `degree` (`1`–`7`), an `octave` and an `accidental` (or none). The first entry is voice line 2, the second is voice line 3. The field SHALL be absent, not an empty list, when a note has no split pitches. It SHALL be allowed only on a note of type `"note"`.

A split pitch has no duration, tuplet, tie or id of its own. It is not a separate `Note` and does not count in the bar's length.

#### Scenario: Unsplit notes have no field

- **WHEN** a new note is created
- **THEN** it has no `divisi` field

#### Scenario: Removing the last split pitch removes the field

- **WHEN** a note's only split pitch is removed
- **THEN** the note has no `divisi` field, not an empty list

#### Scenario: Bar length ignores split pitches

- **WHEN** a quarter note carries two split pitches
- **THEN** it counts as one quarter in the bar's length

### Requirement: Split pitches are distinct from Note.voice

`Note.divisi` and `Note.voice` SHALL be independent. Split pitches always share their note's rhythm. `Note.voice` stays reserved for sub-voices with their own rhythm, and adding a split pitch SHALL NOT change any note's `voice`.

#### Scenario: Voice stays 1

- **WHEN** a split pitch is added to a note with `voice: 1`
- **THEN** the note still has `voice: 1` and no note with `voice: 2` is created

### Requirement: Chords are stored at Score level

`Score.chords` SHALL be a list of chord symbols, each `{ id, measureIndex, tickOffset, text }`, stored at Score level like `slurs`, `annotations` and `voltas`. A chord SHALL NOT be stored on a part, a measure or a note. `tickOffset` is a non-negative whole number of ticks from the measure's start, in the fixed chord tick unit: ticks per quarter note = the least common multiple of `DEFAULT_DIVISION` and every allowed tuplet size (2 to 11), which is 27720 today. It is derived from those constants, never written as a literal, and is independent of the measure's layout division. `text` is non-empty. No two chords share a `measureIndex` and `tickOffset`. `Score.chords` is optional on read and defaults to empty.

#### Scenario: Chord shape

- **WHEN** a chord `G7` is typed at the start of beat 3 of bar 5 in 4/4
- **THEN** `Score.chords` has `{ id: <id>, measureIndex: 4, tickOffset: 55440, text: "G7" }` (two quarter notes × 27720)

#### Scenario: Older score has no chords

- **WHEN** a score saved at format version `3.7` is loaded
- **THEN** `Score.chords` is empty

### Requirement: Tuplet size is limited to 2 to 11

A tuplet's `ratio.actual` SHALL be a whole number from 2 to 11. The bounds SHALL be defined once, as shared constants, and every place that needs them (file validation, the chord tick unit) SHALL read those constants. The editor's own tuplet entry (`Alt+2` to `Alt+7`) is unchanged: it stays inside the limit.

#### Scenario: Largest allowed tuplet

- **WHEN** a score holds an 11-tuplet
- **THEN** it is a valid score, and every note position in that measure is a whole number in the chord tick unit

#### Scenario: Chord unit follows the constants

- **WHEN** `DEFAULT_DIVISION` or the tuplet bounds change
- **THEN** the chord tick unit changes with them, with no other number to update
