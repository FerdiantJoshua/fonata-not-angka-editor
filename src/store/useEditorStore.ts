import { create, useStore } from "zustand"
import { temporal } from "zundo"
import { DEMO_SCORE } from "@/src/model/demo-score"
import { parseNotangka, type ExportPrefs } from "@/src/io/notangka-file"
import greatIsThyFaithfulnessFile from "@/sample/Great is Thy Faithfullness.fonata?raw"
import { CURRENT_VERSION, type Score, type Duration } from "@/src/model"
import { clampVoiceLine } from "@/src/model/mutations"

import { MOBILE_BREAKPOINT } from "@/hooks/use-mobile"

const LOCALSTORAGE_KEY = "not-angka-score-v1"
const RECOVERY_LOCALSTORAGE_KEY = `${LOCALSTORAGE_KEY}-recovery`
const VIEW_STATE_LOCALSTORAGE_KEY = "not-angka-view-state-v1"
const FILE_STATE_LOCALSTORAGE_KEY = "not-angka-file-state-v1"
const EXPORT_PREFS_LOCALSTORAGE_KEY = "not-angka-export-prefs-v1"

// File name + "not in a file" flag (spec §3.18).
// Stored beside the autosaved score, so a reload still knows the score isn't in a file.
export interface FileState {
  currentFilename: string
  isDirty: boolean
}

export function parseFileState(raw: string | null): FileState {
  const fallback: FileState = { currentFilename: "", isDirty: false }
  if (!raw) return fallback
  try {
    const parsed = JSON.parse(raw)
    return {
      currentFilename: typeof parsed?.currentFilename === "string" ? parsed.currentFilename : "",
      isDirty: parsed?.isDirty === true,
    }
  } catch {
    return fallback
  }
}

function loadFileState(): FileState {
  try {
    return parseFileState(localStorage.getItem(FILE_STATE_LOCALSTORAGE_KEY))
  } catch {
    return parseFileState(null)
  }
}

function saveFileState(fileState: FileState) {
  try {
    localStorage.setItem(FILE_STATE_LOCALSTORAGE_KEY, JSON.stringify(fileState))
  } catch {
    // localStorage may be unavailable (private mode quota)
  }
}

// Export settings (exportPrefs) survive a reload under their own key: the score key holds a
// bare Score, with no room for envelope data. Every access is try/catch.
export function parseExportPrefs(raw: string | null): ExportPrefs {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw)
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function loadExportPrefs(): ExportPrefs {
  try {
    return parseExportPrefs(localStorage.getItem(EXPORT_PREFS_LOCALSTORAGE_KEY))
  } catch {
    return {}
  }
}

// An empty object clears the key, so New Score leaves nothing behind.
function saveExportPrefs(prefs: ExportPrefs) {
  try {
    if (Object.keys(prefs).length === 0) localStorage.removeItem(EXPORT_PREFS_LOCALSTORAGE_KEY)
    else localStorage.setItem(EXPORT_PREFS_LOCALSTORAGE_KEY, JSON.stringify(prefs))
  } catch {
    // localStorage may be unavailable (private mode quota)
  }
}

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

export interface StorageRecovery {
  kind: "hard" | "soft"
  reason: string
  raw: string   // the exact stored string, also backed up under RECOVERY_LOCALSTORAGE_KEY
}

// Production builds open on Great Is Thy Faithfulness; dev/test keep the feature-coverage DEMO_SCORE.
function loadSampleScore(): Score {
  if (!import.meta.env.PROD) return DEMO_SCORE
  const result = parseNotangka(greatIsThyFaithfulnessFile)
  return result.kind === "hard-failure" ? DEMO_SCORE : result.score
}

// Same pipeline as file open. On failure: back up the raw string, return a StorageRecovery.
// The store pauses autosave until the recovery dialog is resolved (spec §3.18).
function loadScore(): { score: Score; recovery: StorageRecovery | null } {
  try {
    const raw = localStorage.getItem(LOCALSTORAGE_KEY)
    if (!raw) return { score: loadSampleScore(), recovery: null }

    const result = parseNotangka(raw)
    if (result.kind === "success") return { score: result.score, recovery: null }

    backUpRawStorage(raw)
    if (result.kind === "soft-failure") {
      const count = result.issues.length
      return {
        score: result.score,
        recovery: { kind: "soft", reason: count === 1 ? "1 field doesn't match the expected format." : `${count} fields don't match the expected format.`, raw },
      }
    }
    return { score: loadSampleScore(), recovery: { kind: "hard", reason: result.message, raw } }
  } catch {
    return { score: loadSampleScore(), recovery: null }
  }
}

function backUpRawStorage(raw: string) {
  try {
    localStorage.setItem(RECOVERY_LOCALSTORAGE_KEY, raw)
  } catch {
    // localStorage may be unavailable (private mode quota)
  }
}

const hydration = loadScore()
// No stored score (sample) or a failed hydration → start clean.
const hasCleanStoredScore = hydration.recovery === null && hasStoredScore()
const hydratedFileState: FileState = hasCleanStoredScore
  ? loadFileState()
  : { currentFilename: "", isDirty: false }
// Same rule for export settings: they belong to a stored score, never to the sample.
const hydratedExportPrefs: ExportPrefs = hasCleanStoredScore ? loadExportPrefs() : {}

function hasStoredScore(): boolean {
  try {
    return localStorage.getItem(LOCALSTORAGE_KEY) !== null
  } catch {
    return false
  }
}

// Panels start collapsed on a phone-width viewport. Read here, not via useIsMobile (undefined
// on first render), so they never flash open. Initial state only.
function startsOnMobileViewport(): boolean {
  try {
    return window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`).matches
  } catch {
    return false
  }
}
const initialPanelsCollapsed = startsOnMobileViewport()

let _debounceTimer: ReturnType<typeof setTimeout> | null = null
const isRecoveryPending = () => useEditorStore.getState().uiState.storageRecovery !== null
function debouncedSaveScore(score: Score) {
  if (_debounceTimer) clearTimeout(_debounceTimer)
  if (isRecoveryPending()) return
  _debounceTimer = setTimeout(() => {
    if (isRecoveryPending()) return   // a timer already in flight must not write either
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
  mode: "select" | "input" | "lyrics" | "annotation" | "chord"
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
  cursorVoiceLine: 1 | 2 | 3           // cursor's voice line on a split note (divisi); outside undo
  // Chord Mode (v3.8). All three live outside `score` (no undo entries) and are cleared on leaving the mode.
  chordTickOffset: number | null       // chord cursor's tick inside cursorPosition.measureIndex, in the chord tick unit; non-null only in chord mode
  chordDraft: string                   // in-progress chord text; written to Score.chords only on a save
  chordSelectionAnchor: { measureIndex: number; tickOffset: number } | null   // fixed end of a chord-slot range; null = no range
}

export interface UiState {
  leftPanelCollapsed: boolean
  rightPanelCollapsed: boolean
  panelMode: "none" | "score" | "note" | "slur" | "annotation" | "measure" | "volta"
  shortcutsModalOpen: boolean
  quickGuideOpen: boolean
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
  storageRecovery: StorageRecovery | null   // set by a failed hydration; autosave is paused while non-null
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
      score: hydration.score,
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
        cursorVoiceLine: 1,
        chordTickOffset: null,
        chordDraft: "",
        chordSelectionAnchor: null,
      },
      uiState: {
        leftPanelCollapsed: initialPanelsCollapsed,
        rightPanelCollapsed: initialPanelsCollapsed,
        panelMode: "score",
        shortcutsModalOpen: false,
        quickGuideOpen: false,
        newScoreDialogOpen: false,
        keyChangeDialogOpen: false,
        keyChangeMeasureIndex: null,
        timeSignatureDialogOpen: false,
        timeSignatureMeasureIndex: null,
        zoom: 1,
        viewMode: loadViewMode(),
        currentFilename: hydratedFileState.currentFilename,
        isDirty: hydratedFileState.isDirty,
        validationWarningOpen: false,
        storageRecovery: hydration.recovery,
      },
      exportPrefs: hydratedExportPrefs,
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
          // cursorVoiceLine is derived here so no caller leaves it stale.
          // Explicit patch wins (clamped). Else it survives a move only to a note that has that line.
          // Resets to 1 on part change, mode change, range selection, no cursor.
          let cursorVoiceLine = next.cursorVoiceLine
          if ("cursorVoiceLine" in patch) {
            cursorVoiceLine = clampVoiceLine(state.score, next.cursorPosition, patch.cursorVoiceLine ?? 1, true)
          } else if (
            ("cursorPosition" in patch && patch.cursorPosition !== prev.cursorPosition) ||
            ("mode" in patch && patch.mode !== prev.mode) ||
            ("selection" in patch && (patch.selection?.length ?? 0) > 1)
          ) {
            const resets =
              next.cursorPosition?.partId !== prev.cursorPosition?.partId ||
              next.mode !== prev.mode ||
              (next.selection?.length ?? 0) > 1
            const samePosition =
              prev.cursorPosition !== null && next.cursorPosition !== null &&
              prev.cursorPosition.partId === next.cursorPosition.partId &&
              prev.cursorPosition.measureIndex === next.cursorPosition.measureIndex &&
              prev.cursorPosition.noteIndex === next.cursorPosition.noteIndex
            cursorVoiceLine = resets ? 1 : clampVoiceLine(state.score, next.cursorPosition, prev.cursorVoiceLine, samePosition)
          }
          // Chord cursor state only exists in chord mode. Cleared here so no exit path can leave it stale.
          const clearsChordState = next.mode !== "chord"
          return {
            editorState: {
              ...next,
              cursorVoiceLine,
              ...(clearsChordState ? { chordTickOffset: null, chordDraft: "", chordSelectionAnchor: null } : {}),
              ...(clearsSlur ? { selectedSlurId: null } : {}),
              ...(clearsMeasure ? { selectedMeasureIndex: null } : {}),
              ...(clearsVolta ? { selectedVoltaId: null } : {}),
            },
          }
        }),
      setUiState: (patch) =>
        set((state) => ({ uiState: { ...state.uiState, ...patch } })),
      setExportPrefs: (prefs) => {
        saveExportPrefs(prefs)
        set({ exportPrefs: prefs })
      },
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

// File state saves immediately, not debounced: Save → close must never leave a stale "dirty".
// Paused while a storage recovery is pending, like autosave.
let _lastPersistedFileState: FileState = hydratedFileState
useEditorStore.subscribe((state) => {
  const { currentFilename, isDirty, storageRecovery } = state.uiState
  if (storageRecovery !== null) return
  if (currentFilename === _lastPersistedFileState.currentFilename && isDirty === _lastPersistedFileState.isDirty) return
  _lastPersistedFileState = { currentFilename, isDirty }
  saveFileState(_lastPersistedFileState)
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
