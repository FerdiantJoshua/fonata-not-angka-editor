import type { Score, Part } from "../types"
import { CURRENT_VERSION, DEFAULT_DISPLAY_SETTINGS, PART_NAME_DEFAULTS, PART_COLOR_MAP, PART_COLOR_FALLBACK } from "../constants"
import { nameToKeySignature } from "../key-mapping"
import { createMeasure, createMeasureProperty } from "../accessors/factory"
import { makeId } from "../accessors/id"
import { pickupBeatsToLength } from "../accessors/access"
import { setAnacrusis } from "./anacrusis"

export interface NewScoreSettings {
  title: string
  subtitle: string
  composer: string
  key: string
  composerLabel: string
  lyricist: string
  arranger: string
  footerText: string
  tonicMode: string
  timeSignature: string
  tempoBpm: number
  voiceCount: number
  measuresPerRow: number
  // Pickup length in beats, or null.
  pickupBeats: number | null
}

// The New Score dialog's initial values; also what the recovery dialog's "Start a new score" uses.
export const DEFAULT_NEW_SCORE_SETTINGS: NewScoreSettings = {
  title: "Untitled Score",
  subtitle: "",
  composer: "",
  composerLabel: "",
  lyricist: "",
  arranger: "",
  footerText: "",
  key: "C",
  tonicMode: "do",
  timeSignature: "4/4",
  tempoBpm: 120,
  voiceCount: 4,
  measuresPerRow: 4,
  pickupBeats: null,
}

const NEW_SCORE_MEASURE_COUNT = 8

// Builds the replacement Score for the New Score dialog. `...previousScore` is spread first
// so every field below is an explicit override — any Score field not named here is a
// structural trap (see decision-history.md): it would be silently inherited from the score
// being replaced. `layoutMode` is the only field deliberately left to inherit, since it is a
// single-value literal type today with nothing else it could become.
export function createNewScore(previousScore: Score, settings: NewScoreSettings): { score: Score; parts: Part[] } {
  const [numerator, denominator] = settings.timeSignature.split("/").map(Number)
  const timeSignature = { numerator, denominator }
  const parts: Part[] = Array.from({ length: settings.voiceCount }, (_, i) => {
    const name = PART_NAME_DEFAULTS[i] ?? `V${i + 1}`
    return {
      id: makeId(),
      name,
      color: PART_COLOR_MAP[name] ?? PART_COLOR_FALLBACK,
      visible: true,
      measures: Array.from({ length: NEW_SCORE_MEASURE_COUNT }, () => createMeasure(timeSignature)),
      lyricLines: [],
      hideEmptyVerses: false, hideWhenEmpty: false,
    }
  })
  const measureProperties = Array.from({ length: NEW_SCORE_MEASURE_COUNT }, (_, i) =>
    createMeasureProperty(i === NEW_SCORE_MEASURE_COUNT - 1 ? "final" : "normal")
  )

  const score: Score = {
    ...previousScore,
    id: makeId(),
    version: CURRENT_VERSION,
    title: settings.title,
    subtitle: settings.subtitle,
    composer: settings.composer,
    composerLabel: "",
    lyricist: settings.lyricist,
    arranger: settings.arranger,
    footerText: settings.footerText,
    keySignature: nameToKeySignature(settings.key),
    tonicMode: "do",
    timeSignature,
    tempo: { ...previousScore.tempo, bpm: settings.tempoBpm },
    parts,
    measureProperties,
    measuresPerRow: settings.measuresPerRow,
    lineBreaks: [],
    pageBreaks: [],
    slurs: [],
    annotations: [],
    voltas: [],
    chords: [],
    displaySettings: DEFAULT_DISPLAY_SETTINGS,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }

  if (settings.pickupBeats === null) return { score, parts }

  // New scores are all rests, so a reject is a bug.
  const withPickup = setAnacrusis(score, pickupBeatsToLength(settings.pickupBeats, timeSignature))
  if ("rejected" in withPickup) throw new Error(`New score pickup rejected: ${withPickup.detail}`)
  return { score: withPickup.score, parts: withPickup.score.parts }
}
