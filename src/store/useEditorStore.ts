import { create } from "zustand"
import { temporal } from "zundo"
import { DEMO_SCORE } from "@/src/model/demo-score"
import type { Score, Duration, Accidental, ArticulationMark } from "@/src/model"

export interface CursorPosition {
  partId: string
  measureIndex: number
  noteIndex: number
}

export interface EditorState {
  mode: "select" | "input"
  cursorPosition: CursorPosition | null
  selection: string[] | null
  activeDuration: Duration
  activeAccidental: Accidental | null
  activeOctaveShift: number
  activeArticulations: ArticulationMark[]
  activePart: string | null
}

export interface UiState {
  leftPanelCollapsed: boolean
  rightPanelCollapsed: boolean
  panelMode: "score" | "note" | "slur" | "annotation"
  shortcutsModalOpen: boolean
  newScoreDialogOpen: boolean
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
      score: DEMO_SCORE,
      editorState: {
        mode: "select",
        cursorPosition: null,
        selection: null,
        activeDuration: "quarter",
        activeAccidental: null,
        activeOctaveShift: 0,
        activeArticulations: [],
        activePart: null,
      },
      uiState: {
        leftPanelCollapsed: false,
        rightPanelCollapsed: false,
        panelMode: "score",
        shortcutsModalOpen: false,
        newScoreDialogOpen: false,
        zoom: 1,
      },
      setScore: (score) => set({ score }),
      setEditorState: (patch) =>
        set((state) => ({ editorState: { ...state.editorState, ...patch } })),
      setUiState: (patch) =>
        set((state) => ({ uiState: { ...state.uiState, ...patch } })),
    }),
    {
      partialize: (state) => ({ score: state.score }),
      limit: 100,
    }
  )
)
