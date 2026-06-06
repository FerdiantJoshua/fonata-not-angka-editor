import type { Score, KeySignature, TonicMode } from "@/src/model"
import { SCORE_FONT, keySignatureToName, relativeMinorName, nameToKeySignature } from "@/src/model"
import type { LayoutPlan } from "./layout"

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
          fontSize={fs * 0.7}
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

  let y = ds.margins.top + 4

  // Title
  if (score.title) {
    y += fs * 1.5
    elements.push(
      <text
        key="hdr-title"
        x={centerX} y={y}
        textAnchor="middle" dominantBaseline="auto"
        fontFamily={SCORE_FONT}
        fontSize={fs * 1.5}
        fontWeight="bold"
        fill="#1a1a1a"
      >
        {score.title}
      </text>
    )
    y += 6
  }

  // Subtitle
  if (score.subtitle) {
    y += fs * 1.1
    elements.push(
      <text
        key="hdr-subtitle"
        x={centerX} y={y}
        textAnchor="middle" dominantBaseline="auto"
        fontFamily={SCORE_FONT}
        fontSize={fs * 1.1}
        fill="#1a1a1a"
      >
        {score.subtitle}
      </text>
    )
    y += 4
  }

  // Lyricist (left) and composer + composerLabel (right) on same line
  const attrY = y + fs * 0.9 + 4
  if (score.lyricist) {
    elements.push(
      <text
        key="hdr-lyricist"
        x={marginL} y={attrY}
        textAnchor="start" dominantBaseline="auto"
        fontFamily={SCORE_FONT}
        fontSize={fs * 0.9}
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
        fontSize={fs * 0.9}
        fill="#1a1a1a"
      >
        {composerText}
      </text>
    )
  }
  if (score.lyricist || score.composer) y = attrY + 4

  // Arranger (right, below composer)
  if (score.arranger) {
    y += fs * 0.9 + 2
    elements.push(
      <text
        key="hdr-arranger"
        x={canvasWidth - marginR} y={y}
        textAnchor="end" dominantBaseline="auto"
        fontFamily={SCORE_FONT}
        fontSize={fs * 0.85}
        fill="#1a1a1a"
      >
        {`Arr. ${score.arranger}`}
      </text>
    )
  }

  // Key / Time / Tempo line (left)
  y += fs * 0.9 + 6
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
      y={canvasHeight - ds.margins.bottom + 12}
      textAnchor="middle" dominantBaseline="auto"
      fontFamily={SCORE_FONT}
      fontSize={fs * 0.75}
      fill="#666"
    >
      {score.footerText}
    </text>,
  ]
}

// ── renderKeyChangeLabels ────────────────────────────────────────────────────

export function renderKeyChangeLabels(plan: LayoutPlan, score: Score): React.ReactElement[] {
  const elements: React.ReactElement[] = []
  const ds = score.displaySettings
  const fs = ds.fontSize

  for (const row of plan.rows) {
    for (const measure of row.measures) {
      const scoreMeasure = score.parts[0]?.measures[measure.measureIndex]
      if (!scoreMeasure?.keyChange) continue

      // Find the key by name and render formatKeyLabel
      let labelText: string
      try {
        const ks = nameToKeySignature(scoreMeasure.keyChange)
        labelText = `(${formatKeyLabel(ks, score.tonicMode)})`
      } catch {
        labelText = `(${scoreMeasure.keyChange})`
      }

      const firstVisiblePartId = plan.partOrder[0]
      const partTop = row.partTops[firstVisiblePartId] ?? row.y

      elements.push(
        <text
          key={`key-chg-m${measure.measureIndex}`}
          x={measure.x + 4}
          y={partTop - 4}
          textAnchor="start" dominantBaseline="auto"
          fontFamily={SCORE_FONT}
          fontSize={fs * 0.75}
          fontStyle="italic"
          fill="#1a1a1a"
        >
          {labelText}
        </text>
      )
    }
  }

  return elements
}
