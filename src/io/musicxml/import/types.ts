// Shapes shared by the MusicXML import modules (scan → rhythm → directions → build).
//
// Times are in "ticks": DEFAULT_DIVISION (120) per quarter note, counted from the bar's start.
// They can be fractional (a quintuplet sixteenth is 24, a 7:4 thirty-second 8.57…), so
// comparisons use TICK_EPSILON.
import type { ArticulationMark } from "@/src/model"
import type { MusicXmlClef } from "../prefs"
import type { WrittenPitch } from "../pitch"
import type { ReportKind } from "./report"

export const TICK_EPSILON = 0.01

export type Syllabic = "single" | "begin" | "middle" | "end"

export interface ParsedLyric {
  verse: number          // the lyric's number
  text: string
  syllabic: Syllabic
  extend: boolean
}

export interface ParsedSlurMark {
  type: "start" | "stop"
  number: number
  placement: "above" | "below"
}

// One <note> (or a chord: members are folded into `pitches`). Grace notes never get here.
export interface ParsedNote {
  kind: "note" | "rest"
  measureIndex: number
  staff: number
  voice: number
  startTicks: number
  // Length from <type>: 480 whole, 120 quarter… 7.5 for a 64th. null for a whole-bar rest without a type.
  typeTicks: number | null
  dots: number
  measureRest: boolean
  // Length the file's <duration> says, in ticks. null when absent.
  durationTicks: number | null
  tuplet: { actual: number; normal: number; bracket: "start" | "stop" | null; nested: boolean } | null
  pitches: WrittenPitch[]     // [host, ...chord members] in file order; [] for a rest
  tieStart: boolean
  tieStop: boolean
  slurs: ParsedSlurMark[]
  articulations: ArticulationMark[]
  droppedMarks: number        // articulations / ornaments Fonata has no mark for
  lyrics: ParsedLyric[]
}

export type DirectionItem =
  | { type: "words"; text: string; italic: boolean; bold: boolean }
  | { type: "dynamics"; value: string }
  | { type: "wedge"; kind: "crescendo" | "diminuendo" | "stop"; number: number }
  | { type: "metronome"; bpm: number | null }
  | { type: "segno" }
  | { type: "coda" }
  | { type: "rehearsal"; text: string }

export interface DirectionSound {
  tempo?: number
  dacapo?: boolean
  dalsegno?: boolean
  fine?: boolean
  tocoda?: boolean
  segno?: boolean
  coda?: boolean
}

export interface ParsedDirection {
  measureIndex: number
  timeTicks: number
  staff: number | null
  voice: number | null
  items: DirectionItem[]
  sound: DirectionSound
}

export interface ParsedHarmony {
  measureIndex: number
  timeTicks: number
  rootStep: string | null
  rootAlter: number
  kindValue: string
  kindText: string | null     // <kind text="…"> when present (may be "")
  bassStep: string | null
  bassAlter: number
}

export interface ParsedBarline {
  barStyle: string | null
  repeat: { direction: "forward" | "backward"; times: number | null } | null
  endings: { number: string; type: "start" | "stop" | "discontinue"; text: string }[]
}

export interface ParsedMeasure {
  index: number
  divisions: number
  implicit: boolean
  key: { fifths: number; mode: string | null } | null     // set when this bar's <attributes> holds a <key>
  time: { numerator: number; denominator: number } | null
  notes: ParsedNote[]
  directions: ParsedDirection[]
  harmonies: ParsedHarmony[]
  leftBarline: ParsedBarline | null
  rightBarline: ParsedBarline | null
  breakCount: number          // <print new-system / new-page> in this bar
}

export interface ParsedPart {
  id: string
  name: string
  measures: ParsedMeasure[]
  staffCount: number
  clefByStaff: Map<number, MusicXmlClef>
}

export interface ScanIssue {
  kind: ReportKind
  measureIndex: number
  count: number
}

export interface ScanCandidate {
  id: string                  // "partIndex:staff:voice"
  partIndex: number
  staff: number
  voice: number
  defaultName: string
  clef: MusicXmlClef
  includedByDefault: boolean
  eventsByMeasure: ParsedNote[][]     // per measure index of its part, in start-time order
  extentByMeasure: number[]           // end of the last event per bar, from the file's <duration>
  diatonic: number[]                  // every written pitch as octave × 7 + letter, ascending
  lastLowestPitch: WrittenPitch | null
  issues: ScanIssue[]                 // dropped at scan time (grace notes, unreadable lengths)
}

export type CreditType = "title" | "subtitle" | "composer" | "lyricist" | "arranger" | "rights"

export interface ParsedHeader {
  workTitle: string | null
  movementTitle: string | null
  creators: { type: string; text: string }[]
  credits: { type: string; text: string }[]
}

export interface ImportScan {
  parts: ParsedPart[]
  candidates: ScanCandidate[]
  measureCount: number
  header: ParsedHeader
  isFonataFile: boolean
  breakCount: number
  firstKey: { fifths: number; mode: string | null } | null   // first <key> of the first included candidate's part
  defaultKeyName: string
  defaultTonicMode: "do" | "la"
}
