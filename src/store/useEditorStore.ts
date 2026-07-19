import { create, useStore } from "zustand"
import { temporal } from "zundo"
import { DEMO_SCORE } from "@/src/model/demo-score"
import type { Score, Duration, Accidental, ArticulationMark } from "@/src/model"

const LOCALSTORAGE_KEY = "not-angka-score-v1"

function loadScore(): Score | null {
  try {
    const raw = localStorage.getItem(LOCALSTORAGE_KEY)
    if (!raw) return null
    return JSON.parse(raw) as Score
  } catch {
    return null
  }
}

let _debounceTimer: ReturnType<typeof setTimeout> | null = null
function debouncedSaveScore(score: Score) {
  if (_debounceTimer) clearTimeout(_debounceTimer)
  _debounceTimer = setTimeout(() => {
    try {
      localStorage.setItem(LOCALSTORAGE_KEY, JSON.stringify(score))
    } catch {
      // localStorage may be unavailable (private mode quota)
    }
  }, 2000)
}

export interface CursorPosition {
  partId: string
  measureIndex: number
  noteIndex: number
}

export interface EditorState {
  mode: "select" | "input" | "lyrics" | "annotation"
  cursorPosition: CursorPosition | null
  selectionAnchor: CursorPosition | null
  selection: string[] | null
  activeDuration: Duration
  activeAccidental: Accidental | null
  activeOctaveShift: number
  activeArticulations: ArticulationMark[]
  activePart: string | null
  activeLyricLine: number      // index into the active part's lyricLines (lyrics mode)
  lyricDraft: string           // in-progress syllable text; lives outside `score` (no undo entries)
  selectedAnnotationId: string | null  // selected annotation in annotation mode; outside `score` (no undo entries)
  annotationBand: "system" | "part"    // which band the annotation cursor occupies; "system" → partId:null on create
  selectedSlurId: string | null        // slur selected by arc click (M7.5); outside `score` (no undo entries)
}

export interface UiState {
  leftPanelCollapsed: boolean
  rightPanelCollapsed: boolean
  panelMode: "none" | "score" | "note" | "slur" | "annotation"
  shortcutsModalOpen: boolean
  newScoreDialogOpen: boolean
  keyChangeDialogOpen: boolean
  keyChangeMeasureIndex: number | null
  timeSignatureDialogOpen: boolean
  timeSignatureMeasureIndex: number | null
  zoom: number
}

export interface EditorStore {
  score: Score
  editorState: EditorState
  uiState: UiState
  setScore: (score: Score) => void
  setEditorState: (patch: Partial<EditorState>) => void
  setUiState: (patch: Partial<UiState>) => void
}

export const useEditorStore = create<EditorStore>()(
  temporal(
    (set) => ({
      score: loadScore() ?? DEMO_SCORE,
      editorState: {
        mode: "select",
        cursorPosition: null,
        selectionAnchor: null,
        selection: null,
        activeDuration: "quarter",
        activeAccidental: null,
        activeOctaveShift: 0,
        activeArticulations: [],
        activePart: null,
        activeLyricLine: 0,
        lyricDraft: "",
        selectedAnnotationId: null,
        annotationBand: "part",
        selectedSlurId: null,
      },
      uiState: {
        leftPanelCollapsed: false,
        rightPanelCollapsed: false,
        panelMode: "score",
        shortcutsModalOpen: false,
        newScoreDialogOpen: false,
        keyChangeDialogOpen: false,
        keyChangeMeasureIndex: null,
        timeSignatureDialogOpen: false,
        timeSignatureMeasureIndex: null,
        zoom: 1,
      },
      setScore: (score) => set({ score }),
      setEditorState: (patch) =>
        set((state) => {
          const prev = state.editorState
          const next = { ...prev, ...patch }
          // selectedSlurId is transient (M7.5): clear it on any cursor move, selection
          // change, or mode change, unless the caller is explicitly setting it itself.
          const clearsSlur =
            prev.selectedSlurId !== null &&
            !("selectedSlurId" in patch) &&
            (
              ("cursorPosition" in patch && patch.cursorPosition !== prev.cursorPosition) ||
              ("selection" in patch && patch.selection !== prev.selection) ||
              ("mode" in patch && patch.mode !== prev.mode)
            )
          return { editorState: clearsSlur ? { ...next, selectedSlurId: null } : next }
        }),
      setUiState: (patch) =>
        set((state) => ({ uiState: { ...state.uiState, ...patch } })),
    }),
    {
      partialize: (state) => ({ score: state.score }),
      // Reference equality: setEditorState/setUiState calls don't change score's object
      // reference, so they won't create spurious history entries.
      equality: (a, b) => a.score === b.score,
      limit: 100,
    }
  )
)

// Persist score changes to localStorage with 2s debounce.
// Subscribes outside React render cycle so it fires on every setScore.
useEditorStore.subscribe((state) => {
  debouncedSaveScore(state.score)
})

// Hook to access zundo's temporal store for undo/redo.
export function useTemporalStore() {
  const { undo, redo, pastStates, futureStates } = useStore(
    useEditorStore.temporal,
    (state) => state,
  )
  return {
    undo,
    redo,
    canUndo: pastStates.length > 0,
    canRedo: futureStates.length > 0,
  }
}
