import type { Score, Part, Measure, Note } from "../types"
import { PART_NAME_DEFAULTS, PART_COLOR_MAP, PART_COLOR_FALLBACK } from "../constants"
import { createMeasure } from "../accessors/factory"
import { makeRest, greedyFill } from "../accessors/note-factory"
import { noteTicks } from "../accessors/ticks"
import { EIGHTH_TICKS } from "../accessors/mid-bar-breaks"
import { makeId } from "../accessors/id"
import { expectedMeasureLength, measureCount } from "../accessors/access"
import type { CursorPosition, EditorState } from "../../store/useEditorStore"
import { clamp } from "@/lib/utils"

// ── Part management ──────────────────────────────────────────────────────────

function nextPartName(existingNames: string[]): string {
  const used = new Set(existingNames)
  for (const name of PART_NAME_DEFAULTS) {
    if (!used.has(name)) return name
  }
  let n = existingNames.length + 1
  while (used.has(`V${n}`)) n++
  return `V${n}`
}

// Fresh rest-filled measures matching the score's measure count. No structural attribute is
// copied — barline, key/meter change, and collapse state live once in Score.measureProperties
// and apply to every part automatically, including this new one.
export function addPart(score: Score): { score: Score; newPartId: string } {
  const name = nextPartName(score.parts.map((p) => p.name))
  const color = PART_COLOR_MAP[name] ?? PART_COLOR_FALLBACK
  return insertPartAt(score, score.parts.length, { name, color })
}

// A rest over a mid-bar break would switch the break off for every part, so cut it there.
function splitRestsAt(measure: Measure, breakTick: number): Measure {
  const notes: Note[] = []
  let tick = 0
  for (const rest of measure.notes) {
    const end = tick + noteTicks(rest)
    if (tick < breakTick && end > breakTick) {
      const fill = (ticks: number) => greedyFill(ticks, (duration) => makeRest(duration))
      notes.push(...fill(breakTick - tick), ...fill(end - breakTick))
    } else {
      notes.push(rest)
    }
    tick = end
  }
  return { notes }
}

// Settings a new part can take from a template (Extract divisi copies them from the source).
export type PartTemplate = Pick<Part, "name" | "color"> &
  Partial<Pick<Part, "visible" | "hideEmptyVerses" | "hideWhenEmpty">>

// Inserts an all-rest part at `index` in part order (clamped to the ends).
// addPart is this at the end, so the two never drift apart.
export function insertPartAt(score: Score, index: number, template: PartTemplate): { score: Score; newPartId: string } {
  const id = makeId()
  const measures = Array.from({ length: measureCount(score) }, (_, i) => {
    const measure = createMeasure(expectedMeasureLength(score, i))
    const midBarBreak = score.midBarBreaks.find((b) => b.measureIndex === i)
    return midBarBreak ? splitRestsAt(measure, midBarBreak.eighthOffset * EIGHTH_TICKS) : measure
  })
  const newPart: Part = {
    id,
    name: template.name,
    color: template.color,
    visible: template.visible ?? true,
    measures,
    lyricLines: [],
    hideEmptyVerses: template.hideEmptyVerses ?? false,
    hideWhenEmpty: template.hideWhenEmpty ?? false,
  }
  const at = clamp(index, 0, score.parts.length)
  const parts = [...score.parts.slice(0, at), newPart, ...score.parts.slice(at)]
  return { score: { ...score, parts }, newPartId: id }
}

// Removes a part along with its slurs and part-anchored annotations (system
// partId:null annotations are untouched), and repairs editor state that
// referenced the removed part. No-op when partId is the sole remaining part.
export function removePart(
  score: Score,
  partId: string,
  editorState: EditorState,
): { score: Score; editorState: EditorState } {
  if (score.parts.length <= 1) return { score, editorState }

  const nextParts = score.parts.filter((p) => p.id !== partId)
  const nextScore: Score = {
    ...score,
    parts: nextParts,
    slurs: score.slurs.filter((s) => s.partId !== partId),
    annotations: score.annotations.filter((a) => a.partId !== partId),
  }

  const referencedRemovedPart = (pos: CursorPosition | null | undefined): boolean =>
    !!pos && pos.partId === partId

  let nextEditorState = editorState

  if (editorState.activePart === partId || referencedRemovedPart(editorState.cursorPosition)) {
    const visibleParts = nextParts.filter((p) => p.visible)
    const fallback = visibleParts[0] ?? nextParts[0]
    const measureIndex = editorState.cursorPosition?.measureIndex ?? 0
    const measure = fallback?.measures[measureIndex]
    const noteIndex = measure ? clamp(editorState.cursorPosition?.noteIndex ?? 0, 0, measure.notes.length - 1) : 0

    nextEditorState = {
      ...nextEditorState,
      activePart: fallback?.id ?? null,
      cursorPosition: fallback ? { partId: fallback.id, measureIndex, noteIndex } : null,
    }
  }

  if (
    (editorState.selection && editorState.selection.length > 0 && editorState.activePart === partId) ||
    referencedRemovedPart(editorState.selectionAnchor)
  ) {
    nextEditorState = { ...nextEditorState, selection: null, selectionAnchor: null }
  }

  return { score: nextScore, editorState: nextEditorState }
}

// Part IDs are stable, so no cursor/selection/annotation repair is needed after reorder.
export function reorderParts(score: Score, partId: string, toIndex: number): { score: Score } {
  const fromIndex = score.parts.findIndex((p) => p.id === partId)
  if (fromIndex < 0) return { score }
  const clampedTo = Math.max(0, Math.min(toIndex, score.parts.length - 1))
  if (fromIndex === clampedTo) return { score }

  const nextParts = [...score.parts]
  const [moved] = nextParts.splice(fromIndex, 1)
  nextParts.splice(clampedTo, 0, moved)

  return { score: { ...score, parts: nextParts } }
}

// Toggles Part.hideEmptyVerses. A part read as null (pre-existing data) is normalized to
// true on load (see normalizeHideEmptyVerses), so by the time this runs the value is
// always a concrete boolean; this just flips it.
export function toggleHideEmptyVerses(score: Score, partId: string): { score: Score } {
  const part = score.parts.find((p) => p.id === partId)
  if (!part) return { score }
  const nextParts = score.parts.map((p) =>
    p.id === partId ? { ...p, hideEmptyVerses: !p.hideEmptyVerses } : p
  )
  return { score: { ...score, parts: nextParts } }
}

// Toggles Part.hideWhenEmpty. No guard: the flag may be set on the sole visible part
// (the layout's zero-part fallback keeps every row printable).
export function toggleHideWhenEmpty(score: Score, partId: string): { score: Score } {
  const part = score.parts.find((p) => p.id === partId)
  if (!part) return { score }
  const nextParts = score.parts.map((p) =>
    p.id === partId ? { ...p, hideWhenEmpty: !p.hideWhenEmpty } : p
  )
  return { score: { ...score, parts: nextParts } }
}
