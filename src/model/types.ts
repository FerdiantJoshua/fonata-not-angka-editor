// Canonical score data types — single source of truth for all modules.
// Import from src/model (via src/model/index.ts), never from this file directly.

export type Duration = "whole" | "half" | "quarter" | "eighth" | "sixteenth" | "thirtysecond"
// Invariant: "whole" and "half" require Note.tuplet !== null.
// "quarter" | "eighth" | "sixteenth" | "thirtysecond" are always allowed.

export type Accidental = "sharp" | "flat" | "natural"
export type ArticulationMark = "accent" | "staccato" | "tenuto" | "fermata"
export type AnnotationType = "dynamic" | "text" | "modulationCue" | "tempoChange" | "hairpin" | "navigation" | "rehearsal"
export type BarlineType = "normal" | "double" | "final" | "heavy" | "double-heavy"
export type DynamicValue = "pp" | "p" | "mp" | "mf" | "f" | "ff" | "sfz"
export type LayoutMode = "onePerRow"

// Key signature: circle-of-fifths position (MusicXML <fifths> concept).
// null/0 = C (no accidentals); fifths = sharp direction; fourths = flat direction.
export interface KeySignature {
  type: "fifths" | "fourths" | null
  value: number
}

// Tonal mode: which scale degree is "home" for display purposes.
// Controls score header prefix: "Do = C", "La = A", etc.
// v1 implements "do" and "la". Others reserved.
export type TonicMode = "do" | "la" | "sol" | "mi" | "re" | "fa" | "ti"

// A line or page break inside a bar (v3.11). The bar stays whole; only its drawing is split.
export type MidBarBreakBarline = BarlineType | "none"

export interface MidBarBreak {
  measureIndex: number
  eighthOffset: number   // whole eighth notes from the bar's start, >= 1
  kind: "line" | "page"
  barline: MidBarBreakBarline   // drawn at the break
}

export interface Score {
  id: string
  version: string
  title: string
  subtitle: string | null
  composer: string | null
  lyricist: string | null
  arranger: string | null
  footerText: string | null
  keySignature: KeySignature
  tonicMode: TonicMode
  timeSignature: { numerator: number; denominator: number }
  tempo: { bpm: number; label: string | null }
  parts: Part[]
  measureProperties: MeasureProperty[]   // one entry per measure index; .length is the authoritative measure count
  layoutMode: LayoutMode
  measuresPerRow: number
  lineBreaks: number[]
  pageBreaks: number[]   // sorted measure indices (0-based) where a page break is forced before that measure — mirrors lineBreaks; implies a row break too
  midBarBreaks: MidBarBreak[]   // sorted by measureIndex, at most one per bar; v3.11
  slurs: Slur[]
  annotations: Annotation[]
  voltas: Volta[]
  chords: ChordSymbol[]   // one score-wide chord line; v3.8
  displaySettings: ScoreDisplaySettings
  createdAt: string
  updatedAt: string
}

export interface Part {
  id: string
  name: string
  color: string
  visible: boolean
  measures: Measure[]
  lyricLines: LyricLine[]
  // true = hide a verse in rows where it has no syllables. New parts: false. null (old file) → true on load, see normalizeHideEmptyVerses.
  hideEmptyVerses: boolean | null
  // true = hide this part in rows where it is empty (isPartEmptyInRange). Absent = false. v3.1.
  hideWhenEmpty: boolean
}

// A key change's tonic mode is localized to that change (not the whole score) —
// see setMeasureKeyChange / effectiveTonicMode. The pair is atomic: a key change
// without a mode is meaningless, so there is no separate sibling field.
export interface KeyChange {
  key: string        // new key at this measure, e.g. "E"
  tonicMode: TonicMode
  // Label style. Absent = the kind's default, see resolveChangeLabelStyle. v3.6.
  italic?: boolean
  bold?: boolean
}

// A bar's note content for one part. Position in Part.measures IS the measure index —
// there is no `index` field to fall out of sync with it.
export interface Measure {
  notes: Note[]
}

// Score-wide attributes of one measure index, shared by every part at that index.
// Position in Score.measureProperties IS the measure index.
export interface MeasureProperty {
  barlineEnd: BarlineType
  // italic / bold: label style only, absent = default. Never part of the effective meter.
  timeSignatureChange: { numerator: number; denominator: number; italic?: boolean; bold?: boolean } | null
  keyChange: KeyChange | null
  collapsed: boolean
  collapseGroupSize: number | null
  // repeatStart opens the repeat at this measure's LEFT edge; repeatEnd closes it at this
  // measure's RIGHT edge. Booleans instead of a barlineEnd value — see BarlineType history.
  repeatStart: boolean
  repeatEnd: boolean
  // Total play count (e.g. 3 renders "3x"). Only meaningful when repeatEnd is true;
  // inert and not editable otherwise. null = conventional two passes, no label.
  repetitionCount: number | null
  // Expected length when not a full bar, e.g. {2,4}. null = time signature. Bar 0 non-null = pickup.
  partialLength: { numerator: number; denominator: number } | null
}

// A 1st/2nd-ending bracket. Score-level span (like Slur/Annotation), not a per-measure
// flag — adjacent voltas (e.g. |1.--|2.--|) can't be told apart from contiguity alone.
export interface Volta {
  id: string
  startIndex: number   // inclusive measure index
  endIndex: number     // inclusive measure index, >= startIndex
  text: string         // freely editable; defaults to "1.", "2.", ... on creation
}

// A chord name on the score-wide chord line. Anchored to a beat position, never to a note or part.
// tickOffset: whole ticks from the measure's start, in CHORD_TICKS_PER_QUARTER units
// (fixed for the whole score, so adding or removing a tuplet never moves a chord).
// text: non-empty, stored as typed. One chord per (measureIndex, tickOffset).
export interface ChordSymbol {
  id: string
  measureIndex: number
  tickOffset: number
  text: string
}

// Extra pitch stacked on a host note (divisi). Rhythm, tie, slurs, articulations
// and lyrics come from the host note.
export interface DivisiPitch {
  degree: 1 | 2 | 3 | 4 | 5 | 6 | 7
  octave: number
  accidental: Accidental | null
}

export interface Note {
  id: string
  type: "note" | "rest" | "dot"
  // "dot" = independent dot note — no "dotted note" concept in the data model.
  // A dotted quarter is stored as two notes: [note quarter] + [dot eighth].
  degree: 1 | 2 | 3 | 4 | 5 | 6 | 7 | null   // null for rest and dot
  octave: number                                // irrelevant for dot and rest
  accidental: Accidental | null                 // irrelevant for dot and rest
  duration: Duration
  voice: number                                 // 1-based, default 1
  tuplet: {
    position: "start" | "middle" | "end"
    ratio: { actual: number; normal: number }
    // actual=notes in group, normal=beats they fill
    // triplet: {actual:3, normal:2}; septuplet over 3 beats: {actual:7, normal:6}
    // No `type` enum field — bracket numeral = ratio.actual
  } | null
  tied: boolean
  articulations: ArticulationMark[]
  // Split pitches: [0] = line 2, [1] = line 3. Absent when unsplit, never
  // empty, only on type "note". Not Note.voice (independent rhythms) — see decision-history.
  divisi?: DivisiPitch[]
}

export interface Slur {
  id: string
  partId: string
  startNoteId: string
  endNoteId: string
  direction: "above" | "below"
}

export interface Annotation {
  id: string
  partId: string | null   // null = above all parts
  // type "rehearsal": partId, noteId and endNoteId are all null, value is 1-4 characters, one per measure.
  measureIndex: number
  noteId: string | null
  // Non-null = span annotation (e.g. hairpin) from noteId to endNoteId. Not hairpin-specific.
  endNoteId: string | null
  type: AnnotationType
  value: string
  italic: boolean
  bold?: boolean          // absent = false; introduced in format v3.2 (dynamic/navigation are always bold regardless)
}

export interface LyricLine {
  verseNumber: number
  syllables: Record<string, Syllable>   // noteId → Syllable
}

export interface Syllable {
  text: string
  connector: "hyphen" | "extend" | "none"
}

export type PageSize = "A4" | "Letter" | "A3"

export interface ScoreDisplaySettings {
  fontSize: number          // base numeral size in px, default 16
  lineSpacing: number       // extra gap between part rows in px, default 6
  voiceRowHeight: number    // part row height in px, default 32
  voiceLabelWidth: number   // part label column width in px, default 28
  margins: { top: number; right: number; bottom: number; left: number }   // in mm
  pageSize: PageSize        // printed page geometry, default "A4" — introduced in format v1.1
  showBarNumbers: boolean   // default true — introduced in format v1.1
  showAllPartsOnFirstSystem: boolean   // default false — row 0 ignores hideWhenEmpty; introduced in format v3.1
  rowSpacing: number        // extra gap between system rows in px, default 0 — unlike lineSpacing (between parts) — introduced in format v3.3
  lyricFontSize: number | null         // lyric text size in px; null = follow fontSize × LYRIC_FONT_SCALE — introduced in format v3.3
  lyricSyllableMargin: number          // min clearance in px on each side of a lyric syllable, so neighbours never read as one word, default 1.5 — introduced in format v3.5
  titleCreditGap: number               // extra px between title/subtitle and credit lines, default 0 — format v3.9
  showChords: boolean                  // default true; false = chords not drawn, no chord band reserved, Score.chords kept — introduced in format v3.8
  // Print finishing (format v3.11). All default false. The canvas shows them, so print still matches it.
  stretchRows: boolean                 // rows end at the right margin
  alignBarlines: boolean               // neighbouring rows with the same column count share column widths
  fillPageHeight: boolean              // spread rows down the page; page view only
  showVerseNumbers: boolean            // "1." left of a row that has text in 2+ verses
  hidePartLabels: boolean              // part names not drawn on the score
  keyTempoOneLine: boolean             // key, meter and tempo share one header line
}

// The settings in the Print finishing section.
export type PrintFinishingField =
  "stretchRows" | "alignBarlines" | "fillPageHeight" | "showVerseNumbers" | "hidePartLabels" | "keyTempoOneLine"

// Is this part drawn in this measure's row? Built from the layout plan; omitted = all shown.
// Defined here so the model never imports the renderer.
export type PartShownLookup = (partId: string, measureIndex: number) => boolean

// Stored in localStorage only — not in .notangka file
export interface UserViewState {
  zoom: number   // default 1.0
  viewMode: "page" | "pageless"   // default "page" — printing always paginates regardless of this
}

// ── Clipboard ─────────────────────────────────────────────────────────────────
// Note IDs inside the payload are the original ids, acting as internal cross-references until remapped on paste.

export interface AnnotationSeed {
  type: AnnotationType
  value: string
  italic: boolean
  bold?: boolean
  noteId: string
  endNoteId: string | null
  measureOffset: number   // relative to the run's first measure, for reference/logging only
}

// Lyrics-only clipboard slot, separate from the note clipboard. One entry per slot copied, in
// sequence order; null = the source slot had no syllable (paste clears its target).
export interface LyricClipboard {
  kind: "lyrics"
  entries: (Syllable | null)[]
}

export interface ClipboardPayload {
  schemaVersion: 1
  sourcePartId: string
  notes: Note[]
  slurs: { startNoteId: string; endNoteId: string; direction: "above" | "below" }[]
  annotations: AnnotationSeed[]
  lyrics: { verseIndex: number; noteId: string; syllable: Syllable }[]
  tickLength: number
}

// Annotation-only clipboard (v37): marks without their notes. One entry per mark.
// `slot` / `endSlot` index into the copied run. Null slot = measure-anchored (placed by
// `measureOffset` from the run's first measure). Shares the note/lyric clipboard slot.
export interface AnnotationClipEntry {
  system: boolean          // true = system band (partId null); false = the pasting part's band
  slot: number | null
  endSlot: number | null
  measureOffset: number
  type: AnnotationType
  value: string
  italic: boolean
  bold?: boolean
}

export interface AnnotationClipboard {
  kind: "annotations"
  slotCount: number
  entries: AnnotationClipEntry[]
}

// Chord clipboard (v3.8). One entry per chord slot copied, in slot order; null = the slot had no
// chord (paste clears its target). Kept in its own slot, so copying chords never replaces a
// copied note or lyric run.
export interface ChordClipboard {
  kind: "chords"
  entries: (string | null)[]
}

// Every kind the internal clipboard can hold; paste dispatches on the kind.
// Notes and lyrics share one slot. Chords have their own (see clipboard.ts).
export type ClipboardContent = ClipboardPayload | LyricClipboard | ChordClipboard | AnnotationClipboard
