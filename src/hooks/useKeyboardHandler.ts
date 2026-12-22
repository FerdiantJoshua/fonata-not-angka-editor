import { useEffect, useRef } from "react"
import type { Duration, PartShownLookup } from "@/src/model"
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
  shiftOctaveOnRange,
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
  deleteSelection,
  clearSyllables,
  enterMode,
  commitLyricDraft,
  escapeStep,
  copySyllables,
  pasteSyllables,
  copyAnnotations,
  pasteAnnotations,
  annotationIdsInRun,
  duplicateMeasure,
  forceDeleteNoteAtCursor,
  forceInsertRestAtCursor,
  collapseMeasures,
  expandMeasures,
  resolveCollapseAction,
  removeSlurById,
  toggleLineBreakAfterMeasure,
  toggleTupletOnSelection,
  resolveVoltaAction,
  applyVoltaAction,
  clampVoiceLine,
  setDivisiPitch,
  updateDivisiPitch,
  removeDivisiLine,
  commitChordDraft,
  chordCursorPosition,
  chordCursorPatch,
  chordSlotStep,
  clearChordsInRange,
  copyChords,
  pasteChords,
  MODE_REJECT_MESSAGE,
} from "@/src/model/mutations"
import { setClipboard, getClipboard, getChordClipboard, readClipboardForPaste, isLyricClipboard, isChordClipboard, isAnnotationClipboard } from "@/src/model/clipboard"
import { partById, noteAtCursor, annotationsAtSlot, chordAt, compareChordPositions, type ChordPosition } from "@/src/model/accessors"
import { toast } from "@/hooks/use-toast"
import { IS_MAC, shortcutLabel } from "@/src/lib/platform"
import type { EditorStore, EditorState, CursorPosition } from "@/src/store/useEditorStore"
import type { Score, ClipboardContent, AnnotationClipboard } from "@/src/model"
import { collapseRejectMessage, TUPLET_REJECT_MESSAGE } from "@/src/model"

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

// Radix dialogs, popovers, menus and select lists. Keys pressed inside one belong to it.
const OVERLAY_SELECTOR = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]'

function isOverlayTarget(target: EventTarget | null): boolean {
  const el = target as Element | null
  // window and document have no closest().
  return typeof el?.closest === "function" && el.closest(OVERLAY_SELECTOR) !== null
}

// Save and open stay live inside an overlay, so the browser's own dialogs never pop there.
function isFileShortcut(e: KeyboardEvent): boolean {
  return e.ctrlKey && !e.shiftKey && !e.altKey && ["s", "o"].includes(e.key.toLowerCase())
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

// Applies enterMode's result through the store setters — the single path for keys and (via App) the toolbar.
// A refused switch (chord mode while chords are hidden) changes nothing and shows a toast.
function switchMode(ctx: KeyContext, target: EditorState["mode"]): void {
  const result = enterMode(ctx.score, ctx.editorState, target)
  if (result.rejected) {
    toast({ ...MODE_REJECT_MESSAGE[result.rejected], variant: "destructive" })
    return
  }
  if (result.score !== ctx.score) ctx.setScore(result.score)
  if (Object.keys(result.editorStatePatch).length > 0) ctx.setEditorState(result.editorStatePatch)
  if (Object.keys(result.uiStatePatch).length > 0) ctx.setUiState(result.uiStatePatch)
}

// Escape, in stages (see escapeStep): range → single → no cursor → select mode.
function deselectEverything(ctx: KeyContext): void {
  const result = escapeStep(ctx.score, ctx.editorState)
  if (result.score !== ctx.score) ctx.setScore(result.score)
  if (Object.keys(result.editorStatePatch).length > 0) ctx.setEditorState(result.editorStatePatch)
  if (Object.keys(result.uiStatePatch).length > 0) ctx.setUiState(result.uiStatePatch)
}

// ── Clipboard toast ──────────────────────────────────────────────────────────
// Names the clipboard a copy went to and what it holds. Exported for tests.
// - notes: with their slurs, marks, lyrics
// - lyrics / marks / chords: that one thing only

function plural(count: number, one: string, many: string = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`
}

export function describeClipboardCopy(content: ClipboardContent, verb: "Copied" | "Cut"): { title: string; description: string } {
  const pasteHint = (target: string) => `${shortcutLabel("Ctrl+V")} pastes ${target}.`
  if (isChordClipboard(content)) {
    const chordCount = content.entries.filter((entry) => entry !== null).length
    return { title: `${verb} chords only`, description: `${plural(chordCount, "chord")}. ${pasteHint("them at the chord cursor")}` }
  }
  if (isLyricClipboard(content)) {
    const syllableCount = content.entries.filter((entry) => entry !== null && entry.text !== "").length
    return { title: `${verb} lyrics only`, description: `${plural(syllableCount, "syllable")} (notes not included). ${pasteHint("them onto the active verse")}` }
  }
  if (isAnnotationClipboard(content)) {
    const count = (type: string) => content.entries.filter((entry) => entry.type === type).length
    const otherCount = content.entries.length - count("dynamic") - count("hairpin")
    const parts = [
      count("dynamic") > 0 ? plural(count("dynamic"), "dynamic") : null,
      count("hairpin") > 0 ? plural(count("hairpin"), "hairpin") : null,
      otherCount > 0 ? plural(otherCount, "other mark") : null,
    ].filter(Boolean)
    return {
      title: `${verb} marks only`,
      description: `${parts.join(", ") || "No marks here"} (notes not included). ${pasteHint("them from the cursor, slot by slot")}`,
    }
  }
  const noteCount = content.notes.filter((note) => note.type === "note").length
  const restCount = content.notes.filter((note) => note.type === "rest").length
  const rhythm = [noteCount > 0 ? plural(noteCount, "note") : null, restCount > 0 ? plural(restCount, "rest") : null].filter(Boolean).join(", ")
  const attached = [
    content.slurs.length > 0 ? plural(content.slurs.length, "slur") : null,
    content.annotations.length > 0 ? plural(content.annotations.length, "mark") : null,
    content.lyrics.length > 0 ? plural(content.lyrics.length, "lyric syllable") : null,
  ].filter(Boolean)
  const withWhat = attached.length > 0 ? ` with ${attached.join(", ")}` : " (no slurs, marks or lyrics on them)"
  return { title: `${verb} notes`, description: `${rhythm || "Nothing"}${withWhat}. ${pasteHint("at the cursor")}` }
}

function toastClipboardCopy(content: ClipboardContent, verb: "Copied" | "Cut"): void {
  toast({ ...describeClipboardCopy(content, verb), duration: COPY_TOAST_DURATION_MS })
}

// Pastes an annotation-only clipboard from the cursor (any mode that pastes). Notes untouched.
function applyAnnotationPaste(ctx: KeyContext, clip: AnnotationClipboard): void {
  const { score, editorState, setScore, setEditorState } = ctx
  if (!editorState.cursorPosition) return
  const { score: pasted, pastedIds } = pasteAnnotations(score, editorState.cursorPosition, clip, ctx.isPartShownAt)
  if (pastedIds.length === 0) {
    toast({ title: "Nothing pasted", description: "The copied marks don't fit from here — there aren't enough notes after the cursor.", variant: "destructive" })
    return
  }
  setScore(pasted)
  if (editorState.mode === "annotation") setEditorState({ selectedAnnotationId: pastedIds[0] })
}

// Annotation mode's Ctrl+C / X / V: marks only, never notes (like lyrics mode).
// Copies the current band's marks over the selection, or the cursor's slot. Returns true when consumed.
function handleAnnotationClipboardKey(ctx: KeyContext): boolean {
  const { e, score, editorState, setScore, setEditorState } = ctx
  const { cursorPosition } = editorState
  if (!e.ctrlKey || e.shiftKey || e.altKey || !["c", "x", "v"].includes(e.key)) return false
  e.preventDefault()
  if (!cursorPosition) return true
  const band = editorState.annotationBand === "system" ? "system" : "part"
  const partId = editorState.selectionAnchor?.partId ?? cursorPosition.partId

  if (e.key === "c" || e.key === "x") {
    const curNote = noteAtCursor(score, cursorPosition)
    const ids = editorState.selection && editorState.selection.length > 0 ? editorState.selection : curNote ? [curNote.id] : []
    if (ids.length === 0) return true
    const clip = copyAnnotations(score, partId, ids, band)
    setClipboard(clip)
    toastClipboardCopy(clip, e.key === "x" ? "Cut" : "Copied")
    if (e.key === "x") {
      const removeIds = new Set(annotationIdsInRun(score, partId, ids, band))
      if (removeIds.size > 0) {
        setScore({ ...score, annotations: score.annotations.filter((a) => !removeIds.has(a.id)) })
        setEditorState({ selectedAnnotationId: null })
      }
    }
    return true
  }

  const clip = getClipboard()
  if (isAnnotationClipboard(clip)) {
    applyAnnotationPaste(ctx, clip)
  } else if (clip) {
    toast({
      title: "Nothing pasted",
      description: `The clipboard holds ${isLyricClipboard(clip) ? "lyrics" : "notes"}, not marks. Paste ${isLyricClipboard(clip) ? "them in Lyrics, Select or Input mode" : "them in Select or Input mode"}.`,
    })
  }
  return true
}

const COPY_TOAST_DURATION_MS = 3000

// Ctrl+C / X / V on notes, shared by select and input mode. Returns true when consumed.
// (Annotation mode: handleAnnotationClipboardKey.)
function handleNoteClipboardKey(ctx: KeyContext): boolean {
  const { e, score, editorState, setScore, setEditorState } = ctx
  const { cursorPosition } = editorState
  if (!e.ctrlKey || e.shiftKey || e.altKey) return false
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
      toastClipboardCopy(payload, "Copied")
    }
    return true
  }
  if (e.ctrlKey && !e.shiftKey && e.key === "x") {
    e.preventDefault()
    const partId = editorState.selectionAnchor?.partId ?? cursorPosition?.partId
    const ids = selectionOrCursorIds()
    if (partId && ids) {
      const expanded = normalizeSelectionForClipboard(score, partId, ids)
      const payload = buildClipboardPayload(score, partId, expanded)
      setClipboard(payload)
      toastClipboardCopy(payload, "Cut")
      const result = cutSelection(score, partId, expanded)
      setScore(result.score)
      setEditorState({ cursorPosition: result.newCursor, activePart: partId, selection: null, selectionAnchor: null })
    }
    return true
  }
  if (e.ctrlKey && !e.shiftKey && e.key === "v") {
    e.preventDefault()
    if (!cursorPosition) return true
    const applyPaste = (content: ReturnType<typeof getClipboard>) => {
      if (!content) return
      if (isAnnotationClipboard(content)) {
        applyAnnotationPaste(ctx, content)
        return
      }
      if (isLyricClipboard(content)) {
        // Lyric run: write syllables onto the active verse; notes are untouched.
        const ensured = ensureFirstVerse(score, cursorPosition!.partId)
        const verseCount = partById(ensured.score, cursorPosition!.partId)?.lyricLines.length ?? 1
        const verse = Math.min(editorState.activeLyricLine, verseCount - 1)
        const pasted = pasteSyllables(ensured.score, cursorPosition!, verse, content, ctx.isPartShownAt)
        if (pasted.score !== score) setScore(pasted.score)
        setEditorState({ cursorPosition: pasted.newCursor })
        return
      }
      const payload = content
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
    return true
  }
  return false
}

// The slur whose start and end notes are exactly the ends of the current range selection.
function slurMatchingSelection(score: Score, editorState: EditorState) {
  const { selection, selectionAnchor, cursorPosition } = editorState
  if (!selection || selection.length < 2) return undefined
  const partId = selectionAnchor?.partId ?? cursorPosition?.partId
  const first = selection[0]
  const last = selection[selection.length - 1]
  return score.slurs.find((s) => s.partId === partId && s.startNoteId === first && s.endNoteId === last)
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

  // Ctrl+Alt+S — enter select mode.
  if (e.ctrlKey && e.altKey && !e.shiftKey && (e.code === "KeyS" || e.key === "s" || e.key === "S")) {
    e.preventDefault()
    switchMode(ctx, "select")
    return true
  }

  // Ctrl+Alt+I / Ctrl+Alt+L — enter input / lyrics mode from any mode, so modes can switch directly.
  if (e.ctrlKey && e.altKey && !e.shiftKey && (e.code === "KeyI" || e.key === "i" || e.key === "I")) {
    e.preventDefault()
    switchMode(ctx, "input")
    return true
  }
  if (e.ctrlKey && e.altKey && !e.shiftKey && (e.code === "KeyL" || e.key === "l" || e.key === "L")) {
    e.preventDefault()
    switchMode(ctx, "lyrics")
    return true
  }

  // Ctrl+Alt+C — enter chord mode (v3.8). Refused with a toast while Show Chords is off.
  if (e.ctrlKey && e.altKey && !e.shiftKey && (e.code === "KeyC" || e.key === "c" || e.key === "C")) {
    e.preventDefault()
    switchMode(ctx, "chord")
    return true
  }

  // Ctrl+Alt+K — enter annotation mode (M5)
  // Checked before the Ctrl+K key-change handler, which requires !altKey.
  if (e.ctrlKey && e.altKey && (e.code === "KeyK" || e.key === "k" || e.key === "K")) {
    e.preventDefault()
    switchMode(ctx, "annotation")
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

  // Enter exits to select mode (works even without a cursor). Escape steps back: range → single
  // selection → no cursor → select mode.
  if (e.key === "Escape") {
    e.preventDefault()
    deselectEverything(ctx)
    return
  }
  if (e.key === "Enter") {
    e.preventDefault()
    switchMode(ctx, "select")
    return
  }
  // Copy / cut / paste act on marks only here, never notes (like lyrics mode with syllables).
  if (handleAnnotationClipboardKey(ctx)) return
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
  // Escape steps back: range → single selection → no cursor → select mode.
  if (e.key === "Escape") {
    e.preventDefault()
    deselectEverything(ctx)
    return
  }
  if (!cursorPosition) return
  const { activeLyricLine, lyricDraft } = editorState
  const part = partById(score, cursorPosition.partId)
  const curNote = noteAtCursor(score, cursorPosition)
  const curNoteId = curNote?.id ?? null

  const commit = (connector: "none" | "hyphen" | "extend" | "preserve"): Score =>
    commitLyricDraft(score, editorState, connector)

  const draftAt = (s: Score, pos: CursorPosition, verse: number): string => {
    const p = partById(s, pos.partId)
    const n = noteAtCursor(s, pos)
    if (!n) return ""
    return p?.lyricLines[verse]?.syllables[n.id]?.text ?? ""
  }

  // A lyric range exists when the note selection (same fields as select mode) is on this part.
  const rangeIds: string[] | null =
    editorState.selection && editorState.selection.length > 0 &&
    editorState.selectionAnchor?.partId === cursorPosition.partId
      ? editorState.selection
      : null
  const clearRange = collapseSelection(editorState)

  // Exit lyrics mode (Enter) — commit then return to select.
  if (e.key === "Enter") {
    e.preventDefault()
    switchMode(ctx, "select")
    return
  }

  // Lyric clipboard: Ctrl+C / Ctrl+X / Ctrl+V act on the active verse's syllables only.
  // The note clipboard is never touched here (lyrics mode consumes these keys).
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === "c" || e.key === "x" || e.key === "v")) {
    e.preventDefault()
    const committed = commit("preserve")
    if (e.key === "c" || e.key === "x") {
      const ids = rangeIds ?? (curNoteId ? [curNoteId] : [])
      if (ids.length === 0) return
      const lyricClip = copySyllables(committed, cursorPosition.partId, activeLyricLine, ids)
      setClipboard(lyricClip)
      toastClipboardCopy(lyricClip, e.key === "x" ? "Cut" : "Copied")
      if (e.key === "x") {
        const cleared = clearSyllables(committed, cursorPosition.partId, activeLyricLine, ids).score
        if (cleared !== score) setScore(cleared)
        setEditorState({ lyricDraft: draftAt(cleared, cursorPosition, activeLyricLine), ...clearRange })
      } else if (committed !== score) {
        setScore(committed)
      }
      return
    }
    const clip = getClipboard()
    if (!isLyricClipboard(clip)) return   // a copied note run is not pasteable onto lyrics
    const pasted = pasteSyllables(committed, cursorPosition, activeLyricLine, clip, ctx.isPartShownAt)
    if (pasted.score !== score) setScore(pasted.score)
    setEditorState({
      cursorPosition: pasted.newCursor,
      lyricDraft: draftAt(pasted.score, pasted.newCursor, activeLyricLine),
      ...clearRange,
    })
    return
  }

  // Range selection (Shift+← / →): commit the draft, then extend like select mode does.
  if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
    e.preventDefault()
    const newScore = commit("preserve")
    if (newScore !== score) setScore(newScore)
    const patch = extendSelection(newScore, editorState, e.key === "ArrowRight" ? "right" : "left", ctx.isPartShownAt)
    setEditorState({
      ...patch,
      lyricDraft: patch.cursorPosition ? draftAt(newScore, patch.cursorPosition, activeLyricLine) : lyricDraft,
    })
    return
  }

  // Delete / Backspace with a range — clear the active verse's syllables there, one score write.
  if (rangeIds && (e.key === "Delete" || e.key === "Backspace") && !e.ctrlKey) {
    e.preventDefault()
    const cleared = clearSyllables(score, cursorPosition.partId, activeLyricLine, rangeIds).score
    if (cleared !== score) setScore(cleared)
    setEditorState({ lyricDraft: draftAt(cleared, cursorPosition, activeLyricLine), ...clearRange })
    return
  }

  // Commit-and-advance keys (Space / - / _).
  if (e.key === " " || (e.key === "-" && !e.ctrlKey) || e.key === "_") {
    e.preventDefault()
    const connector = e.key === "-" ? "hyphen" : e.key === "_" ? "extend" : "none"
    const newScore = commit(connector)
    if (newScore !== score) setScore(newScore)
    const newPos = lyricCursorStep(newScore, cursorPosition, "next", ctx.isPartShownAt)
    setEditorState({ cursorPosition: newPos, lyricDraft: draftAt(newScore, newPos, activeLyricLine), ...clearRange })
    return
  }

  // Slot navigation (← / →) — commit, move without typing.
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault()
    const newScore = commit("preserve")
    if (newScore !== score) setScore(newScore)
    const newPos = lyricCursorStep(newScore, cursorPosition, e.key === "ArrowRight" ? "next" : "prev", ctx.isPartShownAt)
    setEditorState({ cursorPosition: newPos, lyricDraft: draftAt(newScore, newPos, activeLyricLine), ...clearRange })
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
    setEditorState({ activeLyricLine: newVerse, lyricDraft: draftAt(newScore, cursorPosition, newVerse), ...clearRange })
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
        ...clearRange,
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

// ── Chord mode (v3.8) ────────────────────────────────────────────────────────
// Every other key is consumed too: nothing here falls through to note entry.
export function handleChordModeKey(ctx: KeyContext): void {
  const { e, score, editorState, setScore, setEditorState } = ctx
  const { cursorPosition, chordDraft, chordSelectionAnchor } = editorState

  if (e.key === "Enter" || e.key === "Escape") {
    e.preventDefault()
    switchMode(ctx, "select")
    return
  }

  const position = chordCursorPosition(editorState)
  if (!cursorPosition || !position) return
  const partId = cursorPosition.partId

  // Puts the cursor on `target` (note cursor follows, draft = the chord stored there).
  const moveTo = (nextScore: Score, target: ChordPosition, anchor: ChordPosition | null) => {
    setEditorState({ ...chordCursorPatch(nextScore, partId, target), chordSelectionAnchor: anchor })
  }
  const saveDraft = (): Score => {
    const saved = commitChordDraft(score, editorState)
    if (saved !== score) setScore(saved)
    return saved
  }
  const rangeFrom = chordSelectionAnchor ?? position

  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === "c" || e.key === "x" || e.key === "v")) {
    e.preventDefault()
    // Built on the saved draft, but written with ONE setScore, so cut and paste are one undo step.
    const saved = commitChordDraft(score, editorState)
    if (e.key === "c") {
      const chordClip = copyChords(saved, rangeFrom, position)
      setClipboard(chordClip)
      toastClipboardCopy(chordClip, "Copied")
      if (saved !== score) setScore(saved)
      return
    }
    if (e.key === "x") {
      const chordClip = copyChords(saved, rangeFrom, position)
      setClipboard(chordClip)
      toastClipboardCopy(chordClip, "Cut")
      const cleared = clearChordsInRange(saved, rangeFrom, position).score
      if (cleared !== score) setScore(cleared)
      setEditorState({ chordDraft: "", chordSelectionAnchor: null })
      return
    }
    const clipboard = getChordClipboard()
    if (!clipboard || clipboard.entries.length === 0) {
      if (saved !== score) setScore(saved)
      return
    }
    const pasted = pasteChords(saved, position, clipboard)
    if (pasted.score !== score) setScore(pasted.score)
    moveTo(pasted.score, pasted.end, null)
    return
  }

  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault()
    const saved = saveDraft()
    const target = chordSlotStep(saved, position, e.key === "ArrowRight" ? "next" : "prev")
    if (!e.shiftKey) {
      moveTo(saved, target, null)
      return
    }
    // The anchor stays where the range started. Back on the anchor = no range left.
    moveTo(saved, target, compareChordPositions(rangeFrom, target) === 0 ? null : rangeFrom)
    return
  }

  if (e.key === " ") {
    e.preventDefault()
    const saved = saveDraft()
    moveTo(saved, chordSlotStep(saved, position, "next"), null)
    return
  }

  if (e.key === "Delete") {
    e.preventDefault()
    // The unsaved draft is dropped with the chords: Delete means "empty these slots".
    const cleared = clearChordsInRange(score, rangeFrom, position).score
    if (cleared !== score) setScore(cleared)
    setEditorState({ chordDraft: "", chordSelectionAnchor: null })
    return
  }

  if (e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "Tab") {
    e.preventDefault()
    return
  }

  if (e.key === "Backspace") {
    e.preventDefault()
    setEditorState({ chordDraft: chordDraft.slice(0, -1) })
    return
  }

  if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault()
    setEditorState({ chordDraft: chordDraft + e.key })
    return
  }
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

  // ── Divisi voice lines (select + input; annotation mode keeps its own Alt+↑/↓) ──
  // Alt+↓/↑: move along the stack, incl. the empty next line.
  // On line 2/3: pitch keys edit that line in place, no advance. Other keys fall through.
  if (cursorPosition && !e.ctrlKey && !e.shiftKey && !e.metaKey && e.altKey && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
    e.preventDefault()
    const wanted = editorState.cursorVoiceLine + (e.key === "ArrowDown" ? 1 : -1)
    setEditorState({ cursorVoiceLine: clampVoiceLine(score, cursorPosition, wanted, true) })
    return
  }
  const voiceLine = editorState.cursorVoiceLine
  if (cursorPosition && voiceLine > 1 && !(editorState.selection && editorState.selection.length > 1)) {
    const applyEdit = (edit: (base: Score) => Score) => {
      const base = scoreForEdit()
      const next = edit(base)
      if (next !== base) setScore(next)
    }
    const plain = !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey
    const degreeKey = plain ? DEGREE_KEYS[e.key] : undefined
    if (degreeKey !== undefined) {
      e.preventDefault()
      applyEdit((base) => setDivisiPitch(base, cursorPosition, voiceLine, degreeKey))
      return
    }
    if (plain && e.key === "0") { e.preventDefault(); return }
    if (e.ctrlKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault()
      applyEdit((base) => updateDivisiPitch(base, cursorPosition, voiceLine, { octaveDelta: e.key === "ArrowUp" ? 1 : -1 }))
      return
    }
    const accidental =
      e.shiftKey && !e.ctrlKey && e.key === "S" ? "sharp"
      : e.shiftKey && !e.ctrlKey && e.key === "F" ? "flat"
      : plain && e.key === "n" ? "natural"
      : plain && e.key === "/" ? "sharp"
      : plain && e.key === "\\" ? "flat"
      : null
    if (accidental) {
      e.preventDefault()
      applyEdit((base) => updateDivisiPitch(base, cursorPosition, voiceLine, { toggleAccidental: accidental }))
      return
    }
    if (!e.ctrlKey && (e.key === "Delete" || e.key === "Backspace")) {
      e.preventDefault()
      const base = scoreForEdit()
      const next = removeDivisiLine(base, cursorPosition, voiceLine)
      if (next !== base) {
        setScore(next)
        setEditorState({ cursorVoiceLine: clampVoiceLine(next, cursorPosition, voiceLine, false) })
      }
      return
    }
  }

  // Mode transitions
  if (e.key === "Enter" && !e.ctrlKey && !e.shiftKey) {
    e.preventDefault()
    switchMode(ctx, "input")
    return
  }
  // Escape steps back: range → single selection → no cursor → select mode.
  if (e.key === "Escape") {
    e.preventDefault()
    deselectEverything(ctx)
    return
  }

  // ── x flips a slur's direction: the selected slur, else the slur matching the range selection
  // exactly (so a slur just made with Ctrl+Shift+S flips without clicking its arc).
  if ((e.key === "x" || e.key === "X") && !e.ctrlKey && !e.altKey && !e.metaKey) {
    const slur = editorState.selectedSlurId
      ? score.slurs.find((s) => s.id === editorState.selectedSlurId)
      : slurMatchingSelection(score, editorState)
    if (slur) {
      e.preventDefault()
      setScore(setSlurDirection(score, slur.id, slur.direction === "above" ? "below" : "above").score)
      return
    }
    if (editorState.selectedSlurId) { e.preventDefault(); return }
  }

  // A selected slur takes priority over delete-to-rest below.
  if (editorState.selectedSlurId && (e.key === "Delete" || e.key === "Backspace")) {
    e.preventDefault()
    setScore(removeSlurById(score, editorState.selectedSlurId).score)
    setEditorState({ selectedSlurId: null })
    return
  }

  // ── Clipboard: Ctrl+C / Ctrl+X / Ctrl+V (M7) ─────────────────────────────
  if (handleNoteClipboardKey(ctx)) return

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

  // ── Emergency force delete / insert (Ctrl+Alt+Shift+Delete / Insert) ──
  if (e.ctrlKey && e.altKey && e.shiftKey && (e.key === "Delete" || e.key === "Insert")) {
    e.preventDefault()
    if (!cursorPosition) return
    const result =
      e.key === "Delete"
        ? forceDeleteNoteAtCursor(score, cursorPosition)
        : forceInsertRestAtCursor(score, cursorPosition, activeDuration)
    if (result.score !== score) setScore(result.score)
    setEditorState({ cursorPosition: result.newCursor })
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
        toast({ title: "Can't collapse", description: collapseRejectMessage(result.rejected, result.blockingMark), variant: "destructive" })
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

  // ── B — open measure properties for the cursor's measure (the keyboard twin of a barline click)
  // Matched by physical key so Caps Lock (key "B", no shift) behaves the same; Shift+B stays free.
  if (e.code === "KeyB" && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
    e.preventDefault()
    if (!cursorPosition) return
    setEditorState({ selectedMeasureIndex: cursorPosition.measureIndex })
    setUiState({ panelMode: "measure" })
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
    // A range of 2+ notes moves as one; otherwise just the cursor note.
    if (e.ctrlKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault()
      const delta = e.key === "ArrowUp" ? 1 : -1
      const { selection, selectionAnchor } = editorState
      if (selection && selection.length >= 2) {
        const result = shiftOctaveOnRange(scoreForEdit(), selectionAnchor?.partId ?? cursorPosition.partId, selection, delta)
        if ("error" in result) toast({ title: "Can't shift octave", description: result.error, variant: "destructive" })
        else setScore(result.score)
        return
      }
      setScore(shiftOctaveOnNote(scoreForEdit(), cursorPosition, delta))
      return
    }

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

    // Articulations: Shift+A (accent), Shift+D (staccato), Shift+T (tenuto), Shift+E (fermata)
    if (e.shiftKey && e.key === "T") { e.preventDefault(); setScore(toggleArticulationOnNote(scoreForEdit(), cursorPosition, "tenuto")); return }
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
      if (result.warning) toast({ title: "Can't enter that here", description: result.warning.message, variant: "destructive" })
      return
    }

    // Delete / Backspace — delete note
    if ((e.key === "Delete" || e.key === "Backspace") && !e.ctrlKey) {
      e.preventDefault()
      // A range selection deletes the whole (tuplet-expanded) range in one score write.
      if (editorState.selection && editorState.selection.length > 1) {
        const partId = editorState.selectionAnchor?.partId ?? cursorPosition.partId
        const expanded = normalizeSelectionForClipboard(score, partId, editorState.selection)
        const result = deleteSelection(score, partId, expanded)
        setScore(result.score)
        setEditorState({ cursorPosition: result.newCursor, activePart: partId, ...collapseSelection(editorState) })
        return
      }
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
    // e.code, not e.key: Option+digit on a Mac types a symbol (Option+3 → "£").
    const digit = /^Digit[0-9]$/.test(e.code) ? Number(e.code.slice(5)) : Number(e.key)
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
    if (result.warning) toast({ title: "Can't enter that here", description: result.warning.message, variant: "destructive" })
    return
  }

  if (e.key === "0" && !e.shiftKey && !e.ctrlKey) {
    e.preventDefault()
    const collapsed = collapseSelection(editorState)
    const result = insertRestAtCursor(scoreForEdit(), cursorPosition, activeDuration)
    setScore(result.score)
    setEditorState({ ...collapsed, cursorPosition: advancePastHiddenRows(ctx, result.score, cursorPosition, result.newCursor) })
    if (result.warning) toast({ title: "Can't enter that here", description: result.warning.message, variant: "destructive" })
    return
  }
}

// Mac: Cmd acts as Ctrl. Handlers only read ctrlKey, so a Cmd press is presented as Ctrl
// (metaKey cleared). Control still works. Methods stay bound to the real event.
// Quirk: with Cmd held, Mac browsers report Shift+letter lower-case ("z"). Upper-cased here
// to match Ctrl+Shift+letter elsewhere.
export function normalizeMacModifiers(e: KeyboardEvent): KeyboardEvent {
  if (!e.metaKey) return e
  return new Proxy(e, {
    get(target, property) {
      if (property === "ctrlKey") return true
      if (property === "metaKey") return false
      if (property === "key" && target.shiftKey && /^[a-z]$/.test(target.key)) return target.key.toUpperCase()
      const value = Reflect.get(target, property, target)
      return typeof value === "function" ? value.bind(target) : value
    },
  })
}

// ── Dispatch ─────────────────────────────────────────────────────────────────
export function dispatchKeyDown(ctx: KeyContext): void {
  if (handleGlobalKey(ctx)) return
  const { mode } = ctx.editorState
  if (mode === "annotation") { handleAnnotationModeKey(ctx); return }
  if (mode === "lyrics") { handleLyricsModeKey(ctx); return }
  if (mode === "chord") { handleChordModeKey(ctx); return }
  handleNoteEntryModeKey(ctx)
}

// The window listener's body. Exported for tests.
export function handleWindowKeyDown(event: KeyboardEvent, store: StoreSlice): void {
  if (isEditableTarget(event.target)) return
  const e = IS_MAC ? normalizeMacModifiers(event) : event
  // Leave the event untouched: preventDefault would stop Space/Enter pressing the focused control.
  if (isOverlayTarget(e.target) && !isFileShortcut(e)) return
  dispatchKeyDown({ e, ...store })
}

export function useKeyboardHandler(store: StoreSlice) {
  // The listener is registered once; it reads the latest store slice through a ref
  // instead of re-subscribing on every score/editorState change.
  const storeRef = useRef(store)
  storeRef.current = store

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      handleWindowKeyDown(e, storeRef.current)
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [])
}
