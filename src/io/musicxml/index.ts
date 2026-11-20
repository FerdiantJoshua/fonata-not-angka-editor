// MusicXML export: the public surface of src/io/musicxml.
export { serializeMusicXml, openingKeyName, type MusicXmlExportOptions } from "./export"
export {
  readMusicXmlPrefs, withMusicXmlPrefs, partPrefsFor, sameMusicXmlPrefs, defaultClefForShift,
  BASE_OCTAVE_MIN, BASE_OCTAVE_MAX, OCTAVE_SHIFT_MIN, OCTAVE_SHIFT_MAX, MUSICXML_CLEFS,
  type MusicXmlPrefs, type MusicXmlPartPrefs, type MusicXmlClef,
} from "./prefs"
export { tonicPitchLabel } from "./pitch"
