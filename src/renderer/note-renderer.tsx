import type { Score, Note, ScoreDisplaySettings } from "@/src/model"
import { OVERLINE_COUNT, SCORE_FONT } from "@/src/model"
import type { LayoutPlan, NoteLayout } from "./layout"
import { numeralCapH } from "./layout"

// ── Types exported for overline renderer ───────────────────────────────────

export interface OverlineNoteInfo {
  noteId: string
  overlineCount: number
  x: number          // center x (absolute SVG)
  slotX: number
  slotWidth: number
  topY: number       // top of numeral (for overline stack base)
  tickOffset: number
  tuplet: Note["tuplet"]
  voice: number
}

export interface PartOverlineData {
  partId: string
  notes: OverlineNoteInfo[]
}

export interface MeasureOverlineData {
  measureIndex: number
  rowIndex: number
  parts: PartOverlineData[]
  division: number
  timeSignature: { numerator: number; denominator: number }
  partTops: Record<string, number>   // partId → absolute top y of that part
  voiceRowHeight: number
}

// ── Module constants ─────────────────────────────────────────────────────────

const OCTAVE_DOT_RADIUS = 1.25
const OCTAVE_DOT_SPACING = 2        // px gap between stacked octave dots (beyond diameter)
const OCTAVE_DOT_GLYPH_GAP = 1.2   // px clearance between numeral cap/baseline and first dot
const DURATION_DOT_RADIUS = 1.2    // radius of augmentation dot (type:"dot" notes)
const DURATION_DOT_Y_OFFSET = 2    // px above baseline for augmentation dot center
const ACCIDENTAL_STROKE_WIDTH = 1.5
const NATURAL_FONT_SCALE = 0.65    // font size fraction for natural accidental glyph
const NATURAL_X_GAP = 2            // px between numeral right edge and natural glyph
const TIE_ARC_BULGE = 6            // px the tie arc dips below the note baseline

// ── Internal helpers ────────────────────────────────────────────────────────

function groupByVoice(notes: Note[]): Map<number, Note[]> {
  const map = new Map<number, Note[]>()
  for (const note of notes) {
    if (!map.has(note.voice)) map.set(note.voice, [])
    map.get(note.voice)!.push(note)
  }
  return map
}

// Approximate half-width of a numeral glyph
function numeralHalfW(fontSize: number): number { return fontSize * 0.35 }

// ── Element renderers ───────────────────────────────────────────────────────

function renderNumeral(note: Note, noteLayout: NoteLayout, fontSize: number): React.ReactElement {
  const text = note.degree !== null ? String(note.degree) : "0"
  return (
    <text
      key={`${note.id}-num`}
      x={noteLayout.x}
      y={noteLayout.y}
      textAnchor="middle"
      dominantBaseline="auto"
      fontFamily={SCORE_FONT}
      fontSize={fontSize}
      fill="#1a1a1a"
    >
      {text}
    </text>
  )
}

function renderAccidental(note: Note, noteLayout: NoteLayout, fontSize: number): React.ReactElement | null {
  if (!note.accidental) return null
  const hw = numeralHalfW(fontSize)
  const top = noteLayout.y - numeralCapH(fontSize)

  if (note.accidental === "sharp") {
    return (
      <line
        key={`${note.id}-acc`}
        x1={noteLayout.x - hw} y1={noteLayout.y}
        x2={noteLayout.x + hw} y2={top}
        stroke="#1a1a1a" strokeWidth={ACCIDENTAL_STROKE_WIDTH} strokeLinecap="round"
      />
    )
  }
  if (note.accidental === "flat") {
    return (
      <line
        key={`${note.id}-acc`}
        x1={noteLayout.x - hw} y1={top}
        x2={noteLayout.x + hw} y2={noteLayout.y}
        stroke="#1a1a1a" strokeWidth={ACCIDENTAL_STROKE_WIDTH} strokeLinecap="round"
      />
    )
  }
  // natural — right of numeral, baseline-aligned
  return (
    <text
      key={`${note.id}-acc`}
      x={noteLayout.x + numeralHalfW(fontSize) + NATURAL_X_GAP}
      y={noteLayout.y}
      textAnchor="start"
      dominantBaseline="auto"
      fontFamily={SCORE_FONT}
      fontSize={fontSize * NATURAL_FONT_SCALE}
      fill="#1a1a1a"
    >
      ♮
    </text>
  )
}

function renderOctaveDots(note: Note, noteLayout: NoteLayout, fontSize: number): React.ReactElement[] {
  const { octave } = note
  if (octave === 0) return []
  const els: React.ReactElement[] = []
  const count = Math.abs(octave)
  const r = OCTAVE_DOT_RADIUS
  const step = r * 2 + OCTAVE_DOT_SPACING  // vertical distance between stacked dots
  // First dot sits just above/below the numeral; additional dots stack further out
  const baseAboveY = noteLayout.y - numeralCapH(fontSize) - r - OCTAVE_DOT_GLYPH_GAP
  const baseBelowY = noteLayout.y + r + OCTAVE_DOT_GLYPH_GAP

  for (let i = 0; i < count; i++) {
    const cy = octave > 0
      ? baseAboveY - i * step   // stack upward for octave above
      : baseBelowY + i * step   // stack downward for octave below
    els.push(<circle key={`${note.id}-oct-${i}`} cx={noteLayout.x} cy={cy} r={r} fill="#1a1a1a" />)
  }
  return els
}

function renderDotNote(note: Note, noteLayout: NoteLayout): React.ReactElement {
  return (
    <circle
      key={`${note.id}-dot`}
      cx={noteLayout.x}
      cy={noteLayout.y - DURATION_DOT_Y_OFFSET}
      r={DURATION_DOT_RADIUS}
      fill="#1a1a1a"
    />
  )
}

function renderTieArc(
  fromNoteLayout: NoteLayout,
  toNoteLayout: NoteLayout,
  fontSize: number,
  key: string,
): React.ReactElement {
  const x1 = fromNoteLayout.x + numeralHalfW(fontSize)
  const x2 = toNoteLayout.x - numeralHalfW(fontSize)
  const y = fromNoteLayout.y + TIE_ARC_BULGE  // arc bulges downward
  const midX = (x1 + x2) / 2
  const d = `M ${x1} ${fromNoteLayout.y} C ${midX} ${y}, ${midX} ${y}, ${x2} ${toNoteLayout.y}`
  return (
    <path
      key={key}
      d={d}
      fill="none"
      stroke="#1a1a1a"
      strokeWidth={1}
    />
  )
}

// ── renderNotes ─────────────────────────────────────────────────────────────

export function renderNotes(
  plan: LayoutPlan,
  score: Score,
): {
  elements: React.ReactElement[]
  measureData: MeasureOverlineData[]
} {
  const displaySettings: ScoreDisplaySettings = score.displaySettings
  const fontSize = displaySettings.fontSize
  const elements: React.ReactElement[] = []
  const measureData: MeasureOverlineData[] = []

  // Build flat map of all noteLayouts for tie arc resolution
  const allNoteLayouts = new Map<string, NoteLayout>()
  for (const row of plan.rows) {
    for (const measure of row.measures) {
      for (const nl of Object.values(measure.noteLayouts)) {
        allNoteLayouts.set(nl.noteId, nl)
      }
    }
  }

  // Build "next note in voice" map for ties (including cross-barline)
  const nextNoteId = new Map<string, string>()
  for (const part of score.parts) {
    for (let mi = 0; mi < part.measures.length; mi++) {
      const m = part.measures[mi]
      const byVoice = groupByVoice(m.notes)
      for (const [voice, voiceNotes] of byVoice) {
        for (let ni = 0; ni < voiceNotes.length; ni++) {
          if (!voiceNotes[ni].tied) continue
          const tiedId = voiceNotes[ni].id
          if (ni + 1 < voiceNotes.length) {
            nextNoteId.set(tiedId, voiceNotes[ni + 1].id)
          } else {
            const nextM = part.measures[mi + 1]
            if (nextM) {
              const nextByVoice = groupByVoice(nextM.notes)
              const nextVoiceNotes = nextByVoice.get(voice)
              if (nextVoiceNotes?.[0]) nextNoteId.set(tiedId, nextVoiceNotes[0].id)
            }
          }
        }
      }
    }
  }

  // Render each row
  for (const row of plan.rows) {
    for (const measure of row.measures) {
      const overlineParts: PartOverlineData[] = []

      for (const partId of plan.partOrder) {
        const part = score.parts.find((p) => p.id === partId)
        if (!part) continue
        const measureObj = part.measures[measure.measureIndex]
        if (!measureObj) continue

        const overlineNotes: OverlineNoteInfo[] = []

        for (const note of measureObj.notes) {
          const noteLayout = measure.noteLayouts[note.id]
          if (!noteLayout) continue
          const noteTopY = noteLayout.topY

          // Render the note/rest/dot
          if (note.type === "dot") {
            elements.push(renderDotNote(note, noteLayout))
          } else if (note.type === "rest") {
            elements.push(renderNumeral(note, noteLayout, fontSize))
          } else {
            // note
            elements.push(renderNumeral(note, noteLayout, fontSize))
            const acc = renderAccidental(note, noteLayout, fontSize)
            if (acc) elements.push(acc)
            elements.push(...renderOctaveDots(note, noteLayout, fontSize))
            // articulations are rendered in another pass articulation-renderer.tsx
          }

          // Tie arc
          if (note.tied) {
            const nxtId = nextNoteId.get(note.id)
            if (nxtId) {
              const nxtNl = allNoteLayouts.get(nxtId)
              if (nxtNl) {
                elements.push(renderTieArc(noteLayout, nxtNl, fontSize, `${note.id}-tie`))
              }
            }
          }

          // Collect for overline pass — include dots and notes with overlineCount>0, and tuplets
          const olCount = OVERLINE_COUNT[note.duration]
          if (olCount > 0 || note.tuplet !== null) {
            overlineNotes.push({
              noteId: note.id,
              overlineCount: olCount,
              x: noteLayout.x,
              slotX: noteLayout.slotX,
              slotWidth: noteLayout.slotWidth,
              topY: noteTopY,
              tickOffset: noteLayout.tickOffset,
              tuplet: note.tuplet,
              voice: note.voice,
            })
          }
        }

        overlineParts.push({ partId, notes: overlineNotes })
      }

      measureData.push({
        measureIndex: measure.measureIndex,
        rowIndex: row.rowIndex,
        parts: overlineParts,
        division: measure.division,
        timeSignature: score.timeSignature,
        partTops: row.partTops,
        voiceRowHeight: displaySettings.voiceRowHeight,
      })
    }
  }

  return { elements, measureData }
}
