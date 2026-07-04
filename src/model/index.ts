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
  Measure,
  Note,
  Slur,
  Annotation,
  LyricLine,
  Syllable,
  ScoreDisplaySettings,
  UserViewState,
  AnnotationSeed,
  ClipboardPayload,
} from "./types"

export {
  CURRENT_VERSION,
  DEFAULT_DIVISION,
  DEFAULT_DISPLAY_SETTINGS,
  OVERLINE_COUNT,
  BASE_NOTE_WIDTH,
  MEASURE_LEFT_PAD,
  MEASURE_RIGHT_PAD,
  BAR_NUMBER_BOX_WIDTH,
  BAR_NUMBER_BOX_HEIGHT_EXTRA,
  BAR_NUMBER_BOX_TOP_MARGIN,
  SCORE_FONT,
} from "./constants"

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

export { createMeasure } from "./factory"
