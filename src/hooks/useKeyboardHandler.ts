import { useEffect, useRef } from "react"
import type { Duration, ClipboardPayload, PartShownLookup } from "@/src/model"
import {
  insertNoteAtCursor,
  insertRestAtCursor,
  insertDotAtCursor,
  deleteAtCursor,
  replaceInPlaceAtCursor,
  replaceDurationAtCursor,
  moveCursor,
  moveToNextMeasure,
  moveToPrevMeasure,
  nextShownMeasure,
  insertMeasureAfterCursor,
  deleteMeasureAtCursor,
  measureHasNonRest,
  toggleAccidentalOnNote,
  toggleArticulationOnNote,
  toggleTiedOnNote,
  shiftOctaveOnNote,
  extendSelection,
  collapseSelection,
  toggleSlurOnSelection,
  setSlurDirection,
  createHairpin,
  ensureFirstVerse,
  setSyllable,
  lyricCursorStep,
  annotationCursorStep,
  deleteAnnotation,
  findAnnotationAtSlot,
  resolveNoteSequence,
  noteIdToCursorPosition,
  normalizeSelectionForClipboard,
  buildClipboardPayload,
  pasteAtCursor,
  cutSelection,
  duplicateMeasure,
  collapseMeasures,
  expandMeasures,
  resolveCollapseAction,
  removeSlurById,
  toggleLineBreakAfterMeasure,
  toggleTupletOnSelection,
  resolveVoltaAction,
  applyVoltaAction,
} from "@/src/model/mutations"
import { setClipboard, getClipboard, readClipboardForPaste } from "@/src/model/clipboard"
import { partById, noteAtCursor, annotationsAtSlot } from "@/src/model/accessors"
import { toast } from "@/hooks/use-toast"
import type { EditorStore, CursorPosition } from "@/src/store/useEditorStore"
import type { Score } from "@/src/model"
import { COLLAPSE_REJECT_MESSAGE, TUPLET_REJECT_MESSAGE } from "@/src/model"

type StoreSlice = Pick<EditorStore, "score" | "editorState" | "setScore" | "setEditorState" | "setUiState"> & {
  undo: () => void
  redo: () => void
  // Row membership from the layout plan; omitted (e.g. in tests) means every part is shown everywhere.
  isPartShownAt?: PartShownLookup
  onSaveFile?: () => void
  onOpenFile?: () => void
}

// After entry/paste, skip to the next shown measure if the cursor landed on a hidden one.
// Only when the cursor started on a shown spot (lookup is pre-edit), else typing into a just-hidden spot jumps away.
function advancePastHiddenRows(ctx: KeyContext, newScore: Score, before: CursorPosition, after: CursorPosition): CursorPosition {
  const lookup = ctx.isPartShownAt
  if (!lookup || after.measureIndex === before.measureIndex) return after
  if (!lookup(before.partId, before.measureIndex) || lookup(after.partId, after.measureIndex)) return after
  const target = nextShownMeasure(newScore, after.partId, after.measureIndex, "forward", lookup)
  return target === null ? before : { partId: after.partId, measureIndex: target, noteIndex: 0 }
}

// Module-level (not per-event closures) so handlers are unit-testable via a plain KeyContext.
export type KeyContext = StoreSlice & { e: KeyboardEvent }

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target) return false
  const el = target as HTMLElement
  const tag = el.tagName?.toLowerCase()
  if (tag === "input" || tag === "textarea") return true
  if (el.isContentEditable) return true
  return false
}

const DEGREE_KEYS: Record<string, 1 | 2 | 3 | 4 | 5 | 6 | 7> = {
  "1": 1, "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7,
}

// Accepts both US symbol keys and raw digits — some layouts/synthetic events send digits instead.
const SHIFT_DURATION_MAP: Record<string, Duration> = {
  "!": "whole",    "1": "whole",
  "@": "half",     "2": "half",
  "#": "quarter",  "3": "quarter",
  "$": "eighth",   "4": "eighth",
  "%": "sixteenth","5": "sixteenth",
  "^": "thirtysecond", "6": "thirtysecond",
}

// Plain arrow keys → cursor directions (note entry / select mode navigation).
const NAV_DIRECTION: Record<string, "left" | "right" | "up" | "down"> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
}

// ── Global keys (active in every mode) ────────────────────────────────────────
// Returns true when the key was consumed so dispatchKeyDown can early-return.
export function handleGlobalKey(ctx: KeyContext): boolean {
  const { e, score, editorState, setEditorState, setUiState, undo, redo, onSaveFile, onOpenFile } = ctx
  const { mode, cursorPosition } = editorState

  // Undo / redo
  if (e.ctrlKey && !e.shiftKey && e.key === "z") { e.preventDefault(); undo(); return true }
  if ((e.ctrlKey && e.shiftKey && e.key === "Z") || (e.ctrlKey && e.key === "y")) {
    e.preventDefault(); redo(); return true
  }

  // preventDefault always fires, even if the handler isn't wired — keeps the browser's
  // own save-page/open-file dialog from ever popping.
  if (e.ctrlKey && !e.shiftKey && !e.altKey && (e.key === "s" || e.key === "S")) {
    e.preventDefault(); onSaveFile?.(); return true
  }
  if (e.ctrlKey && !e.shiftKey && !e.altKey && (e.key === "o" || e.key === "O")) {
    e.preventDefault(); onOpenFile?.(); return true
  }

  // Ctrl+Alt+K — enter annotation mode (M5)
  // Checked before the Ctrl+K key-change handler, which requires !altKey.
  if (e.ctrlKey && e.altKey && (e.code === "KeyK" || e.key === "k" || e.key === "K")) {
    e.preventDefault()
    let pos = cursorPosition
    if (!pos) {
      const activePart =
        score.parts.find((p) => p.id === editorState.activePart && p.visible) ??
        score.parts.find((p) => p.visible) ??
        score.parts[0]
      if (!activePart) return true
      pos = { partId: activePart.id, measureIndex: 0, noteIndex: 0 }
    }
    const curNote = noteAtCursor(score, pos)
    const existing = findAnnotationAtSlot(score, pos.partId, pos.measureIndex, curNote?.id ?? null)
    setEditorState({
      mode: "annotation",
      cursorPosition: pos,
      activePart: pos.partId,
      annotationBand: "part",
      selectedAnnotationId: existing?.id ?? null,
      selection: null,
      selectionAnchor: null,
    })
    setUiState({ panelMode: "annotation" })
    return true
  }

  // Ctrl+K — open key-change dialog at the cursor measure (M5)
  // Browser-reserved (omnibox); captured via preventDefault.
  if (e.ctrlKey && !e.altKey && !e.shiftKey && (e.code === "KeyK" || e.key === "k" || e.key === "K") && mode !== "lyrics") {
    e.preventDefault()
    setUiState({ keyChangeDialogOpen: true, keyChangeMeasureIndex: cursorPosition?.measureIndex ?? 0 })
    return true
  }

  // Ctrl+Shift+K — open time-signature-change dialog at the cursor measure
  // Ctrl+T is browser-reserved (new tab), hence Ctrl+Shift+K instead.
  if (e.ctrlKey && e.shiftKey && !e.altKey && (e.code === "KeyK" || e.key === "k" || e.key === "K") && mode !== "lyrics") {
    e.preventDefault()
    setUiState({ timeSignatureDialogOpen: true, timeSignatureMeasureIndex: cursorPosition?.measureIndex ?? 0 })
    return true
  }

  return false
}

// ── Annotation mode ────────────────────────────────────────────────────────────
export function handleAnnotationModeKey(ctx: KeyContext): void {
  const { e, score, editorState, setScore, setEditorState, setUiState } = ctx
  const { cursorPosition } = editorState

  // Enter / Escape exit to select mode (works even without a cursor). Escape clears an active
  // range selection first — a second Escape (with no range left) exits the mode.
  if (e.key === "Enter" || e.key === "Escape") {
    e.preventDefault()
    if (e.key === "Escape" && editorState.selection && editorState.selection.length > 0) {
      setEditorState(collapseSelection(editorState))
      return
    }
    setEditorState({ mode: "select" })
    setUiState({ panelMode: "score" })
    return
  }
  if (!cursorPosition) return

  const band = editorState.annotationBand
  const annPartId = band === "system" ? null : cursorPosition.partId

  // Ctrl+Shift+H — insert a crescendo hairpin over the current range selection, falling back to
  // the single note under the cursor when there's no range; a no-op with neither.
  if (e.ctrlKey && e.shiftKey && (e.key === "H" || e.key === "h")) {
    e.preventDefault()
    const curNote = noteAtCursor(score, cursorPosition)
    const selection = editorState.selection
    const startNoteId = selection && selection.length > 0 ? selection[0] : curNote?.id
    const endNoteId = selection && selection.length > 0 ? selection[selection.length - 1] : curNote?.id
    if (startNoteId && endNoteId) {
      const result = createHairpin(score, annPartId, cursorPosition.measureIndex, startNoteId, endNoteId, "cresc")
      if (result.id) {
        setScore(result.score)
        setEditorState({ selectedAnnotationId: result.id })
        setUiState({ panelMode: "annotation" })
      }
    }
    return
  }

  // Delete / Backspace — remove the selected annotation,
  // Then reselect whatever remains at the same slot so repeated deletes don't need a round-trip.
  if (e.key === "Delete" || e.key === "Backspace") {
    e.preventDefault()
    if (editorState.selectedAnnotationId) {
      const newScore = deleteAnnotation(score, editorState.selectedAnnotationId).score
      setScore(newScore)
      const curNote = noteAtCursor(newScore, cursorPosition)
      const remaining = findAnnotationAtSlot(newScore, annPartId, cursorPosition.measureIndex, curNote?.id ?? null)
      setEditorState({ selectedAnnotationId: remaining?.id ?? null })
    }
    return
  }

  // Shift+← / Shift+→ — extend/contract a range selection over the same slot sequence the plain
  // arrows below walk. Delegates to the mode-agnostic extendSelection.
  if (e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
    e.preventDefault()
    const patch = extendSelection(score, editorState, e.key === "ArrowRight" ? "right" : "left", ctx.isPartShownAt)
    if (Object.keys(patch).length > 0) setEditorState(patch)
    return
  }

  // ← / → — move to the prev/next slot within the current band.
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault()
    const newPos = annotationCursorStep(score, cursorPosition, e.key === "ArrowRight" ? "next" : "prev", ctx.isPartShownAt)
    const newNote = noteAtCursor(score, newPos)
    const ann = findAnnotationAtSlot(score, annPartId, newPos.measureIndex, newNote?.id ?? null)
    setEditorState({ cursorPosition: newPos, selectedAnnotationId: ann?.id ?? null })
    return
  }

  // Alt+↑ / Alt+↓ — Cycles co-located (stacked) annotations with wrap-around; must be checked before the
  // plain-arrow band-navigation branch below, since band never changes here.
  if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
    e.preventDefault()
    const curNote = noteAtCursor(score, cursorPosition)
    const stack = annotationsAtSlot(score, annPartId, cursorPosition.measureIndex, curNote?.id ?? null)
    if (stack.length === 0) return
    const curIdx = stack.findIndex((a) => a.id === editorState.selectedAnnotationId)
    const delta = e.key === "ArrowUp" ? 1 : -1
    const nextIdx = curIdx === -1
      ? (e.key === "ArrowUp" ? stack.length - 1 : 0)
      : (curIdx + delta + stack.length) % stack.length
    setEditorState({ selectedAnnotationId: stack[nextIdx].id })
    return
  }

  // ↑ / ↓ — move between bands (system band ↔ each part band).
  if (e.key === "ArrowUp" || e.key === "ArrowDown") {
    e.preventDefault()
    const visibleParts = score.parts.filter((p) => p.visible)
    const curPartIdx = visibleParts.findIndex((p) => p.id === cursorPosition.partId)
    const curStack = band === "system" ? -1 : curPartIdx
    const delta = e.key === "ArrowUp" ? -1 : 1
    // Skip parts hidden in this measure's row (the system band, index -1, is always reachable).
    let newStack = Math.max(-1, Math.min(curStack + delta, visibleParts.length - 1))
    while (
      ctx.isPartShownAt && newStack >= 0 && newStack !== curStack &&
      !ctx.isPartShownAt(visibleParts[newStack].id, cursorPosition.measureIndex)
    ) {
      const next = newStack + delta
      if (next >= visibleParts.length) { newStack = curStack; break }
      newStack = Math.max(-1, next)
    }
    if (newStack === curStack) return
    if (newStack === -1) {
      const curNote = visibleParts[curPartIdx]?.measures[cursorPosition.measureIndex]?.notes[cursorPosition.noteIndex]
      const ann = findAnnotationAtSlot(score, null, cursorPosition.measureIndex, curNote?.id ?? null)
      setEditorState({ annotationBand: "system", selectedAnnotationId: ann?.id ?? null })
    } else {
      const targetPart = visibleParts[newStack]
      const tMeasure = targetPart.measures[cursorPosition.measureIndex]
      const noteIndex = Math.max(0, Math.min(cursorPosition.noteIndex, (tMeasure?.notes.length ?? 1) - 1))
      const newPos: CursorPosition = { partId: targetPart.id, measureIndex: cursorPosition.measureIndex, noteIndex }
      const newNote = tMeasure?.notes[noteIndex]
      const ann = findAnnotationAtSlot(score, targetPart.id, newPos.measureIndex, newNote?.id ?? null)
      setEditorState({ annotationBand: "part", cursorPosition: newPos, activePart: targetPart.id, selectedAnnotationId: ann?.id ?? null })
    }
    return
  }

  // Consume any other key in annotation mode (never fall through to note entry).
}

// ── Lyrics mode ────────────────────────────────────────────────────────────────
export function handleLyricsModeKey(ctx: KeyContext): void {
  const { e, score, editorState, setScore, setEditorState } = ctx
  const { cursorPosition } = editorState
  if (!cursorPosition) return
  const { activeLyricLine, lyricDraft } = editorState
  const part = partById(score, cursorPosition.partId)
  const curNote = noteAtCursor(score, cursorPosition)
  const curNoteId = curNote?.id ?? null

  // Returns score unchanged when nothing changes, so pure navigation creates no undo entry.
  const commit = (connector: "none" | "hyphen" | "extend" | "preserve"): Score => {
    if (!curNoteId || !part) return score
    const existing = part.lyricLines[activeLyricLine]?.syllables[curNoteId]
    const conn = connector === "preserve" ? (existing?.connector ?? "none") : connector
    const willClear = lyricDraft === "" && (
      conn === "none" ||
      (connector === "preserve" && (existing?.text ?? "") !== "")
    )
    if (willClear) {
      if (!existing) return score
      return setSyllable(score, cursorPosition.partId, activeLyricLine, curNoteId, "", "none").score
    } else if (existing && existing.text === lyricDraft && existing.connector === conn) {
      return score
    }
    return setSyllable(score, cursorPosition.partId, activeLyricLine, curNoteId, lyricDraft, conn).score
  }

  const draftAt = (s: Score, pos: CursorPosition, verse: number): string => {
    const p = partById(s, pos.partId)
    const n = noteAtCursor(s, pos)
    if (!n) return ""
    return p?.lyricLines[verse]?.syllables[n.id]?.text ?? ""
  }

  // Exit lyrics mode (Enter / Escape) — commit then return to select.
  if (e.key === "Enter" || e.key === "Escape") {
    e.preventDefault()
    const newScore = commit("preserve")
    if (newScore !== score) setScore(newScore)
    setEditorState({ mode: "select", lyricDraft: "" })
    return
  }

  // Commit-and-advance keys (Space / - / _).
  if (e.key === " " || (e.key === "-" && !e.ctrlKey) || e.key === "_") {
    e.preventDefault()
    const connector = e.key === "-" ? "hyphen" : e.key === "_" ? "extend" : "none"
    const newScore = commit(connector)
    if (newScore !== score) setScore(newScore)
    const newPos = lyricCursorStep(newScore, cursorPosition, "next", ctx.isPartShownAt)
    setEditorState({ cursorPosition: newPos, lyricDraft: draftAt(newScore, newPos, activeLyricLine) })
    return
  }

  // Slot navigation (← / →) — commit, move without typing.
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault()
    const newScore = commit("preserve")
    if (newScore !== score) setScore(newScore)
    const newPos = lyricCursorStep(newScore, cursorPosition, e.key === "ArrowRight" ? "next" : "prev", ctx.isPartShownAt)
    setEditorState({ cursorPosition: newPos, lyricDraft: draftAt(newScore, newPos, activeLyricLine) })
    return
  }

  // Verse switch (↑ / ↓) — commit, change active verse on the same part.
  if (e.key === "ArrowUp" || e.key === "ArrowDown") {
    e.preventDefault()
    const newScore = commit("preserve")
    if (newScore !== score) setScore(newScore)
    const verseCount = partById(newScore, cursorPosition.partId)?.lyricLines.length ?? 1
    const delta = e.key === "ArrowDown" ? 1 : -1
    const newVerse = Math.max(0, Math.min(activeLyricLine + delta, Math.max(0, verseCount - 1)))
    setEditorState({ activeLyricLine: newVerse, lyricDraft: draftAt(newScore, cursorPosition, newVerse) })
    return
  }

  // Part switch (Tab / Shift+Tab) — commit, move to next/prev part's lyrics.
  if (e.key === "Tab") {
    e.preventDefault()
    let newScore = commit("preserve")
    const visibleParts = newScore.parts.filter((p) => p.visible)
    const curIdx = visibleParts.findIndex((p) => p.id === cursorPosition.partId)
    const partStep = e.shiftKey ? -1 : 1
    let targetIdx = curIdx + partStep
    // Skip parts hidden in the cursor's row, same rule as ↑/↓ in the other modes.
    while (
      ctx.isPartShownAt && targetIdx >= 0 && targetIdx < visibleParts.length &&
      !ctx.isPartShownAt(visibleParts[targetIdx].id, cursorPosition.measureIndex)
    ) targetIdx += partStep
    if (curIdx >= 0 && targetIdx >= 0 && targetIdx < visibleParts.length) {
      const targetId = visibleParts[targetIdx].id
      newScore = ensureFirstVerse(newScore, targetId).score
      const tPart = partById(newScore, targetId)!
      const measureIndex = Math.min(cursorPosition.measureIndex, tPart.measures.length - 1)
      const noteIndex = Math.max(0, Math.min(cursorPosition.noteIndex, (tPart.measures[measureIndex]?.notes.length ?? 1) - 1))
      const newPos: CursorPosition = { partId: targetId, measureIndex, noteIndex }
      const newVerse = Math.min(activeLyricLine, Math.max(0, tPart.lyricLines.length - 1))
      if (newScore !== score) setScore(newScore)
      setEditorState({
        cursorPosition: newPos,
        activePart: targetId,
        activeLyricLine: newVerse,
        lyricDraft: draftAt(newScore, newPos, newVerse),
      })
    } else if (newScore !== score) {
      setScore(newScore)
    }
    return
  }

  // Backspace — On empty draft: delete the whole syllable, so extend/connector-only markers are removable too.
  if (e.key === "Backspace") {
    e.preventDefault()
    if (lyricDraft === "") {
      const newScore = commit("none")
      if (newScore !== score) setScore(newScore)
    } else {
      setEditorState({ lyricDraft: lyricDraft.slice(0, -1) })
    }
    return
  }

  // Printable character — append to draft.
  if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault()
    setEditorState({ lyricDraft: lyricDraft + e.key })
    return
  }

  // Consume any other key in lyrics mode (never fall through to note entry).
}

// ── Note entry / select mode ─────────────────────────────────────────────────
export function handleNoteEntryModeKey(ctx: KeyContext): void {
  const { e, score, editorState, setScore, setEditorState, setUiState } = ctx
  const { mode, cursorPosition, activeDuration, activeOctaveShift } = editorState

  // A content-changing key on a collapsed block expands it first (its own undo step).
  function scoreForEdit(): Score {
    if (cursorPosition && score.measureProperties[cursorPosition.measureIndex]?.collapsed) {
      const result = expandMeasures(score, cursorPosition.measureIndex)
      setScore(result.score)
      return result.score
    }
    return score
  }

  // Ctrl+Alt+L — enter lyrics mode at the current cursor
  // Ctrl+L alone is browser-reserved (address bar focus) and can't be preventDefault'd.
  if (e.ctrlKey && e.altKey && (e.key === "L" || e.key === "l")) {
    e.preventDefault()
    let pos = cursorPosition
    if (!pos) {
      const activePart =
        score.parts.find((p) => p.id === editorState.activePart && p.visible) ??
        score.parts.find((p) => p.visible) ??
        score.parts[0]
      if (!activePart) return
      pos = { partId: activePart.id, measureIndex: 0, noteIndex: 0 }
    }
    const ensured = ensureFirstVerse(score, pos.partId)
    if (ensured.score !== score) setScore(ensured.score)
    const p = partById(ensured.score, pos.partId)
    const n = noteAtCursor(ensured.score, pos)
    const draft = (n && p?.lyricLines[ensured.verseIndex]?.syllables[n.id]?.text) || ""
    setEditorState({
      mode: "lyrics",
      cursorPosition: pos,
      activePart: pos.partId,
      activeLyricLine: ensured.verseIndex,
      lyricDraft: draft,
      selection: null,
      selectionAnchor: null,
    })
    return
  }

  // Mode transitions
  if ((e.key === "Enter" && !e.ctrlKey && !e.shiftKey) ||
    (e.key === "i" && !e.ctrlKey && mode === "select")) {
    e.preventDefault()
    if (cursorPosition === null) {
      const activePart = score.parts.find((p) => p.visible) ?? score.parts[0]
      if (activePart) {
        setEditorState({
          mode: "input",
          cursorPosition: { partId: activePart.id, measureIndex: 0, noteIndex: 0 },
          activePart: activePart.id,
        })
      }
    } else {
      setEditorState({ mode: "input" })
    }
    return
  }
  if (e.key === "Escape") {
    e.preventDefault()
    setEditorState({ mode: "select", selectedSlurId: null, selectedMeasureIndex: null })
    return
  }

  // ── Selected slur: x flips direction, Delete/Backspace removes it
  if (editorState.selectedSlurId && (e.key === "x" || e.key === "X") && !e.ctrlKey && !e.altKey && !e.metaKey) {
    e.preventDefault()
    const slur = score.slurs.find((s) => s.id === editorState.selectedSlurId)
    if (slur) {
      setScore(setSlurDirection(score, slur.id, slur.direction === "above" ? "below" : "above").score)
    }
    return
  }

  // A selected slur takes priority over delete-to-rest below.
  if (editorState.selectedSlurId && (e.key === "Delete" || e.key === "Backspace")) {
    e.preventDefault()
    setScore(removeSlurById(score, editorState.selectedSlurId).score)
    setEditorState({ selectedSlurId: null })
    return
  }

  // ── Clipboard: Ctrl+C / Ctrl+X / Ctrl+V (M7) ─────────────────────────────
  function selectionOrCursorIds(): string[] | null {
    if (editorState.selection && editorState.selection.length > 0) return editorState.selection
    if (!cursorPosition) return null
    const note = noteAtCursor(score, cursorPosition)
    return note ? [note.id] : null
  }

  if (e.ctrlKey && !e.shiftKey && e.key === "c") {
    e.preventDefault()
    const partId = editorState.selectionAnchor?.partId ?? cursorPosition?.partId
    const ids = selectionOrCursorIds()
    if (partId && ids) {
      const expanded = normalizeSelectionForClipboard(score, partId, ids)
      const payload = buildClipboardPayload(score, partId, expanded)
      setClipboard(payload)
      setEditorState({ selection: expanded.length > 1 ? expanded : null })
    }
    return
  }
  if (e.ctrlKey && !e.shiftKey && e.key === "x") {
    e.preventDefault()
    const partId = editorState.selectionAnchor?.partId ?? cursorPosition?.partId
    const ids = selectionOrCursorIds()
    if (partId && ids) {
      const expanded = normalizeSelectionForClipboard(score, partId, ids)
      const payload = buildClipboardPayload(score, partId, expanded)
      setClipboard(payload)
      const result = cutSelection(score, partId, expanded)
      setScore(result.score)
      setEditorState({ cursorPosition: result.newCursor, activePart: partId, selection: null, selectionAnchor: null })
    }
    return
  }
  if (e.ctrlKey && !e.shiftKey && e.key === "v") {
    e.preventDefault()
    if (!cursorPosition) return
    const applyPaste = (payload: ClipboardPayload | null) => {
      if (!payload) return
      const result = pasteAtCursor(score, cursorPosition!, payload)
      if (result.rejected) {
        console.warn("[paste]", result.rejectionMessage)
        toast({ title: "Paste rejected", description: result.rejectionMessage ?? "Could not paste here.", variant: "destructive" })
        return
      }
      setScore(result.score)
      setEditorState({ cursorPosition: advancePastHiddenRows(ctx, result.score, cursorPosition!, result.newCursor) })
    }
    const cached = getClipboard()
    if (cached) {
      applyPaste(cached)
    } else {
      readClipboardForPaste().then(applyPaste)
    }
    return
  }

  // ── Select-all: Ctrl+A (M7) ──────────────────────────────────────────────
  if (e.ctrlKey && !e.shiftKey && e.key === "a") {
    e.preventDefault()
    if (!cursorPosition) return
    const curNote = noteAtCursor(score, cursorPosition)
    const seq = resolveNoteSequence(score, cursorPosition.partId, curNote?.voice ?? 1)
    if (seq.length === 0) return
    const firstPos = noteIdToCursorPosition(score, cursorPosition.partId, seq[0])
    const lastPos = noteIdToCursorPosition(score, cursorPosition.partId, seq[seq.length - 1])
    if (firstPos && lastPos) {
      setEditorState({ selectionAnchor: firstPos, cursorPosition: lastPos, selection: seq, activePart: cursorPosition.partId })
    }
    return
  }

  // ── Duplicate measure: Ctrl+D (M7) ───────────────────────────────────────
  if (e.ctrlKey && !e.shiftKey && e.key === "d") {
    e.preventDefault()
    if (!cursorPosition) return
    const result = duplicateMeasure(score, cursorPosition.measureIndex)
    setScore(result.score)
    setEditorState({ cursorPosition: { ...result.newCursor, partId: cursorPosition.partId } })
    return
  }

  // ── Manual line break: Ctrl+Shift+Enter (M7) ─────────────────────────────
  if (e.ctrlKey && e.shiftKey && e.key === "Enter") {
    e.preventDefault()
    if (cursorPosition) {
      const result = toggleLineBreakAfterMeasure(score, cursorPosition.measureIndex)
      setScore(result.score)
    }
    return
  }

  // ── Collapse/expand multi-rest: Ctrl+Shift+M
  // Shares resolveCollapseAction with the toolbar button (App.tsx).
  if (e.ctrlKey && e.shiftKey && e.key === "M") {
    e.preventDefault()
    if (!cursorPosition) return
    const action = resolveCollapseAction(score, editorState)
    if (action.kind === "expand") {
      setScore(expandMeasures(score, action.measureIndex).score)
    } else if (action.kind === "collapse") {
      const result = collapseMeasures(score, action.startIndex, action.count)
      if (result.rejected) {
        toast({ title: "Can't collapse", description: COLLAPSE_REJECT_MESSAGE[result.rejected], variant: "destructive" })
      } else {
        setScore(result.score)
        setEditorState({ selection: null, selectionAnchor: null })
      }
    }
    return
  }

  // ── Volta add/remove: Ctrl+Shift+B (v31)
  // Shares applyVoltaAction with the toolbar button (App.tsx) so they can never disagree.
  if (e.ctrlKey && e.shiftKey && e.key === "B") {
    e.preventDefault()
    const result = applyVoltaAction(score, resolveVoltaAction(score, editorState))
    switch (result.kind) {
      case "removed":
        setScore(result.score)
        setEditorState({ selectedVoltaId: null })
        setUiState({ panelMode: "none" })
        break
      case "added":
        setScore(result.score)
        setEditorState({ selectedVoltaId: result.voltaId })
        setUiState({ panelMode: "volta" })
        break
      case "rejected":
        toast({ title: "Can't create volta", description: "That range overlaps an existing volta.", variant: "destructive" })
        break
    }
    return
  }

  // Ctrl+Shift+S — toggle slur on selection (task 4.5)
  if (e.ctrlKey && e.shiftKey && e.key === "S") {
    e.preventDefault()
    const { selection, selectionAnchor } = editorState
    const partId = selectionAnchor?.partId ?? cursorPosition?.partId
    if (selection && selection.length >= 2 && partId) {
      const result = toggleSlurOnSelection(score, selection, partId)
      setScore(result.score)
    }
    return
  }

  // Shift+←/→ — range selection (task 4.1)
  if (e.shiftKey && !e.ctrlKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
    e.preventDefault()
    if (cursorPosition) {
      const direction = e.key === "ArrowRight" ? "right" : "left"
      const patch = extendSelection(score, editorState, direction, ctx.isPartShownAt)
      if (Object.keys(patch).length > 0) setEditorState(patch)
    }
    return
  }

  // Shift+↑/↓ — collapse selection + move to adjacent part (task 4.4)
  if (e.shiftKey && !e.ctrlKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
    e.preventDefault()
    if (cursorPosition) {
      const collapsed = collapseSelection(editorState)
      const direction = e.key === "ArrowUp" ? "up" : "down"
      const newPos = moveCursor(score, cursorPosition, direction, ctx.isPartShownAt)
      setEditorState({ ...collapsed, cursorPosition: newPos, activePart: newPos.partId })
    }
    return
  }

  // Space — inert but consumed
  if (e.key === " ") { e.preventDefault(); return }

  // ? — open shortcuts modal
  if (e.key === "?" && !e.ctrlKey && !e.metaKey) {
    e.preventDefault()
    setUiState({ shortcutsModalOpen: true })
    return
  }

  // Duration shortcuts (Shift+1–6)
  // Select mode also updates activeDuration, so switching to input mode continues from it.
  const durFromShift = e.shiftKey ? SHIFT_DURATION_MAP[e.key] : undefined
  if (durFromShift) {
    e.preventDefault()
    if (mode === "select" && cursorPosition) {
      const result = replaceDurationAtCursor(scoreForEdit(), cursorPosition, durFromShift)
      setScore(result.score)
      setEditorState({ activeDuration: durFromShift, cursorPosition: result.newCursor })
      if (result.warning) {
        toast({ title: "Can't re-place", description: result.warning.message, variant: "destructive" })
      }
    } else {
      setEditorState({ activeDuration: durFromShift })
    }
    return
  }

  // Measure ops (Ctrl+Enter, Ctrl+Backspace) — mode-independent
  if (e.ctrlKey && e.key === "Enter") {
    e.preventDefault()
    if (cursorPosition) {
      const result = insertMeasureAfterCursor(score, cursorPosition)
      setScore(result.score)
      setEditorState({ cursorPosition: result.newCursor })
    }
    return
  }
  if (e.ctrlKey && e.key === "Backspace") {
    e.preventDefault()
    if (cursorPosition) {
      const hasContent = measureHasNonRest(score, cursorPosition.partId, cursorPosition.measureIndex)
      const proceed = !hasContent || window.confirm("Delete this measure? It contains notes.")
      if (proceed) {
        const result = deleteMeasureAtCursor(score, cursorPosition)
        setScore(result.score)
        setEditorState({ cursorPosition: result.newCursor })
      }
    }
    return
  }

  // Navigation (mode-independent) — collapses selection
  // One block for all four arrows; Tab/Shift+Tab jump a whole measure.
  const navDirection = !e.ctrlKey && !e.shiftKey ? NAV_DIRECTION[e.key] : undefined
  if (navDirection) {
    e.preventDefault()
    if (cursorPosition) {
      const collapsed = collapseSelection(editorState)
      const newPos = moveCursor(score, cursorPosition, navDirection, ctx.isPartShownAt)
      setEditorState({ ...collapsed, cursorPosition: newPos, activePart: newPos.partId })
    }
    return
  }
  if (e.key === "Tab") {
    e.preventDefault()
    if (cursorPosition) {
      const collapsed = collapseSelection(editorState)
      const newPos = e.shiftKey
        ? moveToPrevMeasure(score, cursorPosition, ctx.isPartShownAt)
        : moveToNextMeasure(score, cursorPosition, ctx.isPartShownAt)
      setEditorState({ ...collapsed, cursorPosition: newPos, activePart: newPos.partId })
    }
    return
  }

  // Modifier shortcuts (mode-independent, require cursor)
  if (cursorPosition) {
    // Octave: Ctrl+↑ / Ctrl+↓
    if (e.ctrlKey && e.key === "ArrowUp") { e.preventDefault(); setScore(shiftOctaveOnNote(scoreForEdit(), cursorPosition, 1)); return }
    if (e.ctrlKey && e.key === "ArrowDown") { e.preventDefault(); setScore(shiftOctaveOnNote(scoreForEdit(), cursorPosition, -1)); return }

    // Accidentals: Shift+S (sharp), Shift+F (flat), N (natural/remove)
    if (e.shiftKey && e.key === "S") { e.preventDefault(); setScore(toggleAccidentalOnNote(scoreForEdit(), cursorPosition, "sharp")); return }
    if (e.shiftKey && e.key === "F") { e.preventDefault(); setScore(toggleAccidentalOnNote(scoreForEdit(), cursorPosition, "flat")); return }
    if (!e.shiftKey && !e.ctrlKey && e.key === "n") { e.preventDefault(); setScore(toggleAccidentalOnNote(scoreForEdit(), cursorPosition, "natural")); return }

    // Accidentals: / (sharp), \ (flat) — quick toggle, no-op on rest/dot
    if (!e.ctrlKey && !e.shiftKey && (e.key === "/" || e.key === "\\")) {
      e.preventDefault()
      const note = noteAtCursor(score, cursorPosition)
      if (note?.type === "note") {
        setScore(toggleAccidentalOnNote(scoreForEdit(), cursorPosition, e.key === "/" ? "sharp" : "flat"))
      }
      return
    }

    // Articulations: Shift+A (accent), Shift+D (staccato), Shift+E (fermata)
    if (e.shiftKey && e.key === "A") { e.preventDefault(); setScore(toggleArticulationOnNote(scoreForEdit(), cursorPosition, "accent")); return }
    if (e.shiftKey && e.key === "D") { e.preventDefault(); setScore(toggleArticulationOnNote(scoreForEdit(), cursorPosition, "staccato")); return }
    if (e.shiftKey && e.key === "E") { e.preventDefault(); setScore(toggleArticulationOnNote(scoreForEdit(), cursorPosition, "fermata")); return }

    // Tie: -
    if (e.key === "-" && !e.ctrlKey) { e.preventDefault(); setScore(toggleTiedOnNote(scoreForEdit(), cursorPosition)); return }

    // Dot: . — Select mode replaces the slot in place (preserving its duration);
    // Input mode still inserts via activeDuration and pushes the sequence right.
    if (e.key === "." && !e.ctrlKey && !e.shiftKey) {
      e.preventDefault()
      if (mode === "select") {
        const result = replaceInPlaceAtCursor(scoreForEdit(), cursorPosition, (existing) => ({
          ...existing,
          type: "dot",
          degree: null,
          accidental: null,
          articulations: [],
          tied: false,
        }))
        setScore(result.score)
        return
      }
      const result = insertDotAtCursor(scoreForEdit(), cursorPosition, activeDuration)
      setScore(result.score)
      setEditorState({ cursorPosition: advancePastHiddenRows(ctx, result.score, cursorPosition, result.newCursor) })
      if (result.warning) console.warn("[keyboard]", result.warning.message)
      return
    }

    // Delete / Backspace — delete note
    if ((e.key === "Delete" || e.key === "Backspace") && !e.ctrlKey) {
      e.preventDefault()
      const result = deleteAtCursor(scoreForEdit(), cursorPosition)
      setScore(result.score)
      setEditorState({ cursorPosition: result.newCursor })
      return
    }
  }

  // ── Tuplet toggle: Alt+2–Alt+7
  // Alt+digit, not Ctrl+digit — Chrome/Edge treat Ctrl+2-7 as tab-switching accelerators
  // that page JS can't intercept. Falls back to the cursor's own note when nothing is selected.
  if (e.altKey && !e.ctrlKey && !e.shiftKey && cursorPosition) {
    const digit = Number(e.key)
    if (digit >= 2 && digit <= 7) {
      e.preventDefault()
      const selection =
        editorState.selection && editorState.selection.length > 0
          ? editorState.selection
          : (() => {
              const n = noteAtCursor(score, cursorPosition)
              return n ? [n.id] : []
            })()
      if (selection.length > 0) {
        const partId = editorState.selectionAnchor?.partId ?? cursorPosition.partId
        const result = toggleTupletOnSelection(score, selection, partId, digit)
        if (result.rejected) {
          toast({ title: "Can't apply tuplet", description: TUPLET_REJECT_MESSAGE[result.rejected], variant: "destructive" })
        } else {
          setScore(result.score)
          if (result.warning) toast({ title: "Tuplet applied", description: result.warning.message, variant: "warning" })
        }
      }
      return
    }
  }

  // Select-mode pitch/rest replace: 1–7 replaces the cursor note's pitch in place; 0
  // replaces it with a rest of the same slot duration.
  // Cursor never moves here — an in-place edit, not an insert. `id` is kept (not
  // regenerated) so lyrics/annotations/slurs keyed by noteId stay attached.
  if (mode === "select" && cursorPosition) {
    const selectDegree = !e.shiftKey && !e.ctrlKey ? DEGREE_KEYS[e.key] : undefined
    if (selectDegree !== undefined) {
      e.preventDefault()
      const result = replaceInPlaceAtCursor(scoreForEdit(), cursorPosition, (existing) => ({
        ...existing,
        type: "note",
        degree: selectDegree,
      }))
      setScore(result.score)
      return
    }
    if (e.key === "0" && !e.shiftKey && !e.ctrlKey) {
      e.preventDefault()
      const result = replaceInPlaceAtCursor(scoreForEdit(), cursorPosition, (existing) => ({
        ...existing,
        type: "rest",
        degree: null,
        octave: 0,
        accidental: null,
        articulations: [],
        tied: false,
      }))
      setScore(result.score)
      return
    }
  }

  // Input-mode note/rest entry — collapses selection first (task 4.3)
  if (mode !== "input" || !cursorPosition) return

  const degree = !e.shiftKey && !e.ctrlKey ? DEGREE_KEYS[e.key] : undefined
  if (degree !== undefined) {
    e.preventDefault()
    const collapsed = collapseSelection(editorState)
    const result = insertNoteAtCursor(scoreForEdit(), cursorPosition, {
      degree,
      duration: activeDuration,
      octave: activeOctaveShift,
    })
    setScore(result.score)
    setEditorState({ ...collapsed, cursorPosition: advancePastHiddenRows(ctx, result.score, cursorPosition, result.newCursor) })
    if (result.warning) console.warn("[keyboard]", result.warning.message)
    return
  }

  if (e.key === "0" && !e.shiftKey && !e.ctrlKey) {
    e.preventDefault()
    const collapsed = collapseSelection(editorState)
    const result = insertRestAtCursor(scoreForEdit(), cursorPosition, activeDuration)
    setScore(result.score)
    setEditorState({ ...collapsed, cursorPosition: advancePastHiddenRows(ctx, result.score, cursorPosition, result.newCursor) })
    if (result.warning) console.warn("[keyboard]", result.warning.message)
    return
  }
}

// ── Dispatch ─────────────────────────────────────────────────────────────────
export function dispatchKeyDown(ctx: KeyContext): void {
  if (handleGlobalKey(ctx)) return
  const { mode } = ctx.editorState
  if (mode === "annotation") { handleAnnotationModeKey(ctx); return }
  if (mode === "lyrics") { handleLyricsModeKey(ctx); return }
  handleNoteEntryModeKey(ctx)
}

export function useKeyboardHandler(store: StoreSlice) {
  // The listener is registered once; it reads the latest store slice through a ref
  // instead of re-subscribing on every score/editorState change.
  const storeRef = useRef(store)
  storeRef.current = store

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (isEditableTarget(e.target)) return
      dispatchKeyDown({ e, ...storeRef.current })
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [])
}
