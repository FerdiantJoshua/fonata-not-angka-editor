// MusicXML export: the public surface of src/io/musicxml.
export { serializeMusicXml, openingKeyName, type MusicXmlExportOptions } from "./export"
export {
  readMusicXmlPrefs, withMusicXmlPrefs, partPrefsFor, sameMusicXmlPrefs, defaultClefForShift,
  BASE_OCTAVE_MIN, BASE_OCTAVE_MAX, OCTAVE_SHIFT_MIN, OCTAVE_SHIFT_MAX, MUSICXML_CLEFS,
  MUSICXML_FORMATS, DEFAULT_MUSICXML_FORMAT,
  type MusicXmlPrefs, type MusicXmlPartPrefs, type MusicXmlClef, type MusicXmlFormat,
} from "./prefs"
export { tonicPitchLabel } from "./pitch"

// Compressed MusicXML (.mxl): the archive layer for both directions.
export { packMxl, unpackMxl, isZip, MXL_MAX_SCORE_BYTES, MXL_MIMETYPE } from "./mxl"

// MusicXML import: read → scan (feeds the dialog) → build (with the dialog's choices).
export { readMusicXml, MusicXmlImportError, type ImportErrorKind } from "./import/read"
export { scanMusicXml, MAX_INCLUDED_CANDIDATES } from "./import/scan"
export { buildScoreFromMusicXml, type CandidateChoice, type ImportChoices, type ImportResult } from "./import/build"
export { regimeForChoice, importPitch, diatonicNumber, dotsForDiatonic, dotRangeOf, type KeyRegime, type DotRange } from "./import/pitch"
export type { ImportScan, ScanCandidate } from "./import/types"
export type { ReportLine } from "./import/report"
