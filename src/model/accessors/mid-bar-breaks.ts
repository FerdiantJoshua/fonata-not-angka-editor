// Where a mid-bar break is allowed. One rule function, shared by the mutation, layout,
// MusicXML export and the menu's toast, so they can't disagree.
import type { Score, Note, MidBarBreak } from "../types"
import { DEFAULT_DIVISION } from "../constants"
import { noteTicks } from "./ticks"

export const EIGHTH_TICKS = DEFAULT_DIVISION / 2   // at DEFAULT_DIVISION
const TICK_EPSILON = 0.001                         // tuplet tick sums carry float error

export type MidBarBreakReason = "collapsed" | "at-bar-edge" | "inside-tuplet" | "not-on-eighth" | "note-crosses" | "rest-crosses"

export type MidBarBreakCheck =
  | { ok: true }
  | { ok: false; reason: MidBarBreakReason; partNames?: string[] }   // partNames: the parts in the way

// One voice's notes with their start and end ticks, in bar order.
function timedVoices(notes: Note[]): { note: Note; start: number; end: number }[][] {
  const voices = new Map<number, { note: Note; start: number; end: number }[]>()
  for (const note of notes) {
    const voice = voices.get(note.voice) ?? []
    const start = voice.length > 0 ? voice[voice.length - 1].end : 0
    voice.push({ note, start, end: start + noteTicks(note) })
    voices.set(note.voice, voice)
  }
  return [...voices.values()]
}

// Every part and voice counts, hidden parts too: showing a part must not switch a break off.
// eighthOffset may be fractional here (a note can end on a sixteenth); that is rejected.
export function resolveMidBarBreak(score: Score, measureIndex: number, eighthOffset: number): MidBarBreakCheck {
  if (score.measureProperties[measureIndex]?.collapsed) return { ok: false, reason: "collapsed" }

  const tick = eighthOffset * EIGHTH_TICKS
  const voices = score.parts.flatMap((part) =>
    timedVoices(part.measures[measureIndex]?.notes ?? []).map((timed) => ({ partName: part.name, timed })))
  const contentEnd = Math.max(0, ...voices.map(({ timed }) => timed[timed.length - 1].end))
  if (tick <= TICK_EPSILON || tick >= contentEnd - TICK_EPSILON) return { ok: false, reason: "at-bar-edge" }

  const spansTick = (start: number, end: number) => start < tick - TICK_EPSILON && end > tick + TICK_EPSILON

  const partNamesWhere = (blocks: (timed: ReturnType<typeof timedVoices>[number]) => boolean) =>
    [...new Set(voices.filter(({ timed }) => blocks(timed)).map(({ partName }) => partName))]

  const tupletParts = partNamesWhere((timed) => {
    let groupStart = 0
    return timed.some(({ note, start, end }) => {
      if (note.tuplet?.position === "start") groupStart = start
      return note.tuplet?.position === "end" && spansTick(groupStart, end)
    })
  })
  if (tupletParts.length > 0) return { ok: false, reason: "inside-tuplet", partNames: tupletParts }
  if (Math.abs(eighthOffset - Math.round(eighthOffset)) > TICK_EPSILON) return { ok: false, reason: "not-on-eighth" }

  // Both can be cut to make room (addMidBarBreak): a rest freely, a held note only if the user agrees.
  const holdingParts = partNamesWhere((timed) => timed.some(({ note, start, end }) => note.type !== "rest" && spansTick(start, end)))
  if (holdingParts.length > 0) return { ok: false, reason: "note-crosses", partNames: holdingParts }
  const restingParts = partNamesWhere((timed) => timed.some(({ start, end }) => spansTick(start, end)))
  if (restingParts.length > 0) return { ok: false, reason: "rest-crosses", partNames: restingParts }
  return { ok: true }
}

// The stored breaks that take effect. A break that stopped being allowed stays stored but is ignored.
export function activeMidBarBreaks(score: Score): MidBarBreak[] {
  return score.midBarBreaks.filter((midBarBreak) =>
    resolveMidBarBreak(score, midBarBreak.measureIndex, midBarBreak.eighthOffset).ok)
}

// "Break after this note" = the note's end, in eighths from the bar's start (can be fractional).
export function eighthOffsetAfterNote(score: Score, partId: string, measureIndex: number, noteId: string): number | null {
  const measure = score.parts.find((part) => part.id === partId)?.measures[measureIndex]
  if (!measure) return null
  for (const timed of timedVoices(measure.notes)) {
    const hit = timed.find(({ note }) => note.id === noteId)
    if (hit) {
      const offset = hit.end / EIGHTH_TICKS
      return Math.abs(offset - Math.round(offset)) <= TICK_EPSILON ? Math.round(offset) : offset
    }
  }
  return null
}
