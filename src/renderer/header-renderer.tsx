import type { Score, KeySignature, TonicMode } from "@/src/model"
import { SCORE_FONT, keySignatureToName, relativeMinorName, nameToKeySignature } from "@/src/model"
import type { LayoutPlan } from "./layout"
import { KEY_CHANGE_FONT_SCALE } from "./layout"

// ── Module constants ─────────────────────────────────────────────────────────

const HEADER_INITIAL_Y_PAD = 4      // px from top margin to first header element
const TITLE_FONT_SCALE = 1.5
const TITLE_BOTTOM_GAP = 6          // px below title before next element
const SUBTITLE_FONT_SCALE = 1.1
const SUBTITLE_BOTTOM_GAP = 4       // px below subtitle before next element
const ATTR_FONT_SCALE = 0.9         // font scale for composer / lyricist / info lines
const ATTR_BOTTOM_GAP = 4           // px below attribute line
const ARRANGER_FONT_SCALE = 0.85
const ARRANGER_BOTTOM_GAP = 2       // px below arranger line
const KEY_TIME_BOTTOM_GAP = 6       // px below key/time/tempo line
// KEY_CHANGE_FONT_SCALE is imported from layout.ts — computeLabelBandH's row-height
// reservation (design D8) must use the exact same font scale this pass renders with, or
// the reserved band and the actual label size could silently drift apart.
const KEY_CHANGE_X_INSET = 4        // px inset from measure left edge for key change label
const KEY_CHANGE_Y_GAP = 4          // px above part top for key change label
const FOOTER_FONT_SCALE = 0.75
const FOOTER_Y_OFFSET = 12          // px the footer sits above the canvas bottom margin
const PART_LABEL_FONT_SCALE = 0.7

// ── renderPartLabels ─────────────────────────────────────────────────────────

export function renderPartLabels(plan: LayoutPlan, score: Score): React.ReactElement[] {
  const elements: React.ReactElement[] = []
  const ds = score.displaySettings
  const fs = ds.fontSize
  const labelCenterX = ds.margins.left + ds.voiceLabelWidth / 2

  for (const row of plan.rows) {
    for (const partId of plan.partOrder) {
      const part = score.parts.find((p) => p.id === partId)
      if (!part?.name) continue
      
      const partTop = row.partTops[partId]
      if (partTop === undefined) continue

      let cy = partTop + ds.voiceRowHeight / 2
      if (row.partBaselines[partId]) {
        cy = row.partBaselines[partId] - ds.fontSize / 4
      }

      elements.push(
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
  const majorName = keySignatureToName(ks)
  if (tonicMode === "la") {
    return `La = ${relativeMinorName(majorName)}`
  }
  if (tonicMode === "do") {
    return `Do = ${majorName}`
  }
  // Other modes: fall back to "Do" display
  const modeLabel = tonicMode.charAt(0).toUpperCase() + tonicMode.slice(1)
  return `${modeLabel} = ${majorName}`
}

// ── renderHeader ─────────────────────────────────────────────────────────────

export function renderHeader(score: Score, canvasWidth: number): React.ReactElement[] {
  const elements: React.ReactElement[] = []
  const ds = score.displaySettings
  const fs = ds.fontSize
  const marginL = ds.margins.left
  const marginR = ds.margins.right
  const centerX = canvasWidth / 2

  let y = ds.margins.top + HEADER_INITIAL_Y_PAD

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

  // Lyricist (left) and composer + composerLabel (right) on same line
  const attrY = y + fs * ATTR_FONT_SCALE + ATTR_BOTTOM_GAP
  if (score.lyricist) {
    elements.push(
      <text
        key="hdr-lyricist"
        x={marginL} y={attrY}
        textAnchor="start" dominantBaseline="auto"
        fontFamily={SCORE_FONT}
        fontSize={fs * ATTR_FONT_SCALE}
        fill="#1a1a1a"
      >
        {score.lyricist}
      </text>
    )
  }
  if (score.composer) {
    const composerText = score.composerLabel
      ? `${score.composerLabel}: ${score.composer}`
      : score.composer
    elements.push(
      <text
        key="hdr-composer"
        x={canvasWidth - marginR} y={attrY}
        textAnchor="end" dominantBaseline="auto"
        fontFamily={SCORE_FONT}
        fontSize={fs * ATTR_FONT_SCALE}
        fill="#1a1a1a"
      >
        {composerText}
      </text>
    )
  }
  if (score.lyricist || score.composer) y = attrY + ATTR_BOTTOM_GAP

  // Arranger (right, below composer)
  if (score.arranger) {
    y += fs * ATTR_FONT_SCALE + ARRANGER_BOTTOM_GAP
    elements.push(
      <text
        key="hdr-arranger"
        x={canvasWidth - marginR} y={y}
        textAnchor="end" dominantBaseline="auto"
        fontFamily={SCORE_FONT}
        fontSize={fs * ARRANGER_FONT_SCALE}
        fill="#1a1a1a"
      >
        {`Arr. ${score.arranger}`}
      </text>
    )
  }

  // Key / Time / Tempo line (left)
  y += fs * ATTR_FONT_SCALE + KEY_TIME_BOTTOM_GAP
  const keyLabel = formatKeyLabel(score.keySignature, score.tonicMode)
  const timeSig = `${score.timeSignature.numerator}/${score.timeSignature.denominator}`
  const tempoStr = score.tempo.label
    ? `♩= ${score.tempo.bpm} ${score.tempo.label}`
    : `♩= ${score.tempo.bpm}`
  const infoLine = `${keyLabel}  |  ${timeSig}  |  ${tempoStr}`
  elements.push(
    <text
      key="hdr-info"
      x={marginL} y={y}
      textAnchor="start" dominantBaseline="auto"
      fontFamily={SCORE_FONT}
      fontSize={fs * 0.9}
      fill="#1a1a1a"
    >
      {infoLine}
    </text>
  )

  return elements
}

// ── renderFooter ─────────────────────────────────────────────────────────────

export function renderFooter(score: Score, canvasWidth: number, canvasHeight: number): React.ReactElement[] {
  if (!score.footerText) return []
  const ds = score.displaySettings
  const fs = ds.fontSize
  return [
    <text
      key="footer"
      x={canvasWidth / 2}
      y={canvasHeight - ds.margins.bottom + FOOTER_Y_OFFSET}
      textAnchor="middle" dominantBaseline="auto"
      fontFamily={SCORE_FONT}
      fontSize={fs * FOOTER_FONT_SCALE}
      fill="#666"
    >
      {score.footerText}
    </text>,
  ]
}

// ── Cached canvas text measurement (for side-by-side key + meter label stacking) ────
const _measureCache = new Map<string, number>()
function measureText(text: string, size: number): number {
  if (text === "") return 0
  const key = `${size}:${text}`
  const hit = _measureCache.get(key)
  if (hit !== undefined) return hit
  let w = text.length * size * 0.5  // fallback estimate
  try {
    const canvas = document.createElement("canvas")
    const ctx = canvas.getContext("2d")
    if (ctx) {
      ctx.font = `italic ${size}px serif`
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
// Also renders the meter-change label (M7.5-fix spec §2.4/§4.6) in the same pass, same
// font conventions. When a measure carries both a key change and a time signature change,
// the labels stack side by side (key first, meter label offset to its right).

export function renderKeyChangeLabels(plan: LayoutPlan, score: Score): React.ReactElement[] {
  const elements: React.ReactElement[] = []
  const ds = score.displaySettings
  const fs = ds.fontSize
  const labelFontSize = fs * KEY_CHANGE_FONT_SCALE

  for (const row of plan.rows) {
    for (const measure of row.measures) {
      const scoreMeasure = score.parts[0]?.measures[measure.measureIndex]
      if (!scoreMeasure) continue

      let keyLabelText: string | null = null
      if (scoreMeasure.keyChange) {
        try {
          const ks = nameToKeySignature(scoreMeasure.keyChange.key)
          keyLabelText = `(${formatKeyLabel(ks, scoreMeasure.keyChange.tonicMode)})`
        } catch {
          keyLabelText = `(${scoreMeasure.keyChange.key})`
        }
      }
      const meterLabelText = scoreMeasure.timeSignatureChange
        ? `${scoreMeasure.timeSignatureChange.numerator}/${scoreMeasure.timeSignatureChange.denominator}`
        : null
      if (!keyLabelText && !meterLabelText) continue

      const y = row.barNumberBoxBottom - KEY_CHANGE_Y_GAP
      let x = measure.x + KEY_CHANGE_X_INSET

      if (keyLabelText) {
        elements.push(
          <text
            key={`key-chg-m${measure.measureIndex}`}
            x={x}
            y={y}
            textAnchor="start" dominantBaseline="auto"
            fontFamily={SCORE_FONT}
            fontSize={labelFontSize}
            fontStyle="italic"
            fill="#1a1a1a"
          >
            {keyLabelText}
          </text>
        )
        x += measureText(keyLabelText, labelFontSize) + METER_LABEL_GAP
      }

      if (meterLabelText) {
        elements.push(
          <text
            key={`meter-chg-m${measure.measureIndex}`}
            x={x}
            y={y}
            textAnchor="start" dominantBaseline="auto"
            fontFamily={SCORE_FONT}
            fontSize={labelFontSize}
            fontStyle="italic"
            fontWeight="bold"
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
