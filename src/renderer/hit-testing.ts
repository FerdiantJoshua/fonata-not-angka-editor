import type { Score } from "@/src/model"
import type { LayoutPlan } from "./layout"

// M7.5 hit testing (design D1 / product spec §4.5): a hybrid of pure geometric lookup
// over LayoutPlan for rectangular regions (notes, empty measure space, collapsed blocks,
// header, dead space) and declarative `data-hit` overlay attributes (resolved by the
// pointer handler via `event.target.closest("[data-hit]")`) for thin/text-shaped
// elements the plan doesn't describe precisely enough — slur arcs, annotation glyphs,
// lyric syllables, `↵` line-break markers. This module never touches the DOM.

export type HitRegion =
  | { kind: "note"; partId: string; measureIndex: number; noteIndex: number; noteId: string }
  | { kind: "collapsedBlock"; partId: string; measureIndex: number }
  | { kind: "header" }
  | { kind: "deadSpace" }
  | { kind: "slur"; slurId: string }
  | { kind: "annotation"; annotationId: string }
  | { kind: "lyric"; partId: string; verseIndex: number; noteId: string }
  | { kind: "lineBreak"; measureIndex: number }

// ── data-hit attribute values ────────────────────────────────────────────────
// Centralized here so every render pass that emits one imports from a single source
// (no string drift between passes and the pointer handler).

export const DATA_HIT_ATTR = "data-hit"

export function slurHitValue(slurId: string): string {
  return `slur:${slurId}`
}
export function annotationHitValue(annotationId: string): string {
  return `annotation:${annotationId}`
}
export function lyricHitValue(partId: string, verseIndex: number, noteId: string): string {
  return `lyric:${partId}:${verseIndex}:${noteId}`
}
export function lineBreakHitValue(measureIndex: number): string {
  return `linebreak:${measureIndex}`
}

// Parses a `data-hit` attribute value back into a typed HitRegion.
// Returns null for unrecognized/malformed values.
export function parseDataHit(value: string): HitRegion | null {
  const sepIdx = value.indexOf(":")
  if (sepIdx < 0) return null
  const kind = value.slice(0, sepIdx)
  const rest = value.slice(sepIdx + 1)

  switch (kind) {
    case "slur":
      return rest ? { kind: "slur", slurId: rest } : null
    case "annotation":
      return rest ? { kind: "annotation", annotationId: rest } : null
    case "lyric": {
      const parts = rest.split(":")
      if (parts.length < 3) return null
      const [partId, verseStr, ...noteIdParts] = parts
      const verseIndex = Number(verseStr)
      const noteId = noteIdParts.join(":")
      if (!partId || Number.isNaN(verseIndex) || !noteId) return null
      return { kind: "lyric", partId, verseIndex, noteId }
    }
    case "linebreak": {
      const measureIndex = Number(rest)
      if (Number.isNaN(measureIndex)) return null
      return { kind: "lineBreak", measureIndex }
    }
    default:
      return null
  }
}

// ── Geometric hit test ───────────────────────────────────────────────────────
// Pure (x, y) -> HitRegion resolution over LayoutPlan geometry alone. Priority order
// against data-hit overlay targets is enforced by the caller (the pointer handler
// checks closest("[data-hit]") first and only calls this on a miss).
export function hitTest(x: number, y: number, plan: LayoutPlan, score: Score): HitRegion {
  const firstRow = plan.rows[0]
  if (!firstRow || y < firstRow.y) {
    const left = score.displaySettings.margins.left
    const right = plan.canvasWidth - score.displaySettings.margins.right
    if (x >= left && x <= right) return { kind: "header" }
    return { kind: "deadSpace" }
  }

  const row = plan.rows.find((r) => y >= r.y && y < r.y + r.height)
  if (!row) return { kind: "deadSpace" }

  // Resolve the part band under y (mirrors the active-part-highlight/invalid-measure
  // band geometry: partContentTops[partId] .. next part's partTops, or rowContentBottom).
  let bandPartId: string | null = null
  for (let i = 0; i < plan.partOrder.length; i++) {
    const pid = plan.partOrder[i]
    const top = row.partContentTops[pid]
    if (top === undefined) continue
    const nextId = plan.partOrder[i + 1]
    const bottom = nextId !== undefined ? (row.partTops[nextId] ?? row.rowContentBottom) : row.rowContentBottom
    if (y >= top && y < bottom) {
      bandPartId = pid
      break
    }
  }
  if (!bandPartId) return { kind: "deadSpace" }

  if (x < row.contentX) return { kind: "deadSpace" }
  const measure = row.measures.find((m) => x >= m.x && x < m.x + m.width)
  if (!measure) return { kind: "deadSpace" }

  if (measure.isCollapsedBlock) {
    return { kind: "collapsedBlock", partId: bandPartId, measureIndex: measure.measureIndex }
  }

  const part = score.parts.find((p) => p.id === bandPartId)
  const scoreMeasure = part?.measures[measure.measureIndex]
  if (!part || !scoreMeasure) return { kind: "deadSpace" }

  const notesWithLayout: { noteIndex: number; noteId: string; slotX: number; slotWidth: number }[] = []
  scoreMeasure.notes.forEach((note, noteIndex) => {
    const nl = measure.noteLayouts[note.id]
    if (nl) notesWithLayout.push({ noteIndex, noteId: note.id, slotX: nl.slotX, slotWidth: nl.slotWidth })
  })
  notesWithLayout.sort((a, b) => a.slotX - b.slotX)
  if (notesWithLayout.length === 0) return { kind: "deadSpace" }

  for (const entry of notesWithLayout) {
    if (x >= entry.slotX && x < entry.slotX + entry.slotWidth) {
      return { kind: "note", partId: bandPartId, measureIndex: measure.measureIndex, noteIndex: entry.noteIndex, noteId: entry.noteId }
    }
  }

  // Empty measure space: clamp to the last slot (or the first, for a click before it).
  const first = notesWithLayout[0]
  const last = notesWithLayout[notesWithLayout.length - 1]
  if (x < first.slotX) {
    return { kind: "note", partId: bandPartId, measureIndex: measure.measureIndex, noteIndex: first.noteIndex, noteId: first.noteId }
  }
  return { kind: "note", partId: bandPartId, measureIndex: measure.measureIndex, noteIndex: last.noteIndex, noteId: last.noteId }
}

// ── Annotation drag-drop target resolution (M7.5 §3.11 / design D5) ─────────────
// Unlike hitTest(), this also recognizes the system annotation band — the zone above
// the first part's own content (bar-number box row + system band), which hitTest()
// deliberately treats as dead space for ordinary note clicks. Horizontal resolution
// (which note anchors the annotation) is shared with hitTest's slot logic; vertical
// resolution picks the band: `partId: null` (system) or a specific part's band.
export function resolveAnnotationDropTarget(
  x: number,
  y: number,
  plan: LayoutPlan,
  score: Score,
): { partId: string | null; measureIndex: number; noteId: string | null } | null {
  const row = plan.rows.find((r) => y >= r.y && y < r.y + r.height)
  if (!row) return null

  const firstPartId = plan.partOrder[0]
  const firstContentTop = firstPartId !== undefined ? row.partContentTops[firstPartId] : undefined
  const isSystemBand = firstContentTop !== undefined && y < firstContentTop

  let bandPartId: string | null = null
  if (!isSystemBand) {
    for (let i = 0; i < plan.partOrder.length; i++) {
      const pid = plan.partOrder[i]
      const top = row.partContentTops[pid]
      if (top === undefined) continue
      const nextId = plan.partOrder[i + 1]
      const bottom = nextId !== undefined ? (row.partTops[nextId] ?? row.rowContentBottom) : row.rowContentBottom
      if (y >= top && y < bottom) { bandPartId = pid; break }
    }
    if (!bandPartId) return null
  }

  const resolvingPartId = isSystemBand ? firstPartId : bandPartId
  if (!resolvingPartId) return null
  const resultPartId = isSystemBand ? null : bandPartId

  const measure = row.measures.find((m) => x >= m.x && x < m.x + m.width)
  if (!measure) return null
  if (measure.isCollapsedBlock) {
    return { partId: resultPartId, measureIndex: measure.measureIndex, noteId: null }
  }

  const part = score.parts.find((p) => p.id === resolvingPartId)
  const scoreMeasure = part?.measures[measure.measureIndex]
  if (!part || !scoreMeasure) return null

  const notesWithLayout: { noteId: string; slotX: number; slotWidth: number }[] = []
  scoreMeasure.notes.forEach((note) => {
    const nl = measure.noteLayouts[note.id]
    if (nl) notesWithLayout.push({ noteId: note.id, slotX: nl.slotX, slotWidth: nl.slotWidth })
  })
  notesWithLayout.sort((a, b) => a.slotX - b.slotX)
  if (notesWithLayout.length === 0) {
    return { partId: resultPartId, measureIndex: measure.measureIndex, noteId: null }
  }

  let chosen = notesWithLayout[notesWithLayout.length - 1]
  for (const entry of notesWithLayout) {
    if (x < entry.slotX + entry.slotWidth) { chosen = entry; break }
  }

  return { partId: resultPartId, measureIndex: measure.measureIndex, noteId: chosen.noteId }
}
