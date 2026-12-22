import type { Score } from "@/src/model"
import type { LayoutPlan } from "./layout"
import { flattenRows, numeralCapH } from "./layout"

// Hybrid hit testing: pure geometric lookup over LayoutPlan for rectangular regions (notes, dead
// space, collapsed blocks, header), plus declarative `data-hit` attributes (resolved by the pointer
// handler via `closest("[data-hit]")`) for thin/text-shaped elements the plan can't describe
// precisely — slur arcs, annotation glyphs, lyric syllables, chords, line-break markers. Never touches the DOM.

export type HitRegion =
  | { kind: "note"; partId: string; measureIndex: number; noteIndex: number; noteId: string; voiceLine: number }
  | { kind: "collapsedBlock"; partId: string; measureIndex: number }
  | { kind: "header" }
  | { kind: "deadSpace" }
  | { kind: "slur"; slurId: string }
  | { kind: "annotation"; annotationId: string }
  | { kind: "lyric"; partId: string; verseIndex: number; noteId: string }
  | { kind: "lineBreak"; measureIndex: number }
  | { kind: "pageBreak"; measureIndex: number }
  | { kind: "midBarBreak"; measureIndex: number }
  | { kind: "barline"; measureIndex: number }
  | { kind: "volta"; voltaId: string }
  | { kind: "chord"; measureIndex: number; tickOffset: number }   // tickOffset in the chord tick unit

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
export function pageBreakHitValue(measureIndex: number): string {
  return `pagebreak:${measureIndex}`
}
// measureIndex is the broken bar itself.
export function midBarBreakHitValue(measureIndex: number): string {
  return `midbarbreak:${measureIndex}`
}
// measureIndex is always the measure to the barline's LEFT.
export function barlineHitValue(measureIndex: number): string {
  return `barline:${measureIndex}`
}
export function voltaHitValue(voltaId: string): string {
  return `volta:${voltaId}`
}

export function chordHitValue(measureIndex: number, tickOffset: number): string {
  return `chord:${measureIndex}:${tickOffset}`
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
    case "midbarbreak": {
      const measureIndex = Number(rest)
      if (Number.isNaN(measureIndex)) return null
      return { kind: "midBarBreak", measureIndex }
    }
    case "pagebreak": {
      const measureIndex = Number(rest)
      if (Number.isNaN(measureIndex)) return null
      return { kind: "pageBreak", measureIndex }
    }
    case "barline": {
      const measureIndex = Number(rest)
      if (Number.isNaN(measureIndex)) return null
      return { kind: "barline", measureIndex }
    }
    case "volta":
      return rest ? { kind: "volta", voltaId: rest } : null
    case "chord": {
      const [measureText, tickText, ...extra] = rest.split(":")
      if (measureText === "" || tickText === undefined || tickText === "" || extra.length > 0) return null
      const measureIndex = Number(measureText)
      const tickOffset = Number(tickText)
      if (!Number.isInteger(measureIndex) || !Number.isFinite(tickOffset)) return null
      return { kind: "chord", measureIndex, tickOffset }
    }
    default:
      return null
  }
}

// ── Geometric hit test ───────────────────────────────────────────────────────
// Fallback only — the caller checks closest("[data-hit]") first and calls this on a miss.
export function hitTest(x: number, y: number, plan: LayoutPlan, score: Score): HitRegion {
  const rows = flattenRows(plan)

  // Header region, every page: inside the margins, above the first row or below the last row.
  // Row gaps and out-of-margin clicks stay dead space.
  const page = plan.pages.find((p) => y >= p.y && y < p.y + p.height) ?? (y < 0 ? plan.pages[0] : undefined)
  if (!page || page.rows.length === 0) return { kind: "deadSpace" }
  const firstRowOnPage = page.rows[0]
  const lastRowOnPage = page.rows[page.rows.length - 1]
  if (y < firstRowOnPage.y || y >= lastRowOnPage.y + lastRowOnPage.height) {
    const left = plan.marginsPx.left
    const right = plan.canvasWidth - plan.marginsPx.right
    if (x >= left && x <= right) return { kind: "header" }
    return { kind: "deadSpace" }
  }

  const row = rows.find((r) => y >= r.y && y < r.y + r.height)
  if (!row) return { kind: "deadSpace" }

  // Resolve the part band under y (mirrors the active-part-highlight/invalid-measure
  // band geometry: partContentTops[partId] .. next part's partTops, or rowContentBottom).
  let bandPartId: string | null = null
  for (let i = 0; i < row.partOrder.length; i++) {
    const pid = row.partOrder[i]
    const top = row.partContentTops[pid]
    if (top === undefined) continue
    const nextId = row.partOrder[i + 1]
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

  const fontSize = score.displaySettings.fontSize
  const notesWithLayout: { noteIndex: number; noteId: string; slotX: number; slotWidth: number; voiceLine: number }[] = []
  scoreMeasure.notes.forEach((note, noteIndex) => {
    const nl = measure.noteLayouts[note.id]
    if (nl) notesWithLayout.push({ noteIndex, noteId: note.id, slotX: nl.slotX, slotWidth: nl.slotWidth, voiceLine: nearestVoiceLine(nl.lineYs, y, fontSize) })
  })
  notesWithLayout.sort((a, b) => a.slotX - b.slotX)
  if (notesWithLayout.length === 0) return { kind: "deadSpace" }

  for (const entry of notesWithLayout) {
    if (x >= entry.slotX && x < entry.slotX + entry.slotWidth) {
      return { kind: "note", partId: bandPartId, measureIndex: measure.measureIndex, noteIndex: entry.noteIndex, noteId: entry.noteId, voiceLine: entry.voiceLine }
    }
  }

  // Empty measure space: clamp to the last slot (or the first, for a click before it).
  const first = notesWithLayout[0]
  const last = notesWithLayout[notesWithLayout.length - 1]
  if (x < first.slotX) {
    return { kind: "note", partId: bandPartId, measureIndex: measure.measureIndex, noteIndex: first.noteIndex, noteId: first.noteId, voiceLine: first.voiceLine }
  }
  return { kind: "note", partId: bandPartId, measureIndex: measure.measureIndex, noteIndex: last.noteIndex, noteId: last.noteId, voiceLine: last.voiceLine }
}

// 1-based voice line whose numeral centre is nearest to y (an unsplit note → 1).
function nearestVoiceLine(lineYs: number[], y: number, fontSize: number): number {
  const centreOffset = numeralCapH(fontSize) / 2
  let best = 0
  for (let i = 1; i < lineYs.length; i++) {
    if (Math.abs(lineYs[i] - centreOffset - y) < Math.abs(lineYs[best] - centreOffset - y)) best = i
  }
  return best + 1
}

// ── Annotation drag-drop target resolution ───────────────────────────────────
// Unlike hitTest(), this also recognizes the system annotation band (above the first part's
// content), which hitTest() treats as dead space for ordinary note clicks.
export function resolveAnnotationDropTarget(
  x: number,
  y: number,
  plan: LayoutPlan,
  score: Score,
): { partId: string | null; measureIndex: number; noteId: string | null } | null {
  const row = flattenRows(plan).find((r) => y >= r.y && y < r.y + r.height)
  if (!row) return null

  const firstPartId = row.partOrder[0]
  const firstContentTop = firstPartId !== undefined ? row.partContentTops[firstPartId] : undefined
  const isSystemBand = firstContentTop !== undefined && y < firstContentTop

  let bandPartId: string | null = null
  if (!isSystemBand) {
    for (let i = 0; i < row.partOrder.length; i++) {
      const pid = row.partOrder[i]
      const top = row.partContentTops[pid]
      if (top === undefined) continue
      const nextId = row.partOrder[i + 1]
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
