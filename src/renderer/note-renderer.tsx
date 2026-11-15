import type { Score, Note, ScoreDisplaySettings } from "@/src/model"
import { OVERLINE_COUNT, SCORE_FONT } from "@/src/model"
import { effectiveTimeSignatures, pickupBeatOffsetTicks, voiceLinePitch } from "@/src/model/accessors"
import type { LayoutPlan, NoteLayout } from "./layout"
import { numeralCapH, flattenRows } from "./layout"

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
  pageIndex: number
  parts: PartOverlineData[]
  division: number
  timeSignature: { numerator: number; denominator: number }
  // Added to each note's tickOffset before beat bucketing (pickup bars only).
  beatOffsetTicks: number
  partTops: Record<string, number>   // partId → absolute top y of that part
  voiceRowHeight: number
}

// ── Module constants ─────────────────────────────────────────────────────────

export const OCTAVE_DOT_RADIUS = 1.25
export const OCTAVE_DOT_SPACING = 2        // px gap between stacked octave dots (beyond diameter)
export const OCTAVE_DOT_GLYPH_GAP = 1.2   // px clearance between numeral cap/baseline and first dot
const DURATION_DOT_RADIUS = 1.2    // radius of augmentation dot (type:"dot" notes)
const DURATION_DOT_Y_OFFSET = 2    // px above baseline for augmentation dot center
export const ACCIDENTAL_STROKE_WIDTH = 1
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
export function numeralHalfW(fontSize: number): number { return fontSize * 0.35 }

// ── Element renderers ───────────────────────────────────────────────────────

// One voice line's drawn pitch. `keySuffix` is "" for line 1, so an unsplit note keeps its keys.
interface LineGlyph {
  degree: number | null
  octave: number
  accidental: Note["accidental"]
  y: number           // numeral baseline of this line
  keySuffix: string
}

function renderNumeral(note: Note, glyph: LineGlyph, noteLayout: NoteLayout, fontSize: number): React.ReactElement {
  const text = glyph.degree !== null ? String(glyph.degree) : "0"
  return (
    <text
      key={`${note.id}-num${glyph.keySuffix}`}
      x={noteLayout.x}
      y={glyph.y}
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

function renderAccidental(note: Note, glyph: LineGlyph, noteLayout: NoteLayout, fontSize: number): React.ReactElement | null {
  if (!glyph.accidental) return null
  const hw = numeralHalfW(fontSize)
  const top = glyph.y - numeralCapH(fontSize)
  const key = `${note.id}-acc${glyph.keySuffix}`

  if (glyph.accidental === "sharp") {
    return (
      <line
        key={key}
        x1={noteLayout.x - hw} y1={glyph.y}
        x2={noteLayout.x + hw} y2={top}
        stroke="#1a1a1a" strokeWidth={ACCIDENTAL_STROKE_WIDTH} strokeLinecap="round"
      />
    )
  }
  if (glyph.accidental === "flat") {
    return (
      <line
        key={key}
        x1={noteLayout.x - hw} y1={top}
        x2={noteLayout.x + hw} y2={glyph.y}
        stroke="#1a1a1a" strokeWidth={ACCIDENTAL_STROKE_WIDTH} strokeLinecap="round"
      />
    )
  }
  // natural — right of numeral, baseline-aligned
  return (
    <text
      key={key}
      x={noteLayout.x + numeralHalfW(fontSize) + NATURAL_X_GAP}
      y={glyph.y}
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

function renderOctaveDots(note: Note, glyph: LineGlyph, noteLayout: NoteLayout, fontSize: number): React.ReactElement[] {
  const { octave } = glyph
  if (octave === 0) return []
  const els: React.ReactElement[] = []
  const count = Math.abs(octave)
  const r = OCTAVE_DOT_RADIUS
  const step = r * 2 + OCTAVE_DOT_SPACING  // vertical distance between stacked dots
  // First dot sits just above/below the numeral; additional dots stack further out
  const baseAboveY = glyph.y - numeralCapH(fontSize) - r - OCTAVE_DOT_GLYPH_GAP
  const baseBelowY = glyph.y + r + OCTAVE_DOT_GLYPH_GAP

  for (let i = 0; i < count; i++) {
    const cy = octave > 0
      ? baseAboveY - i * step   // stack upward for octave above
      : baseBelowY + i * step   // stack downward for octave below
    els.push(<circle key={`${note.id}-oct${glyph.keySuffix}-${i}`} cx={noteLayout.x} cy={cy} r={r} fill="#1a1a1a" />)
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

// Rows hold a contiguous range of measures, so binary search works.
function noteRowIndex(plan: LayoutPlan, measureIndex: number): number {
  const rows = flattenRows(plan)
  let lo = 0, hi = rows.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1
    const row = rows[mid]
    const first = row.measures[0]?.measureIndex ?? -1
    const last  = row.measures[row.measures.length - 1]?.measureIndex ?? -1
    if (measureIndex < first)     hi = mid - 1
    else if (measureIndex > last) lo = mid + 1
    else                          return row.rowIndex
  }
  return -1
}

// Pushes into the page bucket(s) it belongs to — a split tie's two segments can land on
// different pages.
function renderTieArc(
  plan: LayoutPlan,
  fromNoteLayout: NoteLayout,
  toNoteLayout: NoteLayout,
  fontSize: number,
  key: string,
  rowPageMap: Map<number, number>,
  elementsByPage: React.ReactElement[][],
): void {
  const fromRowIdx = noteRowIndex(plan, fromNoteLayout.measureIndex)
  const toRowIdx   = noteRowIndex(plan, toNoteLayout.measureIndex)
  const fromPage = rowPageMap.get(fromRowIdx) ?? 0
  const toPage = rowPageMap.get(toRowIdx) ?? 0

  const x1 = fromNoteLayout.x + numeralHalfW(fontSize)
  const x2 = toNoteLayout.x - numeralHalfW(fontSize)
  const y1 = fromNoteLayout.y
  const y2 = toNoteLayout.y

  const rows = flattenRows(plan)
  const startRow = fromRowIdx >= 0 ? rows.find((r) => r.rowIndex === fromRowIdx) : undefined
  const endRow = toRowIdx >= 0 ? rows.find((r) => r.rowIndex === toRowIdx) : undefined

  if (fromRowIdx === toRowIdx || !startRow || !endRow) {
    // Same row (or layout not found): single-arc path (original behaviour)
    const cy = y1 + TIE_ARC_BULGE
    const midX = (x1 + x2) / 2
    const d = `M ${x1} ${y1} C ${midX} ${cy}, ${midX} ${cy}, ${x2} ${y2}`
    elementsByPage[fromPage]?.push(<path key={key} d={d} fill="none" stroke="#1a1a1a" strokeWidth={1} />)
    return
  }

  // Right edge of start row (last measure's x + width)
  const lastStartMeasure = startRow.measures[startRow.measures.length - 1]
  const rowRightEdge = lastStartMeasure ? lastStartMeasure.x + lastStartMeasure.width : x1

  // Left edge of end row (contentX)
  const rowLeftEdge = endRow.contentX

  // Start-row segment: x1 → rowRightEdge (both at y1 baseline, bulge downward)
  const startMidX = (x1 + rowRightEdge) / 2
  const dStart = `M ${x1} ${y1} C ${startMidX} ${y1 + TIE_ARC_BULGE}, ${startMidX} ${y1 + TIE_ARC_BULGE}, ${rowRightEdge} ${y1}`

  // End-row segment: rowLeftEdge → x2 (both at y2 baseline, bulge downward)
  const endMidX = (rowLeftEdge + x2) / 2
  const dEnd = `M ${rowLeftEdge} ${y2} C ${endMidX} ${y2 + TIE_ARC_BULGE}, ${endMidX} ${y2 + TIE_ARC_BULGE}, ${x2} ${y2}`

  elementsByPage[fromPage]?.push(<path key={`${key}-start`} d={dStart} fill="none" stroke="#1a1a1a" strokeWidth={1} />)
  elementsByPage[toPage]?.push(<path key={`${key}-end`} d={dEnd} fill="none" stroke="#1a1a1a" strokeWidth={1} />)
}

// ── renderNotes ─────────────────────────────────────────────────────────────

export function renderNotes(
  plan: LayoutPlan,
  score: Score,
): {
  elements: React.ReactElement[][]
  measureData: MeasureOverlineData[]
} {
  const displaySettings: ScoreDisplaySettings = score.displaySettings
  const fontSize = displaySettings.fontSize
  const elements: React.ReactElement[][] = plan.pages.map(() => [])
  const measureData: MeasureOverlineData[] = []
  const tsPerMeasure = effectiveTimeSignatures(score)

  // Flat map of all noteLayouts for tie arc resolution, plus row → page for bucketing.
  const allNoteLayouts = new Map<string, NoteLayout>()
  const rowPageMap = new Map<number, number>()
  for (const row of flattenRows(plan)) {
    rowPageMap.set(row.rowIndex, row.pageIndex)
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
  for (const row of flattenRows(plan)) {
    const pageElements = elements[row.pageIndex]
    for (const measure of row.measures) {
      const overlineParts: PartOverlineData[] = []

      for (const partId of row.partOrder) {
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
            pageElements.push(renderDotNote(note, noteLayout))
          } else if (note.type === "rest") {
            pageElements.push(renderNumeral(note, { degree: null, octave: 0, accidental: null, y: noteLayout.y, keySuffix: "" }, noteLayout, fontSize))
          } else {
            // note — one numeral + octave dots + accidental per voice line (a split note has up to 3)
            noteLayout.lineYs.forEach((lineY, lineIndex) => {
              const pitch = voiceLinePitch(note, lineIndex + 1)
              if (!pitch) return
              const glyph: LineGlyph = { ...pitch, y: lineY, keySuffix: lineIndex === 0 ? "" : `-L${lineIndex + 1}` }
              pageElements.push(renderNumeral(note, glyph, noteLayout, fontSize))
              const acc = renderAccidental(note, glyph, noteLayout, fontSize)
              if (acc) pageElements.push(acc)
              pageElements.push(...renderOctaveDots(note, glyph, noteLayout, fontSize))
            })
            // articulations are rendered in another pass articulation-renderer.tsx
          }

          // Tie arc
          if (note.tied) {
            const nxtId = nextNoteId.get(note.id)
            if (nxtId) {
              const nxtNl = allNoteLayouts.get(nxtId)
              if (nxtNl) {
                renderTieArc(plan, noteLayout, nxtNl, fontSize, `${note.id}-tie`, rowPageMap, elements)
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

      const barTimeSignature = tsPerMeasure[measure.measureIndex] ?? score.timeSignature
      const beatOffsetTicks = pickupBeatOffsetTicks(score, measure.measureIndex, measure.division)

      measureData.push({
        measureIndex: measure.measureIndex,
        rowIndex: row.rowIndex,
        pageIndex: row.pageIndex,
        parts: overlineParts,
        division: measure.division,
        timeSignature: barTimeSignature,
        beatOffsetTicks,
        partTops: row.partTops,
        voiceRowHeight: displaySettings.voiceRowHeight,
      })
    }
  }

  return { elements, measureData }
}
