import type { Score, MidBarBreak, MidBarBreakBarline } from "../types"
import { resolveMidBarBreak, type MidBarBreakReason } from "../accessors/mid-bar-breaks"

export type AddMidBarBreakReason = MidBarBreakReason | "already-has-break"

function replaceBreaks(score: Score, midBarBreaks: MidBarBreak[]): Score {
  return { ...score, midBarBreaks: [...midBarBreaks].sort((a, b) => a.measureIndex - b.measureIndex) }
}

// Adds a break. On a bar that already has one at the same position, switches its kind and keeps its barline.
export function addMidBarBreak(
  score: Score,
  measureIndex: number,
  eighthOffset: number,
  kind: MidBarBreak["kind"],
): { score: Score; rejected?: AddMidBarBreakReason; partName?: string } {
  const existing = score.midBarBreaks.find((midBarBreak) => midBarBreak.measureIndex === measureIndex)
  if (existing && existing.eighthOffset !== eighthOffset) return { score, rejected: "already-has-break" }
  if (existing?.kind === kind) return { score }

  const check = resolveMidBarBreak(score, measureIndex, eighthOffset)
  if (!check.ok) return { score, rejected: check.reason, partName: check.partName }

  const others = score.midBarBreaks.filter((midBarBreak) => midBarBreak !== existing)
  const next: MidBarBreak = { measureIndex, eighthOffset, kind, barline: existing?.barline ?? "none" }
  return { score: replaceBreaks(score, [...others, next]) }
}

export function removeMidBarBreak(score: Score, measureIndex: number): { score: Score } {
  const remaining = score.midBarBreaks.filter((midBarBreak) => midBarBreak.measureIndex !== measureIndex)
  if (remaining.length === score.midBarBreaks.length) return { score }
  return { score: replaceBreaks(score, remaining) }
}

export function setMidBarBreakBarline(score: Score, measureIndex: number, barline: MidBarBreakBarline): { score: Score } {
  const existing = score.midBarBreaks.find((midBarBreak) => midBarBreak.measureIndex === measureIndex)
  if (!existing || existing.barline === barline) return { score }
  const next = score.midBarBreaks.map((midBarBreak) => (midBarBreak === existing ? { ...existing, barline } : midBarBreak))
  return { score: replaceBreaks(score, next) }
}
