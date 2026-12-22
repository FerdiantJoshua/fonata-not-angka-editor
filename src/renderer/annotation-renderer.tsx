import type { Score, Annotation } from "@/src/model"
import { SCORE_FONT, MEASURE_LEFT_PAD } from "@/src/model"
import { expectedMeasureLength } from "@/src/model/accessors"
import type { LayoutPlan, RowLayout, NoteLayout, MeasureLayout, SpanInterval } from "./layout"
import { ANNOTATION_FONT_SCALE, ANNOTATION_STACK_STEP_EXTRA, CUE_LOW_DOT_EXTENT, REHEARSAL_FONT_SCALE, REHEARSAL_BOX_PAD_X, REHEARSAL_BOX_PAD_Y, rehearsalBoxHeight, annotationAlignment, isRightAlignedNavigation, noteOrderKey, packAnnotationLanes, pointAnnotationOrder, flattenRows, numeralCapH, type LanePoint } from "./layout"
import { annotationHitValue } from "./hit-testing"
import { parseCue, cueHasDotsBelow } from "./cue-syntax"
import type { CueSegment } from "./cue-syntax"
import { numeralHalfW, OCTAVE_DOT_RADIUS, OCTAVE_DOT_SPACING, OCTAVE_DOT_GLYPH_GAP, ACCIDENTAL_STROKE_WIDTH } from "./note-renderer"
import type { EditorState } from "@/src/store/useEditorStore"

// ── Tunable visual constants ───────────────────────────────────────────────────
const ANNOTATION_TEXT_FILL = "#1a1a1a"
const SELECTION_FILL = "rgba(30, 138, 94, 0.18)"   // selected-annotation highlight
const SELECTION_PAD = 2                              // px padding around selected text
const CURSOR_COLOR = "rgba(30, 138, 94, 0.85)"
const CURSOR_GUIDE_FILL = "rgba(30, 138, 94, 0.10)" // subtle full-width system-band tint
const CURSOR_CARET_W = 1.5                           // px width of the part-band caret
const CURSOR_LABEL_SCALE = 0.62                      // cursor label size relative to fontSize

// Point types (endNoteId always null): the existing slot-equality-stacked lane. Also filters out
// a stale legacy "keyChange" annotation if one is somehow still persisted.
const RENDERABLE_POINT = new Set(["dynamic", "text", "modulationCue", "tempoChange", "navigation"])
const HAIRPIN_TEXT_GAP = 3   // px between a hairpin end and a mark on the same line ("p < mf")
const HAIRPIN_MIN_WIDTH = 12 // px — below this after trimming, the hairpin is drawn untrimmed

// Hairpin mouth leans OUTWARD (opposite of slur's inward lean in slur-renderer.tsx). Don't merge
// the two helpers — would break both.
const HAIRPIN_LEAN_RATIO = 0.125   // fraction of fontSize approximating half a numeral glyph's width
const HAIRPIN_MOUTH_HALF_HEIGHT = 4  // px — half the wedge's fully-open mouth height
const HAIRPIN_STROKE_COLOR = "#1a1a1a"
const HAIRPIN_SELECTED_COLOR = "rgba(30, 138, 94, 0.9)"
const HAIRPIN_STROKE_WIDTH = 1

// Rehearsal marks: bold upright text in a box, in the row's topmost band.
const REHEARSAL_BOX_STROKE = "#1a1a1a"
const REHEARSAL_BOX_STROKE_WIDTH = 1
const REHEARSAL_BASELINE_RATIO = 0.8   // text baseline, as a fraction of the font size below the text top

// ── Cached canvas text measurement ──────────────────────────────────────────────
const _measureCache = new Map<string, number>()
function measureText(text: string, size: number, bold: boolean, italic = true): number {
  if (text === "") return 0
  const key = `${size}:${bold ? "b" : "n"}:${italic ? "i" : "u"}:${text}`
  const hit = _measureCache.get(key)
  if (hit !== undefined) return hit
  let w = text.length * size * 0.5  // fallback estimate
  try {
    const canvas = document.createElement("canvas")
    const ctx = canvas.getContext("2d")
    if (ctx) {
      ctx.font = `${bold ? "bold " : ""}${italic ? "italic " : ""}${size}px serif`
      w = ctx.measureText(text).width
    }
  } catch {
    // fall through to estimate
  }
  _measureCache.set(key, w)
  return w
}

const NAVIGATION_SIGN_GLYPHS: Record<string, NavigationSignGlyphValue> = { segno: { text: "𝄋", fontSizeMultiplier: 1.5 }, coda: { text: "𝄌", fontSizeMultiplier: 2.0 } }

interface NavigationSignGlyphValue { text: string; fontSizeMultiplier: number }

// tempoChange gets a ♩= prefix; navigation sign templates store an id mapped to a glyph; else bare text.
function displayText(annotation: Annotation): string {
  if (annotation.type === "tempoChange") return `♩=${annotation.value}`
  if (annotation.type === "navigation") return NAVIGATION_SIGN_GLYPHS[annotation.value]?.text ?? annotation.value
  return annotation.value
}

// Segment drawing only when the cue has a marked numeral. Plain cues keep the one-<text> path.
function hasMarkedNumeral(segments: CueSegment[]): boolean {
  return segments.some((segment) => segment.kind === "numeral")
}

interface CueDrawInput {
  annotation: Annotation
  segments: CueSegment[]
  x: number
  baseline: number
  fontSize: number          // annotation font size
  scoreFontSize: number     // note-pass font size, the proportions' reference
  bold: boolean
  italic: boolean
}

function cueNumeralAdvance(segment: CueSegment & { kind: "numeral" }, fontSize: number, bold: boolean, italic: boolean): number {
  return measureText(segment.digit, fontSize, bold, italic)
}

function segmentAdvance(segment: CueSegment, fontSize: number, bold: boolean, italic: boolean): number {
  return segment.kind === "text" ? measureText(segment.text, fontSize, bold, italic) : cueNumeralAdvance(segment, fontSize, bold, italic)
}

function cueWidth(segments: CueSegment[], fontSize: number, bold: boolean, italic: boolean): number {
  return segments.reduce((sum, segment) => sum + segmentAdvance(segment, fontSize, bold, italic), 0)
}

// Same shapes as the note pass (sharp/flat stroke, octave dots), scaled to the annotation size.
function renderCueSegments({ annotation, segments, x, baseline, fontSize, scoreFontSize, bold, italic }: CueDrawInput): React.ReactElement[] {
  const elements: React.ReactElement[] = []
  const hitValue = annotationHitValue(annotation.id)
  const scale = fontSize / scoreFontSize
  const dotRadius = OCTAVE_DOT_RADIUS * scale
  const dotStep = dotRadius * 2 + OCTAVE_DOT_SPACING * scale
  const dotGap = OCTAVE_DOT_GLYPH_GAP * scale
  const halfWidth = numeralHalfW(fontSize)
  const capTop = baseline - numeralCapH(fontSize)

  let cursorX = x
  segments.forEach((segment, segmentIndex) => {
    const key = `ann-${annotation.id}-s${segmentIndex}`
    const advance = segmentAdvance(segment, fontSize, bold, italic)
    const digitText = segment.kind === "text" ? segment.text : segment.digit
    elements.push(
      <text
        key={key}
        x={cursorX}
        y={baseline}
        textAnchor="start"
        dominantBaseline="auto"
        fontFamily={SCORE_FONT}
        fontSize={fontSize}
        fontWeight={bold ? "bold" : "normal"}
        fontStyle={italic ? "italic" : "normal"}
        fill={ANNOTATION_TEXT_FILL}
        data-hit={hitValue}
        style={{ cursor: "pointer" }}
      >
        {digitText}
      </text>,
    )

    if (segment.kind === "numeral") {
      const centerX = cursorX + advance / 2
      if (segment.stroke !== null) {
        const sharp = segment.stroke === "sharp"
        elements.push(
          <line
            key={`${key}-stroke`}
            x1={centerX - halfWidth}
            y1={sharp ? baseline : capTop}
            x2={centerX + halfWidth}
            y2={sharp ? capTop : baseline}
            stroke={ANNOTATION_TEXT_FILL}
            strokeWidth={ACCIDENTAL_STROKE_WIDTH}
            strokeLinecap="round"
            data-hit={hitValue}
            style={{ cursor: "pointer" }}
          />,
        )
      }
      for (let dotIndex = 0; dotIndex < segment.dotsAbove; dotIndex++) {
        elements.push(
          <circle
            key={`${key}-above-${dotIndex}`}
            cx={centerX}
            cy={capTop - dotRadius - dotGap - dotIndex * dotStep}
            r={dotRadius}
            fill={ANNOTATION_TEXT_FILL}
            data-hit={hitValue}
            style={{ cursor: "pointer" }}
          />,
        )
      }
      for (let dotIndex = 0; dotIndex < segment.dotsBelow; dotIndex++) {
        elements.push(
          <circle
            key={`${key}-below-${dotIndex}`}
            cx={centerX}
            cy={baseline + dotRadius + dotGap + dotIndex * dotStep}
            r={dotRadius}
            fill={ANNOTATION_TEXT_FILL}
            data-hit={hitValue}
            style={{ cursor: "pointer" }}
          />,
        )
      }
    }
    cursorX += advance
  })
  return elements
}

interface AnchorHit { nl: NoteLayout; row: RowLayout }

// keyChange is not handled here — renderKeyChangeLabels draws it from Measure.keyChange.
// Quarter notes before each measure, summing each bar's expected length.
export function cumulativeQuartersBeforeMeasure(score: Score): number[] {
  const cumulative: number[] = []
  let total = 0
  for (let i = 0; i < score.measureProperties.length; i++) {
    cumulative[i] = total
    const length = expectedMeasureLength(score, i)
    total += length.numerator * (4 / length.denominator)
  }
  return cumulative
}

export function renderAnnotations(
  plan: LayoutPlan,
  score: Score,
  editorState: Pick<EditorState, "mode" | "cursorPosition" | "selectedAnnotationId" | "annotationBand">,
  keepTextInsideMargin = false,   // print layout: a text mark never passes the right margin
): React.ReactElement[][] {
  const elements: React.ReactElement[][] = plan.pages.map(() => [])
  const ds = score.displaySettings
  const fontSize = ds.fontSize * ANNOTATION_FONT_SCALE

  // noteId → { NoteLayout, RowLayout }
  const noteMap = new Map<string, AnchorHit>()
  // measureIndex → { MeasureLayout, RowLayout }. A split bar: measureMap holds its head (left-aligned
  // marks), measureEndMap its tail (right-aligned marks). Otherwise both hold the one entry.
  const measureMap = new Map<number, { ml: MeasureLayout; row: RowLayout }>()
  const measureEndMap = new Map<number, { ml: MeasureLayout; row: RowLayout }>()
  for (const row of flattenRows(plan)) {
    for (const ml of row.measures) {
      if (ml.piece?.role !== "tail") measureMap.set(ml.measureIndex, { ml, row })
      measureEndMap.set(ml.measureIndex, { ml, row })
      for (const id in ml.noteLayouts) {
        noteMap.set(id, { nl: ml.noteLayouts[id], row })
      }
    }
  }

  const cumQuartersBeforeMeasure = cumulativeQuartersBeforeMeasure(score)

  // Anchor x + row for a point annotation. Every type left-aligns at the slot's left edge except
  // right-aligned navigation marks, which anchor at the measure's right edge, over the barline.
  // Left-aligned navigation marks (segno) anchor just inside the measure's left barline.
  function resolveAnchor(a: Annotation): { x: number; row: RowLayout } | null {
    if (a.type === "navigation") {
      const mhit = (isRightAlignedNavigation(a) ? measureEndMap : measureMap).get(a.measureIndex)
      if (!mhit) return null
      if (isRightAlignedNavigation(a)) return { x: mhit.ml.x + mhit.ml.width, row: mhit.row }
      return { x: mhit.ml.x + MEASURE_LEFT_PAD, row: mhit.row }
    }
    if (a.noteId) {
      const hit = noteMap.get(a.noteId)
      if (hit) return { x: hit.nl.slotX, row: hit.row }
      // Tempo change on a collapsed block's first rest. That rest has no slot, so anchor just
      // inside the block's left barline. collapseMeasures allows a tempo change nowhere else in a block.
      const blockHit = measureMap.get(a.measureIndex)
      if (a.type === "tempoChange" && blockHit?.ml.isCollapsedBlock) {
        return { x: blockHit.ml.x + MEASURE_LEFT_PAD, row: blockHit.row }
      }
      return null
    }
    // Measure-anchored (noteId null): anchor at the measure's first slot left edge.
    const mhit = measureMap.get(a.measureIndex)
    if (!mhit) return null
    const firstSlot = mhit.ml.tickSlots[0]
    const x = firstSlot ? mhit.ml.x + firstSlot.x : mhit.ml.x + MEASURE_LEFT_PAD
    return { x, row: mhit.row }
  }

  // TOP of the band. Every mark (point or hairpin) sits on a line; line 0 = bottom, nearest the notes.
  // baseline = top + (totalDepth - 1 - line) * STACK_STEP.
  function bandBaseline(partId: string | null, row: RowLayout): number | null {
    if (partId === null) return row.systemAnnotationTop
    const top = row.partAnnotationTops[partId]
    return top ?? null
  }

  const inAnnotationMode = editorState.mode === "annotation"

  // ── Point lane: slot-equality stacking, untouched except alignment now folds into the key ──
  const stackIndexMap = new Map<string, number>()
  const groupSizeMap = new Map<string, number>()
  {
    const groupCount = new Map<string, number>()
    for (const a of score.annotations) {
      if (!RENDERABLE_POINT.has(a.type)) continue
      const key = `${a.partId ?? "__sys__"}:${a.measureIndex}:${a.noteId ?? ""}:${annotationAlignment(a)}`
      const idx = groupCount.get(key) ?? 0
      stackIndexMap.set(a.id, idx)
      groupCount.set(key, idx + 1)
    }
    for (const a of score.annotations) {
      if (!RENDERABLE_POINT.has(a.type)) continue
      const key = `${a.partId ?? "__sys__"}:${a.measureIndex}:${a.noteId ?? ""}:${annotationAlignment(a)}`
      groupSizeMap.set(a.id, groupCount.get(key) ?? 1)
    }
  }
  const STACK_STEP = fontSize + ANNOTATION_STACK_STEP_EXTRA

  // Row-wide point-lane max depth per (rowIndex, partId/system) — one annotation still anchors
  // to the point lane's bottom, not top, so stacking needs the row-wide max.
  const rowPartPointDepthMap = new Map<string, number>()
  for (const a of score.annotations) {
    if (!RENDERABLE_POINT.has(a.type) || a.partId === null) continue
    const anchor = resolveAnchor(a)
    if (!anchor) continue
    const localDepth = groupSizeMap.get(a.id) ?? 1
    const rowKey = `${anchor.row.rowIndex}:${a.partId}`
    rowPartPointDepthMap.set(rowKey, Math.max(rowPartPointDepthMap.get(rowKey) ?? 0, localDepth))
  }
  const rowSysPointDepthMap = new Map<number, number>()
  for (const a of score.annotations) {
    if (!RENDERABLE_POINT.has(a.type) || a.partId !== null) continue
    const anchor = resolveAnchor(a)
    if (!anchor) continue
    const localDepth = groupSizeMap.get(a.id) ?? 1
    rowSysPointDepthMap.set(anchor.row.rowIndex, Math.max(rowSysPointDepthMap.get(anchor.row.rowIndex) ?? 0, localDepth))
  }

  // ── Lines: points stack per slot; hairpins pack into the same lines where they fit.
  // Same packer as Pass 1 (packAnnotationLanes), so height and placement agree.
  const pointsByRowGroup = new Map<string, LanePoint[]>()    // `${rowIndex}:${partKey}` -> points
  for (const a of score.annotations) {
    if (!RENDERABLE_POINT.has(a.type)) continue
    const anchor = resolveAnchor(a)
    if (!anchor) continue
    const noteHit = a.noteId ? noteMap.get(a.noteId) : undefined
    const noteOrder = noteHit ? noteOrderKey(noteHit.nl.measureIndex, noteHit.nl.tickOffset) : undefined
    const key = `${anchor.row.rowIndex}:${a.partId ?? "__sys__"}`
    if (!pointsByRowGroup.has(key)) pointsByRowGroup.set(key, [])
    pointsByRowGroup.get(key)!.push({ order: pointAnnotationOrder(a, noteOrder), level: stackIndexMap.get(a.id) ?? 0, isDynamic: a.type === "dynamic" })
  }
  const spanLevelByRowAndId = new Map<string, number>()      // `${rowIndex}:${annotationId}` -> line
  const laneRowDepthMap = new Map<string, number>()          // `${rowIndex}:${partKey}` -> total lines
  for (const row of flattenRows(plan)) {
    const byGroup = new Map<string, SpanInterval[]>()
    for (const a of score.annotations) {
      if (a.endNoteId === null || a.noteId === null) continue
      const startHit = noteMap.get(a.noteId)
      const endHit = noteMap.get(a.endNoteId)
      if (!startHit || !endHit) continue
      if (startHit.row.rowIndex > row.rowIndex || endHit.row.rowIndex < row.rowIndex) continue
      const startOrder = noteOrderKey(startHit.nl.measureIndex, startHit.nl.tickOffset)
      const endOrder = noteOrderKey(endHit.nl.measureIndex, endHit.nl.tickOffset)
      const localStart = startHit.row.rowIndex < row.rowIndex ? Number.NEGATIVE_INFINITY : startOrder
      const localEnd = endHit.row.rowIndex > row.rowIndex ? Number.POSITIVE_INFINITY : endOrder
      const key = `${row.rowIndex}:${a.partId ?? "__sys__"}`
      if (!byGroup.has(key)) byGroup.set(key, [])
      byGroup.get(key)!.push({ id: a.id, start: localStart, end: localEnd })
    }
    for (const [key, intervals] of byGroup) {
      const { spanLevels, depth } = packAnnotationLanes(intervals, pointsByRowGroup.get(key) ?? [])
      for (const [id, lvl] of spanLevels) spanLevelByRowAndId.set(`${row.rowIndex}:${id}`, lvl)
      laneRowDepthMap.set(key, depth)
    }
  }

  function totalDepthFor(partId: string | null, rowIndex: number): number {
    const pointDepth = partId === null ? (rowSysPointDepthMap.get(rowIndex) ?? 0) : (rowPartPointDepthMap.get(`${rowIndex}:${partId}`) ?? 0)
    return Math.max(pointDepth, laneRowDepthMap.get(`${rowIndex}:${partId ?? "__sys__"}`) ?? 0)
  }

  // Drawn point boxes per row group and line, so a hairpin on the same line can stop short of them.
  const pointBoxesByRowGroup = new Map<string, { level: number; left: number; right: number }[]>()
  function trimAroundPoints(rowIndex: number, partId: string | null, level: number, startX: number, endX: number): { startX: number; endX: number } {
    const boxes = (pointBoxesByRowGroup.get(`${rowIndex}:${partId ?? "__sys__"}`) ?? []).filter((box) => box.level === level)
    let trimmedStart = startX
    let trimmedEnd = endX
    const middle = (startX + endX) / 2
    for (const box of boxes) {
      if (box.right + HAIRPIN_TEXT_GAP <= startX || box.left - HAIRPIN_TEXT_GAP >= endX) continue
      if ((box.left + box.right) / 2 <= middle) trimmedStart = Math.max(trimmedStart, box.right + HAIRPIN_TEXT_GAP)
      else trimmedEnd = Math.min(trimmedEnd, box.left - HAIRPIN_TEXT_GAP)
    }
    // Never let the wedge vanish: too short after trimming → draw it untrimmed.
    if (trimmedEnd - trimmedStart < HAIRPIN_MIN_WIDTH) return { startX, endX }
    return { startX: trimmedStart, endX: trimmedEnd }
  }

  // ── Point annotation glyphs (+ selection highlight) ──
  for (const a of score.annotations) {
    if (!RENDERABLE_POINT.has(a.type)) continue
    const anchor = resolveAnchor(a)
    if (!anchor) continue
    const baseline = bandBaseline(a.partId, anchor.row)
    if (baseline === null) continue
    const pageElements = elements[anchor.row.pageIndex]

    const stackIdx = stackIndexMap.get(a.id) ?? 0
    const totalDepth = totalDepthFor(a.partId, anchor.row.rowIndex) || (groupSizeMap.get(a.id) ?? 1)
    const stackedBaseline = baseline + (totalDepth - 1 - stackIdx) * STACK_STEP
    
    const text = displayText(a)
    const isNavigation = a.type === "navigation"
    const isRightAligned = isRightAlignedNavigation(a)
    const fontSizeMultiplier = NAVIGATION_SIGN_GLYPHS[a.value]?.fontSizeMultiplier ?? 1
    const annotationFontSize = fontSize * fontSizeMultiplier
    const bold = a.type === "dynamic" || isNavigation || (a.bold ?? false)
    const italic = isNavigation ? false : a.type === "dynamic" ? true : a.italic
    const cueSegments = a.type === "modulationCue" ? parseCue(a.value) : null
    const drawCueSegments = cueSegments !== null && hasMarkedNumeral(cueSegments)
    const w = drawCueSegments ? cueWidth(cueSegments, annotationFontSize, bold, italic) : measureText(text, annotationFontSize, bold, italic)
    // Too wide for the space left: end at the margin instead. "end" anchoring lands it exactly,
    // whatever the measured width.
    const rightMargin = plan.canvasWidth - plan.marginsPx.right
    const pulledIn = keepTextInsideMargin && a.type === "text" && anchor.x + w > rightMargin
    const endAnchored = isRightAligned || pulledIn
    const textX = pulledIn ? rightMargin : anchor.x
    const textAnchor = endAnchored ? "end" : "start"
    const boxX = endAnchored ? textX - w : textX
    const boxKey = `${anchor.row.rowIndex}:${a.partId ?? "__sys__"}`
    if (!pointBoxesByRowGroup.has(boxKey)) pointBoxesByRowGroup.set(boxKey, [])
    pointBoxesByRowGroup.get(boxKey)!.push({ level: stackIdx, left: boxX, right: boxX + w })
    const boxHeight = annotationFontSize + SELECTION_PAD + (drawCueSegments && cueHasDotsBelow(cueSegments) ? CUE_LOW_DOT_EXTENT : 0)

    if (inAnnotationMode && a.id === editorState.selectedAnnotationId) {
      pageElements.push(
        <rect
          key={`ann-sel-${a.id}`}
          x={boxX - SELECTION_PAD}
          y={stackedBaseline - annotationFontSize + SELECTION_PAD / 2}
          width={w + SELECTION_PAD * 2}
          height={boxHeight}
          rx={2}
          ry={2}
          fill={SELECTION_FILL}
          stroke="none"
          pointerEvents="none"
        />,
      )
    }

    // Bounding hit target behind the glyph ink so a near-miss click still resolves to this annotation.
    pageElements.push(
      <rect
        key={`annhit-${a.id}`}
        x={boxX - SELECTION_PAD}
        y={stackedBaseline - annotationFontSize + SELECTION_PAD / 2}
        width={w + SELECTION_PAD * 2}
        height={boxHeight}
        fill="transparent"
        data-hit={annotationHitValue(a.id)}
        style={{ cursor: "pointer" }}
      />,
    )

    if (drawCueSegments) {
      pageElements.push(...renderCueSegments({
        annotation: a,
        segments: cueSegments,
        x: anchor.x,
        baseline: stackedBaseline,
        fontSize: annotationFontSize,
        scoreFontSize: ds.fontSize,
        bold,
        italic: italic ?? false,
      }))
      continue
    }

    pageElements.push(
      <text
        key={`ann-${a.id}`}
        x={textX}
        y={stackedBaseline}
        textAnchor={textAnchor}
        dominantBaseline="auto"
        fontFamily={SCORE_FONT}
        fontSize={annotationFontSize}
        fontWeight={bold ? "bold" : "normal"}
        fontStyle={italic ? "italic" : "normal"}
        fill={ANNOTATION_TEXT_FILL}
        data-hit={annotationHitValue(a.id)}
        style={{ cursor: "pointer" }}
      >
        {text}
      </text>,
    )
  }

  // ── Rehearsal marks ──
  // Not part of the stacking above: each sits alone in the rehearsal band (RowLayout.rehearsalBandTop).
  // Left edge = the measure's left barline + MEASURE_LEFT_PAD, the same x a segno starts at.
  // Claims no horizontal space: the box may reach over the next slots.
  {
    const rehearsalFontSize = ds.fontSize * REHEARSAL_FONT_SCALE
    const boxHeight = rehearsalBoxHeight(ds.fontSize)
    for (const a of score.annotations) {
      if (a.type !== "rehearsal") continue
      const mhit = measureMap.get(a.measureIndex)
      if (!mhit || mhit.row.rehearsalBandTop === null) continue
      const boxX = mhit.ml.x + MEASURE_LEFT_PAD
      const boxY = mhit.row.rehearsalBandTop
      // Never narrower than tall, so a one-letter mark gets a square box.
      const boxWidth = Math.max(boxHeight, measureText(a.value, rehearsalFontSize, true, false) + 2 * REHEARSAL_BOX_PAD_X)
      const selected = inAnnotationMode && a.id === editorState.selectedAnnotationId
      elements[mhit.row.pageIndex].push(
        <rect
          key={`rehearsal-box-${a.id}`}
          x={boxX}
          y={boxY}
          width={boxWidth}
          height={boxHeight}
          fill={selected ? SELECTION_FILL : "transparent"}
          stroke={REHEARSAL_BOX_STROKE}
          strokeWidth={REHEARSAL_BOX_STROKE_WIDTH}
          data-hit={annotationHitValue(a.id)}
          style={{ cursor: "pointer" }}
        />,
        <text
          key={`rehearsal-${a.id}`}
          x={boxX + boxWidth / 2}
          y={boxY + REHEARSAL_BOX_PAD_Y + rehearsalFontSize * REHEARSAL_BASELINE_RATIO}
          textAnchor="middle"
          dominantBaseline="auto"
          fontFamily={SCORE_FONT}
          fontSize={rehearsalFontSize}
          fontWeight="bold"
          fontStyle="normal"
          fill={ANNOTATION_TEXT_FILL}
          data-hit={annotationHitValue(a.id)}
          style={{ cursor: "pointer" }}
        >
          {a.value}
        </text>,
      )
    }
  }

  // ── Span annotation wedges (hairpins) ──
  for (const a of score.annotations) {
    if (a.type !== "hairpin" || a.endNoteId === null || a.noteId === null) continue
    const startHit = noteMap.get(a.noteId)
    const endHit = noteMap.get(a.endNoteId)
    if (!startHit || !endHit) continue
    const selected = a.id === editorState.selectedAnnotationId

    if (startHit.row.rowIndex === endHit.row.rowIndex) {
      const row = startHit.row
      const baseline = bandBaseline(a.partId, row)
      if (baseline === null) continue
      const level = spanLevelByRowAndId.get(`${row.rowIndex}:${a.id}`) ?? 0
      const totalDepth = totalDepthFor(a.partId, row.rowIndex)
      const stackedBaseline = baseline + (totalDepth - 1 - level) * STACK_STEP
      const leaned = leanOutward(startHit.nl.x, endHit.nl.x, ds.fontSize)
      // A single-note hairpin swells over the whole note, so it runs to its slot's right edge.
      const isSingleNote = a.noteId === a.endNoteId
      const rawEndX = isSingleNote ? Math.max(leaned.endX, endHit.nl.slotX + endHit.nl.slotWidth) : leaned.endX
      const { startX, endX } = trimAroundPoints(row.rowIndex, a.partId, level, leaned.startX, rawEndX)
      renderHairpinSegment(elements[row.pageIndex], a, startX, endX, 0, 1, stackedBaseline, selected)
      continue
    }

    // Row-split: one segment per row crossed, mouth opening proportional to span consumed at
    // each row boundary. Uses real quarter-note units (quarterPos), not noteOrderKey — that key's
    // fixed per-measure multiplier is fine for ordering but wrong for interpolation.
    const rows = flattenRows(plan)
    function quarterPos(measureIndex: number, tickOffset: number): number {
      const division = measureMap.get(measureIndex)?.ml.division ?? 1
      return cumQuartersBeforeMeasure[measureIndex] + tickOffset / division
    }
    const startQ = quarterPos(startHit.nl.measureIndex, startHit.nl.tickOffset)
    const endQ = quarterPos(endHit.nl.measureIndex, endHit.nl.tickOffset)
    const totalSpanQ = endQ - startQ || 1

    function fractionAtRowStart(rowIndex: number): number {
      const row = rows.find((r) => r.rowIndex === rowIndex)
      const firstMeasure = row?.measures[0]
      if (!firstMeasure) return 0
      // A row that starts mid-bar starts that far into the bar.
      const q = (cumQuartersBeforeMeasure[firstMeasure.measureIndex] ?? 0) + (firstMeasure.piece?.startTick ?? 0) / firstMeasure.division
      return Math.max(0, Math.min(1, (q - startQ) / totalSpanQ))
    }

    for (let ri = startHit.row.rowIndex; ri <= endHit.row.rowIndex; ri++) {
      const row = rows.find((r) => r.rowIndex === ri)
      if (!row) continue
      const baseline = bandBaseline(a.partId, row)
      if (baseline === null) continue
      const level = spanLevelByRowAndId.get(`${ri}:${a.id}`) ?? 0
      const totalDepth = totalDepthFor(a.partId, ri)
      const stackedBaseline = baseline + (totalDepth - 1 - level) * STACK_STEP

      const isStartRow = ri === startHit.row.rowIndex
      const isEndRow = ri === endHit.row.rowIndex
      const lastMeasure = row.measures[row.measures.length - 1]
      const rowRightEdge = lastMeasure ? lastMeasure.x + lastMeasure.width : row.contentX

      const pStart = isStartRow ? 0 : fractionAtRowStart(ri)
      const pEnd = isEndRow ? 1 : fractionAtRowStart(ri + 1)
      const rawStartX = isStartRow ? leanOutward(startHit.nl.x, endHit.nl.x, ds.fontSize).startX : row.contentX
      const rawEndX = isEndRow ? leanOutward(startHit.nl.x, endHit.nl.x, ds.fontSize).endX : rowRightEdge
      const { startX: segStartX, endX: segEndX } = trimAroundPoints(ri, a.partId, level, rawStartX, rawEndX)

      renderHairpinSegment(elements[row.pageIndex], a, segStartX, segEndX, pStart, pEnd, stackedBaseline, selected)
    }
  }

  // ── Transient annotation cursor (drawn on the fly; reserves no layout space) ──
  if (inAnnotationMode && editorState.cursorPosition) {
    const { partId, measureIndex, noteIndex } = editorState.cursorPosition
    const part = score.parts.find((p) => p.id === partId)
    const cursorNote = part?.measures[measureIndex]?.notes[noteIndex]
    const labelSize = ds.fontSize * CURSOR_LABEL_SCALE

    if (cursorNote) {
      const hit = noteMap.get(cursorNote.id)
      if (hit) {
        const { nl, row } = hit
        const pageElements = elements[row.pageIndex]
        if (editorState.annotationBand === "system") {
          // Full-width guide across the row, labeled ALL.
          const y = row.systemAnnotationTop ?? (row.labelBandTop + fontSize)
          const x1 = plan.marginsPx.left
          const x2 = plan.canvasWidth - plan.marginsPx.right
          pageElements.push(
            <rect
              key="ann-cursor-sys-bg"
              x={x1}
              y={y - fontSize}
              width={x2 - x1}
              height={fontSize + 2}
              fill={CURSOR_GUIDE_FILL}
              stroke="none"
              pointerEvents="none"
            />,
            <line
              key="ann-cursor-sys-line"
              x1={x1}
              y1={y + 1}
              x2={x2}
              y2={y + 1}
              stroke={CURSOR_COLOR}
              strokeWidth={1}
              strokeDasharray="4 3"
              pointerEvents="none"
            />,
            <text
              key="ann-cursor-sys-label"
              x={x1 + 2}
              y={y - 1}
              textAnchor="start"
              dominantBaseline="auto"
              fontFamily={SCORE_FONT}
              fontSize={labelSize}
              fontWeight="bold"
              fill={CURSOR_COLOR}
            >
              ALL
            </text>,
          )
          // Slot tick so the horizontal position is visible too.
          pageElements.push(
            <line
              key="ann-cursor-sys-tick"
              x1={nl.slotX}
              y1={y - fontSize}
              x2={nl.slotX}
              y2={y + 2}
              stroke={CURSOR_COLOR}
              strokeWidth={CURSOR_CARET_W}
              pointerEvents="none"
            />,
          )
        } else {
          // Localized caret just above this part's notes, labeled with the part name.
          const caretBottom = nl.topY - 1
          const caretTop = caretBottom - fontSize
          pageElements.push(
            <line
              key="ann-cursor-caret"
              x1={nl.slotX}
              y1={caretTop}
              x2={nl.slotX}
              y2={caretBottom}
              stroke={CURSOR_COLOR}
              strokeWidth={CURSOR_CARET_W}
              pointerEvents="none"
            />,
            <text
              key="ann-cursor-label"
              x={nl.slotX + 3}
              y={caretTop + labelSize}
              textAnchor="start"
              dominantBaseline="auto"
              fontFamily={SCORE_FONT}
              fontSize={labelSize}
              fontWeight="bold"
              fill={CURSOR_COLOR}
            >
              {part?.name?.charAt(0) ?? "?"}
            </text>,
          )
        }
      }
    }
  }

  return elements
}

// Leans OUTWARD: start's left edge to end's right edge (inverse of slur's inward lean). Falls
// back to raw centres if that would invert the span.
function leanOutward(startX: number, endX: number, fontSize: number): { startX: number; endX: number } {
  const lean = fontSize * HAIRPIN_LEAN_RATIO
  const leanedStart = startX - lean
  const leanedEnd = endX + lean
  if (leanedStart >= leanedEnd) return { startX, endX }
  return { startX: leanedStart, endX: leanedEnd }
}

// Half-mouth-height at fraction p (0 = span start, 1 = span end) of the total span consumed.
// "cresc" opens left-to-right (closed at 0, fully open at 1); "dim" is the mirror.
function hairpinHalfHeight(value: string, p: number): number {
  const frac = value === "dim" ? 1 - p : p
  return frac * HAIRPIN_MOUTH_HALF_HEIGHT
}

// Renders one row-segment of a hairpin wedge as two lines (upper/lower) plus a bounding hit rect.
function renderHairpinSegment(
  pageElements: React.ReactElement[],
  a: Annotation,
  segStartX: number,
  segEndX: number,
  pStart: number,
  pEnd: number,
  baseline: number,
  selected: boolean,
): void {
  if (segEndX <= segStartX) return
  const halfStart = hairpinHalfHeight(a.value, pStart)
  const halfEnd = hairpinHalfHeight(a.value, pEnd)
  const color = selected ? HAIRPIN_SELECTED_COLOR : HAIRPIN_STROKE_COLOR
  const hitValue = annotationHitValue(a.id)
  const key = `hairpin-${a.id}-${Math.round(segStartX)}`

  pageElements.push(
    <rect
      key={`${key}-hit`}
      x={segStartX}
      y={baseline - HAIRPIN_MOUTH_HALF_HEIGHT}
      width={segEndX - segStartX}
      height={HAIRPIN_MOUTH_HALF_HEIGHT * 2}
      fill="transparent"
      data-hit={hitValue}
      style={{ cursor: "pointer" }}
    />,
    <line
      key={`${key}-upper`}
      x1={segStartX}
      y1={baseline - halfStart}
      x2={segEndX}
      y2={baseline - halfEnd}
      stroke={color}
      strokeWidth={HAIRPIN_STROKE_WIDTH}
      data-hit={hitValue}
      style={{ cursor: "pointer" }}
    />,
    <line
      key={`${key}-lower`}
      x1={segStartX}
      y1={baseline + halfStart}
      x2={segEndX}
      y2={baseline + halfEnd}
      stroke={color}
      strokeWidth={HAIRPIN_STROKE_WIDTH}
      data-hit={hitValue}
      style={{ cursor: "pointer" }}
    />,
  )
}
