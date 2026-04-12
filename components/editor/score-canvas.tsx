"use client"

import { useRef, useMemo } from "react"

// Types
interface Note {
  id: string
  type: "note" | "rest"
  degree: 1 | 2 | 3 | 4 | 5 | 6 | 7 | null
  octave: number
  accidental: "sharp" | "flat" | "natural" | null
  duration: "whole" | "half" | "quarter" | "eighth" | "sixteenth" | "thirtysecond"
  dotted: boolean
  tied: boolean
  articulationMarks: ("accent" | "staccato" | "fermata")[]
  textAbove?: string
  dynamic?: "ppp" | "pp" | "p" | "mp" | "mf" | "f" | "ff" | "fff" | "cresc" | "decresc" | "rit" | "accel"
  slurStart?: boolean
  slurEnd?: boolean
  slurPosition?: "above" | "below"
  lyric?: string
  beat?: number // 0-indexed beat position for alignment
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

interface ScoreCanvasProps {
  title: string
  subtitle: string
  composer: string
  composerLabel?: string
  arranger?: string
  lyricist?: string
  keySignature: string
  timeSignature: string
  tempo: { bpm: number; label: string }
  voices: Voice[]
  activeVoiceId: string
  cursorPosition: { voiceId: string; measureIndex: number; noteIndex: number } | null
  selectedNoteId: string | null
  onNoteClick: (voiceId: string, measureIndex: number, noteId: string) => void
  onMeasureClick: (voiceId: string, measureIndex: number, position: number) => void
  onCanvasClick: () => void
  measuresPerRow: number
  showBarNumbers: boolean
  displaySettings?: Partial<DisplaySettings>
  footerText?: string
}

const defaultDisplaySettings: DisplaySettings = {
  lineSpacing: 6,
  voiceRowHeight: 32,
  fontSize: 18,
  zoom: 1,
  marginLeft: 30,
  marginRight: 30,
  marginTop: 24,
  marginBottom: 24,
  voiceLabelWidth: 36,
}

// Helper: Get duration value in beats (quarter note = 1)
function getDurationBeats(duration: string, dotted: boolean): number {
  const base = {
    whole: 4,
    half: 2,
    quarter: 1,
    eighth: 0.5,
    sixteenth: 0.25,
    thirtysecond: 0.125,
  }[duration] || 1
  return dotted ? base * 1.5 : base
}

// Helper: Calculate space needed above a note (for modifiers)
function getSpaceAbove(note: Note, fontSize: number): number {
  let space = 0
  // Octave dots above
  if (note.octave > 0) space += note.octave * 5 + 8
  // Duration overlines
  const lineCount = 
    note.duration === "eighth" ? 1 :
    note.duration === "sixteenth" ? 2 :
    note.duration === "thirtysecond" ? 3 : 0
  if (lineCount > 0) space += lineCount * 4 + 6
  // Articulations above (fermata, accent)
  if (note.articulationMarks.includes("fermata")) space += 14
  if (note.articulationMarks.includes("accent")) space += 10
  // Dynamic marking
  if (note.dynamic) space += 14
  // Text above
  if (note.textAbove) space += 14
  // Slur start/end above
  if ((note.slurStart || note.slurEnd) && note.slurPosition !== "below") space += 10
  return Math.max(space, fontSize * 0.5)
}

// Helper: Calculate space needed below a note
function getSpaceBelow(note: Note, fontSize: number): number {
  let space = 0
  // Octave dots below
  if (note.octave < 0) space += Math.abs(note.octave) * 5 + 8
  // Staccato
  if (note.articulationMarks.includes("staccato")) space += 8
  // Slur below
  if ((note.slurStart || note.slurEnd) && note.slurPosition === "below") space += 10
  return Math.max(space, fontSize * 0.4)
}

// Helper: Octave dots
function OctaveDots({ octave, x, y, fontSize }: { octave: number; x: number; y: number; fontSize: number }) {
  const count = Math.abs(octave)
  if (count === 0) return null
  const isAbove = octave > 0
  const baseOffset = fontSize * 0.6
  
  return (
    <g>
      {Array.from({ length: count }).map((_, i) => (
        <circle
          key={i}
          cx={x}
          cy={isAbove ? y - baseOffset - i * 5 : y + baseOffset + i * 5}
          r={2}
          fill="#1a1a1a"
        />
      ))}
    </g>
  )
}

// Helper: Render connected overlines for beat groups
function GroupedDurationLines({ 
  notes, 
  noteXPositions, 
  y, 
  fontSize,
  measureStartBeat,
}: { 
  notes: { note: Note; x: number }[]
  noteXPositions: Map<string, number>
  y: number 
  fontSize: number
  measureStartBeat: number
}) {
  if (notes.length === 0) return null
  
  // Group notes by beat and duration
  const groups: { note: Note; x: number }[][] = []
  let currentGroup: { note: Note; x: number }[] = []
  let lastBeat = -1
  
  for (const item of notes) {
    const lineCount = 
      item.note.duration === "eighth" ? 1 :
      item.note.duration === "sixteenth" ? 2 :
      item.note.duration === "thirtysecond" ? 3 : 0
    
    if (lineCount === 0) {
      if (currentGroup.length > 0) {
        groups.push(currentGroup)
        currentGroup = []
      }
      lastBeat = -1
      continue
    }
    
    const noteBeat = item.note.beat ?? 0
    const sameBeat = noteBeat === lastBeat || (currentGroup.length > 0 && 
      Math.floor(noteBeat) === Math.floor(lastBeat))
    
    if (currentGroup.length === 0 || sameBeat) {
      currentGroup.push(item)
    } else {
      groups.push(currentGroup)
      currentGroup = [item]
    }
    lastBeat = noteBeat
  }
  if (currentGroup.length > 0) groups.push(currentGroup)
  
  const hw = fontSize * 0.4
  
  return (
    <g>
      {groups.map((group, gi) => {
        // Find minimum line count in group
        const minLines = Math.min(...group.map(item => {
          const lc = 
            item.note.duration === "eighth" ? 1 :
            item.note.duration === "sixteenth" ? 2 :
            item.note.duration === "thirtysecond" ? 3 : 0
          return lc
        }))
        
        // Draw connected lines for the group
        const firstX = group[0].x
        const lastX = group[group.length - 1].x
        
        return (
          <g key={gi}>
            {Array.from({ length: minLines }).map((_, lineIdx) => (
              <line
                key={lineIdx}
                x1={firstX - hw}
                y1={y - 10 - lineIdx * 4}
                x2={lastX + hw}
                y2={y - 10 - lineIdx * 4}
                stroke="#1a1a1a"
                strokeWidth={1.5}
              />
            ))}
            {/* Additional lines for notes with more flags */}
            {group.map((item, ni) => {
              const lc = 
                item.note.duration === "eighth" ? 1 :
                item.note.duration === "sixteenth" ? 2 :
                item.note.duration === "thirtysecond" ? 3 : 0
              if (lc > minLines) {
                return (
                  <g key={ni}>
                    {Array.from({ length: lc - minLines }).map((_, extraIdx) => (
                      <line
                        key={extraIdx}
                        x1={item.x - hw}
                        y1={y - 10 - (minLines + extraIdx) * 4}
                        x2={item.x + hw}
                        y2={y - 10 - (minLines + extraIdx) * 4}
                        stroke="#1a1a1a"
                        strokeWidth={1.5}
                      />
                    ))}
                  </g>
                )
              }
              return null
            })}
          </g>
        )
      })}
    </g>
  )
}

// Helper: Single overlines (fallback)
function DurationLines({ duration, x, y, width }: { duration: string; x: number; y: number; width: number }) {
  const lineCount = 
    duration === "eighth" ? 1 :
    duration === "sixteenth" ? 2 :
    duration === "thirtysecond" ? 3 : 0
  
  if (lineCount === 0) return null
  
  const hw = width / 2
  return (
    <g>
      {Array.from({ length: lineCount }).map((_, i) => (
        <line
          key={i}
          x1={x - hw}
          y1={y - 10 - i * 4}
          x2={x + hw}
          y2={y - 10 - i * 4}
          stroke="#1a1a1a"
          strokeWidth={1.5}
        />
      ))}
    </g>
  )
}

// Helper: Tie arc
function TieArc({ x1, x2, y, below = false }: { x1: number; x2: number; y: number; below?: boolean }) {
  const midX = (x1 + x2) / 2
  const curveY = below ? y + 10 : y - 10
  return (
    <path
      d={`M ${x1} ${y} Q ${midX} ${curveY} ${x2} ${y}`}
      fill="none"
      stroke="#1a1a1a"
      strokeWidth={1}
    />
  )
}

// Helper: Slur arc
function SlurArc({ x1, x2, y, below = false }: { x1: number; x2: number; y: number; below?: boolean }) {
  const midX = (x1 + x2) / 2
  const curveY = below ? y + 14 : y - 14
  return (
    <path
      d={`M ${x1} ${below ? y + 4 : y - 4} Q ${midX} ${curveY} ${x2} ${below ? y + 4 : y - 4}`}
      fill="none"
      stroke="#1a1a1a"
      strokeWidth={1.2}
    />
  )
}

// Helper: Dynamic marking
function DynamicMark({ dynamic, x, y }: { dynamic: string; x: number; y: number }) {
  const isText = ["cresc", "decresc", "rit", "accel"].includes(dynamic)
  return (
    <text
      x={x}
      y={y}
      textAnchor="middle"
      fontFamily="serif"
      fontSize={isText ? 10 : 12}
      fontStyle="italic"
      fontWeight={isText ? 400 : 700}
      fill="#1a1a1a"
    >
      {dynamic === "cresc" ? "cresc." :
       dynamic === "decresc" ? "decresc." :
       dynamic === "rit" ? "rit." :
       dynamic === "accel" ? "accel." :
       dynamic}
    </text>
  )
}

// Helper: Crescendo/decrescendo hairpin
function Hairpin({ type, x1, x2, y }: { type: "cresc" | "decresc"; x1: number; x2: number; y: number }) {
  const halfH = 4
  if (type === "cresc") {
    return (
      <g stroke="#1a1a1a" strokeWidth={1} fill="none">
        <line x1={x1} y1={y} x2={x2} y2={y - halfH} />
        <line x1={x1} y1={y} x2={x2} y2={y + halfH} />
      </g>
    )
  }
  return (
    <g stroke="#1a1a1a" strokeWidth={1} fill="none">
      <line x1={x1} y1={y - halfH} x2={x2} y2={y} />
      <line x1={x1} y1={y + halfH} x2={x2} y2={y} />
    </g>
  )
}

// Single note renderer
function NoteRenderer({
  note,
  x,
  y,
  isSelected,
  isCursor,
  onClick,
  fontSize,
  showTie,
  nextNoteX,
  useGroupedOverlines = false,
}: {
  note: Note
  x: number
  y: number
  isSelected: boolean
  isCursor: boolean
  onClick: () => void
  fontSize: number
  showTie?: boolean
  nextNoteX?: number
  useGroupedOverlines?: boolean
}) {
  const noteWidth = fontSize * 0.8
  const spaceAbove = getSpaceAbove(note, fontSize)
  
  // Calculate positions for different elements
  let currentYAbove = y - fontSize * 0.5
  
  return (
    <g onClick={(e) => { e.stopPropagation(); onClick() }} className="cursor-pointer">
      {/* Selection/Cursor highlight */}
      {(isSelected || isCursor) && (
        <rect
          x={x - noteWidth / 2 - 3}
          y={y - fontSize}
          width={noteWidth + 6}
          height={fontSize * 2}
          rx={3}
          fill={isSelected ? "rgba(66, 133, 244, 0.2)" : "transparent"}
          stroke={isCursor ? "#4285f4" : "transparent"}
          strokeWidth={2}
          className={isCursor ? "score-cursor" : ""}
        />
      )}
      
      {/* Text above note */}
      {note.textAbove && (
        <text
          x={x}
          y={y - spaceAbove + 4}
          textAnchor="middle"
          fontFamily="serif"
          fontSize={10}
          fontStyle="italic"
          fill="#1a1a1a"
        >
          {note.textAbove}
        </text>
      )}
      
      {/* Dynamic marking */}
      {note.dynamic && !["cresc", "decresc"].includes(note.dynamic) && (
        <DynamicMark dynamic={note.dynamic} x={x} y={y - fontSize - (note.textAbove ? 14 : 4)} />
      )}
      
      {/* Articulation marks */}
      {note.articulationMarks.includes("fermata") && (
        <text
          x={x}
          y={y - fontSize - 2}
          textAnchor="middle"
          fontSize={14}
          fill="#1a1a1a"
        >
          𝄐
        </text>
      )}
      {note.articulationMarks.includes("accent") && (
        <text
          x={x}
          y={y - fontSize + 4}
          textAnchor="middle"
          fontSize={11}
          fontWeight={700}
          fill="#1a1a1a"
        >
          {">"}
        </text>
      )}
      
      {/* Octave dots above */}
      {note.octave > 0 && <OctaveDots octave={note.octave} x={x} y={y} fontSize={fontSize} />}
      
      {/* Duration overlines - only if not using grouped */}
      {!useGroupedOverlines && (
        <DurationLines duration={note.duration} x={x} y={y} width={noteWidth} />
      )}
      
      {/* Main numeral */}
      <text
        x={x}
        y={y + fontSize * 0.35}
        textAnchor="middle"
        fontSize={fontSize}
        fontFamily="'EB Garamond', 'Libre Baskerville', serif"
        fill="#1a1a1a"
        className="select-none"
      >
        {note.type === "rest" ? "0" : note.degree}
      </text>
      
      {/* Accidental (superscript) */}
      {note.accidental && (
        <text
          x={x + noteWidth * 0.45}
          y={y - fontSize * 0.15}
          fontSize={fontSize * 0.5}
          fill="#1a1a1a"
        >
          {note.accidental === "sharp" && "#"}
          {note.accidental === "flat" && "b"}
          {note.accidental === "natural" && "♮"}
        </text>
      )}
      
      {/* Dotted marker */}
      {note.dotted && (
        <circle cx={x + noteWidth * 0.55} cy={y + 2} r={2} fill="#1a1a1a" />
      )}
      
      {/* Staccato dot below */}
      {note.articulationMarks.includes("staccato") && (
        <circle cx={x} cy={y + fontSize * 0.55} r={1.5} fill="#1a1a1a" />
      )}
      
      {/* Octave dots below */}
      {note.octave < 0 && <OctaveDots octave={note.octave} x={x} y={y} fontSize={fontSize} />}
      
      {/* Tie to next note */}
      {showTie && nextNoteX && (
        <TieArc x1={x + noteWidth / 2} x2={nextNoteX - noteWidth / 2} y={y + fontSize * 0.5} below />
      )}
    </g>
  )
}

// Calculate beat positions for a measure (for alignment)
function calculateBeatPositions(
  voiceMeasures: { voice: Voice; measure: Measure }[],
  beatsPerMeasure: number,
  measureWidth: number,
  startX: number
): Map<number, number> {
  // Find all unique beat positions across all voices
  const beatContents: Map<number, number> = new Map() // beat -> max width needed
  
  for (const { measure } of voiceMeasures) {
    let currentBeat = 0
    for (const note of measure.notes) {
      const beat = Math.floor(currentBeat)
      const currentMax = beatContents.get(beat) || 0
      // Count notes in this beat
      const notesInBeat = measure.notes.filter(n => {
        let b = 0
        for (const mn of measure.notes) {
          if (mn === n) return Math.floor(b) === beat
          b += getDurationBeats(mn.duration, mn.dotted)
        }
        return false
      }).length
      beatContents.set(beat, Math.max(currentMax, notesInBeat))
      currentBeat += getDurationBeats(note.duration, note.dotted)
    }
  }
  
  // Calculate x positions for each beat based on content
  const totalUnits = Array.from(beatContents.values()).reduce((a, b) => a + Math.max(b, 1), 0)
  const positions: Map<number, number> = new Map()
  let currentX = startX
  
  for (let beat = 0; beat < beatsPerMeasure; beat++) {
    positions.set(beat, currentX)
    const units = beatContents.get(beat) || 1
    currentX += (measureWidth / totalUnits) * Math.max(units, 1)
  }
  
  return positions
}

// Voice row renderer with beat alignment
function VoiceRowAligned({
  voice,
  measure,
  otherVoiceMeasures,
  y,
  measureWidth,
  startX,
  activeVoiceId,
  cursorNoteIndex,
  selectedNoteId,
  onNoteClick,
  onMeasureClick,
  fontSize,
  beatsPerMeasure,
}: {
  voice: Voice
  measure: Measure
  otherVoiceMeasures: { voice: Voice; measure: Measure }[]
  y: number
  measureWidth: number
  startX: number
  activeVoiceId: string
  cursorNoteIndex: number | null
  selectedNoteId: string | null
  onNoteClick: (noteId: string) => void
  onMeasureClick: (position: number) => void
  fontSize: number
  beatsPerMeasure: number
}) {
  const isActive = voice.id === activeVoiceId
  
  // Calculate beat positions
  const allMeasures = [{ voice, measure }, ...otherVoiceMeasures]
  const beatPositions = useMemo(() => 
    calculateBeatPositions(allMeasures, beatsPerMeasure, measureWidth, startX),
    [allMeasures, beatsPerMeasure, measureWidth, startX]
  )
  
  // Calculate note positions based on beat alignment
  const notePositions = useMemo(() => {
    const positions: { note: Note; x: number; beat: number }[] = []
    let currentBeat = 0
    
    for (let ni = 0; ni < measure.notes.length; ni++) {
      const note = measure.notes[ni]
      const beat = Math.floor(currentBeat)
      const beatFraction = currentBeat - beat
      const beatX = beatPositions.get(beat) || startX
      const nextBeatX = beatPositions.get(beat + 1) || (startX + measureWidth)
      const beatWidth = nextBeatX - beatX
      
      // Find how many notes are in this beat for this voice
      let notesInThisBeat = 0
      let noteIndexInBeat = 0
      let tempBeat = 0
      for (let i = 0; i < measure.notes.length; i++) {
        if (Math.floor(tempBeat) === beat) {
          if (i < ni) noteIndexInBeat++
          notesInThisBeat++
        }
        tempBeat += getDurationBeats(measure.notes[i].duration, measure.notes[i].dotted)
      }
      
      // Position within beat - left-aligned with spacing
      const noteSpacing = beatWidth / Math.max(notesInThisBeat + 0.5, 1.5)
      const x = beatX + noteSpacing * (noteIndexInBeat + 0.5)
      
      positions.push({ note: { ...note, beat: currentBeat }, x, beat: currentBeat })
      currentBeat += getDurationBeats(note.duration, note.dotted)
    }
    
    return positions
  }, [measure.notes, beatPositions, startX, measureWidth])
  
  // Check if this voice row has any lyrics
  const hasLyrics = measure.notes.some(n => n.lyric)
  
  return (
    <g>
      {/* Click area */}
      <rect
        x={startX}
        y={y - 16}
        width={measureWidth}
        height={32}
        fill="transparent"
        onClick={() => onMeasureClick(measure.notes.length)}
        className="cursor-text"
      />
      
      {/* Grouped duration overlines */}
      <GroupedDurationLines
        notes={notePositions}
        noteXPositions={new Map(notePositions.map(p => [p.note.id, p.x]))}
        y={y}
        fontSize={fontSize}
        measureStartBeat={0}
      />
      
      {/* Notes */}
      {notePositions.map(({ note, x }, ni) => {
        const nextPos = notePositions[ni + 1]
        
        return (
          <NoteRenderer
            key={note.id}
            note={note}
            x={x}
            y={y}
            isSelected={selectedNoteId === note.id}
            isCursor={cursorNoteIndex === ni}
            onClick={() => onNoteClick(note.id)}
            fontSize={fontSize}
            showTie={note.tied}
            nextNoteX={nextPos?.x}
            useGroupedOverlines={true}
          />
        )
      })}
      
      {/* Slur arcs */}
      {(() => {
        const slurPairs: { start: number; end: number; below: boolean }[] = []
        let slurStartIdx = -1
        let slurBelow = false
        
        for (let i = 0; i < notePositions.length; i++) {
          const { note } = notePositions[i]
          if (note.slurStart) {
            slurStartIdx = i
            slurBelow = note.slurPosition === "below"
          }
          if (note.slurEnd && slurStartIdx >= 0) {
            slurPairs.push({ start: slurStartIdx, end: i, below: slurBelow })
            slurStartIdx = -1
          }
        }
        
        return slurPairs.map((pair, pi) => (
          <SlurArc
            key={pi}
            x1={notePositions[pair.start].x}
            x2={notePositions[pair.end].x}
            y={y}
            below={pair.below}
          />
        ))
      })()}
    </g>
  )
}

// Lyrics row renderer
function LyricsRow({ 
  notes, 
  notePositions,
  y, 
  fontSize,
}: {
  notes: Note[]
  notePositions: { x: number }[]
  y: number
  fontSize: number
}) {
  const hasAnyLyrics = notes.some(n => n.lyric)
  if (!hasAnyLyrics) return null
  
  return (
    <g>
      {notes.map((note, i) => {
        if (!note.lyric) return null
        const x = notePositions[i]?.x || 0
        return (
          <text
            key={i}
            x={x}
            y={y}
            textAnchor="middle"
            fontSize={fontSize * 0.6}
            fontFamily="serif"
            fill="#333"
          >
            {note.lyric}
          </text>
        )
      })}
    </g>
  )
}

// System lyrics row (shared across voices)
function SystemLyricsRow({
  lyrics,
  measureIndices,
  measureWidth,
  startX,
  y,
}: {
  lyrics: string[]
  measureIndices: number[]
  measureWidth: number
  startX: number
  y: number
}) {
  if (!lyrics || lyrics.length === 0) return null
  
  return (
    <g>
      {measureIndices.map((mi, i) => {
        const lyric = lyrics[mi]
        if (!lyric) return null
        const x = startX + i * measureWidth + measureWidth / 2
        return (
          <text
            key={mi}
            x={x}
            y={y}
            textAnchor="middle"
            fontSize={11}
            fontFamily="serif"
            fill="#333"
          >
            {lyric}
          </text>
        )
      })}
    </g>
  )
}

export function ScoreCanvas({
  title,
  subtitle,
  composer,
  composerLabel = "",
  arranger,
  lyricist,
  keySignature,
  timeSignature,
  tempo,
  voices,
  activeVoiceId,
  cursorPosition,
  selectedNoteId,
  onNoteClick,
  onMeasureClick,
  onCanvasClick,
  measuresPerRow,
  showBarNumbers,
  displaySettings: customDisplaySettings,
  footerText,
}: ScoreCanvasProps) {
  const canvasRef = useRef<SVGSVGElement>(null)
  const settings = { ...defaultDisplaySettings, ...customDisplaySettings }
  
  // Apply zoom
  const scaledFontSize = settings.fontSize * settings.zoom
  const scaledVoiceRowHeight = settings.voiceRowHeight * settings.zoom
  const scaledLineSpacing = settings.lineSpacing * settings.zoom
  
  // Calculate dimensions
  const canvasWidth = 800
  const contentWidth = canvasWidth - settings.marginLeft - settings.marginRight
  const startX = settings.voiceLabelWidth + 10
  
  // Font sizes for hierarchy
  const titleFontSize = 22
  const subtitleFontSize = 11
  const composerFontSize = 11
  const arrangerFontSize = 10
  const metaFontSize = 11
  
  // Parse time signature for beat calculation
  const [beatsPerMeasure] = timeSignature.split("/").map(Number)
  
  // Header height calculation
  const hasSubtitle = !!subtitle
  const hasComposer = !!composer || !!arranger || !!lyricist
  const headerHeight = 30 + (hasSubtitle ? 16 : 0) + (hasComposer ? 20 : 0) + 24
  
  // Check if any voice has a lyrics row
  const hasSystemLyrics = voices.some(v => v.lyrics && v.lyrics.length > 0)
  const lyricsRowHeight = hasSystemLyrics ? 18 : 0
  
  // Group measures into rows (respecting line breaks)
  const totalMeasures = voices[0]?.measures.length || 0
  const rows: number[][] = []
  let currentRow: number[] = []
  
  for (let i = 0; i < totalMeasures; i++) {
    currentRow.push(i)
    const measure = voices[0]?.measures[i]
    if (currentRow.length >= measuresPerRow || measure?.lineBreakAfter || measure?.pageBreakAfter) {
      rows.push(currentRow)
      currentRow = []
    }
  }
  if (currentRow.length > 0) rows.push(currentRow)
  
  // Calculate system height
  const systemHeight = voices.length * scaledVoiceRowHeight + scaledLineSpacing * 2 + lyricsRowHeight + 10
  
  // Total canvas height
  const totalHeight = headerHeight + rows.length * systemHeight + settings.marginTop + settings.marginBottom + 40
  
  // Get lyrics from first voice that has them
  const systemLyrics = voices.find(v => v.lyrics)?.lyrics || []
  
  return (
    <div
      className="flex-1 overflow-auto p-6"
      style={{ backgroundColor: "#f5f5f0" }}
      onClick={onCanvasClick}
    >
      <svg
        ref={canvasRef}
        width={canvasWidth * settings.zoom}
        height={totalHeight}
        viewBox={`0 0 ${canvasWidth} ${totalHeight / settings.zoom}`}
        className="mx-auto block bg-white shadow-lg"
        style={{ maxWidth: "100%" }}
      >
        {/* White background */}
        <rect width="100%" height="100%" fill="white" />
        
        {/* Header - Title (centered, largest) */}
        <text
          x={canvasWidth / 2}
          y={settings.marginTop + 4}
          textAnchor="middle"
          fontSize={titleFontSize}
          fontWeight={700}
          fontFamily="'EB Garamond', serif"
          fill="#1a1a1a"
        >
          {title || "Untitled Score"}
        </text>
        
        {/* Subtitle (centered, smaller, italic) */}
        {subtitle && (
          <text
            x={canvasWidth / 2}
            y={settings.marginTop + titleFontSize + 6}
            textAnchor="middle"
            fontSize={subtitleFontSize}
            fontStyle="italic"
            fontFamily="serif"
            fill="#333"
          >
            ({subtitle})
          </text>
        )}
        
        {/* Left side: Lyricist */}
        {lyricist && (
          <text
            x={settings.marginLeft}
            y={settings.marginTop + (hasSubtitle ? titleFontSize + 20 : titleFontSize + 8)}
            textAnchor="start"
            fontSize={composerFontSize}
            fontFamily="serif"
            fill="#333"
          >
            {lyricist}
          </text>
        )}
        
        {/* Right side: Composer/Arranger */}
        <g transform={`translate(${canvasWidth - settings.marginRight}, ${settings.marginTop + (hasSubtitle ? titleFontSize + 6 : 4)})`}>
          {composer && (
            <text
              y={14}
              textAnchor="end"
              fontSize={composerFontSize}
              fontFamily="serif"
              fill="#333"
            >
              {composerLabel || composer}
            </text>
          )}
          {arranger && (
            <text
              y={composer ? 26 : 14}
              textAnchor="end"
              fontSize={arrangerFontSize}
              fontFamily="serif"
              fill="#555"
            >
              {arranger}
            </text>
          )}
        </g>
        
        {/* Metadata row: Time, Key, Tempo */}
        <g transform={`translate(${settings.marginLeft}, ${settings.marginTop + headerHeight - 20})`}>
          <text
            fontSize={metaFontSize}
            fontFamily="serif"
            fill="#1a1a1a"
          >
            {timeSignature};
          </text>
          <text
            x={36}
            fontSize={metaFontSize}
            fontFamily="serif"
            fill="#1a1a1a"
          >
            Do = {keySignature};
          </text>
          {tempo.bpm > 0 && (
            <text
              x={96}
              fontSize={metaFontSize}
              fontFamily="serif"
              fill="#1a1a1a"
            >
              ♩ = {tempo.bpm}{tempo.label ? ` (${tempo.label})` : ""}
            </text>
          )}
        </g>
        
        {/* Score Systems */}
        <g transform={`translate(${settings.marginLeft}, ${headerHeight + settings.marginTop})`}>
          {rows.map((measureIndices, rowIndex) => {
            const rowY = rowIndex * systemHeight
            const rowMeasureWidth = (contentWidth - settings.voiceLabelWidth - 20) / measureIndices.length
            const firstMeasureIndex = measureIndices[0]
            const isFirstRow = rowIndex === 0
            
            return (
              <g key={rowIndex}>
                {/* Bar number for this row */}
                {showBarNumbers && (
                  <g transform={`translate(0, ${rowY - 6})`}>
                    <rect
                      x={0}
                      y={-10}
                      width={16}
                      height={14}
                      rx={2}
                      fill="none"
                      stroke="#1a1a1a"
                      strokeWidth={0.75}
                    />
                    <text
                      x={8}
                      y={1}
                      textAnchor="middle"
                      fontSize={9}
                      fontWeight={600}
                      fill="#1a1a1a"
                    >
                      {firstMeasureIndex + 1}
                    </text>
                  </g>
                )}
                
                {/* Voices */}
                {voices.filter(v => v.visible !== false).map((voice, vi) => {
                  const voiceY = rowY + vi * scaledVoiceRowHeight + scaledVoiceRowHeight / 2 + 6
                  const isActive = voice.id === activeVoiceId
                  
                  return (
                    <g key={voice.id}>
                      {/* Voice label */}
                      <g transform={`translate(0, ${voiceY})`}>
                        <rect
                          x={showBarNumbers ? 20 : 0}
                          y={-10}
                          width={settings.voiceLabelWidth - 6}
                          height={20}
                          rx={2}
                          fill={isActive ? voice.color : "transparent"}
                          fillOpacity={isActive ? 0.15 : 0}
                          stroke={voice.color}
                          strokeWidth={isActive ? 1.5 : 0.5}
                          strokeOpacity={isActive ? 1 : 0.4}
                        />
                        <text
                          x={(showBarNumbers ? 20 : 0) + (settings.voiceLabelWidth - 6) / 2}
                          y={4}
                          textAnchor="middle"
                          fontSize={10}
                          fontWeight={isActive ? 600 : 400}
                          fill={isActive ? voice.color : "#1a1a1a"}
                          className="select-none"
                        >
                          {voice.name.length > 4 ? voice.name.slice(0, 4) : voice.name}
                        </text>
                        {/* Double bar for first system */}
                        {isFirstRow && vi === 0 && (
                          <>
                            <line
                              x1={startX - 2}
                              y1={-scaledVoiceRowHeight / 2}
                              x2={startX - 2}
                              y2={voices.length * scaledVoiceRowHeight - scaledVoiceRowHeight / 2}
                              stroke="#1a1a1a"
                              strokeWidth={1.5}
                            />
                            <line
                              x1={startX - 5}
                              y1={-scaledVoiceRowHeight / 2}
                              x2={startX - 5}
                              y2={voices.length * scaledVoiceRowHeight - scaledVoiceRowHeight / 2}
                              stroke="#1a1a1a"
                              strokeWidth={0.75}
                            />
                          </>
                        )}
                      </g>
                      
                      {/* Measures for this voice in this row */}
                      {measureIndices.map((mi, localIdx) => {
                        const measureX = startX + localIdx * rowMeasureWidth
                        const measure = voice.measures[mi]
                        if (!measure) return null
                        
                        const voiceCursor = cursorPosition?.voiceId === voice.id && 
                          cursorPosition?.measureIndex === mi ? cursorPosition.noteIndex : null
                        
                        // Get other voice measures for alignment
                        const otherVoiceMeasures = voices
                          .filter(v => v.id !== voice.id && v.visible !== false)
                          .map(v => ({ voice: v, measure: v.measures[mi] }))
                          .filter(vm => vm.measure)
                        
                        return (
                          <g key={mi}>
                            {/* Key/Time change annotations */}
                            {measure.keyChange && localIdx === 0 && (
                              <text
                                x={measureX + rowMeasureWidth - 8}
                                y={voiceY - scaledFontSize - 4}
                                textAnchor="end"
                                fontSize={9}
                                fontStyle="italic"
                                fill="#1a1a1a"
                              >
                                Do = {measure.keyChange}
                              </text>
                            )}
                            
                            {/* Voice row with alignment */}
                            <VoiceRowAligned
                              voice={voice}
                              measure={measure}
                              otherVoiceMeasures={otherVoiceMeasures}
                              y={voiceY}
                              measureWidth={rowMeasureWidth}
                              startX={measureX}
                              activeVoiceId={activeVoiceId}
                              cursorNoteIndex={voiceCursor}
                              selectedNoteId={selectedNoteId}
                              onNoteClick={(noteId) => onNoteClick(voice.id, mi, noteId)}
                              onMeasureClick={(pos) => onMeasureClick(voice.id, mi, pos)}
                              fontSize={scaledFontSize}
                              beatsPerMeasure={beatsPerMeasure || 4}
                            />
                            
                            {/* Barline */}
                            <line
                              x1={measureX + rowMeasureWidth}
                              y1={voiceY - 14}
                              x2={measureX + rowMeasureWidth}
                              y2={voiceY + 14}
                              stroke="#1a1a1a"
                              strokeWidth={measure.barlineEnd === "final" ? 2.5 : 1}
                            />
                            {(measure.barlineEnd === "double" || measure.barlineEnd === "final") && (
                              <line
                                x1={measureX + rowMeasureWidth - 4}
                                y1={voiceY - 14}
                                x2={measureX + rowMeasureWidth - 4}
                                y2={voiceY + 14}
                                stroke="#1a1a1a"
                                strokeWidth={1}
                              />
                            )}
                          </g>
                        )
                      })}
                    </g>
                  )
                })}
                
                {/* System lyrics row */}
                {hasSystemLyrics && (
                  <SystemLyricsRow
                    lyrics={systemLyrics}
                    measureIndices={measureIndices}
                    measureWidth={rowMeasureWidth}
                    startX={startX}
                    y={rowY + voices.length * scaledVoiceRowHeight + 12}
                  />
                )}
              </g>
            )
          })}
        </g>
        
        {/* Footer */}
        {footerText && (
          <text
            x={canvasWidth - settings.marginRight}
            y={totalHeight - settings.marginBottom}
            textAnchor="end"
            fontSize={9}
            fontFamily="serif"
            fill="#666"
          >
            {footerText}
          </text>
        )}
      </svg>
    </div>
  )
}
