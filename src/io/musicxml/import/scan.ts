// Phase 1 of an import: walk the whole file once and describe what is in it.
//
// - Each <measure> is walked with a time cursor in that part's <divisions> (they can change mid-file):
//   <backup> subtracts, <forward> adds, a note advances unless it is a <chord/> member.
// - Every note, rest, direction and harmony gets a start time in ticks (120 per quarter).
// - Notes are grouped into candidates: one per (part, staff, voice). Each included candidate
//   becomes one Fonata part.
// - Nothing here depends on dialog choices. The result feeds the dialog and then buildScore.
import type { ArticulationMark } from "@/src/model"
import { DEFAULT_DIVISION } from "@/src/model"
import { STEPS, keySignatureAlter, type Step, type WrittenPitch } from "../pitch"
import type { MusicXmlClef } from "../prefs"
import { child, childNumber, childText, children, type XmlElement } from "./read"
import { diatonicNumber, regimeFromFifths } from "./pitch"
import type { ReportKind } from "./report"
import {
  type DirectionItem, type DirectionSound, type ImportScan, type ParsedBarline, type ParsedDirection,
  type ParsedHarmony, type ParsedHeader, type ParsedLyric, type ParsedMeasure, type ParsedNote, type ParsedPart,
  type ScanCandidate, type ScanIssue, type Syllabic,
} from "./types"

export const MAX_INCLUDED_CANDIDATES = 10

// <type> → length in ticks (longer than a whole, or shorter than a 32nd, included).
const TYPE_TICKS: Record<string, number> = {
  maxima: 3840, long: 1920, breve: 960, whole: 480, half: 240, quarter: 120, eighth: 60,
  "16th": 30, "32nd": 15, "64th": 7.5, "128th": 3.75, "256th": 1.875, "512th": 0.9375, "1024th": 0.46875,
}

export const dotFactor = (dots: number): number => 2 - 2 ** -dots

const ARTICULATION_ELEMENTS: Partial<Record<string, ArticulationMark>> = { accent: "accent", staccato: "staccato", tenuto: "tenuto" }

function toInteger(text: string | undefined, fallback: number): number {
  if (text === undefined) return fallback
  const value = Number.parseInt(text, 10)
  return Number.isFinite(value) ? value : fallback
}

function ticksOf(divisionsValue: number, divisions: number): number {
  return (divisionsValue * DEFAULT_DIVISION) / divisions
}

// "line one\n      line two" → "line one\nline two"
export function normalizeLines(text: string): string {
  return text.split("\n").map((line) => line.trim()).filter((line, index, all) => line !== "" || index < all.length - 1).join("\n").trim()
}

// ── Notes ───────────────────────────────────────────────────────────────────

function parsePitch(pitch: XmlElement): WrittenPitch | null {
  const step = childText(pitch, "step")
  const octave = childNumber(pitch, "octave")
  if (!step || !(STEPS as string[]).includes(step) || octave === undefined) return null
  return { step: step as Step, alter: Math.round(childNumber(pitch, "alter") ?? 0), octave }
}

function parseLyric(lyric: XmlElement, fallbackVerse: number): ParsedLyric | null {
  const text = children(lyric, "text").map((part) => part.text).join("")
  const extend = child(lyric, "extend") !== undefined
  if (text === "" && !extend) return null
  const syllabic = (childText(lyric, "syllabic") ?? "single") as Syllabic
  const verse = toInteger(lyric.attrs.number?.replace(/\D/g, ""), fallbackVerse)
  return { verse, text, syllabic, extend }
}

interface NoteContext {
  divisions: number
  measureIndex: number
}

// Type and dots from <type>, else from <duration> (undone for a tuplet's ratio).
function resolveLength(
  note: XmlElement,
  context: NoteContext,
  tuplet: ParsedNote["tuplet"],
): { typeTicks: number | null; dots: number; measureRest: boolean } {
  const dots = children(note, "dot").length
  const typeName = childText(note, "type")
  if (typeName !== undefined && TYPE_TICKS[typeName] !== undefined) {
    return { typeTicks: TYPE_TICKS[typeName], dots, measureRest: false }
  }
  const rest = child(note, "rest")
  const duration = childNumber(note, "duration")
  if (rest && (rest.attrs.measure === "yes" || typeName === undefined)) {
    return { typeTicks: null, dots: 0, measureRest: true }
  }
  if (duration !== undefined) {
    const ratio = tuplet ? tuplet.actual / tuplet.normal : 1
    const wanted = ticksOf(duration, context.divisions) * ratio
    for (const ticks of Object.values(TYPE_TICKS)) {
      if (ticks < 15) continue
      for (let candidateDots = 0; candidateDots <= 2; candidateDots++) {
        if (Math.abs(ticks * dotFactor(candidateDots) - wanted) < 0.01) {
          return { typeTicks: ticks, dots: candidateDots, measureRest: false }
        }
      }
    }
  }
  return { typeTicks: null, dots: 0, measureRest: false }
}

interface Notations {
  tieStart: boolean
  tieStop: boolean
  slurs: ParsedNote["slurs"]
  articulations: ArticulationMark[]
  droppedMarks: number
  tupletBracket: "start" | "stop" | null
  nested: boolean
}

function parseNotations(note: XmlElement): Notations {
  const result: Notations = {
    tieStart: false, tieStop: false, slurs: [], articulations: [], droppedMarks: 0, tupletBracket: null, nested: false,
  }
  for (const tie of children(note, "tie")) {
    if (tie.attrs.type === "start") result.tieStart = true
    if (tie.attrs.type === "stop") result.tieStop = true
  }
  let tupletStarts = 0
  for (const notations of children(note, "notations")) {
    for (const item of notations.children) {
      switch (item.name) {
        case "tied":
          if (item.attrs.type === "start") result.tieStart = true
          if (item.attrs.type === "stop") result.tieStop = true
          break
        case "slur":
          if (item.attrs.type === "start" || item.attrs.type === "stop") {
            result.slurs.push({
              type: item.attrs.type,
              number: toInteger(item.attrs.number, 1),
              placement: item.attrs.placement === "below" ? "below" : "above",
            })
          }
          break
        case "tuplet":
          if (item.attrs.type === "start") {
            tupletStarts++
            if (tupletStarts === 1) result.tupletBracket = "start"
          } else if (item.attrs.type === "stop") {
            result.tupletBracket = result.tupletBracket ?? "stop"
          }
          break
        case "fermata":
          if (!result.articulations.includes("fermata")) result.articulations.push("fermata")
          break
        case "articulations":
          for (const mark of item.children) {
            const known = ARTICULATION_ELEMENTS[mark.name]
            if (known) {
              if (!result.articulations.includes(known)) result.articulations.push(known)
            } else {
              result.droppedMarks++
            }
          }
          break
        case "ornaments":
        case "technical":
          result.droppedMarks += Math.max(1, item.children.length)
          break
        case "arpeggiate":
        case "non-arpeggiate":
        case "glissando":
        case "slide":
          result.droppedMarks++
          break
      }
    }
  }
  result.nested = tupletStarts >= 2
  return result
}

function parseTuplet(note: XmlElement, notations: Notations): ParsedNote["tuplet"] {
  const modification = child(note, "time-modification")
  if (!modification) return null
  const actual = childNumber(modification, "actual-notes")
  const normal = childNumber(modification, "normal-notes")
  if (actual === undefined || normal === undefined || normal <= 0) return null
  return { actual, normal, bracket: notations.tupletBracket, nested: notations.nested }
}

// ── Directions, harmonies, barlines ─────────────────────────────────────────

const BEAT_UNIT_TICKS: Record<string, number> = { whole: 480, half: 240, quarter: 120, eighth: 60, "16th": 30 }

function parseMetronome(metronome: XmlElement): number | null {
  const unit = BEAT_UNIT_TICKS[childText(metronome, "beat-unit") ?? ""]
  const perMinute = Number.parseFloat(childText(metronome, "per-minute") ?? "")
  if (unit === undefined || !Number.isFinite(perMinute) || perMinute <= 0) return null
  const dotted = child(metronome, "beat-unit-dot") !== undefined
  return Math.round((perMinute * unit * (dotted ? 1.5 : 1)) / DEFAULT_DIVISION)
}

function parseSound(sound: XmlElement): DirectionSound {
  const tempo = Number.parseFloat(sound.attrs.tempo ?? "")
  return {
    tempo: Number.isFinite(tempo) && tempo > 0 ? Math.round(tempo) : undefined,
    dacapo: sound.attrs.dacapo === "yes" || undefined,
    dalsegno: sound.attrs.dalsegno !== undefined || undefined,
    fine: sound.attrs.fine !== undefined || undefined,
    tocoda: sound.attrs.tocoda !== undefined || undefined,
    segno: sound.attrs.segno !== undefined || undefined,
    coda: sound.attrs.coda !== undefined || undefined,
  }
}

function parseDirectionItems(direction: XmlElement): DirectionItem[] {
  const items: DirectionItem[] = []
  for (const directionType of children(direction, "direction-type")) {
    for (const item of directionType.children) {
      switch (item.name) {
        case "words":
          if (item.text !== "") {
            items.push({
              type: "words", text: item.text,
              italic: item.attrs["font-style"] === "italic", bold: item.attrs["font-weight"] === "bold",
            })
          }
          break
        case "dynamics":
          for (const dynamic of item.children) {
            const value = dynamic.name === "other-dynamics" ? dynamic.text : dynamic.name
            if (value !== "") items.push({ type: "dynamics", value })
          }
          break
        case "wedge": {
          const kind = item.attrs.type
          if (kind === "crescendo" || kind === "diminuendo" || kind === "stop") {
            items.push({ type: "wedge", kind, number: toInteger(item.attrs.number, 1) })
          }
          break
        }
        case "metronome":
          items.push({ type: "metronome", bpm: parseMetronome(item) })
          break
        case "segno":
          items.push({ type: "segno" })
          break
        case "coda":
          items.push({ type: "coda" })
          break
        case "rehearsal":
          if (item.text !== "") items.push({ type: "rehearsal", text: item.text })
          break
      }
    }
  }
  return items
}

function parseHarmony(harmony: XmlElement, measureIndex: number, timeTicks: number): ParsedHarmony {
  const root = child(harmony, "root")
  const bass = child(harmony, "bass")
  const kind = child(harmony, "kind")
  return {
    measureIndex,
    timeTicks,
    rootStep: root ? childText(root, "root-step") ?? null : null,
    rootAlter: root ? Math.round(childNumber(root, "root-alter") ?? 0) : 0,
    kindValue: kind?.text ?? "",
    kindText: kind && kind.attrs.text !== undefined ? kind.attrs.text : null,
    bassStep: bass ? childText(bass, "bass-step") ?? null : null,
    bassAlter: bass ? Math.round(childNumber(bass, "bass-alter") ?? 0) : 0,
  }
}

function parseBarline(barline: XmlElement): ParsedBarline {
  const repeat = child(barline, "repeat")
  const times = repeat ? Number.parseInt(repeat.attrs.times ?? "", 10) : NaN
  return {
    barStyle: childText(barline, "bar-style") ?? null,
    repeat: repeat && (repeat.attrs.direction === "forward" || repeat.attrs.direction === "backward")
      ? { direction: repeat.attrs.direction, times: Number.isFinite(times) ? times : null }
      : null,
    endings: children(barline, "ending").flatMap((ending) =>
      ending.attrs.type === "start" || ending.attrs.type === "stop" || ending.attrs.type === "discontinue"
        ? [{ number: ending.attrs.number ?? "", type: ending.attrs.type, text: ending.text }]
        : []),
  }
}

// ── One part ────────────────────────────────────────────────────────────────

interface PartWalk {
  part: ParsedPart
  issues: Map<string, ScanIssue[]>   // candidate key (staff:voice) → issues
}

function clefFrom(clef: XmlElement): MusicXmlClef {
  const sign = childText(clef, "sign")
  if (sign === "F") return "bass"
  if (sign === "G" && childNumber(clef, "clef-octave-change") === -1) return "treble-8vb"
  return "treble"
}

function walkPart(partElement: XmlElement, name: string): PartWalk {
  const part: ParsedPart = { id: partElement.attrs.id ?? "", name, measures: [], staffCount: 1, clefByStaff: new Map() }
  const issues = new Map<string, ScanIssue[]>()
  const addIssue = (staff: number, voice: number, kind: ReportKind, measureIndex: number) => {
    const key = `${staff}:${voice}`
    const list = issues.get(key) ?? []
    list.push({ kind, measureIndex, count: 1 })
    issues.set(key, list)
  }
  let divisions = 1

  children(partElement, "measure").forEach((measureElement, measureIndex) => {
    const measure: ParsedMeasure = {
      index: measureIndex, divisions, implicit: measureElement.attrs.implicit === "yes",
      key: null, time: null, notes: [], directions: [], harmonies: [],
      leftBarline: null, rightBarline: null, breakCount: 0,
    }
    let cursor = 0                       // in divisions
    let host: ParsedNote | null = null   // the last non-chord note, which <chord/> members join
    let lyricFallback = 0

    for (const item of measureElement.children) {
      switch (item.name) {
        case "attributes": {
          const newDivisions = childNumber(item, "divisions")
          if (newDivisions && newDivisions > 0) { divisions = newDivisions; measure.divisions = newDivisions }
          const staves = childNumber(item, "staves")
          if (staves && staves > part.staffCount) part.staffCount = staves
          const key = child(item, "key")
          if (key && measure.key === null) {
            measure.key = { fifths: Math.round(childNumber(key, "fifths") ?? 0), mode: childText(key, "mode") ?? null }
          }
          const time = child(item, "time")
          if (time && measure.time === null) {
            const beats = (childText(time, "beats") ?? "").split("+").map((value) => Number.parseInt(value, 10))
            const numerator = beats.every(Number.isFinite) ? beats.reduce((sum, value) => sum + value, 0) : 0
            const denominator = Number.parseInt(childText(time, "beat-type") ?? "", 10)
            if (numerator > 0 && denominator > 0) measure.time = { numerator, denominator }
          }
          for (const clef of children(item, "clef")) {
            const staff = toInteger(clef.attrs.number, 1)
            if (!part.clefByStaff.has(staff)) part.clefByStaff.set(staff, clefFrom(clef))
          }
          break
        }
        case "backup":
          cursor -= childNumber(item, "duration") ?? 0
          break
        case "forward":
          cursor += childNumber(item, "duration") ?? 0
          break
        case "print":
          if (item.attrs["new-system"] === "yes" || item.attrs["new-page"] === "yes") measure.breakCount++
          break
        case "barline": {
          const parsed = parseBarline(item)
          if (item.attrs.location === "left") measure.leftBarline = parsed
          else if (item.attrs.location !== "middle") measure.rightBarline = parsed
          break
        }
        case "direction": {
          const offset = childNumber(item, "offset") ?? 0
          const sound = child(item, "sound")
          const direction: ParsedDirection = {
            measureIndex,
            timeTicks: ticksOf(cursor + offset, divisions),
            staff: childNumber(item, "staff") ?? null,
            voice: childNumber(item, "voice") ?? null,
            items: parseDirectionItems(item),
            sound: sound ? parseSound(sound) : {},
          }
          measure.directions.push(direction)
          break
        }
        case "sound":
          measure.directions.push({
            measureIndex, timeTicks: ticksOf(cursor, divisions), staff: null, voice: null, items: [], sound: parseSound(item),
          })
          break
        case "harmony":
          measure.harmonies.push(parseHarmony(item, measureIndex, ticksOf(cursor + (childNumber(item, "offset") ?? 0), divisions)))
          break
        case "note": {
          const staff = childNumber(item, "staff") ?? 1
          const voice = toInteger(childText(item, "voice"), 1)
          if (staff > part.staffCount) part.staffCount = staff
          if (child(item, "grace")) { addIssue(staff, voice, "graceNote", measureIndex); break }
          if (child(item, "cue")) break
          const durationDivisions = childNumber(item, "duration") ?? null
          const isChord = child(item, "chord") !== undefined

          if (isChord) {
            // Folds into the previous note: pitch, and a lyric only when the host has none.
            const pitch = child(item, "pitch") ? parsePitch(child(item, "pitch")!) : null
            if (host && pitch) {
              host.pitches.push(pitch)
              if (host.lyrics.length === 0) {
                const lyrics = children(item, "lyric").map((lyric) => parseLyric(lyric, ++lyricFallback)).filter((lyric): lyric is ParsedLyric => lyric !== null)
                host.lyrics.push(...lyrics)
              }
            }
            break
          }

          const notations = parseNotations(item)
          const tuplet = parseTuplet(item, notations)
          const length = resolveLength(item, { divisions, measureIndex }, tuplet)
          const isRest = child(item, "rest") !== undefined
          const pitch = child(item, "pitch") ? parsePitch(child(item, "pitch")!) : null
          const start = cursor
          if (durationDivisions !== null) cursor += durationDivisions

          if (length.typeTicks === null && !length.measureRest) {
            addIssue(staff, voice, "noType", measureIndex)
            host = null
            break
          }
          if (!isRest && !pitch) { host = null; break }    // unpitched notes have no degree

          const parsed: ParsedNote = {
            kind: isRest ? "rest" : "note",
            measureIndex, staff, voice,
            startTicks: ticksOf(start, divisions),
            typeTicks: length.typeTicks,
            dots: length.dots,
            measureRest: length.measureRest,
            durationTicks: durationDivisions === null ? null : ticksOf(durationDivisions, divisions),
            tuplet,
            pitches: pitch ? [pitch] : [],
            tieStart: notations.tieStart,
            tieStop: notations.tieStop,
            slurs: notations.slurs,
            articulations: notations.articulations,
            droppedMarks: notations.droppedMarks,
            lyrics: children(item, "lyric")
              .map((lyric) => parseLyric(lyric, ++lyricFallback))
              .filter((lyric): lyric is ParsedLyric => lyric !== null),
          }
          measure.notes.push(parsed)
          host = parsed
          break
        }
      }
    }
    part.measures.push(measure)
  })
  return { part, issues }
}

// ── Header ──────────────────────────────────────────────────────────────────

function parseHeader(root: XmlElement): ParsedHeader {
  const work = child(root, "work")
  const identification = child(root, "identification")
  return {
    workTitle: work ? childText(work, "work-title") || null : null,
    movementTitle: childText(root, "movement-title") || null,
    creators: identification
      ? children(identification, "creator").map((creator) => ({ type: creator.attrs.type ?? "", text: normalizeLines(creator.text) }))
      : [],
    credits: children(root, "credit").map((credit) => ({
      type: childText(credit, "credit-type") ?? "",
      text: normalizeLines(children(credit, "credit-words").map((words) => words.text).join("\n")),
    })),
  }
}

// Fonata writes <software>Fonata</software>. Chord pitch order is trusted only in its own files.
function isFonataFile(root: XmlElement): boolean {
  const identification = child(root, "identification")
  const encoding = identification ? child(identification, "encoding") : undefined
  return encoding ? children(encoding, "software").some((entry) => entry.text.startsWith("Fonata")) : false
}

// ── Candidates ──────────────────────────────────────────────────────────────

function buildCandidates(parts: ParsedPart[], issuesByPart: Map<string, ScanIssue[]>[]): ScanCandidate[] {
  const candidates: ScanCandidate[] = []
  parts.forEach((part, partIndex) => {
    const combos = new Map<string, { staff: number; voice: number }>()
    for (const measure of part.measures) {
      for (const note of measure.notes) combos.set(`${note.staff}:${note.voice}`, { staff: note.staff, voice: note.voice })
    }
    const sorted = [...combos.values()].sort((a, b) => a.staff - b.staff || a.voice - b.voice)
    const voicesPerStaff = new Map<number, number>()
    for (const combo of sorted) voicesPerStaff.set(combo.staff, (voicesPerStaff.get(combo.staff) ?? 0) + 1)
    const stavesUsed = new Set(sorted.map((combo) => combo.staff)).size

    for (const { staff, voice } of sorted) {
      const eventsByMeasure = part.measures.map((measure) =>
        measure.notes.filter((note) => note.staff === staff && note.voice === voice)
          .map((note, order) => ({ note, order }))
          .sort((a, b) => a.note.startTicks - b.note.startTicks || a.order - b.order)
          .map(({ note }) => note))
      const extentByMeasure = eventsByMeasure.map((events) =>
        events.reduce((end, note) => Math.max(end, note.startTicks + (note.durationTicks ?? note.typeTicks ?? 0)), 0))
      const diatonic: number[] = []
      let lastLowestPitch: WrittenPitch | null = null
      for (const events of eventsByMeasure) {
        for (const note of events) {
          if (note.pitches.length === 0) continue
          for (const pitch of note.pitches) diatonic.push(diatonicNumber(pitch))
          lastLowestPitch = [...note.pitches].sort((a, b) => diatonicNumber(a) - diatonicNumber(b))[0]
        }
      }
      diatonic.sort((a, b) => a - b)

      const nameParts = [part.name]
      if (stavesUsed > 1) nameParts.push(`staff ${staff}`)
      if ((voicesPerStaff.get(staff) ?? 1) > 1) nameParts.push(`voice ${voice}`)
      candidates.push({
        id: `${partIndex}:${staff}:${voice}`,
        partIndex, staff, voice,
        defaultName: nameParts.join(" "),
        clef: part.clefByStaff.get(staff) ?? "treble",
        includedByDefault: candidates.length < MAX_INCLUDED_CANDIDATES,
        eventsByMeasure, extentByMeasure, diatonic, lastLowestPitch,
        issues: issuesByPart[partIndex].get(`${staff}:${voice}`) ?? [],
      })
    }
  })
  return candidates
}

// ── Key and tonic mode prefill ──────────────────────────────────────────────

const RELATIVE_MINOR_OFFSET = 5   // letters from a major tonic to its relative minor's tonic

function guessTonicMode(
  firstKey: ImportScan["firstKey"],
  candidates: ScanCandidate[],
): "do" | "la" {
  if (!firstKey) return "do"
  if (firstKey.mode === "minor") return "la"
  if (firstKey.mode !== null) return "do"
  // No <mode>: La when the lowest voice ends on the relative minor's tonic.
  const included = candidates.filter((candidate) => candidate.includedByDefault && candidate.lastLowestPitch !== null)
  if (included.length === 0) return "do"
  const lowest = included.reduce((best, candidate) =>
    (candidate.diatonic[0] ?? Infinity) < (best.diatonic[0] ?? Infinity) ? candidate : best)
  const { regime } = regimeFromFifths(firstKey.fifths)
  const minorStep = STEPS[(STEPS.indexOf(regime.tonicLetter) + RELATIVE_MINOR_OFFSET) % 7]
  const last = lowest.lastLowestPitch!
  return last.step === minorStep && last.alter === keySignatureAlter(regime.fifths, minorStep) ? "la" : "do"
}

// ── Entry point ─────────────────────────────────────────────────────────────

export function scanMusicXml(root: XmlElement): ImportScan {
  const partList = child(root, "part-list")
  const names = new Map<string, string>()
  if (partList) {
    for (const scorePart of children(partList, "score-part")) {
      names.set(scorePart.attrs.id ?? "", childText(scorePart, "part-name") || scorePart.attrs.id || "Part")
    }
  }

  const walks = children(root, "part").map((partElement) => walkPart(partElement, names.get(partElement.attrs.id ?? "") ?? "Part"))
  const parts = walks.map((walk) => walk.part)
  const candidates = buildCandidates(parts, walks.map((walk) => walk.issues))

  const firstIncluded = candidates.find((candidate) => candidate.includedByDefault)
  const firstKey = firstIncluded
    ? parts[firstIncluded.partIndex].measures.find((measure) => measure.key !== null)?.key ?? null
    : null
  const defaultKeyName = regimeFromFifths(firstKey?.fifths ?? 0).regime.storedName

  return {
    parts,
    candidates,
    measureCount: Math.max(0, ...parts.map((part) => part.measures.length)),
    header: parseHeader(root),
    isFonataFile: isFonataFile(root),
    // Every part repeats the same breaks, so the first part's count is the file's.
    breakCount: (parts[0]?.measures ?? []).reduce((sum, measure) => sum + measure.breakCount, 0),
    firstKey,
    defaultKeyName,
    defaultTonicMode: guessTonicMode(firstKey, candidates),
  }
}
