import type { Score, Note, ScoreDisplaySettings } from "@/src/model"
import { OVERLINE_COUNT, SCORE_FONT } from "@/src/model"
import { buildTieTargets, effectiveTimeSignatures, pickupBeatOffsetTicks, voiceLinePitch } from "@/src/model/accessors"
import type { LayoutPlan, NoteLayout } from "./layout"
import { numeralCapH, flattenRows } from "./layout"
import { buildArcPath, buildHalfDomePath, leanEndpoints, noteBelowAnchorY } from "./slur-renderer"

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
const TIE_STROKE_COLOR = "#1a1a1a"
const TIE_STROKE_WIDTH = 1
const TIE_SPLIT_MIN_WIDTH = 24     // px — min width of a row-crossing tie piece (matches the slur's)

// ── Internal helpers ────────────────────────────────────────────────────────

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

// Pushes into the page bucket(s) it belongs to (a split tie's two pieces can land on different pages).
// A tie uses a "below" slur's anchor and arc shape, so the two line up and the row height budget
// (belowArcH in layout) covers both. A tie crossing a row break draws two half domes.
function renderTieArc(
  plan: LayoutPlan,
  fromNoteLayout: NoteLayout,
  fromNote: Note,
  toNoteLayout: NoteLayout,
  toNote: Note | undefined,
  fontSize: number,
  key: string,
  rowPageMap: Map<number, number>,
  elementsByPage: React.ReactElement[][],
): void {
  const fromRowIdx = noteRowIndex(plan, fromNoteLayout.measureIndex)
  const toRowIdx   = noteRowIndex(plan, toNoteLayout.measureIndex)
  const fromPage = rowPageMap.get(fromRowIdx) ?? 0
  const toPage = rowPageMap.get(toRowIdx) ?? 0
  const fromAnchorY = noteBelowAnchorY(fromNoteLayout, fromNote)
  const toAnchorY = noteBelowAnchorY(toNoteLayout, toNote)

  const rows = flattenRows(plan)
  const startRow = fromRowIdx >= 0 ? rows.find((r) => r.rowIndex === fromRowIdx) : undefined
  const endRow = toRowIdx >= 0 ? rows.find((r) => r.rowIndex === toRowIdx) : undefined
  const tiePath = (d: string, pathKey: string) => (
    <path key={pathKey} d={d} fill="none" stroke={TIE_STROKE_COLOR} strokeWidth={TIE_STROKE_WIDTH} />
  )

  if (fromRowIdx === toRowIdx || !startRow || !endRow) {
    const { startX, endX } = leanEndpoints(fromNoteLayout.x, toNoteLayout.x, fontSize)
    const baselineY = Math.max(fromAnchorY, toAnchorY)
    elementsByPage[fromPage]?.push(tiePath(buildArcPath(startX, endX, baselineY, Math.abs(endX - startX), "below"), key))
    return
  }

  // Start piece: from the tied note, open at the start row's right edge.
  const lastStartMeasure = startRow.measures[startRow.measures.length - 1]
  const rowRightEdge = lastStartMeasure ? lastStartMeasure.x + lastStartMeasure.width : fromNoteLayout.x
  const { startX } = leanEndpoints(fromNoteLayout.x, rowRightEdge, fontSize)
  const startOpenX = Math.max(rowRightEdge, startX + TIE_SPLIT_MIN_WIDTH)
  elementsByPage[fromPage]?.push(tiePath(buildHalfDomePath(startX, startOpenX, fromAnchorY, "below", true), `${key}-start`))

  // End piece: open at the end row's left edge, landing on the target note.
  const rowLeftEdge = endRow.contentX
  const { endX } = leanEndpoints(rowLeftEdge, toNoteLayout.x, fontSize)
  const endOpenX = Math.min(rowLeftEdge, endX - TIE_SPLIT_MIN_WIDTH)
  elementsByPage[toPage]?.push(tiePath(buildHalfDomePath(endX, endOpenX, toAnchorY, "below", false), `${key}-end`))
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

  // Tie targets skip the tied note's own sustain dots, across barlines if needed.
  const nextNoteId = buildTieTargets(score)
  const noteById = new Map<string, Note>()
  for (const part of score.parts) {
    for (const measure of part.measures) for (const note of measure.notes) noteById.set(note.id, note)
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
                renderTieArc(plan, noteLayout, note, nxtNl, noteById.get(nxtId), fontSize, `${note.id}-tie`, rowPageMap, elements)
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
