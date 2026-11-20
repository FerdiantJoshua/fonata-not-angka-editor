// Directions, chord symbols and tempo, placed on a part's measure timeline.
//
// Flow per measure:
// 1. Each item has an onset (in the part's divisions) and a build(offset) function.
// 2. placeTimeline writes every item just before the note that is sounding at its onset.
//    If the onset is inside that note, the gap becomes <offset>.
// 3. END_OF_MEASURE items go after the last note.
import type { Annotation, Score } from "@/src/model"
import { CHORD_TICKS_PER_QUARTER, noteTicks } from "@/src/model/accessors"
import { parseChordText, PLACEHOLDER_ROOT, type ChordNoteName } from "./chord-text"
import { chordUnitsToDivisions, type ExportNote } from "./rhythm"
import { el, type XmlNode } from "./xml-writer"

export const END_OF_MEASURE = Number.POSITIVE_INFINITY

// Same onset: wedge stops first, then other directions, then chord symbols.
export const RANK_WEDGE_STOP = 0
export const RANK_DIRECTION = 1
export const RANK_HARMONY = 2

export interface TimelineItem {
  onset: number
  rank: number
  build: (offset: number) => XmlNode
}

// Items + note nodes → the measure's music data, in order.
export function placeTimeline(
  events: ExportNote[],
  noteNodesOf: (event: ExportNote) => XmlNode[],
  items: TimelineItem[],
): XmlNode[] {
  const ordered = items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => a.item.onset - b.item.onset || a.item.rank - b.item.rank || a.index - b.index)
    .map(({ item }) => item)

  const before = new Map<number, XmlNode[]>()   // event index → items written before it
  const trailing: XmlNode[] = []
  for (const item of ordered) {
    const hostIndex = events.findIndex((event) => item.onset >= event.onset && item.onset < event.onset + event.duration)
    if (hostIndex === -1) {
      trailing.push(item.build(0))
      continue
    }
    const nodes = before.get(hostIndex) ?? []
    nodes.push(item.build(item.onset - events[hostIndex].onset))
    before.set(hostIndex, nodes)
  }

  const output: XmlNode[] = []
  events.forEach((event, index) => {
    output.push(...(before.get(index) ?? []))
    output.push(...noteNodesOf(event))
  })
  output.push(...trailing)
  return output
}

// ── Node builders ───────────────────────────────────────────────────────────

export type Placement = "above" | "below"

interface DirectionOptions {
  placement?: Placement
  offset: number
  sound?: Record<string, string | number>
}

export function directionNode(types: XmlNode[], options: DirectionOptions): XmlNode {
  return el("direction", { placement: options.placement }, [
    ...types.map((type) => el("direction-type", {}, [type])),
    options.offset > 0 ? el("offset", {}, options.offset) : null,
    options.sound ? el("sound", options.sound) : null,
  ])
}

export function wordsNode(text: string, style: { italic?: boolean; bold?: boolean } = {}): XmlNode {
  return el("words", {
    "font-style": style.italic ? "italic" : undefined,
    "font-weight": style.bold ? "bold" : undefined,
  }, text)
}

export function metronomeNode(bpm: number): XmlNode {
  return el("metronome", {}, [el("beat-unit", {}, "quarter"), el("per-minute", {}, bpm)])
}

const DYNAMIC_ELEMENTS = new Set(["pp", "p", "mp", "mf", "f", "ff", "sfz"])

function noteNameNodes(prefix: "root" | "bass", name: ChordNoteName): XmlNode[] {
  return [
    el(`${prefix}-step`, {}, name.step),
    name.alter !== 0 ? el(`${prefix}-alter`, {}, name.alter) : null,
  ].filter((node): node is XmlNode => node !== null)
}

export function harmonyNode(text: string, offset: number): XmlNode {
  const parsed = parseChordText(text)
  const root = parsed.root ?? PLACEHOLDER_ROOT
  return el("harmony", {}, [
    el("root", {}, noteNameNodes("root", root)),
    el("kind", { text: parsed.kindText }, parsed.kindValue),
    parsed.bass ? el("bass", {}, noteNameNodes("bass", parsed.bass)) : null,
    offset > 0 ? el("offset", {}, offset) : null,
  ])
}

// Navigation text → the <sound> attribute that makes playback follow it.
function navigationSound(text: string): Record<string, string> | undefined {
  if (text === "segno") return { segno: "segno" }
  if (text === "coda") return { coda: "coda" }
  if (/^D\.C\./.test(text)) return { dacapo: "yes" }
  if (/^D\.S\./.test(text)) return { dalsegno: "segno" }
  if (text === "To Coda") return { tocoda: "coda" }
  if (text === "Fine") return { fine: "yes" }
  return undefined
}

// ── Positions ───────────────────────────────────────────────────────────────

// Where a Fonata note sits, in CHORD_TICKS_PER_QUARTER units. Exact for every part,
// so a score-wide item can be moved into any carrier part without rounding.
export interface NotePosition {
  partId: string
  measureIndex: number
  tick: number
  ticks: number
}

export function buildNotePositions(score: Score): Map<string, NotePosition> {
  const positions = new Map<string, NotePosition>()
  for (const part of score.parts) {
    part.measures.forEach((measure, measureIndex) => {
      let tick = 0
      for (const note of measure.notes) {
        const ticks = noteTicks(note, CHORD_TICKS_PER_QUARTER)
        positions.set(note.id, { partId: part.id, measureIndex, tick, ticks })
        tick += ticks
      }
    })
  }
  return positions
}

// Every score-wide position the carrier part must hit exactly, in chord units.
export function collectCarrierPositions(score: Score, positions: Map<string, NotePosition>): number[] {
  const collected: number[] = score.chords.map((chord) => chord.tickOffset)
  for (const annotation of score.annotations) {
    if (annotation.partId !== null) continue
    const start = annotation.noteId ? positions.get(annotation.noteId) : undefined
    if (start) collected.push(start.tick)
    const end = annotation.endNoteId ? positions.get(annotation.endNoteId) : undefined
    if (end) collected.push(end.tick + end.ticks)
  }
  return collected
}

// ── Items for one part ──────────────────────────────────────────────────────

interface PartItemsInput {
  score: Score
  partId: string
  divisions: number
  isCarrier: boolean
  positions: Map<string, NotePosition>
}

function lowestFreeNumber(inUse: Set<number>): number {
  let number = 1
  while (inUse.has(number)) number++
  return number
}

// Hairpin wedge numbers: overlapping wedges in one part get different numbers.
function allocateWedgeNumbers(hairpins: { id: string; start: number; end: number }[]): Map<string, number> {
  const assigned = new Map<string, number>()
  const open: { end: number; number: number }[] = []
  for (const hairpin of [...hairpins].sort((a, b) => a.start - b.start)) {
    const stillOpen = open.filter((entry) => entry.end > hairpin.start)
    open.length = 0
    open.push(...stillOpen)
    const number = lowestFreeNumber(new Set(open.map((entry) => entry.number)))
    open.push({ end: hairpin.end, number })
    assigned.set(hairpin.id, number)
  }
  return assigned
}

// measure index → items, for one part. The carrier part also gets chords, tempo and score-wide marks.
export function buildPartItems(input: PartItemsInput): Map<number, TimelineItem[]> {
  const { score, partId, divisions, isCarrier, positions } = input
  const byMeasure = new Map<number, TimelineItem[]>()
  const add = (measureIndex: number, item: TimelineItem) => {
    const list = byMeasure.get(measureIndex) ?? []
    list.push(item)
    byMeasure.set(measureIndex, list)
  }
  const toDivisions = (units: number) => chordUnitsToDivisions(units, divisions)
  const measureCount = score.measureProperties.length

  // Score tempo: first measure of the first included part.
  if (isCarrier) {
    const types: XmlNode[] = []
    if (score.tempo.label) types.push(wordsNode(score.tempo.label))
    types.push(metronomeNode(score.tempo.bpm))
    add(0, {
      onset: 0, rank: RANK_DIRECTION,
      build: (offset) => directionNode(types, { placement: "above", offset, sound: { tempo: score.tempo.bpm } }),
    })
  }

  // Chords.
  if (isCarrier) {
    for (const chord of score.chords) {
      if (chord.measureIndex >= measureCount) continue
      add(chord.measureIndex, {
        onset: toDivisions(chord.tickOffset), rank: RANK_HARMONY,
        build: (offset) => harmonyNode(chord.text, offset),
      })
    }
  }

  // Annotations: this part's own, plus score-wide ones when this is the carrier.
  const mine = score.annotations.filter((annotation) => annotation.partId === partId || (isCarrier && annotation.partId === null))
  const hairpins: { annotation: Annotation; start: { measureIndex: number; onset: number }; end: { measureIndex: number; onset: number } }[] = []

  for (const annotation of mine) {
    const anchor = annotation.noteId ? positions.get(annotation.noteId) : undefined
    const measureIndex = anchor ? anchor.measureIndex : annotation.measureIndex
    if (measureIndex >= measureCount) continue
    const onset = anchor ? toDivisions(anchor.tick) : 0
    const placementOf = (partPlacement: Placement): Placement => (annotation.partId === null ? "above" : partPlacement)
    const style = { italic: annotation.italic, bold: annotation.bold }

    switch (annotation.type) {
      case "dynamic":
        add(measureIndex, {
          onset, rank: RANK_DIRECTION,
          build: (offset) => directionNode(
            [DYNAMIC_ELEMENTS.has(annotation.value)
              ? el("dynamics", {}, [el(annotation.value)])
              : wordsNode(annotation.value, { italic: true, bold: true })],
            { placement: placementOf("below"), offset },
          ),
        })
        break
      case "text":
      case "modulationCue":
        add(measureIndex, {
          onset, rank: RANK_DIRECTION,
          build: (offset) => directionNode([wordsNode(annotation.value, annotation.type === "text" ? style : {})], { placement: "above", offset }),
        })
        break
      case "tempoChange": {
        const bpm = Number(annotation.value)
        add(measureIndex, {
          onset, rank: RANK_DIRECTION,
          build: (offset) => Number.isFinite(bpm) && bpm > 0
            ? directionNode([metronomeNode(bpm)], { placement: "above", offset, sound: { tempo: bpm } })
            : directionNode([wordsNode(annotation.value)], { placement: "above", offset }),
        })
        break
      }
      case "rehearsal":
        add(measureIndex, {
          onset: 0, rank: RANK_DIRECTION,
          build: (offset) => directionNode([el("rehearsal", {}, annotation.value)], { placement: "above", offset }),
        })
        break
      case "navigation": {
        const isSign = annotation.value === "segno" || annotation.value === "coda"
        const sound = navigationSound(annotation.value)
        add(measureIndex, {
          onset: isSign ? 0 : END_OF_MEASURE, rank: RANK_DIRECTION,
          build: (offset) => directionNode(
            [isSign ? el(annotation.value) : wordsNode(annotation.value, { bold: true })],
            { placement: "above", offset, sound },
          ),
        })
        break
      }
      case "hairpin": {
        const endAnchor = annotation.endNoteId ? positions.get(annotation.endNoteId) : undefined
        if (!anchor || !endAnchor) break
        hairpins.push({
          annotation,
          start: { measureIndex, onset },
          end: { measureIndex: endAnchor.measureIndex, onset: toDivisions(endAnchor.tick + endAnchor.ticks) },
        })
        break
      }
    }
  }

  // Wedges: number by overlap. Position key = measure first, then onset.
  const SPAN = 1e9
  const numbers = allocateWedgeNumbers(hairpins.map(({ annotation, start, end }) => ({
    id: annotation.id,
    start: start.measureIndex * SPAN + start.onset,
    end: end.measureIndex * SPAN + end.onset,
  })))
  for (const { annotation, start, end } of hairpins) {
    const number = numbers.get(annotation.id) ?? 1
    const wedgeType = annotation.value === "dim" ? "diminuendo" : "crescendo"
    add(start.measureIndex, {
      onset: start.onset, rank: RANK_DIRECTION,
      build: (offset) => directionNode([el("wedge", { type: wedgeType, number })], { placement: "below", offset }),
    })
    add(end.measureIndex, {
      onset: end.onset, rank: RANK_WEDGE_STOP,
      build: (offset) => directionNode([el("wedge", { type: "stop", number })], { placement: "below", offset }),
    })
  }

  return byMeasure
}
