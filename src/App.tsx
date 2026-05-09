import { useState, useCallback, useEffect } from "react"
import { TopBar } from "@/components/editor/top-bar"
import { Toolbar } from "@/components/editor/toolbar"
import { VoicePanel } from "@/components/editor/voice-panel"
import { PropertiesPanel } from "@/components/editor/properties-panel"
import { ScoreCanvas } from "@/src/components/editor/ScoreCanvas"
import { KeyboardShortcutsModal } from "@/components/editor/keyboard-shortcuts-modal"
import { NewScoreDialog, NewScoreSettings } from "@/components/editor/new-score-dialog"
import { DEMO_SCORE } from "@/src/model/demo-score"
import { DEFAULT_DISPLAY_SETTINGS } from "@/src/model/constants"
import type { Score, Part, Duration, Accidental, ArticulationMark } from "@/src/model"

// Legacy shape kept for panels/toolbar that haven't been migrated to canonical model yet
type LegacyVoice = {
  id: string
  name: string
  measures: unknown[]
  visible: boolean
  color: string
  lyrics?: string[]
}

type LegacyScoreSettings = {
  title: string
  subtitle: string
  composer: string
  composerLabel: string
  arranger: string
  lyricist: string
  key: string
  timeSignature: string
  tempoBpm: number
  tempoLabel: string
  measuresPerRow: number
  showBarNumbers: boolean
  footerText: string
  displaySettings: {
    lineSpacing: number
    voiceRowHeight: number
    fontSize: number
    zoom: number
    marginLeft: number
    marginRight: number
    marginTop: number
    marginBottom: number
    voiceLabelWidth: number
  }
}

const generateId = () => Math.random().toString(36).substring(2, 11)

const voiceColors: Record<string, string> = {
  S: "var(--voice-soprano)",
  A: "var(--voice-alto)",
  T: "var(--voice-tenor)",
  B: "var(--voice-bass)",
}

const createEmptyMeasures = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    index: i,
    notes: [],
    barlineEnd: i === count - 1 ? "final" : "normal",
  }))

const createDefaultLegacyVoices = (count: number): LegacyVoice[] => {
  const names = ["S", "A", "T", "B", "Dsc"]
  return Array.from({ length: count }, (_, i) => ({
    id: generateId(),
    name: names[i] || `V${i + 1}`,
    measures: createEmptyMeasures(8),
    visible: true,
    color: voiceColors[names[i]] || "var(--primary)",
  }))
}

function demoScoreToLegacyVoices(score: Score): LegacyVoice[] {
  return score.parts.map((part) => ({
    id: part.id,
    name: part.name,
    measures: part.measures as unknown[],
    visible: part.visible,
    color: part.color,
  }))
}

function scoreToLegacySettings(score: Score): LegacyScoreSettings {
  const { displaySettings } = score
  return {
    title: score.title,
    subtitle: score.subtitle ?? "",
    composer: score.composer ?? "",
    composerLabel: score.composerLabel ?? "",
    arranger: score.arranger ?? "",
    lyricist: score.lyricist ?? "",
    key: "C",
    timeSignature: `${score.timeSignature.numerator}/${score.timeSignature.denominator}`,
    tempoBpm: score.tempo.bpm,
    tempoLabel: score.tempo.label ?? "",
    measuresPerRow: score.measuresPerRow,
    showBarNumbers: true,
    footerText: score.footerText ?? "",
    displaySettings: {
      lineSpacing: displaySettings.lineSpacing,
      voiceRowHeight: displaySettings.voiceRowHeight,
      fontSize: displaySettings.fontSize,
      zoom: 1,
      marginLeft: displaySettings.margins.left,
      marginRight: displaySettings.margins.right,
      marginTop: displaySettings.margins.top,
      marginBottom: displaySettings.margins.bottom,
      voiceLabelWidth: displaySettings.voiceLabelWidth,
    },
  }
}

export default function NotAngkaEditor() {
  const [score, setScore] = useState<Score>(DEMO_SCORE)
  const [zoom, setZoom] = useState(1.0)

  // Legacy state for panels/toolbar (not yet migrated to canonical model)
  const [voices, setVoices] = useState<LegacyVoice[]>([])
  const [activeVoiceId, setActiveVoiceId] = useState<string>("")
  const [scoreSettings, setScoreSettings] = useState<LegacyScoreSettings>(scoreToLegacySettings(DEMO_SCORE))

  const [activeDuration, setActiveDuration] = useState<Duration>("quarter")
  const [isDotted, setIsDotted] = useState(false)
  const [isTied, setIsTied] = useState(false)
  const [activeAccidental, setActiveAccidental] = useState<Accidental | null>(null)
  const [octaveShift, setOctaveShift] = useState(0)
  const [activeArticulations, setActiveArticulations] = useState<ArticulationMark[]>([])
  const [isSlurActive, setIsSlurActive] = useState(false)

  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null)
  const [cursorPosition, setCursorPosition] = useState<{
    partId: string; measureIndex: number; noteIndex: number
  } | null>(null)

  const [leftPanelCollapsed, setLeftPanelCollapsed] = useState(false)
  const [rightPanelCollapsed, setRightPanelCollapsed] = useState(false)
  const [panelMode, setPanelMode] = useState<"score" | "note" | "slur" | "annotation">("score")

  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false)
  const [newScoreDialogOpen, setNewScoreDialogOpen] = useState(false)

  const [canUndo] = useState(false)
  const [canRedo] = useState(false)

  useEffect(() => {
    const legacyVoices = demoScoreToLegacyVoices(DEMO_SCORE)
    setVoices(legacyVoices)
    setActiveVoiceId(legacyVoices[0]?.id ?? "")
  }, [])

  const handleDurationChange = (duration: Duration) => setActiveDuration(duration)

  const handleArticulationToggle = (mark: ArticulationMark) => {
    setActiveArticulations((prev) =>
      prev.includes(mark) ? prev.filter((m) => m !== mark) : [...prev, mark]
    )
  }

  const handleNoteClick = (partId: string, measureIndex: number, noteId: string) => {
    setSelectedNoteId(noteId)
    setActiveVoiceId(partId)
    setPanelMode("note")
    const part = score.parts.find((p) => p.id === partId)
    const measure = part?.measures[measureIndex]
    const noteIndex = measure?.notes.findIndex((n) => n.id === noteId) ?? -1
    if (noteIndex >= 0) setCursorPosition({ partId, measureIndex, noteIndex })
  }

  const handleCanvasClick = () => {
    setSelectedNoteId(null)
    setPanelMode("score")
  }

  const handleVoiceSelect = (id: string) => setActiveVoiceId(id)

  const handleVoiceToggleVisibility = (id: string) => {
    setScore((prev) => ({
      ...prev,
      parts: prev.parts.map((p) => p.id === id ? { ...p, visible: !p.visible } : p),
    }))
    setVoices((prev) => prev.map((v) => v.id === id ? { ...v, visible: !v.visible } : v))
  }

  const handleVoiceAdd = () => {
    const newLegacy: LegacyVoice = {
      id: generateId(),
      name: `V${voices.length + 1}`,
      measures: createEmptyMeasures(score.parts[0]?.measures.length || 8),
      visible: true,
      color: "var(--primary)",
    }
    setVoices((prev) => [...prev, newLegacy])
  }

  const handleVoiceRemove = (id: string) => {
    if (voices.length <= 1) return
    setVoices((prev) => prev.filter((v) => v.id !== id))
    if (activeVoiceId === id) setActiveVoiceId(voices[0].id)
  }

  const handleVoiceRename = (id: string, name: string) => {
    setVoices((prev) => prev.map((v) => v.id === id ? { ...v, name } : v))
    setScore((prev) => ({
      ...prev,
      parts: prev.parts.map((p) => p.id === id ? { ...p, name } : p),
    }))
  }

  const handleVoiceReorder = (fromIndex: number, toIndex: number) => {
    setVoices((prev) => {
      const next = [...prev]
      const [removed] = next.splice(fromIndex, 1)
      next.splice(toIndex, 0, removed)
      return next
    })
  }

  const handleScoreSettingsChange = (settings: Partial<LegacyScoreSettings>) => {
    setScoreSettings((prev) => ({ ...prev, ...settings }))
  }

  const handleDisplaySettingsChange = (settings: Partial<LegacyScoreSettings["displaySettings"]>) => {
    setScoreSettings((prev) => ({
      ...prev,
      displaySettings: { ...prev.displaySettings, ...settings },
    }))
    if (settings.zoom !== undefined) setZoom(settings.zoom)
  }

  const handleNotePropertyChange = (_property: string, _value: unknown) => {
    // M2+: implement note mutations through canonical model
  }

  const handleCreateScore = (settings: NewScoreSettings) => {
    const newVoices = createDefaultLegacyVoices(settings.voiceCount)
    setVoices(newVoices)
    setActiveVoiceId(newVoices[0].id)
    setScoreSettings((prev) => ({
      ...prev,
      title: settings.title,
      composer: settings.composer,
      key: settings.key,
      timeSignature: settings.timeSignature,
      tempoBpm: settings.tempoBpm,
    }))
    setNewScoreDialogOpen(false)
  }

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "?" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault()
        setShortcutsModalOpen(true)
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [])

  // Build the note properties shape expected by PropertiesPanel
  const noteProperties = useCallback(() => {
    if (!selectedNoteId) return null
    for (const part of score.parts) {
      for (const measure of part.measures) {
        const note = measure.notes.find((n) => n.id === selectedNoteId)
        if (note) {
          return {
            degree: note.degree,
            duration: note.duration,
            dotted: false,
            octave: note.octave,
            accidental: note.accidental,
            articulations: note.articulations,
            tied: note.tied,
            inSlur: false,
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
        filename={scoreSettings.title || "Untitled Score"}
        onNewFile={() => setNewScoreDialogOpen(true)}
        onOpenFile={() => {}}
        onSaveFile={() => {}}
        onExportPdf={() => window.print()}
        onExportMusicXml={() => {}}
        onImportMusicXml={() => {}}
        onUndo={() => {}}
        onRedo={() => {}}
        canUndo={canUndo}
        canRedo={canRedo}
        onShowShortcuts={() => setShortcutsModalOpen(true)}
        onOpenSettings={() => {}}
      />

      <Toolbar
        activeDuration={activeDuration}
        onDurationChange={handleDurationChange}
        isDotted={isDotted}
        onDottedToggle={() => setIsDotted((prev) => !prev)}
        isTied={isTied}
        onTiedToggle={() => setIsTied((prev) => !prev)}
        activeAccidental={activeAccidental}
        onAccidentalChange={setActiveAccidental}
        octaveShift={octaveShift}
        onOctaveUp={() => setOctaveShift((prev) => Math.min(prev + 1, 2))}
        onOctaveDown={() => setOctaveShift((prev) => Math.max(prev - 1, -2))}
        activeArticulations={activeArticulations}
        onArticulationToggle={handleArticulationToggle}
        onSlurToggle={() => setIsSlurActive((prev) => !prev)}
        isSlurActive={isSlurActive}
      />

      <div className="flex flex-1 overflow-hidden">
        <VoicePanel
          voices={voices as Parameters<typeof VoicePanel>[0]["voices"]}
          activeVoiceId={activeVoiceId}
          onVoiceSelect={handleVoiceSelect}
          onVoiceToggleVisibility={handleVoiceToggleVisibility}
          onVoiceAdd={handleVoiceAdd}
          onVoiceRemove={handleVoiceRemove}
          onVoiceRename={handleVoiceRename}
          onVoiceReorder={handleVoiceReorder}
          isCollapsed={leftPanelCollapsed}
          onToggleCollapse={() => setLeftPanelCollapsed((prev) => !prev)}
        />

        <ScoreCanvas
          score={score}
          displaySettings={score.displaySettings}
          zoom={zoom}
          selectedNoteId={selectedNoteId}
          cursorPosition={cursorPosition}
          onNoteClick={handleNoteClick}
        />

        <PropertiesPanel
          mode={panelMode}
          scoreSettings={scoreSettings as Parameters<typeof PropertiesPanel>[0]["scoreSettings"]}
          noteProperties={noteProperties || undefined}
          onScoreSettingsChange={handleScoreSettingsChange as Parameters<typeof PropertiesPanel>[0]["onScoreSettingsChange"]}
          onDisplaySettingsChange={handleDisplaySettingsChange as Parameters<typeof PropertiesPanel>[0]["onDisplaySettingsChange"]}
          onNotePropertyChange={handleNotePropertyChange}
          isCollapsed={rightPanelCollapsed}
          onToggleCollapse={() => setRightPanelCollapsed((prev) => !prev)}
        />
      </div>

      <KeyboardShortcutsModal open={shortcutsModalOpen} onOpenChange={setShortcutsModalOpen} />
      <NewScoreDialog
        open={newScoreDialogOpen}
        onOpenChange={setNewScoreDialogOpen}
        onCreateScore={handleCreateScore}
      />
    </div>
  )
}
