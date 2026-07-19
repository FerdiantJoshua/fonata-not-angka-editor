import type { Score, Part } from "../types"
import { PART_NAME_DEFAULTS, PART_COLOR_MAP, PART_COLOR_FALLBACK } from "../constants"
import { createMeasure } from "../accessors/factory"
import { makeId } from "../accessors/id"
import { effectiveTimeSignatures } from "../accessors/access"
import type { CursorPosition, EditorState } from "../../store/useEditorStore"
import { clamp } from "@/lib/utils"

// ── Part management (M6) ────────────────────────────────────────────────────

function nextPartName(existingNames: string[]): string {
  const used = new Set(existingNames)
  for (const name of PART_NAME_DEFAULTS) {
    if (!used.has(name)) return name
  }
  let n = existingNames.length + 1
  while (used.has(`V${n}`)) n++
  return `V${n}`
}

// Appends a new Part whose measures mirror the structural attributes (barlineEnd,
// keyChange, timeSignatureChange, collapsed, collapseGroupSize) of score.parts[0],
// with fresh rest-filled notes. No part-count cap. Uses the shared effective-time-signature
// walk (effectiveTimeSignatures) so each measure is filled against the meter actually in
// effect there.
export function addPart(score: Score): { score: Score; newPartId: string } {
  const source = score.parts[0]
  const id = makeId()
  const name = nextPartName(score.parts.map((p) => p.name))
  const color = PART_COLOR_MAP[name] ?? PART_COLOR_FALLBACK

  const tsPerMeasure = effectiveTimeSignatures(score)
  const measures = source
    ? source.measures.map((m) => {
        const timeSignature = tsPerMeasure[m.index] ?? score.timeSignature
        const fresh = createMeasure(m.index, timeSignature, m.barlineEnd)
        return {
          ...fresh,
          timeSignatureChange: m.timeSignatureChange,
          keyChange: m.keyChange,
          collapsed: m.collapsed,
          collapseGroupSize: m.collapseGroupSize,
        }
      })
    : []

  const newPart: Part = {
    id,
    name,
    color,
    visible: true,
    measures,
    lyricLines: [],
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

// Reorders parts by splicing score.parts only (M7.5). Part IDs are stable, so
// cursorPosition/selection/activePart/slurs/annotations/lyrics all remain valid without
// repair — layout consequences (bar-number box, system band, band stacking order) follow
// array order automatically on the next render.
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
