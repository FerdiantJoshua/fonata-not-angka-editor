// Single import path for all score data types.
// All other modules import from "@/src/model", never from individual files.

export type {
  Duration,
  Accidental,
  ArticulationMark,
  AnnotationType,
  BarlineType,
  DynamicValue,
  LayoutMode,
  TonicMode,
  KeySignature,
  Score,
  Part,
  PartShownLookup,
  Measure,
  MeasureProperty,
  KeyChange,
  Note,
  DivisiPitch,
  Slur,
  Annotation,
  Volta,
  ChordSymbol,
  LyricLine,
  Syllable,
  ScoreDisplaySettings,
  PageSize,
  UserViewState,
  AnnotationSeed,
  ClipboardPayload,
  LyricClipboard,
  ChordClipboard,
  AnnotationClipboard,
  AnnotationClipEntry,
  ClipboardContent,
} from "./types"

export {
  CURRENT_VERSION,
  DEFAULT_DIVISION,
  MIN_TUPLET_ACTUAL,
  MAX_TUPLET_ACTUAL,
  DEFAULT_DISPLAY_SETTINGS,
  PAGE_PIXEL_SIZES,
  PX_PER_MM,
  OVERLINE_COUNT,
  BASE_NOTE_WIDTH,
  MEASURE_LEFT_PAD,
  MEASURE_RIGHT_PAD,
  BAR_NUMBER_BOX_WIDTH,
  BAR_NUMBER_BOX_HEIGHT_EXTRA,
  SCORE_FONT,
  PART_NAME_DEFAULTS,
  PART_COLOR_MAP,
  PART_COLOR_FALLBACK,
  MAX_OCTAVE,
  MAX_TEMPO,
  MAX_OCTAVE_SHIFT,
  MAX_DIVISI_LINES as MAX_VOICE_LINES,
  collapseRejectMessage,
  TUPLET_REJECT_MESSAGE,
  NAVIGATION_TEMPLATES,
  LYRIC_FONT_SCALE,
  ROW_SPACING_MAX,
  TITLE_CREDIT_GAP_MAX,
  LYRIC_SYLLABLE_MARGIN_MAX,
  resolveLyricFontSize,
} from "./constants"
export type { NavigationTemplate } from "./constants"

export {
  KEY_SIGNATURE_TO_NAME,
  NAME_TO_KEY_SIGNATURE,
  keySignatureToName,
  nameToKeySignature,
  relativeMinorName,
} from "./key-mapping"

export {
  assertNonTupletDurationValid,
  isNonTupletDurationValid,
  validateNotes,
} from "./validation"

export { DEMO_SCORE } from "./demo-score"
