import { useEffect } from "react"
import type { Duration } from "@/src/model"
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
} from "@/src/model/mutations"
import type { EditorStore } from "@/src/store/useEditorStore"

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

      // ── Undo/redo (always active) ─────────────────────────────────────────
      if (e.ctrlKey && !e.shiftKey && e.key === "z") {
        e.preventDefault()
        undo()
        return
      }
      if ((e.ctrlKey && e.shiftKey && e.key === "Z") || (e.ctrlKey && e.key === "y")) {
        e.preventDefault()
        redo()
        return
      }

      // ── M7 reserved — consume without acting ──────────────────────────────
      if (e.ctrlKey && (e.key === "c" || e.key === "v" || e.key === "x" || e.key === "a" || e.key === "d")) {
        e.preventDefault()
        return
      }
      if (e.ctrlKey && e.shiftKey && e.key === "Enter") {
        e.preventDefault()
        return
      }

      // ── Ctrl+Shift+S — toggle slur on selection (task 4.5) ────────────────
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

      // ── Shift+←/→ — range selection (task 4.1) ────────────────────────────
      if (e.shiftKey && !e.ctrlKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault()
        if (cursorPosition) {
          const direction = e.key === "ArrowRight" ? "right" : "left"
          const patch = extendSelection(score, editorState, direction)
          if (Object.keys(patch).length > 0) setEditorState(patch)
        }
        return
      }

      // ── Shift+↑/↓ — collapse selection + move to adjacent part (task 4.4) ─
      if (e.shiftKey && !e.ctrlKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        e.preventDefault()
        if (cursorPosition) {
          const collapsed = collapseSelection(editorState)
          const direction = e.key === "ArrowUp" ? "up" : "down"
          const newPos = moveCursor(score, cursorPosition, direction)
          setEditorState({ ...collapsed, cursorPosition: newPos })
        }
        return
      }

      // ── Space — inert but consumed ────────────────────────────────────────
      if (e.key === " ") {
        e.preventDefault()
        return
      }

      // ── ? — open shortcuts modal ──────────────────────────────────────────
      if (e.key === "?" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault()
        setUiState({ shortcutsModalOpen: true })
        return
      }

      // ── Mode transitions ──────────────────────────────────────────────────
      if (e.key === "Enter" && !e.ctrlKey && !e.shiftKey) {
        e.preventDefault()
        // If no cursor yet, place it at first note of first measure of active part
        if (cursorPosition === null) {
          const activePart = score.parts.find((p) => p.visible) ?? score.parts[0]
          if (activePart) {
            setEditorState({
              mode: "input",
              cursorPosition: { partId: activePart.id, measureIndex: 0, noteIndex: 0 },
            })
          }
        } else {
          setEditorState({ mode: "input" })
        }
        return
      }
      if (e.key === "i" && !e.ctrlKey && mode === "select") {
        e.preventDefault()
        if (cursorPosition === null) {
          const activePart = score.parts.find((p) => p.visible) ?? score.parts[0]
          if (activePart) {
            setEditorState({
              mode: "input",
              cursorPosition: { partId: activePart.id, measureIndex: 0, noteIndex: 0 },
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

      // ── Duration shortcuts (Shift+1–6) — mode-independent ─────────────────
      const durFromShift = e.shiftKey ? SHIFT_DURATION_MAP[e.key] : undefined
      if (durFromShift) {
        e.preventDefault()
        setEditorState({ activeDuration: durFromShift })
        return
      }

      // ── Measure ops (Ctrl+Enter, Ctrl+Backspace) — mode-independent ───────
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

      // ── Navigation (mode-independent) — collapses selection (task 4.2) ─────
      if (!e.ctrlKey && !e.shiftKey && e.key === "ArrowRight") {
        e.preventDefault()
        if (cursorPosition) {
          const collapsed = collapseSelection(editorState)
          setEditorState({ ...collapsed, cursorPosition: moveCursor(score, cursorPosition, "right") })
        }
        return
      }
      if (!e.ctrlKey && !e.shiftKey && e.key === "ArrowLeft") {
        e.preventDefault()
        if (cursorPosition) {
          const collapsed = collapseSelection(editorState)
          setEditorState({ ...collapsed, cursorPosition: moveCursor(score, cursorPosition, "left") })
        }
        return
      }
      if (!e.ctrlKey && !e.shiftKey && e.key === "ArrowUp") {
        e.preventDefault()
        if (cursorPosition) {
          const collapsed = collapseSelection(editorState)
          setEditorState({ ...collapsed, cursorPosition: moveCursor(score, cursorPosition, "up") })
        }
        return
      }
      if (!e.ctrlKey && !e.shiftKey && e.key === "ArrowDown") {
        e.preventDefault()
        if (cursorPosition) {
          const collapsed = collapseSelection(editorState)
          setEditorState({ ...collapsed, cursorPosition: moveCursor(score, cursorPosition, "down") })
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
          setEditorState({ ...collapsed, cursorPosition: newPos })
        }
        return
      }

      // ── Modifier shortcuts (mode-independent, require cursor) ──────────────
      if (cursorPosition) {
        // Octave ctrl: Ctrl+↑ / Ctrl+↓
        if (e.ctrlKey && e.key === "ArrowUp") {
          e.preventDefault()
          setScore(shiftOctaveOnNote(score, cursorPosition, 1))
          return
        }
        if (e.ctrlKey && e.key === "ArrowDown") {
          e.preventDefault()
          setScore(shiftOctaveOnNote(score, cursorPosition, -1))
          return
        }

        // Accidentals: Shift+S (sharp), Shift+F (flat), N (natural/remove)
        if (e.shiftKey && e.key === "S") {
          e.preventDefault()
          setScore(toggleAccidentalOnNote(score, cursorPosition, "sharp"))
          return
        }
        if (e.shiftKey && e.key === "F") {
          e.preventDefault()
          setScore(toggleAccidentalOnNote(score, cursorPosition, "flat"))
          return
        }
        if (!e.shiftKey && !e.ctrlKey && e.key === "n") {
          e.preventDefault()
          setScore(toggleAccidentalOnNote(score, cursorPosition, "natural"))
          return
        }

        // Accidentals: / (sharp), \ (flat) — quick toggle, no-op on rest/dot
        if (!e.ctrlKey && !e.shiftKey && e.key === "/") {
          e.preventDefault()
          const _part = score.parts.find((p) => p.id === cursorPosition.partId)
          const _note = _part?.measures[cursorPosition.measureIndex]?.notes[cursorPosition.noteIndex]
          if (_note?.type === "note") setScore(toggleAccidentalOnNote(score, cursorPosition, "sharp"))
          return
        }
        if (!e.ctrlKey && !e.shiftKey && e.key === "\\") {
          e.preventDefault()
          const _part = score.parts.find((p) => p.id === cursorPosition.partId)
          const _note = _part?.measures[cursorPosition.measureIndex]?.notes[cursorPosition.noteIndex]
          if (_note?.type === "note") setScore(toggleAccidentalOnNote(score, cursorPosition, "flat"))
          return
        }

        // Articulations: Shift+A (accent), Shift+D (staccato), Shift+E (fermata)
        if (e.shiftKey && e.key === "A") {
          e.preventDefault()
          setScore(toggleArticulationOnNote(score, cursorPosition, "accent"))
          return
        }
        if (e.shiftKey && e.key === "D") {
          e.preventDefault()
          setScore(toggleArticulationOnNote(score, cursorPosition, "staccato"))
          return
        }
        if (e.shiftKey && e.key === "E") {
          e.preventDefault()
          setScore(toggleArticulationOnNote(score, cursorPosition, "fermata"))
          return
        }

        // Tie: -
        if (e.key === "-" && !e.ctrlKey) {
          e.preventDefault()
          setScore(toggleTiedOnNote(score, cursorPosition))
          return
        }

        // Dot: .
        if (e.key === "." && !e.ctrlKey && !e.shiftKey) {
          e.preventDefault()
          const result = insertDotAtCursor(score, cursorPosition, activeDuration)
          setScore(result.score)
          setEditorState({ cursorPosition: result.newCursor })
          if (result.warning) console.warn("[keyboard]", result.warning.message)
          return
        }

        // Delete/Backspace — delete note
        if ((e.key === "Delete" || e.key === "Backspace") && !e.ctrlKey) {
          e.preventDefault()
          const result = deleteAtCursor(score, cursorPosition)
          setScore(result.score)
          setEditorState({ cursorPosition: result.newCursor })
          return
        }
      }

      // ── Input-mode note/rest entry — collapses selection first (task 4.3) ──
      if (mode !== "input" || !cursorPosition) return

      const degree = !e.shiftKey && !e.ctrlKey ? DEGREE_KEYS[e.key] : undefined
      if (degree !== undefined) {
        e.preventDefault()
        const collapsed = collapseSelection(editorState)
        const result = insertNoteAtCursor(score, cursorPosition, {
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
        const result = insertRestAtCursor(score, cursorPosition, activeDuration)
        setScore(result.score)
        setEditorState({ ...collapsed, cursorPosition: result.newCursor })
        if (result.warning) console.warn("[keyboard]", result.warning.message)
        return
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [score, editorState, setScore, setEditorState, setUiState, undo, redo])
}
