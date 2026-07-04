import { useEffect } from "react"
import type { Duration, ClipboardPayload } from "@/src/model"
import {
  insertNoteAtCursor,
  insertRestAtCursor,
  insertDotAtCursor,
  deleteAtCursor,
  moveCursor,
  moveToNextMeasure,
  moveToPrevMeasure,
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
  toggleLineBreak,
  collapseMeasures,
  expandMeasures,
} from "@/src/model/mutations"
import { setClipboard, getClipboard, readClipboardForPaste } from "@/src/model/clipboard"
import { toast } from "@/hooks/use-toast"
import type { EditorStore, CursorPosition } from "@/src/store/useEditorStore"
import type { Score } from "@/src/model"
import { COLLAPSE_REJECT_MESSAGE } from "../model/constants"

type StoreSlice = Pick<EditorStore, "score" | "editorState" | "setScore" | "setEditorState" | "setUiState"> & {
  undo: () => void
  redo: () => void
}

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

// Shift+1..6 map to durations.
// US layout produces symbol keys (!, @, #, $, %, ^); CDT synthetic keys and some
// non-US layouts send the raw digit instead. We accept both.
const SHIFT_DURATION_MAP: Record<string, Duration> = {
  "!": "whole",    "1": "whole",
  "@": "half",     "2": "half",
  "#": "quarter",  "3": "quarter",
  "$": "eighth",   "4": "eighth",
  "%": "sixteenth","5": "sixteenth",
  "^": "thirtysecond", "6": "thirtysecond",
}

export function useKeyboardHandler(store: StoreSlice) {
  const { score, editorState, setScore, setEditorState, setUiState, undo, redo } = store

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (isEditableTarget(e.target)) return

      const { mode, cursorPosition, activeDuration, activeOctaveShift, activeAccidental, activeArticulations } = editorState

      // ── Global keys (active in every mode) ────────────────────────────────
      // Returns true when the key was consumed so the dispatch below can early-return.
      function handleGlobalKey(): boolean {
        // Undo / redo
        if (e.ctrlKey && !e.shiftKey && e.key === "z") { e.preventDefault(); undo(); return true }
        if ((e.ctrlKey && e.shiftKey && e.key === "Z") || (e.ctrlKey && e.key === "y")) {
          e.preventDefault(); redo(); return true
        }

        // Ctrl+Alt+K — enter annotation mode (M5)
        // Establishes the Ctrl+Alt+<letter> mode-entry convention. Checked before
        // the Ctrl+K key-change handler (which requires !altKey).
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
          const curNote = score.parts.find((p) => p.id === pos!.partId)?.measures[pos.measureIndex]?.notes[pos.noteIndex]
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
        // Browser-reserved (omnibox); captured via preventDefault. Provisional.
        if (e.ctrlKey && !e.altKey && !e.shiftKey && (e.code === "KeyK" || e.key === "k" || e.key === "K") && mode !== "lyrics") {
          e.preventDefault()
          setUiState({ keyChangeDialogOpen: true, keyChangeMeasureIndex: cursorPosition?.measureIndex ?? 0 })
          return true
        }

        return false
      }

      // ── Annotation mode ────────────────────────────────────────────────────
      function handleAnnotationModeKey(): void {
        // Enter / Escape exit to select mode (works even without a cursor).
        if (e.key === "Enter" || e.key === "Escape") {
          e.preventDefault()
          setEditorState({ mode: "select" })
          setUiState({ panelMode: "score" })
          return
        }
        if (!cursorPosition) return

        const band = editorState.annotationBand
        const annPartId = band === "system" ? null : cursorPosition.partId

        // Delete / Backspace — remove the selected annotation.
        if (e.key === "Delete" || e.key === "Backspace") {
          e.preventDefault()
          if (editorState.selectedAnnotationId) {
            setScore(deleteAnnotation(score, editorState.selectedAnnotationId).score)
            setEditorState({ selectedAnnotationId: null })
          }
          return
        }

        // ← / → — move to the prev/next slot within the current band.
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault()
          const newPos = annotationCursorStep(score, cursorPosition, e.key === "ArrowRight" ? "next" : "prev")
          const newNote = score.parts.find((p) => p.id === newPos.partId)?.measures[newPos.measureIndex]?.notes[newPos.noteIndex]
          const ann = findAnnotationAtSlot(score, annPartId, newPos.measureIndex, newNote?.id ?? null)
          setEditorState({ cursorPosition: newPos, selectedAnnotationId: ann?.id ?? null })
          return
        }

        // ↑ / ↓ — move between bands (system band ↔ each part band).
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault()
          const visibleParts = score.parts.filter((p) => p.visible)
          const curPartIdx = visibleParts.findIndex((p) => p.id === cursorPosition.partId)
          const curStack = band === "system" ? -1 : curPartIdx
          const delta = e.key === "ArrowUp" ? -1 : 1
          const newStack = Math.max(-1, Math.min(curStack + delta, visibleParts.length - 1))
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

      // ── Lyrics mode ────────────────────────────────────────────────────────
      function handleLyricsModeKey(): void {
        if (!cursorPosition) return
        const { activeLyricLine, lyricDraft } = editorState
        const part = score.parts.find((p) => p.id === cursorPosition.partId)
        const curNote = part?.measures[cursorPosition.measureIndex]?.notes[cursorPosition.noteIndex]
        const curNoteId = curNote?.id ?? null

        // Commit the current draft to the current slot; return score unchanged when
        // nothing actually changes (so pure navigation creates no undo entry).
        const commit = (connector: "none" | "hyphen" | "extend" | "preserve"): Score => {
          if (!curNoteId || !part) return score
          const existing = part.lyricLines[activeLyricLine]?.syllables[curNoteId]
          const conn = connector === "preserve" ? (existing?.connector ?? "none") : connector
          // Clear when: draft is empty and connector is "none", OR when navigating away
          // ("preserve") after the user explicitly deleted text that was previously there.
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

        // Read the committed syllable text at a position in a given verse (to seed the draft).
        const draftAt = (s: Score, pos: CursorPosition, verse: number): string => {
          const p = s.parts.find((pp) => pp.id === pos.partId)
          const n = p?.measures[pos.measureIndex]?.notes[pos.noteIndex]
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
          const newPos = lyricCursorStep(newScore, cursorPosition, "next")
          setEditorState({ cursorPosition: newPos, lyricDraft: draftAt(newScore, newPos, activeLyricLine) })
          return
        }

        // Slot navigation (← / →) — commit, move without typing.
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault()
          const newScore = commit("preserve")
          if (newScore !== score) setScore(newScore)
          const newPos = lyricCursorStep(newScore, cursorPosition, e.key === "ArrowRight" ? "next" : "prev")
          setEditorState({ cursorPosition: newPos, lyricDraft: draftAt(newScore, newPos, activeLyricLine) })
          return
        }

        // Verse switch (↑ / ↓) — commit, change active verse on the same part.
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault()
          const newScore = commit("preserve")
          if (newScore !== score) setScore(newScore)
          const verseCount = newScore.parts.find((p) => p.id === cursorPosition.partId)?.lyricLines.length ?? 1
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
          const targetIdx = e.shiftKey ? curIdx - 1 : curIdx + 1
          if (curIdx >= 0 && targetIdx >= 0 && targetIdx < visibleParts.length) {
            const targetId = visibleParts[targetIdx].id
            newScore = ensureFirstVerse(newScore, targetId).score
            const tPart = newScore.parts.find((p) => p.id === targetId)!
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

        // Backspace — delete last draft character; or delete the whole syllable when
        // draft is already empty (allows removing extend/connector-only markers).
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

      // ── Note entry / select mode ───────────────────────────────────────────
      function handleNoteEntryModeKey(): void {
        // If the cursor sits on a collapsed multi-rest block, any content-changing key must
        // expand it first (its own undo step) before the edit applies (a second undo step) —
        // per the multi-rest-collapse capability. Returns the score content-mutating handlers
        // should use in place of the outer `score`.
        function scoreForEdit(): Score {
          if (cursorPosition) {
            const part = score.parts.find((p) => p.id === cursorPosition.partId)
            if (part?.measures[cursorPosition.measureIndex]?.collapsed) {
              const result = expandMeasures(score, cursorPosition.measureIndex)
              setScore(result.score)
              return result.score
            }
          }
          return score
        }

        // Ctrl+Alt+L — enter lyrics mode at the current cursor (M4)
        // Ctrl+L alone is a browser-reserved shortcut (focus the address bar) that
        // web pages cannot intercept — preventDefault is ignored for it — so lyrics
        // entry is bound to Ctrl+Alt+L, which is not browser-reserved.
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
          const p = ensured.score.parts.find((pp) => pp.id === pos!.partId)
          const n = p?.measures[pos.measureIndex]?.notes[pos.noteIndex]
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
          setEditorState({ mode: "select" })
          return
        }

        // ── Clipboard: Ctrl+C / Ctrl+X / Ctrl+V (M7) ─────────────────────────
        function selectionOrCursorIds(): string[] | null {
          if (editorState.selection && editorState.selection.length > 0) return editorState.selection
          if (!cursorPosition) return null
          const part = score.parts.find((p) => p.id === cursorPosition.partId)
          const note = part?.measures[cursorPosition.measureIndex]?.notes[cursorPosition.noteIndex]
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
            const result = pasteAtCursor(score, cursorPosition, payload)
            if (result.rejected) {
              console.warn("[paste]", result.rejectionMessage)
              toast({ title: "Paste rejected", description: result.rejectionMessage ?? "Could not paste here.", variant: "destructive" })
              return
            }
            setScore(result.score)
            setEditorState({ cursorPosition: result.newCursor })
          }
          const cached = getClipboard()
          if (cached) {
            applyPaste(cached)
          } else {
            readClipboardForPaste().then(applyPaste)
          }
          return
        }

        // ── Select-all: Ctrl+A (M7) ──────────────────────────────────────────
        if (e.ctrlKey && !e.shiftKey && e.key === "a") {
          e.preventDefault()
          if (!cursorPosition) return
          const part = score.parts.find((p) => p.id === cursorPosition.partId)
          const curNote = part?.measures[cursorPosition.measureIndex]?.notes[cursorPosition.noteIndex]
          const seq = resolveNoteSequence(score, cursorPosition.partId, curNote?.voice ?? 1)
          if (seq.length === 0) return
          const firstPos = noteIdToCursorPosition(score, cursorPosition.partId, seq[0])
          const lastPos = noteIdToCursorPosition(score, cursorPosition.partId, seq[seq.length - 1])
          if (firstPos && lastPos) {
            setEditorState({ selectionAnchor: firstPos, cursorPosition: lastPos, selection: seq, activePart: cursorPosition.partId })
          }
          return
        }

        // ── Duplicate measure: Ctrl+D (M7) ───────────────────────────────────
        if (e.ctrlKey && !e.shiftKey && e.key === "d") {
          e.preventDefault()
          if (!cursorPosition) return
          const result = duplicateMeasure(score, cursorPosition.measureIndex)
          setScore(result.score)
          setEditorState({ cursorPosition: { ...result.newCursor, partId: cursorPosition.partId } })
          return
        }

        // ── Manual line break: Ctrl+Shift+Enter (M7) ─────────────────────────
        if (e.ctrlKey && e.shiftKey && e.key === "Enter") {
          e.preventDefault()
          if (cursorPosition) {
            const result = toggleLineBreak(score, cursorPosition.measureIndex)
            setScore(result.score)
          }
          return
        }

        // ── Collapse/expand multi-rest: Ctrl+Shift+M (M7) ────────────────────
        if (e.ctrlKey && e.shiftKey && e.key === "M") {
          e.preventDefault()
          if (!cursorPosition) return
          const curPart = score.parts.find((p) => p.id === cursorPosition.partId)
          const curMeasure = curPart?.measures[cursorPosition.measureIndex]
          if (curMeasure?.collapsed) {
            const result = expandMeasures(score, cursorPosition.measureIndex)
            setScore(result.score)
            return
          }
          const { selection } = editorState
          const partId = editorState.selectionAnchor?.partId ?? cursorPosition.partId
          const part = score.parts.find((p) => p.id === partId)
          if (part && selection && selection.length > 0) {
            const selectionSet = new Set(selection)
            const measureIdxs = part.measures.filter((m) => m.notes.some((n) => selectionSet.has(n.id))).map((m) => m.index)
            if (measureIdxs.length > 0) {
              const start = Math.min(...measureIdxs)
              const end = Math.max(...measureIdxs)
              const result = collapseMeasures(score, start, end - start + 1)
              if (result.rejected) {
                toast({ title: "Can't collapse", description: COLLAPSE_REJECT_MESSAGE[result.rejected], variant: "destructive" })
              } else {
                setScore(result.score)
                setEditorState({ selection: null, selectionAnchor: null })
              }
            }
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
            const patch = extendSelection(score, editorState, direction)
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
            const newPos = moveCursor(score, cursorPosition, direction)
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

        // Duration shortcuts (Shift+1–6) — mode-independent
        const durFromShift = e.shiftKey ? SHIFT_DURATION_MAP[e.key] : undefined
        if (durFromShift) {
          e.preventDefault()
          setEditorState({ activeDuration: durFromShift })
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

        // Navigation (mode-independent) — collapses selection (task 4.2)
        if (!e.ctrlKey && !e.shiftKey && e.key === "ArrowRight") {
          e.preventDefault()
          if (cursorPosition) {
            const collapsed = collapseSelection(editorState)
            const newPos = moveCursor(score, cursorPosition, "right")
            setEditorState({ ...collapsed, cursorPosition: newPos, activePart: newPos.partId })
          }
          return
        }
        if (!e.ctrlKey && !e.shiftKey && e.key === "ArrowLeft") {
          e.preventDefault()
          if (cursorPosition) {
            const collapsed = collapseSelection(editorState)
            const newPos = moveCursor(score, cursorPosition, "left")
            setEditorState({ ...collapsed, cursorPosition: newPos, activePart: newPos.partId })
          }
          return
        }
        if (!e.ctrlKey && !e.shiftKey && e.key === "ArrowUp") {
          e.preventDefault()
          if (cursorPosition) {
            const collapsed = collapseSelection(editorState)
            const newPos = moveCursor(score, cursorPosition, "up")
            setEditorState({ ...collapsed, cursorPosition: newPos, activePart: newPos.partId })
          }
          return
        }
        if (!e.ctrlKey && !e.shiftKey && e.key === "ArrowDown") {
          e.preventDefault()
          if (cursorPosition) {
            const collapsed = collapseSelection(editorState)
            const newPos = moveCursor(score, cursorPosition, "down")
            setEditorState({ ...collapsed, cursorPosition: newPos, activePart: newPos.partId })
          }
          return
        }
        if (e.key === "Tab") {
          e.preventDefault()
          if (cursorPosition) {
            const collapsed = collapseSelection(editorState)
            const newPos = e.shiftKey
              ? moveToPrevMeasure(score, cursorPosition)
              : moveToNextMeasure(score, cursorPosition)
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
          if (!e.ctrlKey && !e.shiftKey && e.key === "/") {
            e.preventDefault()
            const _part = score.parts.find((p) => p.id === cursorPosition.partId)
            const _note = _part?.measures[cursorPosition.measureIndex]?.notes[cursorPosition.noteIndex]
            if (_note?.type === "note") setScore(toggleAccidentalOnNote(scoreForEdit(), cursorPosition, "sharp"))
            return
          }
          if (!e.ctrlKey && !e.shiftKey && e.key === "\\") {
            e.preventDefault()
            const _part = score.parts.find((p) => p.id === cursorPosition.partId)
            const _note = _part?.measures[cursorPosition.measureIndex]?.notes[cursorPosition.noteIndex]
            if (_note?.type === "note") setScore(toggleAccidentalOnNote(scoreForEdit(), cursorPosition, "flat"))
            return
          }

          // Articulations: Shift+A (accent), Shift+D (staccato), Shift+E (fermata)
          if (e.shiftKey && e.key === "A") { e.preventDefault(); setScore(toggleArticulationOnNote(scoreForEdit(), cursorPosition, "accent")); return }
          if (e.shiftKey && e.key === "D") { e.preventDefault(); setScore(toggleArticulationOnNote(scoreForEdit(), cursorPosition, "staccato")); return }
          if (e.shiftKey && e.key === "E") { e.preventDefault(); setScore(toggleArticulationOnNote(scoreForEdit(), cursorPosition, "fermata")); return }

          // Tie: -
          if (e.key === "-" && !e.ctrlKey) { e.preventDefault(); setScore(toggleTiedOnNote(scoreForEdit(), cursorPosition)); return }

          // Dot: .
          if (e.key === "." && !e.ctrlKey && !e.shiftKey) {
            e.preventDefault()
            const result = insertDotAtCursor(scoreForEdit(), cursorPosition, activeDuration)
            setScore(result.score)
            setEditorState({ cursorPosition: result.newCursor })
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
            accidental: activeAccidental,
            articulations: activeArticulations,
          })
          setScore(result.score)
          setEditorState({ ...collapsed, cursorPosition: result.newCursor })
          if (result.warning) console.warn("[keyboard]", result.warning.message)
          return
        }

        if (e.key === "0" && !e.shiftKey && !e.ctrlKey) {
          e.preventDefault()
          const collapsed = collapseSelection(editorState)
          const result = insertRestAtCursor(scoreForEdit(), cursorPosition, activeDuration)
          setScore(result.score)
          setEditorState({ ...collapsed, cursorPosition: result.newCursor })
          if (result.warning) console.warn("[keyboard]", result.warning.message)
          return
        }
      }

      // ── Dispatch ───────────────────────────────────────────────────────────
      if (handleGlobalKey()) return
      if (mode === "annotation") { handleAnnotationModeKey(); return }
      if (mode === "lyrics") { handleLyricsModeKey(); return }
      handleNoteEntryModeKey()
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [score, editorState, setScore, setEditorState, setUiState, undo, redo])
}
