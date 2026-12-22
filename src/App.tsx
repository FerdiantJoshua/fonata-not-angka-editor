import { useMemo, useState, useRef, type ChangeEvent } from "react"
import { TopBar } from "@/components/editor/top-bar"
import { Toolbar } from "@/components/editor/toolbar"
import { VoicePanel } from "@/components/editor/voice-panel"
import { PropertiesPanel } from "@/components/editor/properties-panel"
import { ScoreCanvas, type ScoreCanvasProps } from "@/src/components/editor/ScoreCanvas"
import { KeyboardShortcutsModal } from "@/components/editor/keyboard-shortcuts-modal"
import { QuickGuideDialog } from "@/components/editor/quick-guide-dialog"
import { NewScoreDialog } from "@/components/editor/new-score-dialog"
import { KeyChangeDialog } from "@/components/editor/key-change-dialog"
import { MusicXmlExportDialog } from "@/components/editor/musicxml-export-dialog"
import { MusicXmlImportDialog } from "@/components/editor/musicxml-import-dialog"
import { ConversionReportDialog } from "@/components/editor/conversion-report-dialog"
import { ExtractDivisiDialog, type ExtractDivisiRequest } from "@/components/editor/extract-divisi-dialog"
import { DivisiSplitHintDialog } from "@/components/editor/divisi-split-hint-dialog"
import { TimeSignatureDialog } from "@/components/editor/time-signature-dialog"
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuRadioGroup, ContextMenuRadioItem, ContextMenuSeparator,
  ContextMenuSub, ContextMenuSubContent, ContextMenuSubTrigger, ContextMenuTrigger } from "@/components/ui/context-menu"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { useEditorStore, useTemporalStore } from "@/src/store/useEditorStore"
import { useKeyboardHandler } from "@/src/hooks/useKeyboardHandler"
import { useLayoutPlan } from "@/src/hooks/useLayoutPlan"
import { buildPartShownLookup } from "@/src/renderer/layout"
import type { Part, Score, ScoreDisplaySettings, Accidental, ArticulationMark, AnnotationType, DynamicValue, TonicMode, Duration, BarlineType, MidBarBreak, MidBarBreakBarline } from "@/src/model"
import { PART_NAME_DEFAULTS, PART_COLOR_MAP, PART_COLOR_FALLBACK } from "@/src/model"
import { makeId, partById, noteAtCursor, effectiveTimeSignatures, effectiveTonicMode, displayBarNumber, voiceLineCount, voiceLinePitch, noteStartChordTick,
  detectDivisiSplitCandidates, suggestDivisiTarget, eighthOffsetAfterNote, type DivisiSplitCandidate } from "@/src/model/accessors"
import { SKIPPED_BARS_SHOWN, type DivisiExtractionResult } from "@/src/model/mutations"
import {
  toggleSlurOnSelection, setSlurDirection, removeSlurById, resolveNoteSequence, addVerse, removeVerse, moveVerse,
  upsertDynamic, createAnnotation, createHairpin, updateAnnotation, deleteAnnotation, setMeasureKeyChange,
  setMeasureTimeSignatureChange,
  addPart, removePart, collapseMeasures, expandMeasures, resolveCollapseAction,
  toggleLineBreak, toggleLineBreakAfterMeasure, resolveLineBreakAfterMeasureStoredIndex, noteIdToCursorPosition, reorderParts, reanchorAnnotation,
  toggleHideEmptyVerses,
  toggleHideWhenEmpty,
  togglePageBreak, togglePageBreakAfterMeasure,
  insertMeasureAfterCursor, deleteMeasureAtCursor, duplicateMeasure, measureHasNonRest,
  replaceInPlaceAtCursor, replaceDurationAtCursor, shiftOctaveOnNote, shiftOctaveOnRange, toggleAccidentalOnNote,
  toggleArticulationOnNote, toggleTiedOnNote,
  createNewScore, DEFAULT_NEW_SCORE_SETTINGS, type NewScoreSettings,
  setRepeatStart, setRepeatEnd, setRepetitionCount,
  removeVolta, setVoltaText, setVoltaRange, resolveVoltaAction, applyVoltaAction,
  setBarlineEnd, setMeasurePartialLength, enterMode, commitLyricDraft, deselectAll, findAnnotationAtSlot,
  moveChordCursor, dropChordsPastChangedLengths, MODE_REJECT_MESSAGE, addRehearsalMark,
  clampVoiceLine, setDivisiPitch, updateDivisiPitch, removeDivisiLine,
  addMidBarBreak, removeMidBarBreak, setMidBarBreakBarline,
} from "@/src/model/mutations"
import type { HitRegion } from "@/src/renderer/hit-testing"
import { Button } from "@/components/ui/button"
import { useUnsavedChangesGuard } from "@/src/hooks/useUnsavedChangesGuard"
import { usePrintDocumentTitle } from "@/src/hooks/usePrintDocumentTitle"
import { useScrollCursorIntoView } from "@/src/hooks/useScrollCursorIntoView"
import { useFirstVisitHelpHint } from "@/src/hooks/useFirstVisitHelpHint"
import { useLandingSeenFlag } from "@/src/hooks/useLandingSeenFlag"
import { Toaster } from "@/components/ui/toaster"
import { ToastAction } from "@/components/ui/toast"
import { SoftKeyboardButton } from "@/components/editor/soft-keyboard-button"
import { toast } from "@/hooks/use-toast"
import { collapseRejectMessage, midBarBreakRejectMessage } from "@/src/model"
import type { CursorPosition, EditorState } from "@/src/store/useEditorStore"
import { parseNotangka, serializeNotangka, type ExportPrefs } from "@/src/io/notangka-file"
import { storeRecentScore, type RecentScoreEntry } from "@/src/io/recent-scores"
import {
  MusicXmlImportError, MXL_MIMETYPE, buildScoreFromMusicXml, openingKeyName, packMxl, readMusicXml, readMusicXmlPrefs,
  sameMusicXmlPrefs, scanMusicXml, serializeMusicXml, withMusicXmlPrefs,
  type ImportChoices, type ImportScan, type MusicXmlPrefs,
} from "@/src/io/musicxml"
import { useRecentScores } from "@/src/hooks/useRecentScores"

type ReplaceAction =
  | { kind: "new" }
  | { kind: "open" }
  | { kind: "importMusicXml" }
  | { kind: "recent"; entry: RecentScoreEntry }

const MID_BAR_BREAK_TOAST_MS = 15000   // long enough to read the reason and press the button
const MID_BAR_BARLINE_OPTIONS: [MidBarBreakBarline, string][] = [
  ["none", "None"], ["normal", "Normal"], ["double", "Double"], ["final", "Final"], ["heavy", "Heavy"], ["double-heavy", "Double heavy"],
]

export default function NotAngkaEditor() {
  const { score, editorState, uiState, exportPrefs, setScore, setEditorState, setUiState, setExportPrefs } = useEditorStore()
  const { undo, redo, canUndo, canRedo } = useTemporalStore()
  useUnsavedChangesGuard(uiState.isDirty)
  usePrintDocumentTitle(score.title)
  useFirstVisitHelpHint()
  useLandingSeenFlag()
  // Re-check after anything that moves a cursor mark (the lyric draft widens the caret's slot).
  useScrollCursorIntoView([
    editorState.cursorPosition, editorState.mode, editorState.cursorVoiceLine, editorState.activeLyricLine,
    editorState.chordTickOffset, editorState.lyricDraft, editorState.chordDraft,
  ])

  // Pass 1 runs here (not in ScoreCanvas) so the canvas and keyboard navigation read the
  // same plan — row membership for Part.hideWhenEmpty only exists after row packing.
  const { plan, isPrinting } = useLayoutPlan(score, uiState.viewMode)
  const isPartShownAt = useMemo(() => buildPartShownLookup(plan), [plan])

  // Right-click context menu region (M7.5): stashed as (partId, measureIndex) identifiers,
  // not object references, and re-validated through accessors before any item mutates.
  const [contextMenuTarget, setContextMenuTarget] = useState<{ partId: string; measureIndex: number; noteId?: string } | null>(null)

  // File open/save (M8): hidden file input for Open, plus two confirmation dialogs
  // gating destructive actions (discard-unsaved, invalid-file-load-anyway).
  const fileInputRef = useRef<HTMLInputElement>(null)
  const importFileInputRef = useRef<HTMLInputElement>(null)
  // New / Open / Recent request, held while the "not in a file" dialog is open.
  const [pendingReplaceAction, setPendingReplaceAction] = useState<ReplaceAction | null>(null)
  const recentScores = useRecentScores()
  const [pendingInvalidFile, setPendingInvalidFile] = useState<{
    score: Score
    exportPrefs: ExportPrefs
    issues: string[]
    filename: string
  } | null>(null)

  const suggestedFilename = () => {
    if (uiState.currentFilename) return uiState.currentFilename
    const base = (score.title || "Untitled Score").trim() || "Untitled Score"
    // New saves use .fonata; files opened as legacy .notangka keep their name via currentFilename.
    return base.toLowerCase().endsWith(".fonata") ? base : `${base}.fonata`
  }

  const downloadBlob = (filename: string, blob: Blob) => {
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }
  const downloadTextFile = (filename: string, contents: string, mimeType = "application/json") =>
    downloadBlob(filename, new Blob([contents], { type: mimeType }))

  // MusicXML export (spec §3.19). The dialog holds the choices; this runs the serializer.
  const [musicXmlDialogOpen, setMusicXmlDialogOpen] = useState(false)
  const handleExportMusicXml = (prefs: MusicXmlPrefs, includedPartIds: string[]) => {
    let xml: string
    let archive: Uint8Array | null
    try {
      xml = serializeMusicXml(score, prefs, { includedPartIds })
      archive = prefs.format === "mxl" ? packMxl(xml) : null
    } catch (error) {
      console.error(error)
      toast({ title: "Couldn't export MusicXML", description: "This looks like a bug in Fonata. Nothing was downloaded.", variant: "destructive" })
      return
    }
    // Changed settings are part of the score file now, so the score has unsaved changes.
    if (!sameMusicXmlPrefs(readMusicXmlPrefs(exportPrefs), prefs, score.parts.map((part) => part.id))) {
      setExportPrefs(withMusicXmlPrefs(exportPrefs, prefs))
      setUiState({ isDirty: true })
    }
    const base = (score.title || "").trim() || "Untitled Score"
    if (archive) {
      downloadBlob(`${base}.mxl`, new Blob([archive], { type: MXL_MIMETYPE }))
    } else {
      downloadTextFile(`${base}.musicxml`, xml, "application/vnd.recordare.musicxml+xml")
    }
    setMusicXmlDialogOpen(false)
  }

  const handleSaveFile = () => {
    const filename = suggestedFilename()
    downloadTextFile(filename, serializeNotangka(score, exportPrefs))
    setUiState({ currentFilename: filename, isDirty: false })
  }

  // Saved-score recovery (spec §3.18): the raw string is already backed up in storage and
  // autosave is paused; each choice below ends the pause.
  const storageRecovery = uiState.storageRecovery
  const handleDownloadRecoveryData = () => {
    if (!storageRecovery) return
    downloadTextFile(`fonata-recovery-${new Date().toISOString().replace(/[:.]/g, "-")}.json`, storageRecovery.raw)
  }
  const handleRecoveryStartNew = () => {
    const { score: newScore, parts } = createNewScore(score, DEFAULT_NEW_SCORE_SETTINGS)
    setScore(newScore)
    setEditorState({ activePart: parts[0]?.id ?? null, cursorPosition: null, selection: null, mode: "select" })
    setUiState({ storageRecovery: null, currentFilename: "" })
    setExportPrefs({})
  }
  const handleRecoveryKeepEditing = () => setUiState({ storageRecovery: null })

  const openFilePicker = () => fileInputRef.current?.click()

  // Stores the current score in Recent right before something replaces it (spec §3.18).
  // Reads the store directly: a callback from an earlier render would hold a stale score.
  const archiveCurrentScore = () => {
    const current = useEditorStore.getState()
    const { isDirty, currentFilename } = current.uiState
    if (!isDirty && !currentFilename) return   // the untouched start-up sample
    storeRecentScore({
      id: makeId(),
      title: current.score.title || "Untitled Score",
      filename: currentFilename,
      storedAt: new Date().toISOString(),
      notInFile: isDirty,
      contents: serializeNotangka(current.score, current.exportPrefs),
    }).catch(() => {
      toast({ title: "Couldn't keep a copy in Recent", description: "This browser blocked its storage. The replaced score was not kept.", variant: "destructive" })
    })
  }

  const runReplaceAction = (action: ReplaceAction) => {
    if (action.kind === "open") openFilePicker()
    else if (action.kind === "importMusicXml") importFileInputRef.current?.click()
    else if (action.kind === "new") setUiState({ newScoreDialogOpen: true })
    else restoreRecentScore(action.entry)
  }

  const requestReplace = (action: ReplaceAction) => {
    if (uiState.isDirty) { setPendingReplaceAction(action); return }
    runReplaceAction(action)
  }

  const handleOpenFileRequest = () => requestReplace({ kind: "open" })
  const handleImportMusicXmlRequest = () => requestReplace({ kind: "importMusicXml" })
  const handleNewFileRequest = () => requestReplace({ kind: "new" })
  const handleOpenRecentRequest = (entry: RecentScoreEntry) => requestReplace({ kind: "recent", entry })

  const handleReplaceDialogChoice = (downloadFirst: boolean) => {
    const action = pendingReplaceAction
    setPendingReplaceAction(null)
    if (!action) return
    if (downloadFirst) handleSaveFile()
    runReplaceAction(action)
  }

  const restoreRecentScore = (entry: RecentScoreEntry) => {
    const result = parseNotangka(entry.contents)
    switch (result.kind) {
      case "success":
        archiveCurrentScore()
        setScore(result.score)
        setExportPrefs(result.exportPrefs)
        setUiState({ currentFilename: entry.filename, isDirty: entry.notInFile })
        setEditorState({ cursorPosition: null, selection: null, selectionAnchor: null })
        return
      case "soft-failure":
        setPendingInvalidFile({ score: result.score, exportPrefs: result.exportPrefs, issues: result.issues, filename: entry.filename })
        setUiState({ validationWarningOpen: true })
        return
      case "hard-failure":
        toast({ title: "Couldn't open this recent score", description: result.message, variant: "destructive" })
        return
    }
  }

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const result = parseNotangka(String(reader.result))
      switch (result.kind) {
        case "success":
          archiveCurrentScore()
          setScore(result.score)
          setExportPrefs(result.exportPrefs)
          setUiState({ currentFilename: file.name, isDirty: false })
          setEditorState({ cursorPosition: null, selection: null, selectionAnchor: null })
          return
        case "soft-failure":
          setPendingInvalidFile({ score: result.score, exportPrefs: result.exportPrefs, issues: result.issues, filename: file.name })
          setUiState({ validationWarningOpen: true })
          return
        case "hard-failure":
          toast({ title: "Couldn't open file", description: result.message, variant: "destructive" })
          return
      }
    }
    reader.readAsText(file)
  }

  // MusicXML import (spec §3.19): picker → read + scan → dialog → build → replace the score.
  // The scan waits in state until Import or Cancel, so Cancel changes nothing.
  const [pendingImport, setPendingImport] = useState<{ scan: ImportScan; fileName: string } | null>(null)
  const [importReport, setImportReport] = useState<{ summary: string; lines: string[] } | null>(null)
  // Extract divisi (spec §3.14, §3.19). The hint waits until the conversion report is closed.
  // The queue holds one request from the part menu, or every hint candidate after "Extract now".
  const [pendingDivisiHint, setPendingDivisiHint] = useState<DivisiSplitCandidate[] | null>(null)
  const [extractDivisiQueue, setExtractDivisiQueue] = useState<ExtractDivisiRequest[]>([])

  const handleImportFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const scan = scanMusicXml(readMusicXml(new Uint8Array(reader.result as ArrayBuffer)))
        setPendingImport({ scan, fileName: file.name })
      } catch (error) {
        const description = error instanceof MusicXmlImportError ? error.message : "That file couldn't be read as MusicXML."
        if (!(error instanceof MusicXmlImportError)) console.error(error)
        toast({ title: "Couldn't import file", description, variant: "destructive" })
      }
    }
    reader.onerror = () => toast({ title: "Couldn't import file", description: "That file couldn't be read.", variant: "destructive" })
    reader.readAsArrayBuffer(file)   // bytes, so a renamed .mxl is still recognised
  }

  const handleImportConfirm = (choices: ImportChoices) => {
    if (!pendingImport) return
    let result: ReturnType<typeof buildScoreFromMusicXml>
    try {
      result = buildScoreFromMusicXml(pendingImport.scan, choices, score, pendingImport.fileName)
    } catch (error) {
      console.error(error)
      toast({ title: "Couldn't import file", description: error instanceof Error ? error.message : "The import failed.", variant: "destructive" })
      setPendingImport(null)
      return
    }
    archiveCurrentScore()
    setScore(result.score)
    setExportPrefs(result.exportPrefs)
    setUiState({ currentFilename: "", isDirty: true })
    setEditorState({ cursorPosition: null, selection: null, selectionAnchor: null, activePart: result.score.parts[0]?.id ?? null })
    setPendingImport(null)
    const summary = `Imported ${result.partCount} ${result.partCount === 1 ? "part" : "parts"}, ${result.measureCount} ${result.measureCount === 1 ? "bar" : "bars"}.`
    if (result.report.length > 0) setImportReport({ summary, lines: result.report.map((line) => line.text) })
    else toast({ title: "Import finished", description: summary })
    const divisiCandidates = detectDivisiSplitCandidates(result.score)
    setPendingDivisiHint(divisiCandidates.length > 0 ? divisiCandidates : null)
  }

  const handleExtractDivisiRequest = (partId: string) => {
    setExtractDivisiQueue([{ sourcePartId: partId, target: suggestDivisiTarget(score, partId) }])
  }

  const handleDivisiHintExtractNow = () => {
    setExtractDivisiQueue(pendingDivisiHint ?? [])
    setPendingDivisiHint(null)
  }

  const closeExtractDivisiDialog = () => setExtractDivisiQueue((queue) => queue.slice(1))

  const handleExtractDivisiConfirm = (result: DivisiExtractionResult) => {
    setScore(result.score)
    const moved = [
      `${result.splitCount} ${result.splitCount === 1 ? "pitch" : "pitches"} moved`,
      result.unisonCount > 0 ? `${result.unisonCount} ${result.unisonCount === 1 ? "unison" : "unisons"} copied` : null,
    ].filter(Boolean).join(", ")
    const skippedBars = result.skippedBars.join(", ") + (result.skippedCount > SKIPPED_BARS_SHOWN ? ", …" : "")
    const skipped = result.skippedCount > 0 ? ` ${result.skippedCount} skipped (bars ${skippedBars}).` : ""
    toast({ title: `Extracted to ${result.targetName}`, description: `${moved}.${skipped}` })
    closeExtractDivisiDialog()
  }

  // Bars touched by a range selection (2+ notes), for "Selected bars only".
  const selectedBars = useMemo(() => {
    const selection = editorState.selection
    if (!selection || selection.length < 2) return null
    const ids = new Set(selection)
    let start = Infinity
    let end = -Infinity
    for (const part of score.parts) {
      part.measures.forEach((measure, measureIndex) => {
        if (measure.notes.some((note) => ids.has(note.id))) {
          start = Math.min(start, measureIndex)
          end = Math.max(end, measureIndex)
        }
      })
    }
    return Number.isFinite(start) ? { start, end } : null
  }, [editorState.selection, score])

  const handleLoadInvalidFileAnyway = () => {
    if (!pendingInvalidFile) return
    archiveCurrentScore()
    setScore(pendingInvalidFile.score)
    setExportPrefs(pendingInvalidFile.exportPrefs)
    setUiState({ currentFilename: pendingInvalidFile.filename, isDirty: false, validationWarningOpen: false })
    setEditorState({ cursorPosition: null, selection: null, selectionAnchor: null })
    setPendingInvalidFile(null)
  }

  const handleCancelInvalidFile = () => {
    setUiState({ validationWarningOpen: false })
    setPendingInvalidFile(null)
  }

  useKeyboardHandler({
    score, editorState, setScore, setEditorState, setUiState, undo, redo, isPartShownAt,
    onSaveFile: handleSaveFile, onOpenFile: handleOpenFileRequest,
  })

  // The note whose properties the right panel shows: the first note of a range selection,
  // else the note at the plain cursor (a single click with no range selection still shows
  // that note's properties).
  const selectedNoteId =
    editorState.selection?.[0] ??
    (editorState.cursorPosition ? noteAtCursor(score, editorState.cursorPosition)?.id ?? null : null)

  // Voice line the inspector edits: the cursor's line if the cursor note is the inspected note
  // and no range is selected, else line 1.
  const activeVoiceLine =
    editorState.cursorPosition &&
    (editorState.selection?.length ?? 0) <= 1 &&
    selectedNoteId !== null &&
    noteAtCursor(score, editorState.cursorPosition)?.id === selectedNoteId
      ? editorState.cursorVoiceLine
      : 1

  // Slur button is active when all selected notes are inside an existing slur on activePart
  const isSlurActive = useMemo(() => {
    const { selection, activePart } = editorState
    if (!selection || selection.length < 2 || !activePart) return false
    const seq = resolveNoteSequence(score, activePart, 1)
    const indexById = new Map(seq.map((id, i) => [id, i]))
    return score.slurs.some((slur) => {
      if (slur.partId !== activePart) return false
      const startIdx = indexById.get(slur.startNoteId) ?? -1
      const endIdx = indexById.get(slur.endNoteId) ?? -1
      if (startIdx < 0 || endIdx < 0) return false
      return selection.every((noteId) => {
        const idx = indexById.get(noteId) ?? -1
        return idx >= startIdx && idx <= endIdx
      })
    })
  }, [editorState.selection, editorState.activePart, score.slurs, score])

  // Multi-rest collapse/expand toolbar state — same command resolution as the
  // Ctrl+Shift+M keyboard shortcut (resolveCollapseAction in the model layer).
  const collapseAction = useMemo(() => resolveCollapseAction(score, editorState), [score, editorState])
  const collapseState: "collapse" | "expand" | "disabled" =
    collapseAction.kind === "expand" ? "expand"
    : collapseAction.kind === "collapse" ? "collapse"
    : "disabled"

  const handleCollapseToggle = () => {
    const action = resolveCollapseAction(score, editorState)
    if (action.kind === "expand") {
      setScore(expandMeasures(score, action.measureIndex).score)
      return
    }
    if (action.kind === "collapse") {
      const result = collapseMeasures(score, action.startIndex, action.count)
      if (result.rejected) {
        toast({ title: "Can't collapse", description: collapseRejectMessage(result.rejected, result.blockingMark), variant: "destructive" })
        return
      }
      setScore(result.score)
      setEditorState({ selection: null, selectionAnchor: null })
    }
  }

  // Volta add/remove toolbar state — same command resolution as Ctrl+Shift+B
  // (resolveVoltaAction in the model layer, defined with the volta handlers below).
  const voltaAction = useMemo(() => resolveVoltaAction(score, editorState), [score, editorState])
  const voltaState: "add" | "remove" | "disabled" =
    voltaAction.kind === "remove" ? "remove"
    : voltaAction.kind === "add" ? "add"
    : "disabled"

  // ── Note-edit dispatcher (design D4) ──────────────────────────────────────
  // Single vocabulary shared by the toolbar and the properties panel: resolves
  // selectedNoteId → CursorPosition, applies the collapsed-block expand-first guard, and
  // calls the matching mutation. The keyboard handler keeps calling mutations directly
  // (it already has the cursor and its own scoreForEdit guard) — this dispatcher exists so
  // the toolbar and panel don't duplicate that resolution logic.
  function findCursorPositionForNote(s: Score, noteId: string): CursorPosition | null {
    for (const part of s.parts) {
      const pos = noteIdToCursorPosition(s, part.id, noteId)
      if (pos) return pos
    }
    return null
  }

  type NoteEditProperty =
    | "degree" | "rest" | "dot" | "duration" | "octaveShift"
    | "accidental" | "articulation" | "articulations" | "tied"

  const applyNoteEdit = (property: NoteEditProperty, value: unknown) => {
    // Input-mode duration is deferred entry state (activeDuration) — it needs no cursor
    // resolution and must work even before any note has been selected.
    if (property === "duration" && editorState.mode === "input") {
      setEditorState({ activeDuration: value as Duration })
      return
    }
    if (!selectedNoteId) return
    const cursor = findCursorPositionForNote(score, selectedNoteId)
    if (!cursor) return
    const editScore = score.measureProperties[cursor.measureIndex]?.collapsed
      ? expandMeasures(score, cursor.measureIndex).score
      : score

    switch (property) {
      // Note id is deliberately kept (not regenerated) for both branches below — this is
      // an in-place edit, and lyrics/annotations/slurs are keyed by noteId, so keeping the
      // id keeps them attached to the slot.
      case "degree": {
        const degree = value as 1 | 2 | 3 | 4 | 5 | 6 | 7
        if (activeVoiceLine > 1) {
          setScore(setDivisiPitch(editScore, cursor, activeVoiceLine, degree))
          return
        }
        const result = replaceInPlaceAtCursor(editScore, cursor, (existing) => ({
          ...existing, type: "note", degree,
        }))
        setScore(result.score)
        return
      }
      case "rest": {
        const result = replaceInPlaceAtCursor(editScore, cursor, (existing) => ({
          ...existing, type: "rest", degree: null, octave: 0,
          accidental: null, articulations: [], tied: false,
        }))
        setScore(result.score)
        return
      }
      case "dot": {
        // Treated identically to "degree"/"rest" — dot is just another pseudo-degree
        // for the in-place replace action, preserving duration/tuplet/voice/id.
        const result = replaceInPlaceAtCursor(editScore, cursor, (existing) => ({
          ...existing, type: "dot", degree: null,
          accidental: null, articulations: [], tied: false,
        }))
        setScore(result.score)
        return
      }
      case "duration": {
        const duration = value as Duration
        const result = replaceDurationAtCursor(editScore, cursor, duration)
        setScore(result.score)
        if (result.warning) {
          toast({ title: "Can't re-place", description: result.warning.message, variant: "destructive" })
        }
        return
      }
      case "octaveShift": {
        const { selection, selectionAnchor } = editorState
        if (selection && selection.length >= 2) {
          const result = shiftOctaveOnRange(editScore, selectionAnchor?.partId ?? cursor.partId, selection, value as 1 | -1)
          if ("error" in result) toast({ title: "Can't shift octave", description: result.error, variant: "destructive" })
          else setScore(result.score)
          return
        }
        setScore(
          activeVoiceLine > 1
            ? updateDivisiPitch(editScore, cursor, activeVoiceLine, { octaveDelta: value as 1 | -1 })
            : shiftOctaveOnNote(editScore, cursor, value as 1 | -1),
        )
        return
      }
      case "accidental": {
        const accidental = value as Accidental | null
        if (activeVoiceLine > 1) {
          // updateDivisiPitch toggles; a null value means "clear the current one".
          const target = accidental ?? noteProperties?.accidental ?? null
          if (target !== null) setScore(updateDivisiPitch(editScore, cursor, activeVoiceLine, { toggleAccidental: target }))
          return
        }
        const result = replaceInPlaceAtCursor(editScore, cursor, (existing) => ({ ...existing, accidental }))
        setScore(result.score)
        return
      }
      case "articulation":
        setScore(toggleArticulationOnNote(editScore, cursor, value as ArticulationMark))
        return
      case "articulations": {
        const articulations = value as ArticulationMark[]
        const result = replaceInPlaceAtCursor(editScore, cursor, (existing) => ({ ...existing, articulations }))
        setScore(result.score)
        return
      }
      case "tied":
        setScore(toggleTiedOnNote(editScore, cursor))
        return
    }
  }

  const handleDurationChange = (duration: typeof editorState.activeDuration) =>
    applyNoteEdit("duration", duration)

  const handleAccidentalToggle = (accidental: Accidental) => {
    const next = noteProperties?.accidental === accidental ? null : accidental
    applyNoteEdit("accidental", next)
  }

  const handleArticulationToggle = (mark: ArticulationMark) => applyNoteEdit("articulation", mark)

  const handleTieToggle = () => applyNoteEdit("tied", !noteProperties?.tied)

  // ── Voice lines (divisi): shared by the toolbar dropdown and the Note Properties block ──
  const handleVoiceLineSelect = (line: number) => {
    setEditorState({ cursorVoiceLine: clampVoiceLine(score, editorState.cursorPosition, line, true) })
  }

  const handleVoiceLineRemove = (line: number) => {
    const cursor = editorState.cursorPosition
    if (!cursor) return
    const next = removeDivisiLine(score, cursor, line)
    if (next === score) return
    setScore(next)
    setEditorState({ cursorVoiceLine: clampVoiceLine(next, cursor, editorState.cursorVoiceLine, false) })
  }

  // ── Canvas mouse interaction (M7.5) ───────────────────────────────────────
  // Single App-level dispatcher: ScoreCanvas stays a pure renderer that only reports
  // hits (region + gesture); all state transitions live here (design D3).

  const handleShiftClickNote = (region: Extract<HitRegion, { kind: "note" }>) => {
    const anchor = editorState.selectionAnchor ?? editorState.cursorPosition
    if (!anchor) {
      handleNoteRegionHit(region)
      return
    }
    if (anchor.partId !== region.partId) {
      toast({ title: "Can't extend selection", description: "Selection must stay within one voice", variant: "destructive" })
      return
    }
    const anchorNote = noteAtCursor(score, anchor)
    const clickNote = partById(score, region.partId)?.measures[region.measureIndex]?.notes[region.noteIndex]
    if (!anchorNote || !clickNote) return
    const seq = resolveNoteSequence(score, anchor.partId, anchorNote.voice)
    const anchorIdx = seq.indexOf(anchorNote.id)
    const clickIdx = seq.indexOf(clickNote.id)
    if (anchorIdx < 0 || clickIdx < 0) return
    const from = Math.min(anchorIdx, clickIdx)
    const to = Math.max(anchorIdx, clickIdx)
    const patch: Partial<EditorState> = {
      selectionAnchor: anchor,
      cursorPosition: { partId: region.partId, measureIndex: region.measureIndex, noteIndex: region.noteIndex },
      selection: seq.slice(from, to + 1),
      activePart: region.partId,
    }
    if (editorState.mode === "lyrics") {
      // The draft belongs to the note the cursor is leaving: commit it there, then load the
      // clicked note's own syllable. Otherwise the stale draft is committed onto the clicked note.
      const committed = commitLyricDraft(score, editorState, "preserve")
      if (committed !== score) setScore(committed)
      patch.lyricDraft = partById(committed, region.partId)?.lyricLines[editorState.activeLyricLine]?.syllables[clickNote.id]?.text ?? ""
    }
    setEditorState(patch)
    setUiState({ panelMode: "note" })
  }

  // Clicking a note moves the cursor; it never changes mode. What the click means for the
  // in-progress edit depends on the current mode.
  // A refused switch (chord mode while chords are hidden) changes nothing and shows a toast.
  const applyModeResult = (result: ReturnType<typeof enterMode>) => {
    if (result.rejected) {
      toast({ ...MODE_REJECT_MESSAGE[result.rejected], variant: "destructive" })
      return
    }
    if (result.score !== score) setScore(result.score)
    setEditorState(result.editorStatePatch)
    if (Object.keys(result.uiStatePatch).length > 0) setUiState(result.uiStatePatch)
  }

  const handleNoteRegionHit = (region: Extract<HitRegion, { kind: "note" }>, pickVoiceLine = false) => {
    if (editorState.mode === "chord") {
      // Chord mode: a note click moves the chord cursor to the slot where that note starts.
      const tickOffset = noteStartChordTick(score, region.partId, region.measureIndex, region.noteIndex) ?? 0
      applyModeResult(moveChordCursor(score, editorState, { measureIndex: region.measureIndex, tickOffset }, region.partId))
      return
    }
    const cursorPosition = { partId: region.partId, measureIndex: region.measureIndex, noteIndex: region.noteIndex }
    const patch: Partial<EditorState> = { cursorPosition, activePart: region.partId, selection: null, selectionAnchor: null }
    if (pickVoiceLine) patch.cursorVoiceLine = region.voiceLine as 1 | 2 | 3
    if (editorState.mode === "lyrics") {
      const committed = commitLyricDraft(score, editorState, "preserve")
      if (committed !== score) setScore(committed)
      const note = noteAtCursor(committed, cursorPosition)
      patch.lyricDraft = (note && partById(committed, region.partId)?.lyricLines[editorState.activeLyricLine]?.syllables[note.id]?.text) || ""
    } else if (editorState.mode === "annotation") {
      const note = noteAtCursor(score, cursorPosition)
      patch.selectedAnnotationId = findAnnotationAtSlot(score, region.partId, region.measureIndex, note?.id ?? null)?.id ?? null
    }
    setEditorState(patch)
    if (editorState.mode !== "annotation") setUiState({ panelMode: "note" })
  }

  const handleLyricRegionHit = (region: Extract<HitRegion, { kind: "lyric" }>) => {
    const pos = noteIdToCursorPosition(score, region.partId, region.noteId)
    if (!pos) return
    const draft = partById(score, region.partId)?.lyricLines[region.verseIndex]?.syllables[region.noteId]?.text ?? ""
    // Clicking a lyric enters lyrics mode (committing any draft already being typed).
    const result = editorState.mode === "lyrics"
      ? { score: commitLyricDraft(score, editorState, "preserve"), editorStatePatch: {}, uiStatePatch: {} }
      : enterMode(score, editorState, "lyrics")
    applyModeResult({
      ...result,
      editorStatePatch: {
        ...result.editorStatePatch,
        mode: "lyrics",
        cursorPosition: pos,
        activePart: region.partId,
        activeLyricLine: region.verseIndex,
        lyricDraft: draft,
        selection: null,
        selectionAnchor: null,
      },
    })
  }

  const handleAnnotationRegionHit = (region: Extract<HitRegion, { kind: "annotation" }>) => {
    const ann = score.annotations.find((a) => a.id === region.annotationId)
    if (!ann) return
    const partId = ann.partId ?? editorState.cursorPosition?.partId ?? score.parts.find((p) => p.visible)?.id ?? score.parts[0]?.id
    let cursorPosition = editorState.cursorPosition
    if (partId) {
      const measure = partById(score, partId)?.measures[ann.measureIndex]
      if (measure) {
        const noteIndex = ann.noteId ? measure.notes.findIndex((n) => n.id === ann.noteId) : 0
        cursorPosition = { partId, measureIndex: ann.measureIndex, noteIndex: Math.max(0, noteIndex) }
      }
    }
    // Clicking an annotation enters annotation mode (committing any lyric draft first).
    const result = enterMode(score, editorState, "annotation")
    applyModeResult({
      ...result,
      editorStatePatch: {
        ...result.editorStatePatch,
        selectedAnnotationId: ann.id,
        annotationBand: ann.partId === null ? "system" : "part",
        cursorPosition,
        activePart: ann.partId ?? editorState.activePart,
      },
      uiStatePatch: { ...result.uiStatePatch, panelMode: "annotation" },
    })
  }

  const handleCanvasHit: ScoreCanvasProps["onHit"] = (region, gesture) => {
    if (gesture.kind === "contextmenu") {
      if (region.kind === "note" || region.kind === "collapsedBlock") {
        setContextMenuTarget({ partId: region.partId, measureIndex: region.measureIndex, noteId: region.kind === "note" ? region.noteId : undefined })
      } else {
        setContextMenuTarget(null)
      }
      return
    }
    switch (region.kind) {
      case "chord": {
        // Clicking a chord enters chord mode on its slot. Already there: just move the cursor.
        const slot = { measureIndex: region.measureIndex, tickOffset: region.tickOffset }
        applyModeResult(editorState.mode === "chord" ? moveChordCursor(score, editorState, slot) : enterMode(score, editorState, "chord", slot))
        return
      }
      case "note":
        if (gesture.kind === "click" && gesture.shiftKey && editorState.mode !== "chord") {
          handleShiftClickNote(region)
        } else {
          // Only a plain click picks the clicked voice line; double-click and the rest use line 1.
          handleNoteRegionHit(region, gesture.kind === "click")
        }
        return
      case "collapsedBlock":
        if (editorState.mode === "chord") return   // a collapsed block has no chord slots
        if (gesture.kind === "dblclick") {
          setScore(expandMeasures(score, region.measureIndex).score)
          return
        }
        setEditorState({
          cursorPosition: { partId: region.partId, measureIndex: region.measureIndex, noteIndex: 0 },
          activePart: region.partId,
          selection: null,
          selectionAnchor: null,
        })
        setUiState({ panelMode: "note" })
        return
      case "header":
        setEditorState({ selection: null, selectionAnchor: null })
        setUiState({ panelMode: "score" })
        return
      case "slur":
        setEditorState({ selectedSlurId: region.slurId })
        setUiState({ panelMode: "slur" })
        return
      case "barline":
        setEditorState({ selectedMeasureIndex: region.measureIndex })
        setUiState({ panelMode: "measure" })
        return
      case "volta":
        setEditorState({ selectedVoltaId: region.voltaId })
        setUiState({ panelMode: "volta" })
        return
      case "annotation":
        handleAnnotationRegionHit(region)
        return
      case "lyric":
        // Only a double click selects a syllable and enters lyrics mode.
        if (gesture.kind === "dblclick") handleLyricRegionHit(region)
        return
      case "lineBreak":
        setScore(toggleLineBreak(score, region.measureIndex).score)
        return
      case "pageBreak":
        setScore(togglePageBreak(score, region.measureIndex).score)
        return
      case "midBarBreak":
        setScore(removeMidBarBreak(score, region.measureIndex).score)
        return
      case "deadSpace":
        applyModeResult(deselectAll(score, editorState))   // same as Escape
        return
    }
  }

  // ── Right-click context menu items (M7.5) ────────────────────────────────
  // Re-validates the stashed (partId, measureIndex) through accessors before mutating —
  // a no-op + toast if the score changed under the menu (design D6 / Risks).
  function validContextTarget(): { partId: string; measureIndex: number } | null {
    if (!contextMenuTarget) return null
    const measure = partById(score, contextMenuTarget.partId)?.measures[contextMenuTarget.measureIndex]
    return measure ? contextMenuTarget : null
  }

  function withValidTarget(fn: (t: { partId: string; measureIndex: number }) => void) {
    const t = validContextTarget()
    if (!t) {
      toast({ title: "Can't do that", description: "That measure no longer exists.", variant: "destructive" })
      return
    }
    fn(t)
  }

  const handleContextInsertAfter = () => withValidTarget((t) => {
    const result = insertMeasureAfterCursor(score, { partId: t.partId, measureIndex: t.measureIndex, noteIndex: 0 })
    setScore(result.score)
  })

  const handleContextDelete = () => withValidTarget((t) => {
    const hasContent = measureHasNonRest(score, t.partId, t.measureIndex)
    if (hasContent && !window.confirm("Delete this measure? It contains notes.")) return
    const result = deleteMeasureAtCursor(score, { partId: t.partId, measureIndex: t.measureIndex, noteIndex: 0 })
    setScore(result.score)
  })

  const handleContextDuplicate = () => withValidTarget((t) => {
    const result = duplicateMeasure(score, t.measureIndex)
    setScore(result.score)
  })

  const handleContextCollapseExpand = () => withValidTarget((t) => {
    if (score.measureProperties[t.measureIndex]?.collapsed) {
      setScore(expandMeasures(score, t.measureIndex).score)
      return
    }
    // Honor an active multi-measure selection when the clicked measure lies inside it
    // (design D6) — otherwise fall back to the single right-clicked measure. Mirrors the
    // range math in resolveCollapseAction's collapse branch, scoped to the clicked part.
    let startIndex = t.measureIndex
    let count = 1
    const { selection } = editorState
    if (selection && selection.length > 0) {
      const part = partById(score, t.partId)!
      const selectionSet = new Set(selection)
      const measureIdxs = part.measures
        .map((m, i) => (m.notes.some((n) => selectionSet.has(n.id)) ? i : -1))
        .filter((i) => i >= 0)
      if (measureIdxs.length > 0) {
        const start = Math.min(...measureIdxs)
        const end = Math.max(...measureIdxs)
        if (t.measureIndex >= start && t.measureIndex <= end) {
          startIndex = start
          count = end - start + 1
        }
      }
    }
    const result = collapseMeasures(score, startIndex, count)
    if (result.rejected) {
      toast({ title: "Can't collapse", description: collapseRejectMessage(result.rejected, result.blockingMark), variant: "destructive" })
      return
    }
    setScore(result.score)
    if (count > 1) setEditorState({ selection: null, selectionAnchor: null })
  })

  const handleContextLineBreak = () => withValidTarget((t) => {
    setScore(toggleLineBreakAfterMeasure(score, t.measureIndex).score)
  })

  const handleContextPageBreak = () => withValidTarget((t) => {
    setScore(togglePageBreakAfterMeasure(score, t.measureIndex).score)
  })

  // Mid-bar break items: offered on a note, rest or dot that isn't its bar's last one.
  const midBarTarget = (() => {
    if (!contextMenuTarget?.noteId || score.measureProperties[contextMenuTarget.measureIndex]?.collapsed) return null
    const { partId, measureIndex, noteId } = contextMenuTarget
    const notes = partById(score, partId)?.measures[measureIndex]?.notes ?? []
    const note = notes.find((candidate) => candidate.id === noteId)
    const offset = eighthOffsetAfterNote(score, partId, measureIndex, noteId)
    if (!note || offset === null || notes.filter((candidate) => candidate.voice === note.voice).at(-1) === note) return null
    const existing = score.midBarBreaks.find((midBarBreak) => midBarBreak.measureIndex === measureIndex)
    return { measureIndex, offset, existing: existing?.eighthOffset === offset ? existing : undefined }
  })()

  // Splitting notes to fit a break moves later notes along. Keep the cursor on the note it was on.
  // Reads the store, not this render: the toast button can fire much later.
  const applyMidBarBreak = (next: Score) => {
    const { score: current, editorState: currentEditor } = useEditorStore.getState()
    const follow = (cursor: CursorPosition | null) => {
      const noteId = cursor && noteAtCursor(current, cursor)?.id
      const noteIndex = cursor && noteId
        ? partById(next, cursor.partId)?.measures[cursor.measureIndex]?.notes.findIndex((note) => note.id === noteId) ?? -1
        : -1
      return cursor && noteIndex >= 0 ? { ...cursor, noteIndex } : cursor
    }
    setScore(next)
    setEditorState({ cursorPosition: follow(currentEditor.cursorPosition), selectionAnchor: follow(currentEditor.selectionAnchor) })
  }

  const handleContextMidBarBreak = (kind: MidBarBreak["kind"]) => {
    if (!midBarTarget) return
    const { measureIndex, offset, existing } = midBarTarget
    if (existing?.kind === kind) {
      setScore(removeMidBarBreak(score, measureIndex).score)
      return
    }
    const result = addMidBarBreak(score, measureIndex, offset, kind)
    if (result.rejected) {
      const canSplit = result.rejected === "note-crosses"
      toast({
        title: canSplit ? "A held note is in the way" : "Can't break here",
        description: midBarBreakRejectMessage(result.rejected, result.partNames),
        variant: canSplit ? "default" : "destructive",
        duration: MID_BAR_BREAK_TOAST_MS,
        action: canSplit ? (
          <ToastAction
            altText="Split the held notes and add the break"
            onClick={() => {
              const latest = useEditorStore.getState().score   // the score may have changed while the toast was up
              const retry = addMidBarBreak(latest, measureIndex, offset, kind, { splitHeldNotes: true })
              if (!retry.rejected) applyMidBarBreak(retry.score)
            }}
          >
            Split and break
          </ToastAction>
        ) : undefined,
      })
      return
    }
    applyMidBarBreak(result.score)
  }

  // Second entry point to the same panel a barline click opens.
  const handleContextMeasureProperties = () => withValidTarget((t) => {
    setEditorState({ selectedMeasureIndex: t.measureIndex })
    setUiState({ panelMode: "measure" })
  })

  const contextTargetMeasureProperty = contextMenuTarget
    ? score.measureProperties[contextMenuTarget.measureIndex]
    : undefined

  const handleVoiceSelect = (id: string) => setEditorState({ activePart: id })

  const handleVoiceToggleVisibility = (id: string) => {
    setScore({
      ...score,
      parts: score.parts.map((p) => p.id === id ? { ...p, visible: !p.visible } : p),
    })
  }

  const handleVoiceAdd = () => {
    const result = addPart(score)
    setScore(result.score)
  }

  const handleVoiceRemove = (id: string) => {
    const result = removePart(score, id, editorState)
    setScore(result.score)
    setEditorState(result.editorState)
  }

  const handleVoiceRename = (id: string, name: string) => {
    setScore({
      ...score,
      parts: score.parts.map((p) => p.id === id ? { ...p, name } : p),
    })
  }

  const handleVoiceColorChange = (id: string, color: string) => {
    setScore({
      ...score,
      parts: score.parts.map((p) => p.id === id ? { ...p, color } : p),
    })
  }

  const handleVoiceReorder = (partId: string, toIndex: number) => {
    setScore(reorderParts(score, partId, toIndex).score)
  }

  const handleToggleHideEmptyVerses = (partId: string) => {
    setScore(toggleHideEmptyVerses(score, partId).score)
  }

  const handleToggleHideWhenEmpty = (partId: string) => {
    setScore(toggleHideWhenEmpty(score, partId).score)
  }

  const handleVerseAdd = (partId: string) => {
    const result = addVerse(score, partId)
    setScore(result.score)
    setEditorState({ activePart: partId, activeLyricLine: result.verseIndex })
  }

  const handleVerseRemove = (partId: string, verseIndex: number) => {
    const result = removeVerse(score, partId, verseIndex)
    setScore(result.score)
    const count = partById(result.score, partId)?.lyricLines.length ?? 0
    setEditorState({ activeLyricLine: Math.max(0, Math.min(editorState.activeLyricLine, count - 1)) })
  }

  const handleVerseMove = (partId: string, fromIndex: number, toIndex: number) => {
    const result = moveVerse(score, partId, fromIndex, toIndex)
    setScore(result.score)
    if (editorState.activePart === partId && editorState.activeLyricLine === fromIndex) {
      const count = partById(result.score, partId)?.lyricLines.length ?? 0
      setEditorState({ activeLyricLine: Math.max(0, Math.min(toIndex, count - 1)) })
    }
  }

  const handleVerseSelect = (partId: string, verseIndex: number) => {
    setEditorState({ activePart: partId, activeLyricLine: verseIndex })
  }

  const handleScoreChange = (patch: Partial<Score>) => {
    // A new score meter changes measure lengths: chords past a measure's new end go with it.
    setScore(dropChordsPastChangedLengths(score, { ...score, ...patch }))
  }

  const handleDisplaySettingsChange = (patch: Partial<ScoreDisplaySettings>) => {
    // Hiding chords while in chord mode: save the draft and leave the mode first.
    const left = patch.showChords === false && editorState.mode === "chord" ? enterMode(score, editorState, "select") : null
    if (left) setEditorState(left.editorStatePatch)
    const base = left?.score ?? score
    setScore({ ...base, displaySettings: { ...base.displaySettings, ...patch } })
  }

  const handleZoomChange = (zoom: number) => setUiState({ zoom })

  // Properties-panel note form dispatch (task 5.1) — same mutation vocabulary as the
  // toolbar (applyNoteEdit), translated from the panel's own property names.
  const handleNotePropertyChange = (property: string, value: unknown) => {
    switch (property) {
      case "duration":
        applyNoteEdit("duration", value)
        return
      case "octave": {
        const current = noteProperties?.octave ?? 0
        applyNoteEdit("octaveShift", (value as number) > current ? 1 : -1)
        return
      }
      case "accidental":
        applyNoteEdit("accidental", value)
        return
      case "articulations":
        applyNoteEdit("articulations", value)
        return
      case "tied":
        applyNoteEdit("tied", value)
        return
    }
  }

  // ── Slur handlers (M7.5 + slur-placement) ────────────────────────────────
  const selectedSlur = score.slurs.find((s) => s.id === editorState.selectedSlurId) ?? null

  const handleSlurDirectionChange = (direction: "above" | "below") => {
    if (!selectedSlur) return
    setScore(setSlurDirection(score, selectedSlur.id, direction).score)
  }

  const handleRemoveSlur = () => {
    if (!editorState.selectedSlurId) return
    setScore(removeSlurById(score, editorState.selectedSlurId).score)
    setEditorState({ selectedSlurId: null })
    setUiState({ panelMode: "none" })
  }

  // ── Measure panel handlers (barline click / "Measure properties…") ────────
  const selectedMeasureNav = editorState.selectedMeasureIndex !== null
    ? score.annotations.find(
        (a) => a.type === "navigation" && a.partId === null && a.measureIndex === editorState.selectedMeasureIndex,
      ) ?? null
    : null

  const handleToggleMeasureLineBreak = () => {
    if (editorState.selectedMeasureIndex === null) return
    setScore(toggleLineBreakAfterMeasure(score, editorState.selectedMeasureIndex).score)
  }
  const handleToggleMeasurePageBreak = () => {
    if (editorState.selectedMeasureIndex === null) return
    setScore(togglePageBreakAfterMeasure(score, editorState.selectedMeasureIndex).score)
  }
  const handleSetMeasureNavigation = (value: string) => {
    const mi = editorState.selectedMeasureIndex
    if (mi === null) return
    if (selectedMeasureNav) {
      setScore(updateAnnotation(score, selectedMeasureNav.id, { value }).score)
    } else {
      const result = createAnnotation(score, { partId: null, measureIndex: mi, noteId: null, type: "navigation", value, italic: false })
      setScore(result.score)
    }
  }
  const handleClearMeasureNavigation = () => {
    if (!selectedMeasureNav) return
    setScore(deleteAnnotation(score, selectedMeasureNav.id).score)
  }

  const handleSetMeasureRepeatStart = (value: boolean) => {
    if (editorState.selectedMeasureIndex === null) return
    setScore(setRepeatStart(score, editorState.selectedMeasureIndex, value).score)
  }
  const handleSetMeasureRepeatEnd = (value: boolean) => {
    if (editorState.selectedMeasureIndex === null) return
    setScore(setRepeatEnd(score, editorState.selectedMeasureIndex, value).score)
  }
  const handleSetMeasureRepetitionCount = (value: number | null) => {
    if (editorState.selectedMeasureIndex === null) return
    setScore(setRepetitionCount(score, editorState.selectedMeasureIndex, value).score)
  }
  // Resizes the bar's rests to match (end-first, start-first for bar 0); rejected if a note is in the way.
  const handleSetMeasurePartialLength = (length: { numerator: number; denominator: number } | null) => {
    if (editorState.selectedMeasureIndex === null) return
    const result = setMeasurePartialLength(score, editorState.selectedMeasureIndex, length)
    if ("rejected" in result) {
      toast({ title: "Can't change the bar length", description: result.detail, variant: "destructive" })
      return
    }
    setScore(result.score)
  }

  const handleSetMeasureBarline = (value: BarlineType) => {
    if (editorState.selectedMeasureIndex === null) return
    setScore(setBarlineEnd(score, editorState.selectedMeasureIndex, value).score)
  }

  // ── Volta handlers (v31) ──────────────────────────────────────────────────
  const selectedVolta = score.voltas.find((v) => v.id === editorState.selectedVoltaId) ?? null

  const handleVoltaTextChange = (text: string) => {
    if (!selectedVolta) return
    setScore(setVoltaText(score, selectedVolta.id, text).score)
  }
  const handleVoltaRangeChange = (startIndex: number, endIndex: number) => {
    if (!selectedVolta) return
    const result = setVoltaRange(score, selectedVolta.id, startIndex, endIndex)
    if (result.rejected) {
      toast({ title: "Can't update volta", description: "That range overlaps another volta or is inverted.", variant: "destructive" })
      return
    }
    setScore(result.score)
  }
  const handleRemoveVolta = () => {
    if (!editorState.selectedVoltaId) return
    setScore(removeVolta(score, editorState.selectedVoltaId).score)
    setEditorState({ selectedVoltaId: null })
    setUiState({ panelMode: "none" })
  }

  // Shared by the toolbar button and Ctrl+Shift+B (useKeyboardHandler.ts) via applyVoltaAction
  // so they can never disagree.
  const handleVoltaToggle = () => {
    const result = applyVoltaAction(score, resolveVoltaAction(score, editorState))
    switch (result.kind) {
      case "removed":
        setScore(result.score)
        setEditorState({ selectedVoltaId: null })
        setUiState({ panelMode: "none" })
        return
      case "added":
        setScore(result.score)
        setEditorState({ selectedVoltaId: result.voltaId })
        setUiState({ panelMode: "volta" })
        return
      case "rejected":
        toast({ title: "Can't create volta", description: "That range overlaps an existing volta.", variant: "destructive" })
        return
      case "none":
        return
    }
  }

  // ── Annotation handlers (M5) ──────────────────────────────────────────────
  const selectedAnnotation =
    score.annotations.find((a) => a.id === editorState.selectedAnnotationId) ?? null

  // Resolve the { partId, measureIndex, noteId } slot under the annotation cursor.
  const annotationSlot = (): { partId: string | null; measureIndex: number; noteId: string | null } | null => {
    const pos = editorState.cursorPosition
    if (editorState.mode !== "annotation" || !pos) return null
    const note = noteAtCursor(score, pos)
    const partId = editorState.annotationBand === "system" ? null : pos.partId
    return { partId, measureIndex: pos.measureIndex, noteId: note?.id ?? null }
  }

  const handlePlaceDynamic = (value: DynamicValue) => {
    const slot = annotationSlot()
    if (!slot) return
    const result = upsertDynamic(score, slot, value)
    setScore(result.score)
    setEditorState({ selectedAnnotationId: result.id })
    setUiState({ panelMode: "annotation" })
  }

  const handleAddTextAnnotation = (type: AnnotationType, value: string) => {
    const slot = annotationSlot()
    if (!slot) return
    // Plain text annotations default to italic (cresc., rit., etc. are conventionally italic).
    const result = createAnnotation(score, { ...slot, type, value, italic: type === "text" })
    setScore(result.score)
    setEditorState({ selectedAnnotationId: result.id })
    setUiState({ panelMode: "annotation" })
  }

  // Rehearsal mark at the annotation cursor's measure, whatever band the cursor is in.
  // A measure holds one mark: a second press selects the existing one.
  const handleAddRehearsalMark = () => {
    const pos = editorState.cursorPosition
    if (editorState.mode !== "annotation" || !pos) return
    const result = addRehearsalMark(score, pos.measureIndex)
    if (result.score !== score) setScore(result.score)
    setEditorState({ selectedAnnotationId: result.id })
    setUiState({ panelMode: "annotation" })
  }

  // Inserts a crescendo over the range selection, or the note under the cursor if no range.
  // No-op with neither. Direction switches later from the properties panel.
  const handleAddHairpin = () => {
    const slot = annotationSlot()
    if (!slot) return
    const pos = editorState.cursorPosition
    if (!pos) return
    const curNote = noteAtCursor(score, pos)
    const selection = editorState.selection
    const startNoteId = selection && selection.length > 0 ? selection[0] : curNote?.id
    const endNoteId = selection && selection.length > 0 ? selection[selection.length - 1] : curNote?.id
    if (!startNoteId || !endNoteId) return
    const result = createHairpin(score, slot.partId, slot.measureIndex, startNoteId, endNoteId, "cresc")
    if (!result.id) return
    setScore(result.score)
    setEditorState({ selectedAnnotationId: result.id })
    setUiState({ panelMode: "annotation" })
  }

  const handleAnnotationValueChange = (value: string) => {
    if (!selectedAnnotation) return
    setScore(updateAnnotation(score, selectedAnnotation.id, { value }).score)
  }

  const handleAnnotationItalicToggle = () => {
    if (!selectedAnnotation) return
    setScore(updateAnnotation(score, selectedAnnotation.id, { italic: !selectedAnnotation.italic }).score)
  }

  const handleAnnotationBoldToggle = () => {
    if (!selectedAnnotation) return
    setScore(updateAnnotation(score, selectedAnnotation.id, { bold: !selectedAnnotation.bold }).score)
  }

  const handleAnnotationDelete = () => {
    if (!selectedAnnotation) return
    setScore(deleteAnnotation(score, selectedAnnotation.id).score)
    setEditorState({ selectedAnnotationId: null })
  }

  const handleAnnotationReanchor = (
    annotationId: string,
    target: { partId: string | null; measureIndex: number; noteId: string | null },
  ) => {
    setScore(reanchorAnnotation(score, annotationId, target).score)
  }

  // ── Key change dialog (M5) ────────────────────────────────────────────────
  const keyChangeMeasureIndex = uiState.keyChangeMeasureIndex
  const currentKeyChange =
    keyChangeMeasureIndex !== null
      ? score.measureProperties[keyChangeMeasureIndex]?.keyChange ?? null
      : null

  const handleKeyChangeConfirm = (keyName: string, tonicMode: TonicMode, style: { italic: boolean; bold: boolean }) => {
    if (keyChangeMeasureIndex === null) return
    setScore(setMeasureKeyChange(score, keyChangeMeasureIndex, { key: keyName, tonicMode, ...style }).score)
    setUiState({ keyChangeDialogOpen: false, keyChangeMeasureIndex: null })
  }

  const handleKeyChangeClear = () => {
    if (keyChangeMeasureIndex === null) return
    setScore(setMeasureKeyChange(score, keyChangeMeasureIndex, null).score)
    setUiState({ keyChangeDialogOpen: false, keyChangeMeasureIndex: null })
  }

  // ── Time signature change dialog (M7.5-fix, spec §2.4/§4.3) ─────────────────
  const timeSignatureMeasureIndex = uiState.timeSignatureMeasureIndex
  const currentTimeSignatureChange =
    timeSignatureMeasureIndex !== null
      ? score.measureProperties[timeSignatureMeasureIndex]?.timeSignatureChange ?? null
      : null
  const effectiveTimeSignatureAtDialog =
    timeSignatureMeasureIndex !== null
      ? effectiveTimeSignatures(score)[timeSignatureMeasureIndex] ?? score.timeSignature
      : score.timeSignature

  const handleTimeSignatureConfirm = (ts: { numerator: number; denominator: number; italic: boolean; bold: boolean }) => {
    if (timeSignatureMeasureIndex === null) return
    setScore(setMeasureTimeSignatureChange(score, timeSignatureMeasureIndex, ts).score)
    setUiState({ timeSignatureDialogOpen: false, timeSignatureMeasureIndex: null })
  }

  const handleTimeSignatureClear = () => {
    if (timeSignatureMeasureIndex === null) return
    setScore(setMeasureTimeSignatureChange(score, timeSignatureMeasureIndex, null).score)
    setUiState({ timeSignatureDialogOpen: false, timeSignatureMeasureIndex: null })
  }

  const handleCreateScore = (settings: NewScoreSettings) => {
    const { score: newScore, parts } = createNewScore(score, settings)
    archiveCurrentScore()
    setScore(newScore)
    setEditorState({ activePart: parts[0]?.id ?? null, cursorPosition: null, selection: null, mode: "select" })
    setUiState({ newScoreDialogOpen: false, currentFilename: "" })
    setExportPrefs({})
  }

  const noteProperties = useMemo(() => {
    if (!selectedNoteId) return null
    for (const part of score.parts) {
      for (const measure of part.measures) {
        const note = measure.notes.find((n) => n.id === selectedNoteId)
        if (note) {
          // Octave / accidental = the cursor's voice line (empty line: none).
          const linePitch = voiceLinePitch(note, activeVoiceLine)
          return {
            type: note.type,
            degree: note.degree,
            duration: note.duration,
            octave: activeVoiceLine > 1 ? (linePitch?.octave ?? 0) : note.octave,
            accidental: activeVoiceLine > 1 ? (linePitch?.accidental ?? null) : note.accidental,
            articulations: note.articulations,
            tied: note.tied,
            voiceLine: activeVoiceLine,
            voiceLineCount: voiceLineCount(note),
            linePitches: [1, 2, 3].map((line) => voiceLinePitch(note, line)).filter((pitch) => pitch !== null),
          }
        }
      }
    }
    return null
  }, [selectedNoteId, score, activeVoiceLine])

  return (
    <div className="app-shell flex h-screen flex-col bg-background">
      <TopBar
        filename={uiState.currentFilename || score.title || "Untitled Score"}
        isDirty={uiState.isDirty}
        hasFile={uiState.currentFilename !== ""}
        recentScores={recentScores.entries}
        recentScoresUnavailable={recentScores.unavailable}
        onFileMenuOpen={() => { void recentScores.refresh() }}
        onOpenRecent={handleOpenRecentRequest}
        onRemoveRecent={(id) => { void recentScores.remove(id) }}
        onNewFile={handleNewFileRequest}
        onOpenFile={handleOpenFileRequest}
        onSaveFile={handleSaveFile}
        onExportPdf={() => window.print()}
        onExportMusicXml={() => setMusicXmlDialogOpen(true)}
        onImportMusicXml={handleImportMusicXmlRequest}
        onUndo={() => undo()}   /* zundo's undo/redo take an optional steps count — the click MouseEvent must not leak into it */
        onRedo={() => redo()}
        canUndo={canUndo}
        canRedo={canRedo}
        onShowShortcuts={() => setUiState({ shortcutsModalOpen: true })}
        onShowQuickGuide={() => setUiState({ quickGuideOpen: true })}
        onOpenSettings={() => setUiState({ panelMode: "score" })}
        viewMode={uiState.viewMode}
        onToggleViewMode={() => setUiState({ viewMode: uiState.viewMode === "page" ? "pageless" : "page" })}
      />

      <Toolbar
        activeDuration={editorState.activeDuration}
        onDurationChange={handleDurationChange}
        noteState={noteProperties}
        onVoiceLineSelect={handleVoiceLineSelect}
        onAccidentalToggle={handleAccidentalToggle}
        onOctaveUp={() => applyNoteEdit("octaveShift", 1)}
        onOctaveDown={() => applyNoteEdit("octaveShift", -1)}
        onArticulationToggle={handleArticulationToggle}
        onTieToggle={handleTieToggle}
        onSlurToggle={() => {
          const { selection, activePart } = editorState
          if (selection && selection.length >= 2 && activePart) {
            const result = toggleSlurOnSelection(score, selection, activePart)
            setScore(result.score)
          }
        }}
        isSlurActive={isSlurActive}
        editorMode={editorState.mode}
        onModeChange={(mode) => applyModeResult(enterMode(score, editorState, mode))}
        onPlaceDynamic={handlePlaceDynamic}
        onAddHairpin={handleAddHairpin}
        onAddTextAnnotation={handleAddTextAnnotation}
        onAddRehearsalMark={handleAddRehearsalMark}
        collapseState={collapseState}
        onCollapseToggle={handleCollapseToggle}
        voltaState={voltaState}
        onVoltaToggle={handleVoltaToggle}
      />

      <div className="editor-body flex min-w-0 flex-1 overflow-hidden">
        <VoicePanel
          parts={score.parts}
          activePartId={editorState.activePart ?? ""}
          activeLyricLine={editorState.activeLyricLine}
          onVoiceSelect={handleVoiceSelect}
          onVoiceToggleVisibility={handleVoiceToggleVisibility}
          onVoiceAdd={handleVoiceAdd}
          onVoiceRemove={handleVoiceRemove}
          onVoiceRename={handleVoiceRename}
          onVoiceColorChange={handleVoiceColorChange}
          onVoiceReorder={handleVoiceReorder}
          onToggleHideEmptyVerses={handleToggleHideEmptyVerses}
          onToggleHideWhenEmpty={handleToggleHideWhenEmpty}
          onExtractDivisi={handleExtractDivisiRequest}
          onVerseAdd={handleVerseAdd}
          onVerseRemove={handleVerseRemove}
          onVerseSelect={handleVerseSelect}
          onVerseMove={handleVerseMove}
          isCollapsed={uiState.leftPanelCollapsed}
          onToggleCollapse={() => setUiState({ leftPanelCollapsed: !uiState.leftPanelCollapsed })}
        />

        <ContextMenu>
          <ContextMenuTrigger className="contents">
            <ScoreCanvas
              score={score}
              plan={plan}
              isPrinting={isPrinting}
              displaySettings={score.displaySettings}
              zoom={uiState.zoom}
              viewMode={uiState.viewMode}
              selectedNoteId={selectedNoteId}
              editorState={editorState}
              onHit={handleCanvasHit}
              onAnnotationReanchor={handleAnnotationReanchor}
            />
          </ContextMenuTrigger>
          <ContextMenuContent>
            <ContextMenuItem disabled={!contextMenuTarget} onSelect={handleContextInsertAfter}>
              Insert measure after
            </ContextMenuItem>
            <ContextMenuItem disabled={!contextMenuTarget} onSelect={handleContextDelete}>
              Delete measure
            </ContextMenuItem>
            <ContextMenuItem disabled={!contextMenuTarget} onSelect={handleContextDuplicate}>
              Duplicate measure
            </ContextMenuItem>
            <ContextMenuSeparator />
            <ContextMenuItem disabled={!contextMenuTarget} onSelect={handleContextCollapseExpand}>
              {contextTargetMeasureProperty?.collapsed ? "Expand multi-rest" : "Collapse to multi-rest"}
            </ContextMenuItem>
            <ContextMenuItem disabled={!contextMenuTarget} onSelect={handleContextLineBreak}>
              {contextMenuTarget &&
              score.lineBreaks.includes(resolveLineBreakAfterMeasureStoredIndex(score, contextMenuTarget.measureIndex) ?? -1)
                ? "Remove line break"
                : "Force line break after this bar"}
            </ContextMenuItem>
            <ContextMenuItem disabled={!contextMenuTarget} onSelect={handleContextPageBreak}>
              {contextMenuTarget &&
              score.pageBreaks.includes(resolveLineBreakAfterMeasureStoredIndex(score, contextMenuTarget.measureIndex) ?? -1)
                ? "Remove page break"
                : "Force page break after this bar"}
            </ContextMenuItem>
            {midBarTarget && (
              <>
                <ContextMenuItem onSelect={() => handleContextMidBarBreak("line")}>
                  {midBarTarget.existing?.kind === "line" ? "Remove line break after this note" : "Force line break after this note"}
                </ContextMenuItem>
                <ContextMenuItem onSelect={() => handleContextMidBarBreak("page")}>
                  {midBarTarget.existing?.kind === "page" ? "Remove page break after this note" : "Force page break after this note"}
                </ContextMenuItem>
                {midBarTarget.existing && (
                  <ContextMenuSub>
                    <ContextMenuSubTrigger>Barline at this break</ContextMenuSubTrigger>
                    <ContextMenuSubContent>
                      <ContextMenuRadioGroup
                        value={midBarTarget.existing.barline}
                        onValueChange={(value) => setScore(setMidBarBreakBarline(score, midBarTarget.measureIndex, value as MidBarBreakBarline).score)}
                      >
                        {MID_BAR_BARLINE_OPTIONS.map(([value, label]) => (
                          <ContextMenuRadioItem key={value} value={value}>{label}</ContextMenuRadioItem>
                        ))}
                      </ContextMenuRadioGroup>
                    </ContextMenuSubContent>
                  </ContextMenuSub>
                )}
              </>
            )}
            <ContextMenuSeparator />
            <ContextMenuItem disabled={!contextMenuTarget} onSelect={handleContextMeasureProperties}>
              Measure properties…
            </ContextMenuItem>
          </ContextMenuContent>
        </ContextMenu>

        <PropertiesPanel
          mode={uiState.panelMode}
          score={score}
          zoom={uiState.zoom}
          noteProperties={noteProperties || undefined}
          onVoiceLineSelect={handleVoiceLineSelect}
          onVoiceLineRemove={handleVoiceLineRemove}
          onScoreChange={handleScoreChange}
          onDisplaySettingsChange={handleDisplaySettingsChange}
          onZoomChange={handleZoomChange}
          onNotePropertyChange={handleNotePropertyChange}
          selectedSlur={selectedSlur}
          onSlurDirectionChange={handleSlurDirectionChange}
          onRemoveSlur={handleRemoveSlur}
          selectedMeasureIndex={editorState.selectedMeasureIndex}
          measureHasLineBreak={
            editorState.selectedMeasureIndex !== null &&
            score.lineBreaks.includes(resolveLineBreakAfterMeasureStoredIndex(score, editorState.selectedMeasureIndex) ?? -1)
          }
          measurePageBreak={
            editorState.selectedMeasureIndex !== null &&
            score.pageBreaks.includes(resolveLineBreakAfterMeasureStoredIndex(score, editorState.selectedMeasureIndex) ?? -1)
          }
          measureNavigationValue={selectedMeasureNav?.value ?? null}
          onToggleMeasureLineBreak={handleToggleMeasureLineBreak}
          onToggleMeasurePageBreak={handleToggleMeasurePageBreak}
          onSetMeasureNavigation={handleSetMeasureNavigation}
          onClearMeasureNavigation={handleClearMeasureNavigation}
          measureProperty={
            editorState.selectedMeasureIndex !== null
              ? score.measureProperties[editorState.selectedMeasureIndex] ?? null
              : null
          }
          onSetMeasureRepeatStart={handleSetMeasureRepeatStart}
          onSetMeasureRepeatEnd={handleSetMeasureRepeatEnd}
          onSetMeasureRepetitionCount={handleSetMeasureRepetitionCount}
          onSetMeasureBarline={handleSetMeasureBarline}
          onSetMeasurePartialLength={handleSetMeasurePartialLength}
          selectedVolta={selectedVolta}
          onVoltaTextChange={handleVoltaTextChange}
          onVoltaRangeChange={handleVoltaRangeChange}
          onRemoveVolta={handleRemoveVolta}
          measureCount={score.measureProperties.length}
          selectedAnnotation={selectedAnnotation}
          onAnnotationValueChange={handleAnnotationValueChange}
          onAnnotationItalicToggle={handleAnnotationItalicToggle}
          onAnnotationBoldToggle={handleAnnotationBoldToggle}
          onAnnotationDelete={handleAnnotationDelete}
          isCollapsed={uiState.rightPanelCollapsed}
          onToggleCollapse={() => setUiState({ rightPanelCollapsed: !uiState.rightPanelCollapsed })}
        />
      </div>

      <KeyboardShortcutsModal
        open={uiState.shortcutsModalOpen}
        onOpenChange={(open) => setUiState({ shortcutsModalOpen: open })}
        onOpenQuickGuide={() => setUiState({ shortcutsModalOpen: false, quickGuideOpen: true })}
      />
      <QuickGuideDialog
        open={uiState.quickGuideOpen}
        onOpenChange={(open) => setUiState({ quickGuideOpen: open })}
        onOpenShortcuts={() => setUiState({ quickGuideOpen: false, shortcutsModalOpen: true })}
        onImportMusicXml={() => { setUiState({ quickGuideOpen: false }); handleImportMusicXmlRequest() }}
      />
      <NewScoreDialog
        open={uiState.newScoreDialogOpen}
        onOpenChange={(open) => setUiState({ newScoreDialogOpen: open })}
        onCreateScore={handleCreateScore}
        onImportMusicXml={() => { setUiState({ newScoreDialogOpen: false }); runReplaceAction({ kind: "importMusicXml" }) }}
      />
      <MusicXmlExportDialog
        open={musicXmlDialogOpen}
        onOpenChange={setMusicXmlDialogOpen}
        parts={score.parts.map((part) => ({ id: part.id, name: part.name, visible: part.visible }))}
        keyName={openingKeyName(score)}
        savedPrefs={readMusicXmlPrefs(exportPrefs)}
        onExport={handleExportMusicXml}
      />
      <KeyChangeDialog
        open={uiState.keyChangeDialogOpen}
        onOpenChange={(open) => setUiState({ keyChangeDialogOpen: open })}
        measureIndex={keyChangeMeasureIndex}
        barNumber={keyChangeMeasureIndex !== null ? displayBarNumber(score, keyChangeMeasureIndex) : null}
        currentKeyChange={currentKeyChange}
        effectiveTonicMode={keyChangeMeasureIndex !== null ? effectiveTonicMode(score, keyChangeMeasureIndex) : score.tonicMode}
        onConfirm={handleKeyChangeConfirm}
        onClear={handleKeyChangeClear}
      />
      <TimeSignatureDialog
        open={uiState.timeSignatureDialogOpen}
        onOpenChange={(open) => setUiState({ timeSignatureDialogOpen: open })}
        measureIndex={timeSignatureMeasureIndex}
        barNumber={timeSignatureMeasureIndex !== null ? displayBarNumber(score, timeSignatureMeasureIndex) : null}
        currentTimeSignatureChange={currentTimeSignatureChange}
        effectiveTimeSignature={effectiveTimeSignatureAtDialog}
        onConfirm={handleTimeSignatureConfirm}
        onClear={handleTimeSignatureClear}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept=".fonata,.notangka,.json"
        className="hidden"
        onChange={handleFileInputChange}
      />
      <input
        ref={importFileInputRef}
        type="file"
        accept=".mxl,.musicxml,.xml"
        className="hidden"
        onChange={handleImportFileChange}
      />
      <MusicXmlImportDialog
        open={pendingImport !== null}
        onOpenChange={(open) => { if (!open) setPendingImport(null) }}
        scan={pendingImport?.scan ?? null}
        onImport={handleImportConfirm}
      />
      <ConversionReportDialog
        open={importReport !== null}
        onOpenChange={(open) => { if (!open) setImportReport(null) }}
        summary={importReport?.summary ?? ""}
        lines={importReport?.lines ?? []}
      />
      <DivisiSplitHintDialog
        score={score}
        candidates={importReport === null && pendingImport === null ? pendingDivisiHint : null}
        onExtractNow={handleDivisiHintExtractNow}
        onNotNow={() => setPendingDivisiHint(null)}
      />
      <ExtractDivisiDialog
        score={score}
        request={extractDivisiQueue[0] ?? null}
        selectedBars={selectedBars}
        onClose={closeExtractDivisiDialog}
        onConfirm={handleExtractDivisiConfirm}
      />

      <AlertDialog
        open={pendingReplaceAction !== null}
        onOpenChange={(open) => { if (!open) setPendingReplaceAction(null) }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Download your changes first?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                <p>
                  Your changes to <span className="font-medium text-foreground">{score.title || "Untitled Score"}</span> are
                  kept in this browser, but they aren't in a file yet.
                </p>
                <p>
                  {pendingReplaceAction?.kind === "new"
                    ? "Starting a new score"
                    : pendingReplaceAction?.kind === "recent"
                      ? "Opening a recent score"
                      : pendingReplaceAction?.kind === "importMusicXml"
                        ? "Importing a MusicXML file"
                        : "Opening another file"}{" "}
                  replaces it here. A copy stays under File → Recent in this browser.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setPendingReplaceAction(null)}>Cancel</AlertDialogCancel>
            <Button variant="outline" onClick={() => handleReplaceDialogChoice(false)}>Continue without downloading</Button>
            <AlertDialogAction onClick={() => handleReplaceDialogChoice(true)}>Download first</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={uiState.validationWarningOpen}
        onOpenChange={(open) => { if (!open) handleCancelInvalidFile() }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>This file has some issues</AlertDialogTitle>
            <AlertDialogDescription>
              &ldquo;{pendingInvalidFile?.filename}&rdquo; doesn&apos;t fully match the expected score format.
              You can load it anyway, or cancel and keep the score you have open.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="max-h-48 list-disc overflow-y-auto rounded-md border border-border bg-muted/30 p-3 pl-8 text-sm text-muted-foreground">
            {pendingInvalidFile?.issues.map((issue, i) => <li key={i}>{issue}</li>)}
          </ul>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={handleCancelInvalidFile}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleLoadInvalidFileAnyway}>Load anyway</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={storageRecovery !== null}>
        <AlertDialogContent onEscapeKeyDown={(e) => e.preventDefault()}>
          <AlertDialogHeader>
            <AlertDialogTitle>Your saved score couldn&apos;t be fully loaded</AlertDialogTitle>
            <AlertDialogDescription>
              {storageRecovery?.reason} Nothing has been overwritten: a copy of the saved data is kept in this browser.
              Download it before you continue if you may want it back.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button variant="outline" onClick={handleDownloadRecoveryData}>Download raw data</Button>
            <Button variant="outline" onClick={handleRecoveryStartNew}>Start a new score</Button>
            {storageRecovery?.kind === "soft" && <Button onClick={handleRecoveryKeepEditing}>Keep editing</Button>}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <SoftKeyboardButton mode={editorState.mode} />
      <Toaster />
    </div>
  )
}
