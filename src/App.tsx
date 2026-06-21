import { useCallback, useMemo } from "react"
import { TopBar } from "@/components/editor/top-bar"
import { Toolbar } from "@/components/editor/toolbar"
import { VoicePanel } from "@/components/editor/voice-panel"
import { PropertiesPanel } from "@/components/editor/properties-panel"
import { ScoreCanvas } from "@/src/components/editor/ScoreCanvas"
import { KeyboardShortcutsModal } from "@/components/editor/keyboard-shortcuts-modal"
import { NewScoreDialog, NewScoreSettings } from "@/components/editor/new-score-dialog"
import { KeyChangeDialog } from "@/components/editor/key-change-dialog"
import { useEditorStore, useTemporalStore } from "@/src/store/useEditorStore"
import { useKeyboardHandler } from "@/src/hooks/useKeyboardHandler"
import { nameToKeySignature } from "@/src/model/key-mapping"
import type { Part, Score, ScoreDisplaySettings, ArticulationMark, AnnotationType, DynamicValue, TonicMode } from "@/src/model"
import { createMeasure } from "@/src/model"
import {
  toggleSlurOnSelection, resolveNoteSequence, addVerse, removeVerse,
  upsertDynamic, createAnnotation, updateAnnotation, deleteAnnotation, setMeasureKeyChange,
} from "@/src/model/mutations"

const generateId = () => Math.random().toString(36).substring(2, 11)

const voiceColors: Record<string, string> = {
  S: "var(--voice-soprano)",
  A: "var(--voice-alto)",
  T: "var(--voice-tenor)",
  B: "var(--voice-bass)",
}

function createEmptyMeasures(
  count: number,
  timeSignature: { numerator: number; denominator: number } = { numerator: 4, denominator: 4 },
): ReturnType<typeof createMeasure>[] {
  return Array.from({ length: count }, (_, i) =>
    createMeasure(i, timeSignature, i === count - 1 ? "final" : "normal")
  )
}

export default function NotAngkaEditor() {
  const { score, editorState, uiState, setScore, setEditorState, setUiState } = useEditorStore()
  const { undo, redo, canUndo, canRedo } = useTemporalStore()

  useKeyboardHandler({ score, editorState, setScore, setEditorState, setUiState, undo, redo })

  const selectedNoteId = editorState.selection?.[0] ?? null

  // Slur button is active when all selected notes are inside an existing slur on activePart
  const isSlurActive = useMemo(() => {
    const { selection, activePart } = editorState
    if (!selection || selection.length < 2 || !activePart) return false
    return score.slurs.some((slur) => {
      if (slur.partId !== activePart) return false
      const seq = resolveNoteSequence(score, activePart, 1)
      const startIdx = seq.indexOf(slur.startNoteId)
      const endIdx = seq.indexOf(slur.endNoteId)
      if (startIdx < 0 || endIdx < 0) return false
      return selection.every((noteId) => {
        const idx = seq.indexOf(noteId)
        return idx >= startIdx && idx <= endIdx
      })
    })
  }, [editorState.selection, editorState.activePart, score.slurs, score])

  const handleDurationChange = (duration: typeof editorState.activeDuration) =>
    setEditorState({ activeDuration: duration })

  const handleArticulationToggle = (mark: ArticulationMark) => {
    const current = editorState.activeArticulations
    setEditorState({
      activeArticulations: current.includes(mark)
        ? current.filter((m) => m !== mark)
        : [...current, mark],
    })
  }

  const handleNoteClick = (partId: string, measureIndex: number, noteId: string) => {
    const part = score.parts.find((p) => p.id === partId)
    const measure = part?.measures[measureIndex]
    const noteIndex = measure?.notes.findIndex((n) => n.id === noteId) ?? -1
    setEditorState({
      selection: [noteId],
      activePart: partId,
      cursorPosition: noteIndex >= 0 ? { partId, measureIndex, noteIndex } : null,
    })
    setUiState({ panelMode: "note" })
  }

  const handleCanvasClick = () => {
    setEditorState({ selection: null })
    setUiState({ panelMode: "score" })
  }

  const handleVoiceSelect = (id: string) => setEditorState({ activePart: id })

  const handleVoiceToggleVisibility = (id: string) => {
    setScore({
      ...score,
      parts: score.parts.map((p) => p.id === id ? { ...p, visible: !p.visible } : p),
    })
  }

  const handleVoiceAdd = () => {
    const measureCount = score.parts[0]?.measures.length || 8
    const newPart: Part = {
      id: generateId(),
      name: `V${score.parts.length + 1}`,
      color: "var(--primary)",
      visible: true,
      measures: createEmptyMeasures(measureCount, score.timeSignature),
      lyricLines: [],
      sharedLyricsWith: null,
    }
    setScore({ ...score, parts: [...score.parts, newPart] })
  }

  const handleVoiceRemove = (id: string) => {
    if (score.parts.length <= 1) return
    const nextParts = score.parts.filter((p) => p.id !== id)
    setScore({ ...score, parts: nextParts })
    if (editorState.activePart === id) {
      setEditorState({ activePart: nextParts[0]?.id ?? null })
    }
  }

  const handleVoiceRename = (id: string, name: string) => {
    setScore({
      ...score,
      parts: score.parts.map((p) => p.id === id ? { ...p, name } : p),
    })
  }

  const handleVoiceReorder = (fromIndex: number, toIndex: number) => {
    const nextParts = [...score.parts]
    const [removed] = nextParts.splice(fromIndex, 1)
    nextParts.splice(toIndex, 0, removed)
    setScore({ ...score, parts: nextParts })
  }

  const handleVerseAdd = (partId: string) => {
    const result = addVerse(score, partId)
    setScore(result.score)
    setEditorState({ activePart: partId, activeLyricLine: result.verseIndex })
  }

  const handleVerseRemove = (partId: string, verseIndex: number) => {
    const result = removeVerse(score, partId, verseIndex)
    setScore(result.score)
    const count = result.score.parts.find((p) => p.id === partId)?.lyricLines.length ?? 0
    setEditorState({ activeLyricLine: Math.max(0, Math.min(editorState.activeLyricLine, count - 1)) })
  }

  const handleVerseSelect = (partId: string, verseIndex: number) => {
    setEditorState({ activePart: partId, activeLyricLine: verseIndex })
  }

  const handleScoreChange = (patch: Partial<Score>) => {
    setScore({ ...score, ...patch })
  }

  const handleDisplaySettingsChange = (patch: Partial<ScoreDisplaySettings>) => {
    setScore({ ...score, displaySettings: { ...score.displaySettings, ...patch } })
  }

  const handleZoomChange = (zoom: number) => setUiState({ zoom })

  const handleNotePropertyChange = (_property: string, _value: unknown) => {
    // M2b+: implement note mutations through canonical model
  }

  // ── Annotation handlers (M5) ──────────────────────────────────────────────
  const selectedAnnotation =
    score.annotations.find((a) => a.id === editorState.selectedAnnotationId) ?? null

  // Resolve the { partId, measureIndex, noteId } slot under the annotation cursor.
  const annotationSlot = (): { partId: string | null; measureIndex: number; noteId: string | null } | null => {
    const pos = editorState.cursorPosition
    if (editorState.mode !== "annotation" || !pos) return null
    const note = score.parts.find((p) => p.id === pos.partId)?.measures[pos.measureIndex]?.notes[pos.noteIndex]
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
    const result = createAnnotation(score, { ...slot, type, value, italic: false })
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

  const handleAnnotationDelete = () => {
    if (!selectedAnnotation) return
    setScore(deleteAnnotation(score, selectedAnnotation.id).score)
    setEditorState({ selectedAnnotationId: null })
  }

  // ── Key change dialog (M5) ────────────────────────────────────────────────
  const keyChangeMeasureIndex = uiState.keyChangeMeasureIndex
  const currentKeyChange =
    keyChangeMeasureIndex !== null
      ? score.parts[0]?.measures[keyChangeMeasureIndex]?.keyChange ?? null
      : null

  const handleKeyChangeConfirm = (keyName: string, tonicMode: TonicMode) => {
    if (keyChangeMeasureIndex === null) return
    let next = setMeasureKeyChange(score, keyChangeMeasureIndex, keyName).score
    if (tonicMode !== score.tonicMode) next = { ...next, tonicMode }
    setScore(next)
    setUiState({ keyChangeDialogOpen: false, keyChangeMeasureIndex: null })
  }

  const handleKeyChangeClear = () => {
    if (keyChangeMeasureIndex === null) return
    setScore(setMeasureKeyChange(score, keyChangeMeasureIndex, null).score)
    setUiState({ keyChangeDialogOpen: false, keyChangeMeasureIndex: null })
  }

  const handleCreateScore = (settings: NewScoreSettings) => {
    const measureCount = 8
    const partNames = ["S", "A", "T", "B", "Dsc"]
    const [numerator, denominator] = settings.timeSignature.split("/").map(Number)
    const parts: Part[] = Array.from({ length: settings.voiceCount }, (_, i) => {
      const name = partNames[i] || `V${i + 1}`
      return {
        id: generateId(),
        name,
        color: voiceColors[name] || "var(--primary)",
        visible: true,
        measures: createEmptyMeasures(measureCount, { numerator, denominator }),
        lyricLines: [],
        sharedLyricsWith: null,
      }
    })
    setScore({
      ...score,
      title: settings.title,
      composer: settings.composer,
      keySignature: nameToKeySignature(settings.key),
      timeSignature: { numerator, denominator },
      tempo: { ...score.tempo, bpm: settings.tempoBpm },
      parts,
      updatedAt: new Date().toISOString(),
    })
    setEditorState({ activePart: parts[0]?.id ?? null, cursorPosition: null, selection: null, mode: "select" })
    setUiState({ newScoreDialogOpen: false })
  }

  const noteProperties = useCallback(() => {
    if (!selectedNoteId) return null
    for (const part of score.parts) {
      for (const measure of part.measures) {
        const note = measure.notes.find((n) => n.id === selectedNoteId)
        if (note) {
          return {
            degree: note.degree,
            duration: note.duration,
            octave: note.octave,
            accidental: note.accidental,
            articulations: note.articulations,
            tied: note.tied,
            textAbove: undefined as string | undefined,
            dynamic: undefined as string | undefined,
          }
        }
      }
    }
    return null
  }, [selectedNoteId, score])()

  return (
    <div className="flex h-screen flex-col bg-background">
      <TopBar
        filename={score.title || "Untitled Score"}
        onNewFile={() => setUiState({ newScoreDialogOpen: true })}
        onOpenFile={() => {}}
        onSaveFile={() => {}}
        onExportPdf={() => window.print()}
        onExportMusicXml={() => {}}
        onImportMusicXml={() => {}}
        onUndo={undo}
        onRedo={redo}
        canUndo={canUndo}
        canRedo={canRedo}
        onShowShortcuts={() => setUiState({ shortcutsModalOpen: true })}
        onOpenSettings={() => {}}
      />

      <Toolbar
        activeDuration={editorState.activeDuration}
        onDurationChange={handleDurationChange}
        onDot={() => {}}
        onTie={() => {}}
        tieActive={false}
        activeAccidental={editorState.activeAccidental}
        onAccidentalChange={(accidental) => setEditorState({ activeAccidental: accidental })}
        octaveShift={editorState.activeOctaveShift}
        onOctaveUp={() => setEditorState({ activeOctaveShift: Math.min(editorState.activeOctaveShift + 1, 2) })}
        onOctaveDown={() => setEditorState({ activeOctaveShift: Math.max(editorState.activeOctaveShift - 1, -2) })}
        activeArticulations={editorState.activeArticulations}
        onArticulationToggle={handleArticulationToggle}
        onSlurToggle={() => {
          const { selection, activePart } = editorState
          if (selection && selection.length >= 2 && activePart) {
            const result = toggleSlurOnSelection(score, selection, activePart)
            setScore(result.score)
          }
        }}
        isSlurActive={isSlurActive}
        annotationMode={editorState.mode === "annotation"}
        onPlaceDynamic={handlePlaceDynamic}
        onAddTextAnnotation={handleAddTextAnnotation}
      />

      <div className="flex flex-1 overflow-hidden">
        <VoicePanel
          parts={score.parts}
          activePartId={editorState.activePart ?? ""}
          activeLyricLine={editorState.activeLyricLine}
          onVoiceSelect={handleVoiceSelect}
          onVoiceToggleVisibility={handleVoiceToggleVisibility}
          onVoiceAdd={handleVoiceAdd}
          onVoiceRemove={handleVoiceRemove}
          onVoiceRename={handleVoiceRename}
          onVoiceReorder={handleVoiceReorder}
          onVerseAdd={handleVerseAdd}
          onVerseRemove={handleVerseRemove}
          onVerseSelect={handleVerseSelect}
          isCollapsed={uiState.leftPanelCollapsed}
          onToggleCollapse={() => setUiState({ leftPanelCollapsed: !uiState.leftPanelCollapsed })}
        />

        <ScoreCanvas
          score={score}
          displaySettings={score.displaySettings}
          zoom={uiState.zoom}
          selectedNoteId={selectedNoteId}
          editorState={editorState}
          onNoteClick={handleNoteClick}
        />

        <PropertiesPanel
          mode={uiState.panelMode}
          score={score}
          zoom={uiState.zoom}
          noteProperties={noteProperties || undefined}
          onScoreChange={handleScoreChange}
          onDisplaySettingsChange={handleDisplaySettingsChange}
          onZoomChange={handleZoomChange}
          onNotePropertyChange={handleNotePropertyChange}
          selectedAnnotation={selectedAnnotation}
          onAnnotationValueChange={handleAnnotationValueChange}
          onAnnotationItalicToggle={handleAnnotationItalicToggle}
          onAnnotationDelete={handleAnnotationDelete}
          isCollapsed={uiState.rightPanelCollapsed}
          onToggleCollapse={() => setUiState({ rightPanelCollapsed: !uiState.rightPanelCollapsed })}
        />
      </div>

      <KeyboardShortcutsModal
        open={uiState.shortcutsModalOpen}
        onOpenChange={(open) => setUiState({ shortcutsModalOpen: open })}
      />
      <NewScoreDialog
        open={uiState.newScoreDialogOpen}
        onOpenChange={(open) => setUiState({ newScoreDialogOpen: open })}
        onCreateScore={handleCreateScore}
      />
      <KeyChangeDialog
        open={uiState.keyChangeDialogOpen}
        onOpenChange={(open) => setUiState({ keyChangeDialogOpen: open })}
        measureIndex={keyChangeMeasureIndex}
        currentKeyChange={currentKeyChange}
        tonicMode={score.tonicMode}
        onConfirm={handleKeyChangeConfirm}
        onClear={handleKeyChangeClear}
      />
    </div>
  )
}
