// Phase 2 of an import: the scan + the dialog's choices → a Fonata Score.
//
// Order of work:
// 1. Pick the included candidates, in dialog order. The first one's part is the "lead":
//    it supplies key, meter, barlines, repeats and endings for the whole score.
// 2. Decide the pickup bar, then each bar's key regime and time signature.
// 3. Per candidate: rhythm (notes, dots, ties, tuplets) → slurs → lyrics.
// 4. Measure properties, directions, chords, header. Start from createNewScore, so display
//    settings and ids are New Score's and only music fields are overwritten.
// 5. Validate with scoreSchema. A failure is a bug and never loads a half-built score.
import type {
  Accidental, Annotation, BarlineType, DivisiPitch, LyricLine, MeasureProperty, Note, Part, Score, Slur, Volta,
} from "@/src/model"
import { MAX_OCTAVE, MAX_TEMPO, PART_COLOR_FALLBACK, PART_COLOR_MAP, nameToKeySignature } from "@/src/model"
import {
  createMeasureProperty, makeId, pickupBeatsToLength,
} from "@/src/model/accessors"
import { DEFAULT_NEW_SCORE_SETTINGS, createNewScore } from "@/src/model/mutations"
import type { ExportPrefs } from "../../notangka-file"
import { scoreSchema } from "../../score-schema"
import { diatonicNumber, importPitch, regimeForChoice, regimeFromFifths, type ImportedPitch, type KeyRegime } from "./pitch"
import { withMusicXmlPrefs, DEFAULT_MUSICXML_FORMAT, type MusicXmlPartPrefs } from "../prefs"
import { convertDirections, type DirectionTarget } from "./directions"
import { ReportCollector, type ReportLine } from "./report"
import { buildCandidateNotes, type RhythmMeasureSpec } from "./rhythm"
import { MAX_INCLUDED_CANDIDATES } from "./scan"
import { TICK_EPSILON, type ImportScan, type ParsedBarline, type ParsedNote } from "./types"

export interface CandidateChoice {
  id: string
  included: boolean
  name: string
  octaveShift: number
}

export interface ImportChoices {
  keyName: string
  tonicMode: "do" | "la"
  baseOctave: number
  candidates: CandidateChoice[]   // dialog order
}

export interface ImportResult {
  score: Score
  exportPrefs: ExportPrefs
  report: ReportLine[]
  partCount: number
  measureCount: number
}

const MAX_CHORD_PITCHES = 3          // the host and up to two split pitches
const WHOLE_NOTE_TICKS = 480
const ONE_BAR_DEFAULT = { numerator: 4, denominator: 4 }

type TimeSignature = { numerator: number; denominator: number }

const BARLINE_BY_STYLE: Record<string, BarlineType> = {
  "light-light": "double", "light-heavy": "final", heavy: "heavy", "heavy-heavy": "double-heavy",
}
// Styles that mean "a normal bar": nothing to report.
const PLAIN_BAR_STYLES = new Set(["regular", "none"])

const barTicks = (timeSignature: TimeSignature) => (WHOLE_NOTE_TICKS * timeSignature.numerator) / timeSignature.denominator

function sameTime(a: TimeSignature, b: TimeSignature): boolean {
  return a.numerator === b.numerator && a.denominator === b.denominator
}

// ── Pitches, chords ─────────────────────────────────────────────────────────

interface PitchContext {
  regimes: KeyRegime[]          // per bar
  baseOctave: number
  isFonataFile: boolean
  report: ReportCollector
  beyondLimit: { count: number }
}

function convertPitches(source: ParsedNote, octaveShift: number, context: PitchContext): { host: ImportedPitch; divisi: DivisiPitch[] } {
  const regime = context.regimes[source.measureIndex] ?? context.regimes[context.regimes.length - 1]
  // Own files keep their order. Foreign chords read high → low, so the top voice is the host.
  const ordered = context.isFonataFile
    ? source.pitches
    : [...source.pitches].sort((a, b) => diatonicNumber(b) - diatonicNumber(a) || b.alter - a.alter)
  if (ordered.length > MAX_CHORD_PITCHES) context.report.add("chordTrimmed", source.measureIndex)

  const converted = ordered.slice(0, MAX_CHORD_PITCHES).map((pitch) => {
    const result = importPitch(pitch, regime, context.baseOctave, octaveShift)
    if (result.respelled) context.report.add("respelled", source.measureIndex)
    if (Math.abs(result.octave) > MAX_OCTAVE) context.beyondLimit.count++
    return result
  })
  return {
    host: converted[0],
    divisi: converted.slice(1).map(({ degree, octave, accidental }): DivisiPitch => ({ degree, octave, accidental })),
  }
}

// ── Slurs and lyrics ────────────────────────────────────────────────────────

function convertSlurs(
  partId: string,
  eventsByMeasure: ParsedNote[][],
  headBySource: Map<ParsedNote, Note>,
  report: ReportCollector,
): Slur[] {
  const slurs: Slur[] = []
  const open = new Map<number, { head: Note | undefined; placement: "above" | "below"; measureIndex: number }>()
  for (const events of eventsByMeasure) {
    for (const event of events) {
      for (const mark of event.slurs.filter((candidate) => candidate.type === "stop")) {
        const start = open.get(mark.number)
        if (!start) continue
        open.delete(mark.number)
        const end = headBySource.get(event)
        if (start.head && end && start.head.id !== end.id) {
          slurs.push({ id: makeId(), partId, startNoteId: start.head.id, endNoteId: end.id, direction: start.placement })
        }
      }
      for (const mark of event.slurs.filter((candidate) => candidate.type === "start")) {
        const earlier = open.get(mark.number)
        if (earlier) report.add("slurUnmatched", earlier.measureIndex)
        open.set(mark.number, { head: headBySource.get(event), placement: mark.placement, measureIndex: event.measureIndex })
      }
    }
  }
  for (const unmatched of open.values()) report.add("slurUnmatched", unmatched.measureIndex)
  return slurs
}

function convertLyrics(eventsByMeasure: ParsedNote[][], headBySource: Map<ParsedNote, Note>): LyricLine[] {
  const verses = new Map<number, LyricLine["syllables"]>()
  for (const events of eventsByMeasure) {
    for (const event of events) {
      const head = headBySource.get(event)
      if (!head) continue
      for (const lyric of event.lyrics) {
        const syllables = verses.get(lyric.verse) ?? {}
        syllables[head.id] = {
          text: lyric.text,
          connector: lyric.extend ? "extend" : lyric.syllabic === "begin" || lyric.syllabic === "middle" ? "hyphen" : "none",
        }
        verses.set(lyric.verse, syllables)
      }
    }
  }
  return [...verses.keys()].sort((a, b) => a - b).map((verse, index) => ({ verseNumber: index + 1, syllables: verses.get(verse)! }))
}

// ── Measure properties ──────────────────────────────────────────────────────

// "1, 2" → "1., 2."
function endingText(number: string, text: string): string {
  if (text !== "") return text
  const parts = number.split(",").map((part) => part.trim()).filter((part) => part !== "")
  return parts.length > 0 ? parts.map((part) => `${part}.`).join(", ") : ""
}

function convertBarlines(
  scan: ImportScan,
  leadPartIndex: number,
  measureCount: number,
  report: ReportCollector,
): { properties: Pick<MeasureProperty, "barlineEnd" | "repeatStart" | "repeatEnd" | "repetitionCount">[]; voltas: Volta[] } {
  const leadMeasures = scan.parts[leadPartIndex].measures
  const properties: { barlineEnd: BarlineType; repeatStart: boolean; repeatEnd: boolean; repetitionCount: number | null }[] = []
  const voltas: Volta[] = []
  let openVolta: { start: number; text: string } | null = null
  let previousEnd = -1

  const closeVolta = (end: number) => {
    if (!openVolta) return
    if (openVolta.start <= previousEnd) report.add("voltaOverlap", openVolta.start)
    else {
      voltas.push({ id: makeId(), startIndex: openVolta.start, endIndex: end, text: openVolta.text })
      previousEnd = end
    }
    openVolta = null
  }

  for (let index = 0; index < measureCount; index++) {
    const measure = leadMeasures[index]
    const left: ParsedBarline | null = measure?.leftBarline ?? null
    const right: ParsedBarline | null = measure?.rightBarline ?? null

    let barlineEnd: BarlineType = "normal"
    const style = right?.barStyle ?? null
    if (style !== null && !right?.repeat) {
      if (BARLINE_BY_STYLE[style]) barlineEnd = BARLINE_BY_STYLE[style]
      else if (!PLAIN_BAR_STYLES.has(style)) report.add("barStyleDropped", index)
    }
    properties.push({
      barlineEnd,
      repeatStart: left?.repeat?.direction === "forward",
      repeatEnd: right?.repeat?.direction === "backward",
      repetitionCount: right?.repeat?.direction === "backward" ? right.repeat.times : null,
    })

    for (const ending of [...(left?.endings ?? []), ...(right?.endings ?? [])]) {
      if (ending.type === "start") {
        if (openVolta) closeVolta(index - 1)
        openVolta = { start: index, text: endingText(ending.number, ending.text) }
      } else {
        closeVolta(index)
      }
    }
  }
  closeVolta(measureCount - 1)
  return { properties, voltas }
}

// ── Header ──────────────────────────────────────────────────────────────────

function creditText(scan: ImportScan, type: string): string {
  return scan.header.credits.find((credit) => credit.type === type && credit.text !== "")?.text ?? ""
}

function creatorText(scan: ImportScan, type: string): string {
  return scan.header.creators.find((creator) => creator.type === type && creator.text !== "")?.text ?? creditText(scan, type)
}

function fileStem(fileName: string): string {
  return fileName.replace(/\.[^./\\]+$/, "").trim()
}

// ── Entry point ─────────────────────────────────────────────────────────────

export function buildScoreFromMusicXml(
  scan: ImportScan,
  choices: ImportChoices,
  previousScore: Score,
  fileName: string,
): ImportResult {
  const candidateById = new Map(scan.candidates.map((candidate) => [candidate.id, candidate]))
  const included = choices.candidates
    .filter((choice) => choice.included)
    .slice(0, MAX_INCLUDED_CANDIDATES)
    .flatMap((choice) => {
      const candidate = candidateById.get(choice.id)
      return candidate ? [{ choice, candidate }] : []
    })
  if (included.length === 0) throw new Error("MusicXML import: no part is included")

  const lead = included[0].candidate
  const leadMeasures = scan.parts[lead.partIndex].measures
  const measureCount = scan.measureCount

  // ── Pickup, meter and key per bar (from the lead part) ──
  const firstTime = leadMeasures.find((measure) => measure.time !== null)?.time ?? ONE_BAR_DEFAULT
  const timeSignatures: TimeSignature[] = []
  const timeChanges = new Map<number, TimeSignature>()
  let currentTime = firstTime
  for (let index = 0; index < measureCount; index++) {
    const declared = leadMeasures[index]?.time
    if (index > 0 && declared && !sameTime(declared, currentTime)) {
      currentTime = declared
      timeChanges.set(index, declared)
    }
    timeSignatures.push(currentTime)
  }

  const probablyPickup = Math.max(...included.map(({ candidate }) => candidate.extentByMeasure[0] ?? 0))
  let pickupLength: TimeSignature | null = null
  if (probablyPickup > 0 && probablyPickup < barTicks(firstTime) - 0.5) {
    const beats = (probablyPickup * firstTime.denominator) / (WHOLE_NOTE_TICKS)
    const length = pickupBeatsToLength(beats, firstTime)
    if (length.numerator > 0 && barTicks(length) < barTicks(firstTime)) pickupLength = length
  }
  // Pickup + short last bar = closing bar. Keep its length (partialLength), add no rests.
  // No pickup: the short last bar is filled like any other.
  const lastIndex = measureCount - 1
  const lastTime = timeSignatures[lastIndex]
  let closingLength: TimeSignature | null = null
  if (pickupLength !== null && lastIndex > 0) {
    const longestLast = Math.max(...included.map(({ candidate }) => candidate.extentByMeasure[lastIndex] ?? 0))
    if (longestLast > 0 && longestLast < barTicks(lastTime) - TICK_EPSILON) {
      const length = pickupBeatsToLength((longestLast * lastTime.denominator) / WHOLE_NOTE_TICKS, lastTime)
      if (length.numerator > 0 && Math.abs(barTicks(length) - longestLast) < TICK_EPSILON) closingLength = length
    }
  }
  const report = new ReportCollector(pickupLength !== null)

  const fileFirstFifths = scan.firstKey?.fifths ?? 0
  const firstRegime = regimeForChoice(choices.keyName, fileFirstFifths)
  const fileFirstRegime = regimeFromFifths(fileFirstFifths)
  if (fileFirstRegime.note === "out-of-range") report.add("keyOutOfRange", 0)
  else if (fileFirstRegime.note && firstRegime.storedName === fileFirstRegime.regime.storedName) report.add("keySpelling", 0)

  const regimes: KeyRegime[] = []
  const keyChanges = new Map<number, string>()
  let fileFifths = fileFirstFifths
  let regime = firstRegime
  for (let index = 0; index < measureCount; index++) {
    const declared = leadMeasures[index]?.key
    if (index > 0 && declared && declared.fifths !== fileFifths) {
      fileFifths = declared.fifths
      const changed = regimeFromFifths(declared.fifths)
      regime = changed.regime
      keyChanges.set(index, regime.storedName)
      report.add("keyChangeMode", index)
      if (changed.note === "out-of-range") report.add("keyOutOfRange", index)
      else if (changed.note) report.add("keySpelling", index)
    }
    regimes.push(regime)
  }

  // Other included parts that disagree with the lead are noticed, not applied.
  for (const partIndex of new Set(included.map(({ candidate }) => candidate.partIndex))) {
    if (partIndex === lead.partIndex) continue
    scan.parts[partIndex].measures.forEach((measure, index) => {
      const leadMeasure = leadMeasures[index]
      if (!leadMeasure) return
      if (measure.key && leadMeasure.key && measure.key.fifths !== leadMeasure.key.fifths) report.add("otherPartDiffers", index)
      else if (measure.time && leadMeasure.time && !sameTime(measure.time, leadMeasure.time)) report.add("otherPartDiffers", index)
    })
  }

  // ── Parts ──
  const pitchContext: PitchContext = {
    regimes, baseOctave: choices.baseOctave, isFonataFile: scan.isFonataFile, report, beyondLimit: { count: 0 },
  }
  const parts: Part[] = []
  const targets: DirectionTarget[] = []
  const slurs: Slur[] = []
  const exportParts: Record<string, MusicXmlPartPrefs> = {}

  for (const { choice, candidate } of included) {
    const specs: RhythmMeasureSpec[] = timeSignatures.map((timeSignature, index) => {
      const isPickup = index === 0 && pickupLength !== null
      const isClosing = index === lastIndex && closingLength !== null
      const expectedLength = isPickup ? pickupLength! : isClosing ? closingLength! : timeSignature
      const full = barTicks(timeSignature)
      return {
        events: candidate.eventsByMeasure[index] ?? [],
        lengthTicks: barTicks(expectedLength),
        expectedLength,
        isPickup,
        beatTicks: (WHOLE_NOTE_TICKS) / timeSignature.denominator,
        pickupOffsetTicks: isPickup ? Math.round(full - barTicks(expectedLength)) : 0,
      }
    })
    const makeNote = (source: ParsedNote): Note => {
      const { host, divisi } = convertPitches(source, choice.octaveShift, pitchContext)
      const note: Note = {
        id: makeId(), type: "note", degree: host.degree, octave: host.octave, accidental: host.accidental as Accidental | null,
        duration: "quarter", voice: 1, tuplet: null, tied: false, articulations: [...source.articulations],
      }
      return divisi.length > 0 ? { ...note, divisi } : note
    }
    const { measures, headBySource } = buildCandidateNotes(specs, { makeNote, report })

    for (const events of candidate.eventsByMeasure) {
      for (const event of events) if (event.droppedMarks > 0) report.add("ornamentDropped", event.measureIndex, event.droppedMarks)
    }
    for (const issue of candidate.issues) report.add(issue.kind, issue.measureIndex, issue.count)

    const partId = makeId()
    const part: Part = {
      id: partId,
      name: choice.name,
      color: PART_COLOR_MAP[choice.name] ?? PART_COLOR_FALLBACK,
      visible: true,
      measures: measures.map((notes) => ({ notes })),
      lyricLines: convertLyrics(candidate.eventsByMeasure, headBySource),
      hideEmptyVerses: false,
      hideWhenEmpty: false,
    }
    parts.push(part)
    slurs.push(...convertSlurs(partId, candidate.eventsByMeasure, headBySource, report))
    targets.push({ candidate, part, headBySource })
    exportParts[partId] = { octaveShift: choice.octaveShift, clef: candidate.clef }
  }

  // ── Score fields ──
  const title = scan.header.workTitle ?? scan.header.movementTitle ?? (creditText(scan, "title") || null) ?? fileStem(fileName)
  const base = createNewScore(previousScore, {
    ...DEFAULT_NEW_SCORE_SETTINGS,
    title: title === "" ? DEFAULT_NEW_SCORE_SETTINGS.title : title,
    subtitle: creditText(scan, "subtitle"),
    composer: creatorText(scan, "composer"),
    lyricist: creatorText(scan, "lyricist"),
    arranger: creatorText(scan, "arranger"),
    footerText: creditText(scan, "rights"),
    key: firstRegime.storedName,
    timeSignature: `${firstTime.numerator}/${firstTime.denominator}`,
    voiceCount: 0,
  }).score

  const barlines = convertBarlines(scan, lead.partIndex, measureCount, report)
  const measureProperties: MeasureProperty[] = barlines.properties.map((properties, index) => ({
    ...createMeasureProperty(properties.barlineEnd),
    ...properties,
    timeSignatureChange: timeChanges.get(index) ?? null,
    keyChange: keyChanges.has(index) ? { key: keyChanges.get(index)!, tonicMode: choices.tonicMode } : null,
    partialLength: index === 0 ? pickupLength : index === lastIndex ? closingLength : null,
  }))

  const directions = convertDirections(scan, targets, measureCount, report)
  if (scan.breakCount > 0) report.add("breaksIgnored", undefined, scan.breakCount)
  if (pitchContext.beyondLimit.count > 0) report.add("octaveBeyondLimit", undefined, pitchContext.beyondLimit.count)

  const score: Score = {
    ...base,
    keySignature: nameToKeySignature(firstRegime.storedName),
    tonicMode: choices.tonicMode,
    timeSignature: firstTime,
    tempo: {
      ...base.tempo,
      bpm: Math.min(MAX_TEMPO, Math.max(1, directions.tempo?.bpm ?? base.tempo.bpm)),
      label: directions.tempo?.label ?? null,
    },
    parts,
    measureProperties,
    lineBreaks: [],
    pageBreaks: [],
    midBarBreaks: [],
    slurs,
    annotations: directions.annotations as Annotation[],
    voltas: barlines.voltas,
    chords: directions.chords,
  }

  const checked = scoreSchema.safeParse(score)
  if (!checked.success) throw new Error(`MusicXML import built an invalid score: ${checked.error.issues[0]?.message ?? "unknown"}`)

  return {
    score,
    exportPrefs: withMusicXmlPrefs({}, { baseOctave: choices.baseOctave, format: DEFAULT_MUSICXML_FORMAT, parts: exportParts }),
    report: report.lines(),
    partCount: parts.length,
    measureCount,
  }
}
