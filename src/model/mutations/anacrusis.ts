import type { Score, Note } from "../types"
import { DEFAULT_DIVISION, ANACRUSIS_REJECT_MESSAGE } from "../constants"
import { effectiveTimeSignatures, displayBarNumber, type TimeSignature } from "../accessors/access"
import { noteTicks } from "../accessors/ticks"
import { makeRest, greedyFill } from "../accessors/note-factory"
import { detachNotes } from "./clipboard-ops"
import { dropChordsPastChangedLengths } from "./chords"

// Pickup (anacrusis) mutations. A pickup is bar 0's partialLength.
// - setMeasurePartialLength: one bar, from the measure panel.
// - setAnacrusis: bar 0 + last bar together, used by New Score only.
// Both resize rests in place. See openspec/changes/anacrusis/design.md D2.

export type AnacrusisRejectReason =
  | "too-few-measures"
  | "invalid-length"
  | "collapsed-end-bar"
  | "note-in-trimmed-region"

export type AnacrusisResult =
  | { score: Score }
  | { score: Score; rejected: AnacrusisRejectReason; detail: string }

type ResizeSide = "start" | "end"

export type ResizeVoice1Result =
  | { notes: Note[]; droppedIds: string[] }
  | { rejected: true; fromTick: number; toTick: number }

const WHOLE_NOTE_TICKS = 4 * DEFAULT_DIVISION

function lengthToTicks(length: TimeSignature): number {
  return (WHOLE_NOTE_TICKS * length.numerator) / length.denominator
}

// Ticks → fraction, preferring the meter's denominator ({2,4} in 4/4), else reduced over 32.
function ticksToLength(ticks: number, preferredDenominator: number): TimeSignature {
  const preferredNumerator = (ticks * preferredDenominator) / WHOLE_NOTE_TICKS
  if (Number.isInteger(preferredNumerator)) return { numerator: preferredNumerator, denominator: preferredDenominator }

  let numerator = Math.round(ticks / (WHOLE_NOTE_TICKS / 32))
  let denominator = 32
  while (denominator > 2 && numerator % 2 === 0) {
    numerator /= 2
    denominator /= 2
  }
  return { numerator, denominator }
}

// Grows/shrinks voice 1 to targetTicks at `side`. Only plain rests are dropped; anything else in
// the way rejects with the tick range to clear.
export function resizeVoice1(notes: Note[], targetTicks: number, side: ResizeSide): ResizeVoice1Result {
  const currentTicks = notes.filter((n) => n.voice === 1).reduce((sum, n) => sum + noteTicks(n), 0)
  const delta = targetTicks - currentTicks
  if (delta === 0) return { notes, droppedIds: [] }

  if (delta > 0) {
    const rests = greedyFill(delta, (duration) => makeRest(duration))
    return { notes: side === "start" ? [...rests, ...notes] : [...notes, ...rests], droppedIds: [] }
  }

  const dropTicks = -delta
  const fromTick = side === "start" ? 0 : currentTicks - dropTicks
  const toTick = side === "start" ? dropTicks : currentTicks

  // `replacements`: a straddling rest's id → its shortened rests.
  const walkOrder = notes.filter((n) => n.voice === 1)
  if (side === "end") walkOrder.reverse()
  const droppedIds: string[] = []
  const replacements = new Map<string, Note[]>()
  let remaining = dropTicks
  for (const note of walkOrder) {
    if (remaining <= 0) break
    if (note.type !== "rest" || note.tuplet !== null) return { rejected: true, fromTick, toTick }
    const ticks = noteTicks(note)
    droppedIds.push(note.id)
    if (ticks <= remaining) {
      remaining -= ticks
    } else {
      replacements.set(note.id, greedyFill(ticks - remaining, (duration) => makeRest(duration)))
      remaining = 0
    }
  }

  const dropped = new Set(droppedIds)
  const resized = notes.flatMap((n) => {
    if (!dropped.has(n.id)) return [n]
    return replacements.get(n.id) ?? []
  })
  return { notes: resized, droppedIds }
}

function describeTrimmedRegion(
  partName: string,
  barLabel: string,
  fromTick: number,
  toTick: number,
  timeSignature: TimeSignature,
): string {
  const beatTicks = WHOLE_NOTE_TICKS / timeSignature.denominator
  const firstBeat = Math.floor(fromTick / beatTicks) + 1
  const lastBeat = Math.max(firstBeat, Math.ceil(toTick / beatTicks))
  const beats = firstBeat === lastBeat ? `beat ${firstBeat}` : `beats ${firstBeat}–${lastBeat}`
  return `${ANACRUSIS_REJECT_MESSAGE["note-in-trimmed-region"]} (${partName}, ${barLabel}, ${beats}).`
}

// Sets bar 0 and the last bar together (null = off). One undo step; all parts or nothing.
export function setAnacrusis(score: Score, length: TimeSignature | null): AnacrusisResult {
  const measureCount = score.measureProperties.length
  const reject = (reason: AnacrusisRejectReason, detail = ANACRUSIS_REJECT_MESSAGE[reason]): AnacrusisResult => ({
    score,
    rejected: reason,
    detail,
  })

  if (measureCount < 2) return reject("too-few-measures")

  const lastIndex = measureCount - 1
  const timeSignatures = effectiveTimeSignatures(score)
  const fullFirstTicks = lengthToTicks(timeSignatures[0])
  const fullLastTicks = lengthToTicks(timeSignatures[lastIndex])

  let lengthTicks = 0
  if (length !== null) {
    lengthTicks = lengthToTicks(length)
    if (lengthTicks <= 0 || lengthTicks >= fullFirstTicks || lengthTicks >= fullLastTicks) return reject("invalid-length")
  }

  if (score.measureProperties[0].collapsed || score.measureProperties[lastIndex].collapsed) {
    return reject("collapsed-end-bar")
  }

  // On: bar 0 = L, last = full − L. Off: bar 0 full, last full only if it was partial.
  const firstTargetTicks = length !== null ? lengthTicks : fullFirstTicks
  const lastWasPartial = score.measureProperties[lastIndex].partialLength !== null
  const lastTargetTicks = length !== null ? fullLastTicks - lengthTicks : lastWasPartial ? fullLastTicks : null

  const droppedIds: string[] = []
  const parts = []
  for (const part of score.parts) {
    const measures = [...part.measures]
    const firstResult = resizeVoice1(measures[0].notes, firstTargetTicks, "start")
    if ("rejected" in firstResult) {
      return reject(
        "note-in-trimmed-region",
        describeTrimmedRegion(part.name, "the first bar", firstResult.fromTick, firstResult.toTick, timeSignatures[0]),
      )
    }
    measures[0] = { ...measures[0], notes: firstResult.notes }
    droppedIds.push(...firstResult.droppedIds)

    if (lastTargetTicks !== null) {
      const lastResult = resizeVoice1(measures[lastIndex].notes, lastTargetTicks, "end")
      if ("rejected" in lastResult) {
        return reject(
          "note-in-trimmed-region",
          describeTrimmedRegion(part.name, "the last bar", lastResult.fromTick, lastResult.toTick, timeSignatures[lastIndex]),
        )
      }
      measures[lastIndex] = { ...measures[lastIndex], notes: lastResult.notes }
      droppedIds.push(...lastResult.droppedIds)
    }
    parts.push({ ...part, measures })
  }

  const measureProperties = score.measureProperties.map((mp, i) => {
    if (i === 0) return { ...mp, partialLength: length }
    if (i === lastIndex) return { ...mp, partialLength: length !== null ? ticksToLength(lastTargetTicks!, timeSignatures[lastIndex].denominator) : null }
    return mp
  })

  return { score: dropChordsPastChangedLengths(score, detachNotes({ ...score, parts, measureProperties }, droppedIds)) }
}

// One bar's partialLength (null = full bar). Resizes its rests in every part: at the END, or at
// the START for bar 0. A note, dot or tuplet in the way rejects; the score is unchanged.
export function setMeasurePartialLength(score: Score, measureIndex: number, length: TimeSignature | null): AnacrusisResult {
  const reject = (reason: AnacrusisRejectReason, detail = ANACRUSIS_REJECT_MESSAGE[reason]): AnacrusisResult => ({
    score,
    rejected: reason,
    detail,
  })
  if (!score.measureProperties[measureIndex]) return { score }

  const fullTimeSignature = effectiveTimeSignatures(score)[measureIndex]
  const targetTicks = lengthToTicks(length ?? fullTimeSignature)
  if (length !== null && (targetTicks <= 0 || targetTicks >= lengthToTicks(fullTimeSignature))) return reject("invalid-length")
  if (score.measureProperties[measureIndex].collapsed) return reject("collapsed-end-bar")

  const side: ResizeSide = measureIndex === 0 ? "start" : "end"
  const droppedIds: string[] = []
  const parts = []
  for (const part of score.parts) {
    const resized = resizeVoice1(part.measures[measureIndex].notes, targetTicks, side)
    if ("rejected" in resized) {
      const label = `bar ${displayBarNumber(score, measureIndex)}`
      return reject("note-in-trimmed-region", describeTrimmedRegion(part.name, label, resized.fromTick, resized.toTick, fullTimeSignature))
    }
    droppedIds.push(...resized.droppedIds)
    parts.push({
      ...part,
      measures: part.measures.map((m, i) => (i === measureIndex ? { ...m, notes: resized.notes } : m)),
    })
  }

  const measureProperties = score.measureProperties.map((mp, i) => (i === measureIndex ? { ...mp, partialLength: length } : mp))
  return { score: dropChordsPastChangedLengths(score, detachNotes({ ...score, parts, measureProperties }, droppedIds)) }
}
