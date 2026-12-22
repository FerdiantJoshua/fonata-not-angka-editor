// Score → MusicXML 4.0 (score-partwise). Pure: same score + prefs in, same bytes out.
//
// Order of work:
// 1. Pick the parts (the first one is the "carrier": chords and score-wide marks go there).
// 2. Per part: divisions → note events → ties → beams (rhythm.ts).
// 3. Per measure: attributes, barlines, notes (pitch + accidentals + notations + lyrics),
//    directions/harmony (timeline.ts).
// 4. Header: work, identification, defaults, credits, part-list.
//
// Only elements that exist in MusicXML 3.1 are used. No custom namespace, no Bézier values.
import {
  PAGE_PIXEL_SIZES, keySignatureToName,
  type Part, type Score, type Slur, type Volta,
} from "@/src/model"
import {
  buildTieTargets, displayBarNumber, effectiveTimeSignatures, effectiveTonicMode, hasPickup,
} from "@/src/model/accessors"
import {
  AccidentalTracker, computePitch, keyNameToFifths, type PitchInput, type WrittenPitch,
} from "./pitch"
import { partPrefsFor, type MusicXmlClef, type MusicXmlPrefs } from "./prefs"
import {
  applyTieTargets, assignPartBeams, buildPartEvents, middleBarlineOnsets, partDivisions, type ExportNote, type PartEvents,
} from "./rhythm"
import {
  buildNotePositions, buildPartItems, collectCarrierPositions, placeTimeline, type NotePosition,
} from "./timeline"
import { el, renderXmlDocument, type XmlNode } from "./xml-writer"

export interface MusicXmlExportOptions {
  // Part ids to write, in score order. Default: every visible part.
  includedPartIds?: string[]
}

// ── Page and credits (tenths: 40 tenths = 7 mm) ─────────────────────────────

const TENTHS_PER_MM = 40 / 7
const MM_PER_PIXEL = 25.4 / 96
const SCALING_MILLIMETERS = 7
const SCALING_TENTHS = 40
const CREDIT_LINE_STEP = 20
const TITLE_DROP = 30
const CREDIT_GAP = 30
const FOOTER_RISE = 15
const CREDIT_FONT_SIZE = { title: 24, subtitle: 14, other: 11 }

const toTenths = (millimeters: number) => Math.round(millimeters * TENTHS_PER_MM)

type CreditKind = "title" | "subtitle" | "composer" | "lyricist" | "arranger" | "rights"

function creditNode(kind: CreditKind, text: string, x: number, firstY: number, justify: "left" | "center" | "right", fontSize: number): XmlNode {
  const lines = text.split("\n")
  return el("credit", { page: 1 }, [
    el("credit-type", {}, kind),
    ...lines.map((line, index) => el("credit-words", {
      "default-x": x,
      "default-y": firstY - index * CREDIT_LINE_STEP,
      justify,
      valign: "top",
      "font-size": fontSize,
    }, line)),
  ])
}

function nonEmpty(text: string | null): string | null {
  return text !== null && text.trim() !== "" ? text : null
}

function buildDefaultsAndCredits(score: Score): { defaults: XmlNode; credits: XmlNode[] } {
  const settings = score.displaySettings
  const pixelSize = PAGE_PIXEL_SIZES[settings.pageSize]
  const pageWidth = toTenths(pixelSize.width * MM_PER_PIXEL)
  const pageHeight = toTenths(pixelSize.height * MM_PER_PIXEL)
  const margins = {
    left: toTenths(settings.margins.left), right: toTenths(settings.margins.right),
    top: toTenths(settings.margins.top), bottom: toTenths(settings.margins.bottom),
  }
  const defaults = el("defaults", {}, [
    el("scaling", {}, [el("millimeters", {}, SCALING_MILLIMETERS), el("tenths", {}, SCALING_TENTHS)]),
    el("page-layout", {}, [
      el("page-height", {}, pageHeight),
      el("page-width", {}, pageWidth),
      el("page-margins", { type: "both" }, [
        el("left-margin", {}, margins.left), el("right-margin", {}, margins.right),
        el("top-margin", {}, margins.top), el("bottom-margin", {}, margins.bottom),
      ]),
    ]),
  ])

  const credits: XmlNode[] = []
  const centerX = Math.round(pageWidth / 2)
  let y = pageHeight - margins.top - TITLE_DROP
  const title = nonEmpty(score.title)
  if (title) {
    credits.push(creditNode("title", title, centerX, y, "center", CREDIT_FONT_SIZE.title))
    y -= CREDIT_LINE_STEP * title.split("\n").length
  }
  const subtitle = nonEmpty(score.subtitle)
  if (subtitle) {
    credits.push(creditNode("subtitle", subtitle, centerX, y, "center", CREDIT_FONT_SIZE.subtitle))
    y -= CREDIT_LINE_STEP * subtitle.split("\n").length
  }
  y -= CREDIT_GAP
  const lyricist = nonEmpty(score.lyricist)
  if (lyricist) credits.push(creditNode("lyricist", lyricist, margins.left, y, "left", CREDIT_FONT_SIZE.other))
  const composer = nonEmpty(score.composer)
  let rightY = y
  if (composer) {
    credits.push(creditNode("composer", composer, pageWidth - margins.right, rightY, "right", CREDIT_FONT_SIZE.other))
    rightY -= CREDIT_LINE_STEP * composer.split("\n").length
  }
  const arranger = nonEmpty(score.arranger)
  if (arranger) credits.push(creditNode("arranger", arranger, pageWidth - margins.right, rightY, "right", CREDIT_FONT_SIZE.other))
  const footer = nonEmpty(score.footerText)
  if (footer) credits.push(creditNode("rights", footer, centerX, margins.bottom + FOOTER_RISE, "center", CREDIT_FONT_SIZE.other))
  return { defaults, credits }
}

// ── Keys, clefs, barlines ───────────────────────────────────────────────────

function keyNamesPerMeasure(score: Score): string[] {
  let current = "C"
  try {
    current = keySignatureToName(score.keySignature)
  } catch {
    // unknown signature: fall back to C
  }
  return score.measureProperties.map((property) => {
    if (property.keyChange) current = property.keyChange.key
    return current
  })
}

// The key in force at bar 1: where the export dialog's register hint starts from.
export function openingKeyName(score: Score): string {
  return keyNamesPerMeasure(score)[0] ?? "C"
}

function clefNode(clef: MusicXmlClef): XmlNode {
  if (clef === "bass") return el("clef", {}, [el("sign", {}, "F"), el("line", {}, 4)])
  return el("clef", {}, [
    el("sign", {}, "G"),
    el("line", {}, 2),
    clef === "treble-8vb" ? el("clef-octave-change", {}, -1) : null,
  ])
}

const BAR_STYLE: Record<string, string | null> = {
  normal: null, double: "light-light", final: "light-heavy", heavy: "heavy", "double-heavy": "heavy-heavy",
}

interface VoltaMark {
  number: string
  text: string
}

// Ending number: the whole numbers in the text ("1." → "1", "1, 2." → "1, 2"),
// else the volta's position in its run of back-to-back voltas.
function voltaMarks(voltas: Volta[]): { starts: Map<number, VoltaMark>; stops: Map<number, VoltaMark> } {
  const starts = new Map<number, VoltaMark>()
  const stops = new Map<number, VoltaMark>()
  const sorted = [...voltas].sort((a, b) => a.startIndex - b.startIndex)
  let position = 0
  let previousEnd = -2
  for (const volta of sorted) {
    position = volta.startIndex === previousEnd + 1 ? position + 1 : 1
    previousEnd = volta.endIndex
    const digits = volta.text.match(/\d+/g)
    const mark = { number: digits ? digits.join(", ") : String(position), text: volta.text }
    starts.set(volta.startIndex, mark)
    stops.set(volta.endIndex, mark)
  }
  return { starts, stops }
}

function leftBarline(score: Score, measureIndex: number, volta: VoltaMark | undefined): XmlNode | null {
  const repeatStart = score.measureProperties[measureIndex].repeatStart
  if (!repeatStart && !volta) return null
  return el("barline", { location: "left" }, [
    repeatStart ? el("bar-style", {}, "heavy-light") : null,
    volta ? el("ending", { number: volta.number, type: "start" }, volta.text) : null,
    repeatStart ? el("repeat", { direction: "forward" }) : null,
  ])
}

// repeatEnd wins over barlineEnd (the stored barline is kept, just not drawn).
function rightBarline(score: Score, measureIndex: number, volta: VoltaMark | undefined): XmlNode | null {
  const property = score.measureProperties[measureIndex]
  const barStyle = property.repeatEnd ? "light-heavy" : BAR_STYLE[property.barlineEnd]
  if (!barStyle && !volta && !property.repeatEnd) return null
  return el("barline", { location: "right" }, [
    barStyle ? el("bar-style", {}, barStyle) : null,
    volta ? el("ending", { number: volta.number, type: "stop" }) : null,
    property.repeatEnd
      ? el("repeat", { direction: "backward", times: property.repetitionCount ?? undefined })
      : null,
  ])
}

// ── Lyrics and slurs ────────────────────────────────────────────────────────

interface LyricMark {
  verse: number
  syllabic: "single" | "begin" | "middle" | "end"
  text: string
  extend: boolean
}

// noteId → lyric marks. A hyphen connector means "this syllable continues into the next".
function buildLyrics(part: Part): Map<string, LyricMark[]> {
  const byNote = new Map<string, LyricMark[]>()
  const orderedIds = part.measures.flatMap((measure) => measure.notes.map((note) => note.id))
  for (const line of part.lyricLines) {
    let previousHyphen = false
    for (const noteId of orderedIds) {
      const syllable = line.syllables[noteId]
      if (!syllable) continue
      const thisHyphen = syllable.connector === "hyphen"
      const syllabic = previousHyphen ? (thisHyphen ? "middle" : "end") : (thisHyphen ? "begin" : "single")
      previousHyphen = thisHyphen
      if (syllable.text.trim() === "" && syllable.connector !== "extend") continue
      const marks = byNote.get(noteId) ?? []
      marks.push({ verse: line.verseNumber, syllabic, text: syllable.text, extend: syllable.connector === "extend" })
      byNote.set(noteId, marks)
    }
  }
  return byNote
}

interface SlurMark {
  number: number
  placement: "above" | "below"
}

// Slur numbers: overlapping slurs in a part get different numbers.
function buildSlurMarks(
  slurs: Slur[],
  partEvents: PartEvents,
  positions: Map<string, NotePosition>,
): { starts: Map<ExportNote, SlurMark[]>; stops: Map<ExportNote, SlurMark[]> } {
  const starts = new Map<ExportNote, SlurMark[]>()
  const stops = new Map<ExportNote, SlurMark[]>()
  const SPAN = 1e9
  const positionKey = (noteId: string, atEnd: boolean) => {
    const position = positions.get(noteId)
    return position ? position.measureIndex * SPAN + position.tick + (atEnd ? position.ticks : 0) : 0
  }
  const usable = slurs
    .map((slur) => {
      const startEvent = partEvents.eventsByNoteId.get(slur.startNoteId)?.[0]
      const endRun = partEvents.eventsByNoteId.get(slur.endNoteId)
      const endEvent = endRun?.[endRun.length - 1]
      return { slur, startEvent, endEvent, start: positionKey(slur.startNoteId, false), end: positionKey(slur.endNoteId, true) }
    })
    .filter((entry): entry is typeof entry & { startEvent: ExportNote; endEvent: ExportNote } =>
      entry.startEvent !== undefined && entry.endEvent !== undefined && entry.startEvent !== entry.endEvent)
    .sort((a, b) => a.start - b.start)

  const open: { end: number; number: number }[] = []
  for (const entry of usable) {
    const stillOpen = open.filter((active) => active.end > entry.start)
    open.length = 0
    open.push(...stillOpen)
    let number = 1
    while (open.some((active) => active.number === number)) number++
    open.push({ end: entry.end, number })
    const mark: SlurMark = { number, placement: entry.slur.direction }
    starts.set(entry.startEvent, [...(starts.get(entry.startEvent) ?? []), mark])
    stops.set(entry.endEvent, [...(stops.get(entry.endEvent) ?? []), mark])
  }
  return { starts, stops }
}

// ── Notes ───────────────────────────────────────────────────────────────────

interface NoteContext {
  keyName: string
  baseOctave: number
  octaveShift: number
  tracker: AccidentalTracker
  lyrics: Map<string, LyricMark[]>
  slurStarts: Map<ExportNote, SlurMark[]>
  slurStops: Map<ExportNote, SlurMark[]>
}

function pitchNode(pitch: WrittenPitch): XmlNode {
  return el("pitch", {}, [
    el("step", {}, pitch.step),
    pitch.alter !== 0 ? el("alter", {}, pitch.alter) : null,
    el("octave", {}, pitch.octave),
  ])
}

function timingNodes(event: ExportNote): { type: XmlNode[]; modification: XmlNode | null } {
  return {
    type: [el("type", {}, event.type ?? ""), ...Array.from({ length: event.dots }, () => el("dot"))],
    modification: event.tuplet
      ? el("time-modification", {}, [el("actual-notes", {}, event.tuplet.actual), el("normal-notes", {}, event.tuplet.normal)])
      : null,
  }
}

function beamNodes(event: ExportNote): XmlNode[] {
  return event.beams.map((beam) => el("beam", { number: beam.number }, beam.value))
}

function notationsNode(event: ExportNote, context: NoteContext): XmlNode | null {
  const articulations = event.startsHead && event.source ? event.source.articulations : []
  const marks: XmlNode[] = []
  if (event.tieStop) marks.push(el("tied", { type: "stop" }))
  if (event.tieStart) marks.push(el("tied", { type: "start" }))
  for (const slur of context.slurStops.get(event) ?? []) marks.push(el("slur", { type: "stop", number: slur.number }))
  for (const slur of context.slurStarts.get(event) ?? []) marks.push(el("slur", { type: "start", number: slur.number, placement: slur.placement }))
  if (event.tuplet?.position === "start") marks.push(el("tuplet", { type: "start" }))
  if (event.tuplet?.position === "end") marks.push(el("tuplet", { type: "stop" }))
  const written = articulations.filter((mark) => mark !== "fermata")
  if (written.length > 0) marks.push(el("articulations", {}, written.map((mark) => el(mark))))
  if (articulations.includes("fermata")) marks.push(el("fermata"))
  return marks.length > 0 ? el("notations", {}, marks) : null
}

function lyricNodes(event: ExportNote, context: NoteContext): XmlNode[] {
  if (!event.startsHead || !event.head) return []
  return (context.lyrics.get(event.head.id) ?? []).map((mark) =>
    el("lyric", { number: mark.verse }, [
      el("syllabic", {}, mark.syllabic),
      el("text", {}, mark.text),
      mark.extend ? el("extend") : null,
    ]))
}

// The host note, then one <chord/> note per divisi pitch (type, duration and tuplet copied).
function noteNodesFor(event: ExportNote, context: NoteContext): XmlNode[] {
  const timing = timingNodes(event)
  const voice = el("voice", {}, 1)

  if (event.kind === "rest") {
    return [el("note", {}, [
      event.measureRest ? el("rest", { measure: "yes" }) : el("rest"),
      el("duration", {}, event.duration),
      voice,
      ...(event.measureRest ? [] : timing.type),
      timing.modification,
      ...beamNodes(event),
      notationsNode(event, context),
    ])]
  }

  const head = event.head
  if (!head || head.degree === null) throw new Error("MusicXML export: a sounding event has no head note")
  const lines: PitchInput[] = [
    { degree: head.degree, octave: head.octave, accidental: head.accidental },
    ...(head.divisi ?? []),
  ]
  return lines.map((line, index) => {
    const pitch = computePitch(line, context.keyName, context.baseOctave, context.octaveShift)
    const accidental = context.tracker.mark(pitch, event.tieStop)
    const isHost = index === 0
    return el("note", {}, [
      isHost ? null : el("chord"),
      pitchNode(pitch),
      el("duration", {}, event.duration),
      isHost && event.tieStop ? el("tie", { type: "stop" }) : null,
      isHost && event.tieStart ? el("tie", { type: "start" }) : null,
      voice,
      ...timing.type,
      accidental ? el("accidental", {}, accidental) : null,
      timing.modification,
      ...beamNodes(event),
      isHost ? notationsNode(event, context) : null,
      ...(isHost ? lyricNodes(event, context) : []),
    ])
  })
}

// ── One part ────────────────────────────────────────────────────────────────

interface PartBuildContext {
  score: Score
  prefs: MusicXmlPrefs
  positions: Map<string, NotePosition>
  tieTargets: Map<string, string>
  carrierPositions: number[]
  carrierId: string
  voltas: ReturnType<typeof voltaMarks>
  keyNames: string[]
}

function buildPart(part: Part, partId: string, context: PartBuildContext): XmlNode {
  const { score, prefs, positions } = context
  const isCarrier = part.id === context.carrierId
  const partPrefs = partPrefsFor(prefs, part.id)
  const divisions = partDivisions(part, isCarrier ? context.carrierPositions : [])
  const partEvents = buildPartEvents(score, part, divisions)
  applyTieTargets(partEvents, context.tieTargets)
  assignPartBeams(score, partEvents)

  const partSlurs = score.slurs.filter((slur) => slur.partId === part.id)
  const { starts: slurStarts, stops: slurStops } = buildSlurMarks(partSlurs, partEvents, positions)
  const lyrics = buildLyrics(part)
  const items = buildPartItems({ score, partId: part.id, divisions, isCarrier, positions })
  const timeSignatures = effectiveTimeSignatures(score)
  const pickup = hasPickup(score)

  const middleBarlines = middleBarlineOnsets(score, divisions)

  const measures = part.measures.map((_, measureIndex) => {
    const property = score.measureProperties[measureIndex]
    const keyName = context.keyNames[measureIndex]
    const noteContext: NoteContext = {
      keyName, baseOctave: prefs.baseOctave, octaveShift: partPrefs.octaveShift,
      tracker: new AccidentalTracker(keyNameToFifths(keyName)),
      lyrics, slurStarts, slurStops,
    }

    const isFirst = measureIndex === 0
    const printAttrs = score.pageBreaks.includes(measureIndex)
      ? { "new-page": "yes" }
      : score.lineBreaks.includes(measureIndex) ? { "new-system": "yes" } : null

    const timeSignature = timeSignatures[measureIndex]
    const mode = effectiveTonicMode(score, measureIndex)
    const attributes = (isFirst || property.keyChange || property.timeSignatureChange)
      ? el("attributes", {}, [
        isFirst ? el("divisions", {}, divisions) : null,
        (isFirst || property.keyChange)
          ? el("key", {}, [
            el("fifths", {}, keyNameToFifths(keyName)),
            mode === "do" ? el("mode", {}, "major") : mode === "la" ? el("mode", {}, "minor") : null,
          ])
          : null,
        (isFirst || property.timeSignatureChange)
          ? el("time", {}, [el("beats", {}, timeSignature.numerator), el("beat-type", {}, timeSignature.denominator)])
          : null,
        isFirst ? clefNode(partPrefs.clef) : null,
      ])
      : null

    const middle = middleBarlines.get(measureIndex)
    const middleBarline = (onset: number): XmlNode[] => middle?.onset === onset
      ? [el("barline", { location: "middle" }, [el("bar-style", {}, BAR_STYLE[middle.barline] ?? "regular")])]
      : []

    const music = placeTimeline(
      partEvents.measures[measureIndex],
      (event) => [...middleBarline(event.onset), ...noteNodesFor(event, noteContext)],
      items.get(measureIndex) ?? [],
    )

    const isPickupBar = isFirst && pickup
    return el("measure", {
      number: displayBarNumber(score, measureIndex),
      implicit: isPickupBar ? "yes" : undefined,
    }, [
      printAttrs ? el("print", printAttrs) : null,
      attributes,
      leftBarline(score, measureIndex, context.voltas.starts.get(measureIndex)),
      ...music,
      rightBarline(score, measureIndex, context.voltas.stops.get(measureIndex)),
    ])
  })

  return el("part", { id: partId }, measures)
}

// ── Entry point ─────────────────────────────────────────────────────────────

export function serializeMusicXml(score: Score, prefs: MusicXmlPrefs, options: MusicXmlExportOptions = {}): string {
  const included = score.parts.filter((part) =>
    options.includedPartIds ? options.includedPartIds.includes(part.id) : part.visible)
  if (included.length === 0) throw new Error("MusicXML export: no part is included")

  const positions = buildNotePositions(score)
  const context: PartBuildContext = {
    score, prefs, positions,
    tieTargets: buildTieTargets(score),
    carrierPositions: collectCarrierPositions(score, positions),
    carrierId: included[0].id,
    voltas: voltaMarks(score.voltas),
    keyNames: keyNamesPerMeasure(score),
  }

  const partIds = included.map((_, index) => `P${index + 1}`)
  const { defaults, credits } = buildDefaultsAndCredits(score)
  const creators: XmlNode[] = []
  const composer = nonEmpty(score.composer)
  const lyricist = nonEmpty(score.lyricist)
  const arranger = nonEmpty(score.arranger)
  if (composer) creators.push(el("creator", { type: "composer" }, composer))
  if (lyricist) creators.push(el("creator", { type: "lyricist" }, lyricist))
  if (arranger) creators.push(el("creator", { type: "arranger" }, arranger))

  const root = el("score-partwise", { version: "4.0" }, [
    nonEmpty(score.title) ? el("work", {}, [el("work-title", {}, score.title)]) : null,
    el("identification", {}, [...creators, el("encoding", {}, [el("software", {}, "Fonata")])]),
    defaults,
    ...credits,
    el("part-list", {}, included.map((part, index) =>
      el("score-part", { id: partIds[index] }, [el("part-name", {}, part.name)]))),
    ...included.map((part, index) => buildPart(part, partIds[index], context)),
  ])
  return renderXmlDocument(root)
}
