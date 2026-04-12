"use client"

import { useState, useCallback, useEffect } from "react"
import { TopBar } from "@/components/editor/top-bar"
import { Toolbar } from "@/components/editor/toolbar"
import { VoicePanel } from "@/components/editor/voice-panel"
import { PropertiesPanel } from "@/components/editor/properties-panel"
import { ScoreCanvas } from "@/components/editor/score-canvas"
import { KeyboardShortcutsModal } from "@/components/editor/keyboard-shortcuts-modal"
import { NewScoreDialog, NewScoreSettings } from "@/components/editor/new-score-dialog"

// Types
type Duration = "whole" | "half" | "quarter" | "eighth" | "sixteenth" | "thirtysecond"
type Accidental = "sharp" | "flat" | "natural" | null
type ArticulationMark = "accent" | "staccato" | "fermata"
type Dynamic = "ppp" | "pp" | "p" | "mp" | "mf" | "f" | "ff" | "fff" | "cresc" | "decresc" | "rit" | "accel"

interface Note {
  id: string
  type: "note" | "rest"
  degree: 1 | 2 | 3 | 4 | 5 | 6 | 7 | null
  octave: number
  accidental: Accidental
  duration: Duration
  dotted: boolean
  tied: boolean
  articulationMarks: ArticulationMark[]
  textAbove?: string
  dynamic?: Dynamic
  slurStart?: boolean
  slurEnd?: boolean
  slurPosition?: "above" | "below"
  lyric?: string
  beat?: number
}

interface Measure {
  index: number
  notes: Note[]
  barlineEnd: "normal" | "double" | "final" | "repeatOpen" | "repeatClose"
  lineBreakAfter?: boolean
  pageBreakAfter?: boolean
  keyChange?: string
  timeChange?: string
}

interface Voice {
  id: string
  name: string
  measures: Measure[]
  visible: boolean
  color: string
  lyrics?: string[]
}

interface DisplaySettings {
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

interface ScoreSettings {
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
  displaySettings: DisplaySettings
}

// Helper to generate IDs
const generateId = () => Math.random().toString(36).substring(2, 11)

// Default voice colors
const voiceColors = {
  S: "var(--voice-soprano)",
  A: "var(--voice-alto)",
  T: "var(--voice-tenor)",
  B: "var(--voice-bass)",
  Dsc: "var(--voice-soprano)",
}

// Create demo score with comprehensive examples
const createDemoScore = (): { voices: Voice[]; settings: ScoreSettings } => {
  // Create a comprehensive demo showing all features
  const createNote = (
    degree: 1 | 2 | 3 | 4 | 5 | 6 | 7 | null,
    duration: Duration = "quarter",
    options: Partial<Note> = {}
  ): Note => ({
    id: generateId(),
    type: degree === null ? "rest" : "note",
    degree,
    octave: 0,
    accidental: null,
    duration,
    dotted: false,
    tied: false,
    articulationMarks: [],
    ...options,
  })

  // Soprano voice with all features demonstrated
  const sopranoMeasures: Measure[] = [
    // Measure 1: Quarter notes with dynamics
    {
      index: 0,
      notes: [
        createNote(5, "quarter", { dynamic: "p" }),
        createNote(1, "quarter", { octave: 1 }),
        createNote(3, "quarter"),
        createNote(5, "quarter"),
      ],
      barlineEnd: "normal",
    },
    // Measure 2: Eighth notes, dotted, tied - slur above
    {
      index: 1,
      notes: [
        createNote(1, "eighth", { octave: 1, slurStart: true, slurPosition: "above" }),
        createNote(3, "eighth", { slurEnd: true, slurPosition: "above" }),
        createNote(6, "half", { dotted: true, tied: true }),
      ],
      barlineEnd: "normal",
    },
    // Measure 3: Sixteenth notes, accidentals
    {
      index: 2,
      notes: [
        createNote(6, "quarter"), // tied from previous
        createNote(5, "sixteenth", { accidental: "sharp" }),
        createNote(5, "sixteenth"),
        createNote(4, "sixteenth", { accidental: "flat" }),
        createNote(3, "sixteenth"),
      ],
      barlineEnd: "normal",
    },
    // Measure 4: 32nd notes, articulations
    {
      index: 3,
      notes: [
        createNote(2, "thirtysecond", { articulationMarks: ["accent"] }),
        createNote(3, "thirtysecond"),
        createNote(4, "thirtysecond"),
        createNote(5, "thirtysecond"),
        createNote(1, "half", { octave: 1, articulationMarks: ["fermata"] }),
      ],
      barlineEnd: "double",
      lineBreakAfter: true,
    },
    // Measure 5: New line, dynamics cresc
    {
      index: 4,
      notes: [
        createNote(3, "quarter", { dynamic: "mf", textAbove: "unis." }),
        createNote(1, "eighth"),
        createNote(5, "eighth", { octave: -1 }),
        createNote(1, "quarter"),
        createNote(7, "quarter", { octave: -1, accidental: "natural" }),
      ],
      barlineEnd: "normal",
      keyChange: "Db",
    },
    // Measure 6: Rest, staccato
    {
      index: 5,
      notes: [
        createNote(null, "quarter"), // rest
        createNote(5, "quarter", { articulationMarks: ["staccato"] }),
        createNote(4, "quarter", { articulationMarks: ["staccato"] }),
        createNote(3, "quarter", { articulationMarks: ["staccato"] }),
      ],
      barlineEnd: "normal",
    },
    // Measure 7: Higher octave - slur below
    {
      index: 6,
      notes: [
        createNote(1, "half", { octave: 1, dynamic: "f" }),
        createNote(1, "quarter", { octave: 2, slurStart: true, slurPosition: "below" }),
        createNote(7, "quarter", { octave: 1, slurEnd: true, slurPosition: "below" }),
      ],
      barlineEnd: "normal",
    },
    // Measure 8: Final cadence
    {
      index: 7,
      notes: [
        createNote(1, "whole", { octave: 1, articulationMarks: ["fermata"], dynamic: "rit" }),
      ],
      barlineEnd: "final",
    },
  ]

  // Alto voice
  const altoMeasures: Measure[] = [
    {
      index: 0,
      notes: [
        createNote(3, "quarter", { dynamic: "p" }),
        createNote(5, "quarter"),
        createNote(1, "quarter", { octave: 1 }),
        createNote(3, "quarter"),
      ],
      barlineEnd: "normal",
    },
    {
      index: 1,
      notes: [
        createNote(5, "eighth"),
        createNote(1, "eighth", { octave: 1 }),
        createNote(3, "half", { dotted: true }),
      ],
      barlineEnd: "normal",
    },
    {
      index: 2,
      notes: [
        createNote(3, "quarter"),
        createNote(3, "sixteenth"),
        createNote(2, "sixteenth"),
        createNote(2, "sixteenth"),
        createNote(1, "sixteenth"),
      ],
      barlineEnd: "normal",
    },
    {
      index: 3,
      notes: [
        createNote(7, "thirtysecond", { octave: -1 }),
        createNote(1, "thirtysecond"),
        createNote(2, "thirtysecond"),
        createNote(3, "thirtysecond"),
        createNote(5, "half", { articulationMarks: ["fermata"] }),
      ],
      barlineEnd: "double",
      lineBreakAfter: true,
    },
    {
      index: 4,
      notes: [
        createNote(1, "quarter", { dynamic: "mf" }),
        createNote(7, "eighth", { octave: -1 }),
        createNote(3, "eighth"),
        createNote(5, "quarter"),
        createNote(5, "quarter"),
      ],
      barlineEnd: "normal",
    },
    {
      index: 5,
      notes: [
        createNote(null, "quarter"),
        createNote(3, "quarter", { articulationMarks: ["staccato"] }),
        createNote(2, "quarter", { articulationMarks: ["staccato"] }),
        createNote(1, "quarter", { articulationMarks: ["staccato"] }),
      ],
      barlineEnd: "normal",
    },
    {
      index: 6,
      notes: [
        createNote(5, "half", { dynamic: "f" }),
        createNote(5, "quarter"),
        createNote(5, "quarter"),
      ],
      barlineEnd: "normal",
    },
    {
      index: 7,
      notes: [
        createNote(5, "whole", { articulationMarks: ["fermata"] }),
      ],
      barlineEnd: "final",
    },
  ]

  // Tenor voice
  const tenorMeasures: Measure[] = [
    {
      index: 0,
      notes: [
        createNote(1, "quarter", { octave: -1, dynamic: "p" }),
        createNote(3, "quarter", { octave: -1 }),
        createNote(5, "quarter", { octave: -1 }),
        createNote(1, "quarter"),
      ],
      barlineEnd: "normal",
    },
    {
      index: 1,
      notes: [
        createNote(3, "eighth", { octave: -1 }),
        createNote(5, "eighth", { octave: -1 }),
        createNote(1, "half", { dotted: true }),
      ],
      barlineEnd: "normal",
    },
    {
      index: 2,
      notes: [
        createNote(1, "quarter"),
        createNote(1, "sixteenth"),
        createNote(7, "sixteenth", { octave: -1 }),
        createNote(6, "sixteenth", { octave: -1 }),
        createNote(5, "sixteenth", { octave: -1 }),
      ],
      barlineEnd: "normal",
    },
    {
      index: 3,
      notes: [
        createNote(4, "thirtysecond", { octave: -1 }),
        createNote(5, "thirtysecond", { octave: -1 }),
        createNote(6, "thirtysecond", { octave: -1 }),
        createNote(7, "thirtysecond", { octave: -1 }),
        createNote(3, "half", { articulationMarks: ["fermata"] }),
      ],
      barlineEnd: "double",
      lineBreakAfter: true,
    },
    {
      index: 4,
      notes: [
        createNote(5, "quarter", { octave: -1, dynamic: "mf" }),
        createNote(5, "eighth", { octave: -1 }),
        createNote(1, "eighth"),
        createNote(3, "quarter"),
        createNote(3, "quarter"),
      ],
      barlineEnd: "normal",
    },
    {
      index: 5,
      notes: [
        createNote(null, "quarter"),
        createNote(1, "quarter", { articulationMarks: ["staccato"] }),
        createNote(7, "quarter", { octave: -1, articulationMarks: ["staccato"] }),
        createNote(5, "quarter", { octave: -1, articulationMarks: ["staccato"] }),
      ],
      barlineEnd: "normal",
    },
    {
      index: 6,
      notes: [
        createNote(1, "half", { dynamic: "f" }),
        createNote(1, "quarter"),
        createNote(7, "quarter", { octave: -1 }),
      ],
      barlineEnd: "normal",
    },
    {
      index: 7,
      notes: [
        createNote(1, "whole", { articulationMarks: ["fermata"] }),
      ],
      barlineEnd: "final",
    },
  ]

  // Bass voice
  const bassMeasures: Measure[] = [
    {
      index: 0,
      notes: [
        createNote(1, "half", { octave: -1, dynamic: "p" }),
        createNote(5, "half", { octave: -2 }),
      ],
      barlineEnd: "normal",
    },
    {
      index: 1,
      notes: [
        createNote(1, "quarter", { octave: -1 }),
        createNote(5, "quarter", { octave: -2 }),
        createNote(1, "half", { octave: -1 }),
      ],
      barlineEnd: "normal",
    },
    {
      index: 2,
      notes: [
        createNote(4, "quarter", { octave: -1 }),
        createNote(4, "sixteenth", { octave: -1 }),
        createNote(3, "sixteenth", { octave: -1 }),
        createNote(2, "sixteenth", { octave: -1 }),
        createNote(1, "sixteenth", { octave: -1 }),
      ],
      barlineEnd: "normal",
    },
    {
      index: 3,
      notes: [
        createNote(5, "whole", { octave: -2, articulationMarks: ["fermata"] }),
      ],
      barlineEnd: "double",
      lineBreakAfter: true,
    },
    {
      index: 4,
      notes: [
        createNote(1, "quarter", { octave: -1, dynamic: "mf" }),
        createNote(1, "quarter", { octave: -1 }),
        createNote(1, "quarter", { octave: -1 }),
        createNote(1, "quarter", { octave: -1 }),
      ],
      barlineEnd: "normal",
    },
    {
      index: 5,
      notes: [
        createNote(null, "quarter"),
        createNote(5, "quarter", { octave: -2, articulationMarks: ["staccato"] }),
        createNote(5, "quarter", { octave: -2, articulationMarks: ["staccato"] }),
        createNote(5, "quarter", { octave: -2, articulationMarks: ["staccato"] }),
      ],
      barlineEnd: "normal",
    },
    {
      index: 6,
      notes: [
        createNote(5, "half", { octave: -2, dynamic: "f" }),
        createNote(5, "quarter", { octave: -2 }),
        createNote(5, "quarter", { octave: -2 }),
      ],
      barlineEnd: "normal",
    },
    {
      index: 7,
      notes: [
        createNote(1, "whole", { octave: -1, articulationMarks: ["fermata"] }),
      ],
      barlineEnd: "final",
    },
  ]

  // Lyrics for demo
  const lyrics = [
    "In-do-ne-sia",
    "ta-nah a-ir",
    "be-ta.",
    "Pu-sa-ka",
    "a-ba-di",
    "nan ja-ya.",
    "In-do-",
    "-ne-sia.",
  ]

  return {
    voices: [
      {
        id: generateId(),
        name: "S",
        measures: sopranoMeasures,
        visible: true,
        color: voiceColors.S,
        lyrics,
      },
      {
        id: generateId(),
        name: "A",
        measures: altoMeasures,
        visible: true,
        color: voiceColors.A,
      },
      {
        id: generateId(),
        name: "T",
        measures: tenorMeasures,
        visible: true,
        color: voiceColors.T,
      },
      {
        id: generateId(),
        name: "B",
        measures: bassMeasures,
        visible: true,
        color: voiceColors.B,
      },
    ],
    settings: {
      title: "Indonesia Pusaka",
      subtitle: "versi 2025",
      composer: "ISMAIL MARZUKI",
      composerLabel: "Composed by ISMAIL MARZUKI",
      arranger: "SATB & Piano by FERDIANT J. M.",
      lyricist: "Words by ISMAIL MARZUKI",
      key: "F",
      timeSignature: "4/4",
      tempoBpm: 62,
      tempoLabel: "",
      measuresPerRow: 4,
      showBarNumbers: true,
      footerText: "PS Efrata 1, GKI Kebonjati • Versi 11 August 2025, 13:47",
      displaySettings: {
        lineSpacing: 6,
        voiceRowHeight: 32,
        fontSize: 18,
        zoom: 1,
        marginLeft: 30,
        marginRight: 30,
        marginTop: 24,
        marginBottom: 24,
        voiceLabelWidth: 36,
      },
    },
  }
}

// Create default voices
const createDefaultVoices = (count: number): Voice[] => {
  const voiceNames = ["S", "A", "T", "B", "Dsc"]
  return Array.from({ length: count }, (_, i) => ({
    id: generateId(),
    name: voiceNames[i] || `V${i + 1}`,
    measures: createEmptyMeasures(8),
    visible: true,
    color: voiceColors[voiceNames[i] as keyof typeof voiceColors] || "var(--primary)",
  }))
}

// Create empty measures
const createEmptyMeasures = (count: number): Measure[] => {
  return Array.from({ length: count }, (_, i) => ({
    index: i,
    notes: [],
    barlineEnd: i === count - 1 ? "final" : "normal",
  }))
}

export default function NotAngkaEditor() {
  // State
  const [voices, setVoices] = useState<Voice[]>([])
  const [activeVoiceId, setActiveVoiceId] = useState<string>("")
  const [scoreSettings, setScoreSettings] = useState<ScoreSettings>({
    title: "",
    subtitle: "",
    composer: "",
    composerLabel: "",
    arranger: "",
    lyricist: "",
    key: "C",
    timeSignature: "4/4",
    tempoBpm: 120,
    tempoLabel: "",
    measuresPerRow: 4,
    showBarNumbers: true,
    footerText: "",
    displaySettings: {
      lineSpacing: 6,
      voiceRowHeight: 32,
      fontSize: 18,
      zoom: 1,
      marginLeft: 30,
      marginRight: 30,
      marginTop: 24,
      marginBottom: 24,
      voiceLabelWidth: 36,
    },
  })
  
  // Editor state
  const [activeDuration, setActiveDuration] = useState<Duration>("quarter")
  const [isDotted, setIsDotted] = useState(false)
  const [isTied, setIsTied] = useState(false)
  const [activeAccidental, setActiveAccidental] = useState<Accidental>(null)
  const [octaveShift, setOctaveShift] = useState(0)
  const [activeArticulations, setActiveArticulations] = useState<ArticulationMark[]>([])
  const [isSlurActive, setIsSlurActive] = useState(false)
  
  // Selection state
  const [cursorPosition, setCursorPosition] = useState<{
    voiceId: string
    measureIndex: number
    noteIndex: number
  } | null>(null)
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null)
  
  // Panel state
  const [leftPanelCollapsed, setLeftPanelCollapsed] = useState(false)
  const [rightPanelCollapsed, setRightPanelCollapsed] = useState(false)
  const [panelMode, setPanelMode] = useState<"score" | "note" | "slur" | "annotation">("score")
  
  // Modal state
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false)
  const [newScoreDialogOpen, setNewScoreDialogOpen] = useState(false)
  
  // Undo/redo state (simplified)
  const [canUndo, setCanUndo] = useState(false)
  const [canRedo, setCanRedo] = useState(false)
  
  // Initialize with demo score
  useEffect(() => {
    const { voices: demoVoices, settings } = createDemoScore()
    setVoices(demoVoices)
    setActiveVoiceId(demoVoices[0].id)
    setScoreSettings(settings)
  }, [])
  
  // Get selected note properties
  const getSelectedNoteProperties = useCallback(() => {
    if (!selectedNoteId) return null
    for (const voice of voices) {
      for (const measure of voice.measures) {
        const note = measure.notes.find((n) => n.id === selectedNoteId)
        if (note) {
          return {
            degree: note.degree,
            duration: note.duration,
            dotted: note.dotted,
            octave: note.octave,
            accidental: note.accidental,
            articulations: note.articulationMarks,
            tied: note.tied,
            inSlur: note.slurStart || note.slurEnd || false,
            textAbove: note.textAbove,
            dynamic: note.dynamic,
          }
        }
      }
    }
    return null
  }, [selectedNoteId, voices])
  
  // Handlers
  const handleNewFile = () => setNewScoreDialogOpen(true)
  const handleOpenFile = () => console.log("Open file")
  const handleSaveFile = () => console.log("Save file")
  const handleExportPdf = () => window.print()
  const handleExportMusicXml = () => console.log("Export MusicXML")
  const handleImportMusicXml = () => console.log("Import MusicXML")
  const handleUndo = () => console.log("Undo")
  const handleRedo = () => console.log("Redo")
  
  const handleCreateScore = (settings: NewScoreSettings) => {
    const newVoices = createDefaultVoices(settings.voiceCount)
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
  
  const handleDurationChange = (duration: Duration) => {
    setActiveDuration(duration)
    if (selectedNoteId) {
      setVoices((prev) =>
        prev.map((voice) => ({
          ...voice,
          measures: voice.measures.map((measure) => ({
            ...measure,
            notes: measure.notes.map((note) =>
              note.id === selectedNoteId ? { ...note, duration } : note
            ),
          })),
        }))
      )
    }
  }
  
  const handleArticulationToggle = (mark: ArticulationMark) => {
    setActiveArticulations((prev) =>
      prev.includes(mark) ? prev.filter((m) => m !== mark) : [...prev, mark]
    )
  }
  
  const handleNoteClick = (voiceId: string, measureIndex: number, noteId: string) => {
    setSelectedNoteId(noteId)
    setActiveVoiceId(voiceId)
    setPanelMode("note")
    
    const voice = voices.find((v) => v.id === voiceId)
    const measure = voice?.measures[measureIndex]
    const noteIndex = measure?.notes.findIndex((n) => n.id === noteId) ?? -1
    
    if (noteIndex >= 0) {
      setCursorPosition({ voiceId, measureIndex, noteIndex })
    }
  }
  
  const handleMeasureClick = (voiceId: string, measureIndex: number, position: number) => {
    setCursorPosition({ voiceId, measureIndex, noteIndex: position })
    setSelectedNoteId(null)
    setActiveVoiceId(voiceId)
    setPanelMode("score")
  }
  
  const handleCanvasClick = () => {
    setSelectedNoteId(null)
    setPanelMode("score")
  }
  
  const handleVoiceSelect = (id: string) => setActiveVoiceId(id)
  
  const handleVoiceToggleVisibility = (id: string) => {
    setVoices((prev) =>
      prev.map((v) => (v.id === id ? { ...v, visible: !v.visible } : v))
    )
  }
  
  const handleVoiceAdd = () => {
    const newVoice: Voice = {
      id: generateId(),
      name: `V${voices.length + 1}`,
      measures: createEmptyMeasures(voices[0]?.measures.length || 8),
      visible: true,
      color: "var(--primary)",
    }
    setVoices((prev) => [...prev, newVoice])
  }
  
  const handleVoiceRemove = (id: string) => {
    if (voices.length <= 1) return
    setVoices((prev) => prev.filter((v) => v.id !== id))
    if (activeVoiceId === id) {
      setActiveVoiceId(voices[0].id)
    }
  }
  
  const handleVoiceRename = (id: string, name: string) => {
    setVoices((prev) =>
      prev.map((v) => (v.id === id ? { ...v, name } : v))
    )
  }
  
  const handleVoiceReorder = (fromIndex: number, toIndex: number) => {
    setVoices((prev) => {
      const newVoices = [...prev]
      const [removed] = newVoices.splice(fromIndex, 1)
      newVoices.splice(toIndex, 0, removed)
      return newVoices
    })
  }
  
  const handleScoreSettingsChange = (settings: Partial<ScoreSettings>) => {
    setScoreSettings((prev) => ({ ...prev, ...settings }))
  }
  
  const handleDisplaySettingsChange = (settings: Partial<DisplaySettings>) => {
    setScoreSettings((prev) => ({
      ...prev,
      displaySettings: { ...prev.displaySettings, ...settings },
    }))
  }
  
  const handleNotePropertyChange = (property: string, value: any) => {
    if (!selectedNoteId) return
    setVoices((prev) =>
      prev.map((voice) => ({
        ...voice,
        measures: voice.measures.map((measure) => ({
          ...measure,
          notes: measure.notes.map((note) =>
            note.id === selectedNoteId
              ? { ...note, [property === "articulations" ? "articulationMarks" : property]: value }
              : note
          ),
        })),
      }))
    )
  }
  
  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "?" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault()
        setShortcutsModalOpen(true)
        return
      }
      
      // Duration shortcuts (without shift)
      if (!e.shiftKey && !e.ctrlKey && !e.metaKey) {
        switch (e.key) {
          case "1":
            e.preventDefault()
            handleDurationChange("whole")
            break
          case "2":
            e.preventDefault()
            handleDurationChange("half")
            break
          case "4":
            e.preventDefault()
            handleDurationChange("quarter")
            break
          case "8":
            e.preventDefault()
            handleDurationChange("eighth")
            break
          case "6":
            e.preventDefault()
            handleDurationChange("sixteenth")
            break
          case "3":
            e.preventDefault()
            handleDurationChange("thirtysecond")
            break
          case ".":
            e.preventDefault()
            setIsDotted((prev) => !prev)
            break
          case "-":
            e.preventDefault()
            setIsTied((prev) => !prev)
            break
        }
      }
    }
    
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [])
  
  const noteProperties = getSelectedNoteProperties()
  
  return (
    <div className="flex h-screen flex-col bg-background">
      {/* Top Bar */}
      <TopBar
        filename={scoreSettings.title || "Untitled Score"}
        onNewFile={handleNewFile}
        onOpenFile={handleOpenFile}
        onSaveFile={handleSaveFile}
        onExportPdf={handleExportPdf}
        onExportMusicXml={handleExportMusicXml}
        onImportMusicXml={handleImportMusicXml}
        onUndo={handleUndo}
        onRedo={handleRedo}
        canUndo={canUndo}
        canRedo={canRedo}
        onShowShortcuts={() => setShortcutsModalOpen(true)}
        onOpenSettings={() => console.log("Settings")}
      />
      
      {/* Toolbar */}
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
      
      {/* Main Content */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left Panel - Voice List */}
        <VoicePanel
          voices={voices}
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
        
        {/* Score Canvas */}
        <ScoreCanvas
          title={scoreSettings.title}
          subtitle={scoreSettings.subtitle}
          composer={scoreSettings.composer}
          composerLabel={scoreSettings.composerLabel}
          arranger={scoreSettings.arranger}
          lyricist={scoreSettings.lyricist}
          keySignature={scoreSettings.key}
          timeSignature={scoreSettings.timeSignature}
          tempo={{ bpm: scoreSettings.tempoBpm, label: scoreSettings.tempoLabel }}
          voices={voices}
          activeVoiceId={activeVoiceId}
          cursorPosition={cursorPosition}
          selectedNoteId={selectedNoteId}
          onNoteClick={handleNoteClick}
          onMeasureClick={handleMeasureClick}
          onCanvasClick={handleCanvasClick}
          measuresPerRow={scoreSettings.measuresPerRow}
          showBarNumbers={scoreSettings.showBarNumbers}
          displaySettings={scoreSettings.displaySettings}
          footerText={scoreSettings.footerText}
        />
        
        {/* Right Panel - Properties */}
        <PropertiesPanel
          mode={panelMode}
          scoreSettings={scoreSettings}
          noteProperties={noteProperties || undefined}
          onScoreSettingsChange={handleScoreSettingsChange}
          onDisplaySettingsChange={handleDisplaySettingsChange}
          onNotePropertyChange={handleNotePropertyChange}
          isCollapsed={rightPanelCollapsed}
          onToggleCollapse={() => setRightPanelCollapsed((prev) => !prev)}
        />
      </div>
      
      {/* Modals */}
      <KeyboardShortcutsModal
        open={shortcutsModalOpen}
        onOpenChange={setShortcutsModalOpen}
      />
      <NewScoreDialog
        open={newScoreDialogOpen}
        onOpenChange={setNewScoreDialogOpen}
        onCreateScore={handleCreateScore}
      />
    </div>
  )
}
