import type { Score } from "../types"

// Repeat marks are booleans on MeasureProperty, not barlineEnd values (see
// decision-history.md). Setting repeatEnd never touches barlineEnd — it stays disabled-but-
// preserved in the UI, and un-setting repeatEnd restores whatever barline value was there.

export function setRepeatStart(score: Score, measureIndex: number, value: boolean): { score: Score } {
  const property = score.measureProperties[measureIndex]
  if (!property) return { score }
  const measureProperties = score.measureProperties.map((mp, i) =>
    i === measureIndex ? { ...mp, repeatStart: value } : mp
  )
  return { score: { ...score, measureProperties } }
}

export function setRepeatEnd(score: Score, measureIndex: number, value: boolean): { score: Score } {
  const property = score.measureProperties[measureIndex]
  if (!property) return { score }
  const measureProperties = score.measureProperties.map((mp, i) =>
    i === measureIndex ? { ...mp, repeatEnd: value } : mp
  )
  return { score: { ...score, measureProperties } }
}

export function setRepetitionCount(score: Score, measureIndex: number, value: number | null): { score: Score } {
  const property = score.measureProperties[measureIndex]
  if (!property) return { score }
  const measureProperties = score.measureProperties.map((mp, i) =>
    i === measureIndex ? { ...mp, repetitionCount: value } : mp
  )
  return { score: { ...score, measureProperties } }
}
