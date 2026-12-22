import type { Duration, PageSize, ScoreDisplaySettings } from "./types"

export const CURRENT_VERSION = "3.11"

// Page dimensions at 96dpi.
export const PAGE_PIXEL_SIZES: Record<PageSize, { width: number; height: number }> = {
  A4: { width: 794, height: 1123 },
  Letter: { width: 816, height: 1056 },
  A3: { width: 1123, height: 1587 },
}

// mm → px conversion at 96dpi (1in = 25.4mm = 96px).
export const PX_PER_MM = 96 / 25.4

// Ticks per quarter note for non-tuplet measures.
// 120 = 2³×3×5 — natively covers 32nd notes (÷8), triplets (÷3), quintuplets (÷5).
export const DEFAULT_DIVISION = 120

// Allowed tuplet sizes (Note.tuplet.ratio.actual), both ends included.
// Read by the file schema and by the chord tick unit (CHORD_TICKS_PER_QUARTER in accessors/ticks.ts).
// Changing either bound changes that unit: ship a migration that rescales Score.chords[].tickOffset.
export const MIN_TUPLET_ACTUAL = 2
export const MAX_TUPLET_ACTUAL = 11

export const DEFAULT_DISPLAY_SETTINGS: ScoreDisplaySettings = {
  fontSize: 16,
  lineSpacing: 6,
  voiceRowHeight: 32,
  voiceLabelWidth: 28,
  margins: { top: 15, right: 15, bottom: 15, left: 15 },
  pageSize: "A4",
  showBarNumbers: true,
  showAllPartsOnFirstSystem: false,
  rowSpacing: 0,
  lyricFontSize: null,
  lyricSyllableMargin: 1,
  showChords: true,
  titleCreditGap: 0,
  stretchRows: false,
  alignBarlines: false,
  fillPageHeight: false,
  showVerseNumbers: false,
  hidePartLabels: false,
  keyTempoOneLine: false,
}

// Upper bound for the Row Spacing slider (px) — keeps rows on a page, not a page apart.
export const ROW_SPACING_MAX = 80

// Upper bound for the Title–Credits Gap slider (px of extra space above the credit lines).
export const TITLE_CREDIT_GAP_MAX = 60

// Bounds for the Syllable Gap slider (px per side).
export const LYRIC_SYLLABLE_MARGIN_MAX = 6

// Lyric text size relative to the score font when ScoreDisplaySettings.lyricFontSize is null.
export const LYRIC_FONT_SCALE = 0.82

// Lyric text size in px: the explicit setting, else the score font scaled.
export function resolveLyricFontSize(displaySettings: ScoreDisplaySettings): number {
  return displaySettings.lyricFontSize ?? displaySettings.fontSize * LYRIC_FONT_SCALE
}

// Overline count per duration. Dot notes use this same mapping, keyed by their own duration.
export const OVERLINE_COUNT: Record<Duration, number> = {
  whole: 0,
  half: 0,
  quarter: 0,
  eighth: 1,
  sixteenth: 2,
  thirtysecond: 3,
}

// Rendering constants
export const BASE_NOTE_WIDTH = 20    // px — minimum slot width for a note/rest
export const MEASURE_LEFT_PAD = 10  // px — space before first note in a measure
export const MEASURE_RIGHT_PAD = 8  // px — space after last note in a measure
export const BAR_NUMBER_BOX_WIDTH = 28  // px — width of the bar number box at start of each row
export const BAR_NUMBER_BOX_HEIGHT_EXTRA = 4   // px — bar number box height = fontSize + this

// Score font — CSS variable so it can be swapped during development
// 'Noto Music' only carries the Musical Symbols glyphs (see index.html), so it fills in what EB Garamond lacks.
export const SCORE_FONT = "'EB Garamond', 'Noto Music', 'Libre Baskerville', 'Cambria', serif"

// Part defaults — shared by addPart (mutations) and the new-score dialog (App.tsx).
// Canonical fifth default is "Dsc." (with the period), per spec §3.1.
export const PART_NAME_DEFAULTS = ["S", "A", "T", "B", "Dsc."]

export const PART_COLOR_MAP: Record<string, string> = {
  S: "var(--voice-soprano)",
  A: "var(--voice-alto)",
  T: "var(--voice-tenor)",
  B: "var(--voice-bass)",
}

export const PART_COLOR_FALLBACK = "var(--primary)"

export const MAX_MEASURES_PER_ROW = 8
export const MAX_TEMPO = 300

// Octave clamps. MAX_OCTAVE bounds a note's stored octave (dots above/below the
// numeral); MAX_OCTAVE_SHIFT bounds the entry-state active octave shift (toolbar).
export const MAX_OCTAVE = 4
export const MAX_OCTAVE_SHIFT = 2

// Divisi lines on one note: the note's own pitch + up to 2 split pitches (Note.divisi).
export const MAX_DIVISI_LINES = 3

// Toast reject messages
const COLLAPSE_REJECT_MESSAGE: Record<string, string> = {
  "not-all-rest": "Every part must be rest-only across the selected measures.",
  "structural-event-in-range": "The range contains a key, tempo or time signature change after its first beat,a repeat or volta, a pickup or closing bar, or a non-final special barline.",
  "invalid-range": "Select a range of complete measures first.",
  "chords": "The range has chords. Clear them first, or collapse a range without chords.",
}

// Toast text for a refused collapse. A rehearsal-mark refusal names the mark and its bar,
// so the user knows where to split the range.
export function collapseRejectMessage(reason: string, blockingMark?: { value: string; barNumber: number }): string {
  if (reason === "rehearsal" && blockingMark) {
    return `Can't collapse across rehearsal mark "${blockingMark.value}" (bar ${blockingMark.barNumber}). Collapse each side separately.`
  }
  return COLLAPSE_REJECT_MESSAGE[reason] ?? "These measures can't be collapsed."
}

// Toast text for a refused mid-bar break.
const MID_BAR_BREAK_REJECT_MESSAGE: Record<string, string> = {
  "not-on-eighth": "This note ends partway through an eighth. Pick a note that ends on a full eighth or quarter.",
  "at-bar-edge": "This is the end of the bar. Use “Force line break after this bar” instead.",
  "already-has-break": "A bar can have only one break, and this bar already has one. Click its ¦ marker to remove it first.",
  collapsed: "This is a multi-bar rest. Expand it first, then add the break.",
}
export function midBarBreakRejectMessage(reason: string, partNames: string[] = []): string {
  const names = partNames.length > 1 ? `${partNames.slice(0, -1).join(", ")} and ${partNames[partNames.length - 1]}` : partNames[0]
  const parts = `${partNames.length > 1 ? "Parts" : "Part"} ${names}`
  if (reason === "note-crosses") {
    return partNames.length > 1
      ? `${parts} are still holding a note here, and a break can't cut a note in half. Fonata can split each one into a note and a dot. It sounds the same.`
      : `${parts} is still holding a note here, and a break can't cut a note in half. Fonata can split it into a note and a dot. It sounds the same.`
  }
  if (reason === "inside-tuplet") return `This falls inside a triplet or other tuplet in ${names}. Break after the tuplet's last note instead.`
  return MID_BAR_BREAK_REJECT_MESSAGE[reason] ?? "A break can't go there."
}

// setAnacrusis reject toasts. "note-in-trimmed-region" is a lead-in; the mutation appends details.
export const ANACRUSIS_REJECT_MESSAGE: Record<string, string> = {
  "too-few-measures": "A pickup bar needs at least two bars.",
  "invalid-length": "The pickup must be shorter than a full bar.",
  "collapsed-end-bar": "Expand the multi-rest block at the start or end of the score first.",
  "note-in-trimmed-region": "Clear the notes that overlap the pickup first",
}

// Navigation-mark template vocabulary. `renderedText` becomes Annotation.value: sign templates
// store an id-like string the renderer maps to a glyph; text templates store literal text.
export interface NavigationTemplate {
  id: string
  label: string
  renderedText: string
}

export const NAVIGATION_TEMPLATES: NavigationTemplate[] = [
  { id: "segno", label: "Segno", renderedText: "segno" },
  { id: "coda", label: "Coda", renderedText: "coda" },
  { id: "toCoda", label: "To Coda", renderedText: "To Coda" },
  { id: "dsAlCoda", label: "D.S. al Coda", renderedText: "D.S. al Coda" },
  { id: "dsAlFine", label: "D.S. al Fine", renderedText: "D.S. al Fine" },
  { id: "dcAlCoda", label: "D.C. al Coda", renderedText: "D.C. al Coda" },
  { id: "dcAlFine", label: "D.C. al Fine", renderedText: "D.C. al Fine" },
  { id: "fine", label: "Fine", renderedText: "Fine" },
]

export const TUPLET_REJECT_MESSAGE: Record<string, string> = {
  "empty-selection": "Select or place the cursor on a note first.",
  "not-contiguous": "Select a contiguous run of notes within a single measure.",
  "invalid-member-shape": "Sustain dots can't be part of a tuplet selection.",
  "tuplet-nesting": "This selection overlaps an existing tuplet — remove it first (or select the whole group and re-apply the same ratio to undo it).",
  "not-beat-multiple": "The selection must add up to a whole number of beats.",
  "invalid-member-duration": "This selection can't be evenly divided into this tuplet.",
}
