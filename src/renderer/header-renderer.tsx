import type { Score, KeySignature, TonicMode } from "@/src/model"
import { SCORE_FONT, keySignatureToName, nameToKeySignature, tonicModeLabel, tonicNameInMode } from "@/src/model"
import { resolveChangeLabelStyle } from "@/src/model/accessors"
import type { LayoutPlan } from "./layout"
import { KEY_CHANGE_FONT_SCALE, HEADER_TEMPO_LINE_FONT_SCALE, HEADER_TEMPO_LINE_GAP, creditColumns, creditLineStep, flattenRows } from "./layout"

// ── Module constants ─────────────────────────────────────────────────────────

const HEADER_INITIAL_Y_PAD = 4      // px from top margin to first header element
const TITLE_FONT_SCALE = 1.5
const TITLE_BOTTOM_GAP = 6          // px below title before next element
const SUBTITLE_FONT_SCALE = 1.1
const SUBTITLE_BOTTOM_GAP = 4       // px below subtitle before next element
const ATTR_FONT_SCALE = 0.9         // font scale for composer / lyricist / info lines
const ATTR_BOTTOM_GAP = 4           // px below attribute line
const KEY_TIME_BOTTOM_GAP = 6       // px gap above the key/meter line
const KEY_METER_GAP = 24            // px between the key label and the meter on line 1 (tspan dx — SVG collapses spaces)
const TEMPO_LABEL_GAP = 12          // px between ♩ = <bpm> and the tempo label on line 2
// KEY_CHANGE_FONT_SCALE imported from layout.ts so the reserved band size can't drift from the rendered label.
const KEY_CHANGE_X_INSET = 4        // px inset from measure left edge for key change label
const FOOTER_FONT_SCALE = 0.75
const FOOTER_Y_OFFSET = 12          // px the footer sits above the canvas bottom margin
const PART_LABEL_FONT_SCALE = 0.7
const RUNNING_HEAD_FONT_SCALE = 0.85    // running head title text size relative to score fontSize
const PAGE_NUMBER_FONT_SCALE = 0.75
const WATERMARK_FONT_SCALE = 0.6
const WATERMARK_FILL = "#9ca3af"
// TODO: set once the app has a public URL — the watermark appends " (<url>)" when non-empty.
const WATERMARK_URL = "fonata.justquarter.com"
// One entry per line; the last line sits on the footer baseline, earlier lines stack upward.
const WATERMARK_LINES = ["Made with Fonata · editor not angka", `(${(WATERMARK_URL ? [WATERMARK_URL] : [])})`]
const WATERMARK_LINE_HEIGHT = 1.2 // × watermark font size

const WATERMARK_ASCENT = 0.8        // × watermark font size, top of the glyphs above the baseline

// How far the footer's tallest item (the watermark) reaches above the page's content bottom.
// Fill page height keeps rows clear of it when it spreads them down the page.
export function footerOverhang(fontSize: number): number {
  const watermarkFontSize = fontSize * WATERMARK_FONT_SCALE
  const height = watermarkFontSize * ((WATERMARK_LINES.length - 1) * WATERMARK_LINE_HEIGHT + WATERMARK_ASCENT)
  return Math.max(0, height - FOOTER_Y_OFFSET)
}

// ── renderPartLabels ─────────────────────────────────────────────────────────

export function renderPartLabels(plan: LayoutPlan, score: Score): React.ReactElement[][] {
  const elements: React.ReactElement[][] = plan.pages.map(() => [])
  const ds = score.displaySettings
  const fs = ds.fontSize
  const labelCenterX = plan.marginsPx.left + ds.voiceLabelWidth / 2

  for (const row of flattenRows(plan)) {
    for (const partId of row.partOrder) {
      const part = score.parts.find((p) => p.id === partId)
      if (!part?.name) continue

      const partTop = row.partTops[partId]
      if (partTop === undefined) continue

      let cy = partTop + ds.voiceRowHeight / 2
      if (row.partBaselines[partId]) {
        cy = row.partBaselines[partId] - ds.fontSize / 4
      }

      elements[row.pageIndex].push(
        <text
          key={`plbl-r${row.rowIndex}-${partId}`}
          x={labelCenterX}
          y={cy}
          textAnchor="middle"
          dominantBaseline="middle"
          fontFamily={SCORE_FONT}
          fontSize={fs * PART_LABEL_FONT_SCALE}
          fill="#1a1a1a"
        >
          {part.name}
        </text>
      )
    }
  }

  return elements
}

// ── formatKeyLabel ───────────────────────────────────────────────────────────

export function formatKeyLabel(ks: KeySignature, tonicMode: TonicMode): string {
  // Reserved modes (not Do/La) show their own syllable with the major tonic.
  return `${tonicModeLabel(tonicMode)} = ${tonicNameInMode(keySignatureToName(ks), tonicMode)}`
}

// ── renderHeader (page 0 only — full title block) ────────────────────────────

export function renderHeader(score: Score, plan: LayoutPlan): React.ReactElement[] {
  const elements: React.ReactElement[] = []
  const ds = score.displaySettings
  const fs = ds.fontSize
  const marginL = plan.marginsPx.left
  const marginR = plan.marginsPx.right
  const canvasWidth = plan.canvasWidth
  const centerX = canvasWidth / 2

  let y = plan.marginsPx.top + HEADER_INITIAL_Y_PAD

  // Title
  if (score.title) {
    y += fs * TITLE_FONT_SCALE
    elements.push(
      <text
        key="hdr-title"
        x={centerX} y={y}
        textAnchor="middle" dominantBaseline="auto"
        fontFamily={SCORE_FONT}
        fontSize={fs * TITLE_FONT_SCALE}
        fontWeight="bold"
        fill="#1a1a1a"
      >
        {score.title}
      </text>
    )
    y += TITLE_BOTTOM_GAP
  }

  // Subtitle
  if (score.subtitle) {
    y += fs * SUBTITLE_FONT_SCALE
    elements.push(
      <text
        key="hdr-subtitle"
        x={centerX} y={y}
        textAnchor="middle" dominantBaseline="auto"
        fontFamily={SCORE_FONT}
        fontSize={fs * SUBTITLE_FONT_SCALE}
        fill="#1a1a1a"
      >
        {score.subtitle}
      </text>
    )
    y += SUBTITLE_BOTTOM_GAP
  }

  // Credits: lyricist left, composer then arranger right. One <text> per line, stepping down by creditLineStep.
  const { left, right, arrangerStart } = creditColumns(score)
  const creditLineCount = Math.max(left.length, right.length)
  if (creditLineCount > 0) {
    // titleCreditGap (Score settings) pushes the credits away from the title/subtitle.
    const firstCreditY = y + score.displaySettings.titleCreditGap + fs * ATTR_FONT_SCALE + ATTR_BOTTOM_GAP
    const lineStep = creditLineStep(fs)
    left.forEach((line, lineIndex) => {
      if (line === "") return
      elements.push(
        <text
          key={`hdr-lyricist-${lineIndex}`}
          x={marginL} y={firstCreditY + lineIndex * lineStep}
          textAnchor="start" dominantBaseline="auto"
          fontFamily={SCORE_FONT}
          fontSize={fs * ATTR_FONT_SCALE}
          fill="#1a1a1a"
        >
          {line}
        </text>
      )
    })
    right.forEach((line, lineIndex) => {
      if (line === "") return
      const isArrangerLine = lineIndex >= arrangerStart
      elements.push(
        <text
          key={isArrangerLine ? `hdr-arranger-${lineIndex - arrangerStart}` : `hdr-composer-${lineIndex}`}
          x={canvasWidth - marginR} y={firstCreditY + lineIndex * lineStep}
          textAnchor="end" dominantBaseline="auto"
          fontFamily={SCORE_FONT}
          fontSize={fs * ATTR_FONT_SCALE}
          fill="#1a1a1a"
        >
          {line}
        </text>
      )
    })
    y = firstCreditY + (creditLineCount - 1) * lineStep + ATTR_BOTTOM_GAP
  }

  // Key + meter (line 1) and tempo (line 2), left. No "|" — in a numeral score it reads as a barline.
  y += fs * ATTR_FONT_SCALE + KEY_TIME_BOTTOM_GAP
  const keyLabel = formatKeyLabel(score.keySignature, score.tonicMode)
  const tempo = `♩ = ${score.tempo.bpm}`
  const { keyTempoOneLine } = score.displaySettings
  const timeSig = `${score.timeSignature.numerator}/${score.timeSignature.denominator}`
  elements.push(
    <text
      key="hdr-key-meter"
      x={marginL} y={y}
      textAnchor="start" dominantBaseline="auto"
      fontFamily={SCORE_FONT}
      fontSize={fs * ATTR_FONT_SCALE}
      fill="#1a1a1a"
    >
      {keyLabel}
      <tspan dx={KEY_METER_GAP}>{timeSig}</tspan>
      {keyTempoOneLine ? <tspan dx={KEY_METER_GAP}>{tempo}</tspan> : null}
      {keyTempoOneLine && score.tempo.label ? <tspan dx={TEMPO_LABEL_GAP}>{score.tempo.label}</tspan> : null}
    </text>
  )
  if (keyTempoOneLine) return elements   // the tempo is on the key line

  y += fs * HEADER_TEMPO_LINE_FONT_SCALE + HEADER_TEMPO_LINE_GAP
  elements.push(
    <text
      key="hdr-tempo"
      x={marginL} y={y}
      textAnchor="start" dominantBaseline="auto"
      fontFamily={SCORE_FONT}
      fontSize={fs * ATTR_FONT_SCALE}
      fill="#1a1a1a"
    >
      {tempo}
      {score.tempo.label ? <tspan dx={TEMPO_LABEL_GAP}>{score.tempo.label}</tspan> : null}
    </text>
  )

  return elements
}

// ── renderRunningHead (pages 1+ — short heading distinct from the full title block) ──

export function renderRunningHead(score: Score, plan: LayoutPlan, pageIndex: number): React.ReactElement[] {
  const page = plan.pages[pageIndex]
  if (!page) return []
  const ds = score.displaySettings
  const fs = ds.fontSize
  const title = score.title || "Untitled"
  const y = page.y + plan.marginsPx.top + fs * RUNNING_HEAD_FONT_SCALE

  return [
    <text
      key={`running-head-p${pageIndex}`}
      x={plan.marginsPx.left}
      y={y}
      textAnchor="start" dominantBaseline="auto"
      fontFamily={SCORE_FONT}
      fontSize={fs * RUNNING_HEAD_FONT_SCALE}
      fontStyle="italic"
      fill="#4b5563"
    >
      {title}
    </text>,
  ]
}

// ── renderFooter (every page — footer text + page number) ───────────────────

export function renderFooter(score: Score, plan: LayoutPlan, pageIndex: number): React.ReactElement[] {
  const page = plan.pages[pageIndex]
  if (!page) return []
  const ds = score.displaySettings
  const fs = ds.fontSize
  const footerY = page.y + page.height - plan.marginsPx.bottom + FOOTER_Y_OFFSET
  const elements: React.ReactElement[] = []

  if (score.footerText) {
    elements.push(
      <text
        key={`footer-p${pageIndex}`}
        x={plan.canvasWidth / 2}
        y={footerY}
        textAnchor="middle" dominantBaseline="auto"
        fontFamily={SCORE_FONT}
        fontSize={fs * FOOTER_FONT_SCALE}
        fill="#666"
      >
        {score.footerText}
      </text>,
    )
  }

  // Watermark — left-aligned, separate from the centered footer text and the right-aligned page number.
  const watermarkFontSize = fs * WATERMARK_FONT_SCALE
  WATERMARK_LINES.forEach((line, lineIndex) => {
    const linesBelow = WATERMARK_LINES.length - 1 - lineIndex
    elements.push(
      <text
        key={`watermark-p${pageIndex}-l${lineIndex}`}
        x={plan.marginsPx.left}
        y={footerY - linesBelow * watermarkFontSize * WATERMARK_LINE_HEIGHT}
        textAnchor="start" dominantBaseline="auto"
        fontFamily={SCORE_FONT}
        fontSize={watermarkFontSize}
        fill={WATERMARK_FILL}
      >
        {line}
      </text>,
    )
  })

  elements.push(
    <text
      key={`pagenum-p${pageIndex}`}
      x={plan.canvasWidth - plan.marginsPx.right}
      y={footerY}
      textAnchor="end" dominantBaseline="auto"
      fontFamily={SCORE_FONT}
      fontSize={fs * PAGE_NUMBER_FONT_SCALE}
      fill="#666"
    >
      {pageIndex + 1}
    </text>,
  )

  return elements
}

// ── Cached canvas text measurement (for side-by-side key + meter label stacking) ────
const _measureCache = new Map<string, number>()
function measureText(text: string, size: number, bold: boolean, italic: boolean): number {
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

const METER_LABEL_GAP = 4  // px gap between the key-change label and the meter label when both sit on one measure

// ── renderKeyChangeLabels ────────────────────────────────────────────────────
// A measure with both a key change and a time signature change stacks the labels side by side (key first).

export function renderKeyChangeLabels(plan: LayoutPlan, score: Score): React.ReactElement[][] {
  const elements: React.ReactElement[][] = plan.pages.map(() => [])
  const ds = score.displaySettings
  const fs = ds.fontSize
  const labelFontSize = fs * KEY_CHANGE_FONT_SCALE

  for (const row of flattenRows(plan)) {
    const pageElements = elements[row.pageIndex]
    for (const measure of row.measures) {
      const measureProperty = score.measureProperties[measure.measureIndex]
      if (!measureProperty || measure.piece?.role === "tail") continue   // a split bar's label sits on its head

      let keyLabelText: string | null = null
      if (measureProperty.keyChange) {
        try {
          const ks = nameToKeySignature(measureProperty.keyChange.key)
          keyLabelText = `(${formatKeyLabel(ks, measureProperty.keyChange.tonicMode)})`
        } catch {
          keyLabelText = `(${measureProperty.keyChange.key})`
        }
      }
      const meterLabelText = measureProperty.timeSignatureChange
        ? `${measureProperty.timeSignatureChange.numerator}/${measureProperty.timeSignatureChange.denominator}`
        : null
      if (!keyLabelText && !meterLabelText) continue
      const keyStyle = resolveChangeLabelStyle("key", measureProperty.keyChange)
      const meterStyle = resolveChangeLabelStyle("meter", measureProperty.timeSignatureChange)

      const y = row.labelBandTop + labelFontSize   // text top is the label band's top (below the rehearsal band, when there is one)
      let x = measure.x + KEY_CHANGE_X_INSET

      if (keyLabelText) {
        pageElements.push(
          <text
            key={`key-chg-m${measure.measureIndex}`}
            x={x}
            y={y}
            textAnchor="start" dominantBaseline="auto"
            fontFamily={SCORE_FONT}
            fontSize={labelFontSize}
            fontStyle={keyStyle.italic ? "italic" : "normal"}
            fontWeight={keyStyle.bold ? "bold" : "normal"}
            fill="#1a1a1a"
          >
            {keyLabelText}
          </text>
        )
        x += measureText(keyLabelText, labelFontSize, keyStyle.bold, keyStyle.italic) + METER_LABEL_GAP
      }

      if (meterLabelText) {
        pageElements.push(
          <text
            key={`meter-chg-m${measure.measureIndex}`}
            x={x}
            y={y}
            textAnchor="start" dominantBaseline="auto"
            fontFamily={SCORE_FONT}
            fontSize={labelFontSize}
            fontStyle={meterStyle.italic ? "italic" : "normal"}
            fontWeight={meterStyle.bold ? "bold" : "normal"}
            fill="#1a1a1a"
          >
            {meterLabelText}
          </text>
        )
      }
    }
  }

  return elements
}
