import type { Score, Volta } from "../types"
import { makeId } from "../accessors/id"
import { partById } from "../accessors/access"
import type { EditorState } from "../../store/useEditorStore"

// ── Volta CRUD ────────────────────────────────────────────────────────────────
// Score-level spans (see decision-history.md) — never overlap, start <= end.

export type VoltaRejectReason = "overlap" | "invalid-range"

function rangesOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart <= bEnd && bStart <= aEnd
}

function findRejection(
  voltas: Volta[],
  startIndex: number,
  endIndex: number,
  excludeId?: string,
): VoltaRejectReason | undefined {
  if (startIndex > endIndex) return "invalid-range"
  for (const v of voltas) {
    if (v.id === excludeId) continue
    if (rangesOverlap(startIndex, endIndex, v.startIndex, v.endIndex)) return "overlap"
  }
  return undefined
}

// Defaults to the ordinal following however many voltas already exist — "1.", "2.", etc.
// (spec: repeat-structure "Volta text defaults to the next ordinal").
function nextOrdinalText(voltas: Volta[]): string {
  return `${voltas.length + 1}.`
}

export function addVolta(
  score: Score,
  startIndex: number,
  endIndex: number,
  text?: string,
): { score: Score; rejected?: VoltaRejectReason; voltaId?: string } {
  const rejected = findRejection(score.voltas, startIndex, endIndex)
  if (rejected) return { score, rejected }

  const volta: Volta = { id: makeId(), startIndex, endIndex, text: text ?? nextOrdinalText(score.voltas) }
  return { score: { ...score, voltas: [...score.voltas, volta] }, voltaId: volta.id }
}

export function removeVolta(score: Score, voltaId: string): { score: Score } {
  return { score: { ...score, voltas: score.voltas.filter((v) => v.id !== voltaId) } }
}

export function setVoltaText(score: Score, voltaId: string, text: string): { score: Score } {
  const voltas = score.voltas.map((v) => (v.id === voltaId ? { ...v, text } : v))
  return { score: { ...score, voltas } }
}

export function setVoltaRange(
  score: Score,
  voltaId: string,
  startIndex: number,
  endIndex: number,
): { score: Score; rejected?: VoltaRejectReason } {
  const rejected = findRejection(score.voltas, startIndex, endIndex, voltaId)
  if (rejected) return { score, rejected }

  const voltas = score.voltas.map((v) => (v.id === voltaId ? { ...v, startIndex, endIndex } : v))
  return { score: { ...score, voltas } }
}

// ── resolveVoltaAction ──────────────────────────────────────────────────────
// Mirrors resolveCollapseAction (measure-ops.ts) so the toolbar button and the
// Ctrl+Shift+B shortcut can never disagree (spec: repeat-structure "Repeat and volta
// editing is reachable from the panel, the toolbar, and the keyboard").

export type VoltaAction =
  | { kind: "remove"; voltaId: string }
  | { kind: "add"; startIndex: number; endIndex: number }
  | { kind: "none" }

function findVoltaAt(voltas: Volta[], measureIndex: number): Volta | undefined {
  return voltas.find((v) => v.startIndex <= measureIndex && measureIndex <= v.endIndex)
}

// Applies a resolved VoltaAction. Both the toolbar button (App.tsx) and the Ctrl+Shift+B
// shortcut (useKeyboardHandler.ts) call resolveVoltaAction then this — structurally, not just
// conventionally, guaranteeing they can never disagree.
export type VoltaToggleResult =
  | { kind: "removed"; score: Score }
  | { kind: "added"; score: Score; voltaId: string }
  | { kind: "rejected"; reason: VoltaRejectReason }
  | { kind: "none" }

export function applyVoltaAction(score: Score, action: VoltaAction): VoltaToggleResult {
  if (action.kind === "remove") {
    return { kind: "removed", score: removeVolta(score, action.voltaId).score }
  }
  if (action.kind === "add") {
    const result = addVolta(score, action.startIndex, action.endIndex)
    if (result.rejected) return { kind: "rejected", reason: result.rejected }
    return { kind: "added", score: result.score, voltaId: result.voltaId! }
  }
  return { kind: "none" }
}

export function resolveVoltaAction(score: Score, editorState: EditorState): VoltaAction {
  const { cursorPosition, selection, selectionAnchor, activePart } = editorState

  if (cursorPosition) {
    const existing = findVoltaAt(score.voltas, cursorPosition.measureIndex)
    if (existing) return { kind: "remove", voltaId: existing.id }
  }

  if (selection && selection.length > 0) {
    const partId = selectionAnchor?.partId ?? cursorPosition?.partId ?? activePart
    const part = partId ? partById(score, partId) : undefined
    if (part) {
      const selectionSet = new Set(selection)
      const measureIdxs = part.measures
        .map((m, i) => (m.notes.some((n) => selectionSet.has(n.id)) ? i : -1))
        .filter((i) => i >= 0)
      if (measureIdxs.length > 0) {
        return { kind: "add", startIndex: Math.min(...measureIdxs), endIndex: Math.max(...measureIdxs) }
      }
    }
  }

  if (cursorPosition) {
    return { kind: "add", startIndex: cursorPosition.measureIndex, endIndex: cursorPosition.measureIndex }
  }

  return { kind: "none" }
}
