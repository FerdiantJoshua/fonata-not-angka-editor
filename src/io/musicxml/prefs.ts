// MusicXML export settings, kept in `exportPrefs.musicxml`.
//
// - ExportPrefs stays an untyped record, so the file schema is unchanged.
// - Read: each field is checked alone. A bad field falls back to its default.
// - Write: other exportPrefs keys are kept.
import { z } from "zod"
import type { ExportPrefs } from "../notangka-file"

export const MUSICXML_PREFS_KEY = "musicxml"

export const BASE_OCTAVE_MIN = 1
export const BASE_OCTAVE_MAX = 7
export const DEFAULT_BASE_OCTAVE = 4
export const OCTAVE_SHIFT_MIN = -2
export const OCTAVE_SHIFT_MAX = 2

export const MUSICXML_CLEFS = ["treble", "treble-8vb", "bass"] as const
export type MusicXmlClef = (typeof MUSICXML_CLEFS)[number]

// "mxl" = compressed archive, "musicxml" = plain XML file.
export const MUSICXML_FORMATS = ["mxl", "musicxml"] as const
export type MusicXmlFormat = (typeof MUSICXML_FORMATS)[number]
export const DEFAULT_MUSICXML_FORMAT: MusicXmlFormat = "mxl"

export interface MusicXmlPartPrefs {
  octaveShift: number
  clef: MusicXmlClef
}

export interface MusicXmlPrefs {
  baseOctave: number
  format: MusicXmlFormat
  parts: Record<string, MusicXmlPartPrefs>   // keyed by part id; stale ids are kept, ignored by the dialog
}

const baseOctaveSchema = z.number().int().min(BASE_OCTAVE_MIN).max(BASE_OCTAVE_MAX)
const octaveShiftSchema = z.number().int().min(OCTAVE_SHIFT_MIN).max(OCTAVE_SHIFT_MAX)
const clefSchema = z.enum(MUSICXML_CLEFS)
const formatSchema = z.enum(MUSICXML_FORMATS)

// Clef a part gets until the user picks one: Treble at shift 0 or above, Bass below.
export function defaultClefForShift(octaveShift: number): MusicXmlClef {
  return octaveShift < 0 ? "bass" : "treble"
}

export function defaultPartPrefs(): MusicXmlPartPrefs {
  return { octaveShift: 0, clef: defaultClefForShift(0) }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function readPartPrefs(raw: unknown): MusicXmlPartPrefs {
  const record = isRecord(raw) ? raw : {}
  const shiftResult = octaveShiftSchema.safeParse(record.octaveShift)
  const octaveShift = shiftResult.success ? shiftResult.data : 0
  const clefResult = clefSchema.safeParse(record.clef)
  return { octaveShift, clef: clefResult.success ? clefResult.data : defaultClefForShift(octaveShift) }
}

export function readMusicXmlPrefs(exportPrefs: ExportPrefs): MusicXmlPrefs {
  const raw = exportPrefs[MUSICXML_PREFS_KEY]
  const record = isRecord(raw) ? raw : {}
  const baseResult = baseOctaveSchema.safeParse(record.baseOctave)
  const parts: Record<string, MusicXmlPartPrefs> = {}
  if (isRecord(record.parts)) {
    for (const [partId, partRaw] of Object.entries(record.parts)) parts[partId] = readPartPrefs(partRaw)
  }
  const formatResult = formatSchema.safeParse(record.format)
  return {
    baseOctave: baseResult.success ? baseResult.data : DEFAULT_BASE_OCTAVE,
    format: formatResult.success ? formatResult.data : DEFAULT_MUSICXML_FORMAT,
    parts,
  }
}

export function withMusicXmlPrefs(exportPrefs: ExportPrefs, value: MusicXmlPrefs): ExportPrefs {
  return { ...exportPrefs, [MUSICXML_PREFS_KEY]: value }
}

export function partPrefsFor(prefs: MusicXmlPrefs, partId: string): MusicXmlPartPrefs {
  return prefs.parts[partId] ?? defaultPartPrefs()
}

// Same settings for these parts? A part with no entry counts as its defaults, so a first
// export with untouched defaults is not a change.
export function sameMusicXmlPrefs(a: MusicXmlPrefs, b: MusicXmlPrefs, partIds: string[]): boolean {
  if (a.baseOctave !== b.baseOctave || a.format !== b.format) return false
  return partIds.every((partId) => {
    const left = partPrefsFor(a, partId)
    const right = partPrefsFor(b, partId)
    return left.octaveShift === right.octaveShift && left.clef === right.clef
  })
}
