import type { Score, Note, ScoreDisplaySettings } from "@/src/model"
import { OVERLINE_COUNT, SCORE_FONT } from "@/src/model"
import type { LayoutPlan, NoteLayout } from "./layout"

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
function numeralHalfW(fs: number): number { return fs * 0.35 }

// Approximate top of the numeral glyph (above baseline)
function numeralCapH(fs: number): number { return fs * 0.75 }

// ── Element renderers ───────────────────────────────────────────────────────

function renderNumeral(note: Note, nl: NoteLayout, fs: number): React.ReactElement {
  const text = note.degree !== null ? String(note.degree) : "0"
  return (
    <text
      key={`${note.id}-num`}
      x={nl.x}
      y={nl.y}
      textAnchor="middle"
      dominantBaseline="auto"
      fontFamily={SCORE_FONT}
      fontSize={fs}
      fill="#1a1a1a"
    >
      {text}
    </text>
  )
}

function renderAccidental(note: Note, nl: NoteLayout, fs: number): React.ReactElement | null {
  if (!note.accidental) return null
  const hw = numeralHalfW(fs)
  const top = nl.y - numeralCapH(fs)

  if (note.accidental === "sharp") {
    return (
      <line
        key={`${note.id}-acc`}
        x1={nl.x - hw} y1={nl.y}
        x2={nl.x + hw} y2={top}
        stroke="#1a1a1a" strokeWidth={1.5} strokeLinecap="round"
      />
    )
  }
  if (note.accidental === "flat") {
    return (
      <line
        key={`${note.id}-acc`}
        x1={nl.x - hw} y1={top}
        x2={nl.x + hw} y2={nl.y}
        stroke="#1a1a1a" strokeWidth={1.5} strokeLinecap="round"
      />
    )
  }
  // natural
  return (
    <text
      key={`${note.id}-acc`}
      x={nl.x}
      y={nl.y - numeralCapH(fs) - 2}
      textAnchor="middle"
      dominantBaseline="auto"
      fontFamily={SCORE_FONT}
      fontSize={fs * 0.65}
      fill="#1a1a1a"
    >
      ♮
    </text>
  )
}

function renderOctaveDots(note: Note, nl: NoteLayout, fs: number): React.ReactElement[] {
  const { octave } = note
  if (octave === 0) return []
  const els: React.ReactElement[] = []
  const count = Math.abs(octave)
  const r = 2
  const step = r * 2 + 2  // vertical distance between stacked dots
  // First dot sits just above/below the numeral; additional dots stack further out
  const baseAboveY = nl.y - numeralCapH(fs) - r - 2
  const baseBelowY = nl.y + r + 4

  for (let i = 0; i < count; i++) {
    const cy = octave > 0
      ? baseAboveY - i * step   // stack upward for octave above
      : baseBelowY + i * step   // stack downward for octave below
    els.push(<circle key={`${note.id}-oct-${i}`} cx={nl.x} cy={cy} r={r} fill="#1a1a1a" />)
  }
  return els
}

function renderArticulations(note: Note, nl: NoteLayout, fs: number): React.ReactElement[] {
  if (note.articulations.length === 0) return []
  const els: React.ReactElement[] = []
  let artY = nl.y - numeralCapH(fs) - 8

  for (const art of note.articulations) {
    if (art === "accent") {
      els.push(
        <text
          key={`${note.id}-art-accent`}
          x={nl.x} y={artY}
          textAnchor="middle" dominantBaseline="auto"
          fontFamily={SCORE_FONT} fontSize={fs * 0.9}
          fill="#1a1a1a"
        >
          &gt;
        </text>
      )
    } else if (art === "staccato") {
      els.push(
        <circle
          key={`${note.id}-art-stac`}
          cx={nl.x} cy={artY - 2}
          r={2} fill="#1a1a1a"
        />
      )
    } else if (art === "fermata") {
      els.push(
        <text
          key={`${note.id}-art-ferm`}
          x={nl.x} y={artY}
          textAnchor="middle" dominantBaseline="auto"
          fontFamily={SCORE_FONT} fontSize={fs * 1.1}
          fill="#1a1a1a"
        >
          𝄐
        </text>
      )
    }
    artY -= 14
  }
  return els
}

function renderDotNote(note: Note, nl: NoteLayout): React.ReactElement {
  return (
    <circle
      key={`${note.id}-dot`}
      cx={nl.x}
      cy={nl.y - 2}
      r={2}
      fill="#1a1a1a"
    />
  )
}

function renderTieArc(
  fromNl: NoteLayout,
  toNl: NoteLayout,
  fs: number,
  key: string,
): React.ReactElement {
  const x1 = fromNl.x + numeralHalfW(fs)
  const x2 = toNl.x - numeralHalfW(fs)
  const y = fromNl.y + 6  // arc bulges downward
  const midX = (x1 + x2) / 2
  const d = `M ${x1} ${fromNl.y} C ${midX} ${y}, ${midX} ${y}, ${x2} ${toNl.y}`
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
  const ds: ScoreDisplaySettings = score.displaySettings
  const fs = ds.fontSize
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
          const nl = measure.noteLayouts[note.id]
          if (!nl) continue
          const noteTopY = nl.y - numeralCapH(fs)

          // Render the note/rest/dot
          if (note.type === "dot") {
            elements.push(renderDotNote(note, nl))
          } else if (note.type === "rest") {
            elements.push(renderNumeral(note, nl, fs))
          } else {
            // note
            elements.push(renderNumeral(note, nl, fs))
            const acc = renderAccidental(note, nl, fs)
            if (acc) elements.push(acc)
            elements.push(...renderOctaveDots(note, nl, fs))
            elements.push(...renderArticulations(note, nl, fs))
          }

          // Tie arc
          if (note.tied) {
            const nxtId = nextNoteId.get(note.id)
            if (nxtId) {
              const nxtNl = allNoteLayouts.get(nxtId)
              if (nxtNl) {
                elements.push(renderTieArc(nl, nxtNl, fs, `${note.id}-tie`))
              }
            }
          }

          // Collect for overline pass — include dots and notes with overlineCount>0, and tuplets
          const olCount = OVERLINE_COUNT[note.duration]
          if (olCount > 0 || note.tuplet !== null) {
            overlineNotes.push({
              noteId: note.id,
              overlineCount: olCount,
              x: nl.x,
              slotX: nl.slotX,
              slotWidth: nl.slotWidth,
              topY: noteTopY,
              tickOffset: nl.tickOffset,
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
        voiceRowHeight: ds.voiceRowHeight,
      })
    }
  }

  return { elements, measureData }
}
