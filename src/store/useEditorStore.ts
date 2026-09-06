import { create, useStore } from "zustand"
import { temporal } from "zundo"
import { DEMO_SCORE } from "@/src/model/demo-score"
import { parseNotangka, type ExportPrefs } from "@/src/io/notangka-file"
import { CURRENT_VERSION, type Score, type Duration } from "@/src/model"
import { toast } from "@/hooks/use-toast"

const LOCALSTORAGE_KEY = "not-angka-score-v1"
const VIEW_STATE_LOCALSTORAGE_KEY = "not-angka-view-state-v1"

// Per-user, never part of Score or the .notangka envelope — its own localStorage key.
function loadViewMode(): "page" | "pageless" {
  try {
    const raw = localStorage.getItem(VIEW_STATE_LOCALSTORAGE_KEY)
    if (!raw) return "page"
    const parsed = JSON.parse(raw)
    return parsed?.viewMode === "pageless" ? "pageless" : "page"
  } catch {
    return "page"
  }
}

function saveViewMode(viewMode: "page" | "pageless") {
  try {
    localStorage.setItem(VIEW_STATE_LOCALSTORAGE_KEY, JSON.stringify({ viewMode }))
  } catch {
    // localStorage may be unavailable (private mode quota)
  }
}

// Same pipeline as file open, but resolves outcomes without prompting — storage
// content isn't user-selected. Hard failure -> default score. Soft failure -> loads
// anyway with a non-blocking warning (decision 1).
function loadScore(): Score {
  try {
    const raw = localStorage.getItem(LOCALSTORAGE_KEY)
    if (!raw) return DEMO_SCORE

    const result = parseNotangka(raw)
    switch (result.kind) {
      case "success":
        return result.score
      case "soft-failure":
        toast({
          title: "Saved score has issues",
          description: `The score in local storage doesn't fully match the expected format (${result.issues.length} field${result.issues.length === 1 ? "" : "s"} affected). It was loaded anyway.`,
          variant: "destructive",
        })
        return result.score
      case "hard-failure":
        return DEMO_SCORE
    }
  } catch {
    return DEMO_SCORE
  }
}

let _debounceTimer: ReturnType<typeof setTimeout> | null = null
function debouncedSaveScore(score: Score) {
  if (_debounceTimer) clearTimeout(_debounceTimer)
  _debounceTimer = setTimeout(() => {
    try {
      // Every write stamps CURRENT_VERSION — an edited score is never mistaken for
      // an older one on the next load (spec §3.18).
      localStorage.setItem(LOCALSTORAGE_KEY, JSON.stringify({ ...score, version: CURRENT_VERSION }))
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
  activeOctaveShift: number
  activePart: string | null
  activeLyricLine: number      // index into the active part's lyricLines (lyrics mode)
  lyricDraft: string           // in-progress syllable text; lives outside `score` (no undo entries)
  selectedAnnotationId: string | null  // selected annotation in annotation mode; outside `score` (no undo entries)
  annotationBand: "system" | "part"    // which band the annotation cursor occupies; "system" → partId:null on create
  selectedSlurId: string | null        // slur selected by arc click (M7.5); outside `score` (no undo entries)
  selectedMeasureIndex: number | null  // measure selected via barline click or context menu; outside `score` (no undo entries)
  selectedVoltaId: string | null       // volta selected by bracket click (v31); outside `score` (no undo entries)
}

export interface UiState {
  leftPanelCollapsed: boolean
  rightPanelCollapsed: boolean
  panelMode: "none" | "score" | "note" | "slur" | "annotation" | "measure" | "volta"
  shortcutsModalOpen: boolean
  newScoreDialogOpen: boolean
  keyChangeDialogOpen: boolean
  keyChangeMeasureIndex: number | null
  timeSignatureDialogOpen: boolean
  timeSignatureMeasureIndex: number | null
  zoom: number
  viewMode: "page" | "pageless"   // per-user, localStorage-only — never in score/.notangka
  currentFilename: string
  isDirty: boolean
  validationWarningOpen: boolean
}

export interface EditorStore {
  score: Score
  editorState: EditorState
  uiState: UiState
  exportPrefs: ExportPrefs
  setScore: (score: Score) => void
  setEditorState: (patch: Partial<EditorState>) => void
  setUiState: (patch: Partial<UiState>) => void
  setExportPrefs: (prefs: ExportPrefs) => void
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
        activeOctaveShift: 0,
        activePart: null,
        activeLyricLine: 0,
        lyricDraft: "",
        selectedAnnotationId: null,
        annotationBand: "part",
        selectedSlurId: null,
        selectedMeasureIndex: null,
        selectedVoltaId: null,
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
        viewMode: loadViewMode(),
        currentFilename: "",
        isDirty: false,
        validationWarningOpen: false,
      },
      exportPrefs: {},
      // Every call marks the score dirty. Open/save follow up with their own
      // setUiState({ isDirty }) to clear it once the score matches disk.
      setScore: (score) =>
        set((state) => ({ score, uiState: { ...state.uiState, isDirty: true } })),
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
          // selectedMeasureIndex mirrors selectedSlurId: transient, same clear conditions.
          const clearsMeasure =
            prev.selectedMeasureIndex !== null &&
            !("selectedMeasureIndex" in patch) &&
            (
              ("cursorPosition" in patch && patch.cursorPosition !== prev.cursorPosition) ||
              ("selection" in patch && patch.selection !== prev.selection) ||
              ("mode" in patch && patch.mode !== prev.mode)
            )
          // selectedVoltaId mirrors selectedSlurId: transient, same clear conditions.
          const clearsVolta =
            prev.selectedVoltaId !== null &&
            !("selectedVoltaId" in patch) &&
            (
              ("cursorPosition" in patch && patch.cursorPosition !== prev.cursorPosition) ||
              ("selection" in patch && patch.selection !== prev.selection) ||
              ("mode" in patch && patch.mode !== prev.mode)
            )
          return {
            editorState: {
              ...next,
              ...(clearsSlur ? { selectedSlurId: null } : {}),
              ...(clearsMeasure ? { selectedMeasureIndex: null } : {}),
              ...(clearsVolta ? { selectedVoltaId: null } : {}),
            },
          }
        }),
      setUiState: (patch) =>
        set((state) => ({ uiState: { ...state.uiState, ...patch } })),
      setExportPrefs: (prefs) => set({ exportPrefs: prefs }),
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

// Persist immediately — small, infrequent, no debounce needed.
let _lastPersistedViewMode = useEditorStore.getState().uiState.viewMode
useEditorStore.subscribe((state) => {
  if (state.uiState.viewMode !== _lastPersistedViewMode) {
    _lastPersistedViewMode = state.uiState.viewMode
    saveViewMode(state.uiState.viewMode)
  }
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
