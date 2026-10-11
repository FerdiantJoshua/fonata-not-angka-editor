import type { Score, Part } from "../types"
import { PART_NAME_DEFAULTS, PART_COLOR_MAP, PART_COLOR_FALLBACK } from "../constants"
import { createMeasure } from "../accessors/factory"
import { makeId } from "../accessors/id"
import { effectiveTimeSignatures, measureCount } from "../accessors/access"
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
  const id = makeId()
  const name = nextPartName(score.parts.map((p) => p.name))
  const color = PART_COLOR_MAP[name] ?? PART_COLOR_FALLBACK

  const tsPerMeasure = effectiveTimeSignatures(score)
  const measures = Array.from({ length: measureCount(score) }, (_, i) =>
    createMeasure(tsPerMeasure[i] ?? score.timeSignature)
  )

  const newPart: Part = {
    id,
    name,
    color,
    visible: true,
    measures,
    lyricLines: [],
    hideEmptyVerses: false, hideWhenEmpty: false,
  }

  return { score: { ...score, parts: [...score.parts, newPart] }, newPartId: id }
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
