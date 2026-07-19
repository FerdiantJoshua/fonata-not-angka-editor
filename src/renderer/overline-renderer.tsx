import { SCORE_FONT } from "@/src/model"
import type { MeasureOverlineData, OverlineNoteInfo } from "./note-renderer"
import { OVERLINE_BOTTOM_GAP, OVERLINE_INTER_GAP, OVERLINE_STROKE_WIDTH } from "./layout";

// ── Module constants ─────────────────────────────────────────────────────────

const TUPLET_BRACKET_OVERLINE_GAP = 4  // px the bracket sits above the primary overline
const TUPLET_BRACKET_DESCENDER_H = 5   // px the bracket descenders extend downward
const TUPLET_NUMERAL_FONT_SIZE = 9     // px font size for the tuplet ratio numeral
const TUPLET_NUMERAL_Y_GAP = 2         // px gap between bracket line and numeral baseline

function levelY(groupTopY: number, level: number, maxLevel: number): number {
  return groupTopY - OVERLINE_BOTTOM_GAP - (maxLevel - level) * (OVERLINE_STROKE_WIDTH + OVERLINE_INTER_GAP)
}

// ── Beat-group formation ─────────────────────────────────────────────────────

function isCompound(timeSignature: { numerator: number; denominator: number }): boolean {
  return timeSignature.numerator % 3 === 0 && timeSignature.numerator > 3
}

function formBeatGroups(
  notes: OverlineNoteInfo[],
  division: number,
  timeSignature: { numerator: number; denominator: number },
): OverlineNoteInfo[][] {
  const eligible = notes.filter((n) => n.voice === 1 && (n.overlineCount > 0 || n.tuplet !== null))
  if (eligible.length === 0) return []

  const beatTicks = isCompound(timeSignature)
    ? Math.round((3 * division) / 2)
    : division

  const groups: OverlineNoteInfo[][] = []
  let currentGroup: OverlineNoteInfo[] = []
  let currentBeat = -1
  let currentTupletKey = ""  // "actual:normal" or "" for non-tuplet

  for (const note of eligible) {
    if (note.tuplet !== null) {
      const tKey = `${note.tuplet.ratio.actual}:${note.tuplet.ratio.normal}`
      if (tKey !== currentTupletKey || currentTupletKey === "") {
        if (currentGroup.length > 0) groups.push(currentGroup)
        currentGroup = []
        currentTupletKey = tKey
        currentBeat = -1  // reset beat tracking
      }
      currentGroup.push(note)
    } else {
      // Non-tuplet: group by beat
      if (currentTupletKey !== "") {
        // Switching from tuplet to non-tuplet
        if (currentGroup.length > 0) groups.push(currentGroup)
        currentGroup = []
        currentTupletKey = ""
      }
      const beat = Math.floor(note.tickOffset / beatTicks)
      if (beat !== currentBeat) {
        if (currentGroup.length > 0) groups.push(currentGroup)
        currentGroup = []
        currentBeat = beat
      }
      currentGroup.push(note)
    }
  }
  if (currentGroup.length > 0) groups.push(currentGroup)

  // Remove singleton non-tuplet groups (single note with no beam partner)
  return groups.filter((g) => g.length > 1 || g[0].tuplet !== null)
}

// ── Overline drawing ─────────────────────────────────────────────────────────

function renderGroup(
  group: OverlineNoteInfo[],
  key: string,
  articulationAnchors: Map<string, number>,
): React.ReactElement[] {
  if (group.length === 0) return []
  const els: React.ReactElement[] = []

  const maxLevel = Math.max(...group.map((n) => n.overlineCount))
  if (maxLevel === 0) return []

  // Reference y: top of the highest note in the group
  const groupTopY = Math.min(...group.map((n) => n.topY))

  // Anchor every member (even ones with overlineCount 0, e.g. a quarter-duration tuplet
  // member sitting alongside subdivided ones) to the level-1 y, so articulations/brackets
  // stay aligned across the whole group regardless of which members actually get a line.
  const l1y = levelY(groupTopY, 1, maxLevel)
  for (const note of group) articulationAnchors.set(note.noteId, l1y)

  // All levels (including the primary, level 1) draw only over contiguous sub-spans of
  // members whose own overlineCount reaches that level — never the whole group
  // unconditionally. A tuplet group unconditionally includes every member (even
  // overlineCount:0 ones, like a plain quarter-duration member) so the bracket spans the
  // full group, but those members must not receive a beam/overline of their own.
  for (let level = 1; level <= maxLevel; level++) {
    const ly = levelY(groupTopY, level, maxLevel)
    let spanStart: OverlineNoteInfo | null = null
    let spanLast: OverlineNoteInfo | null = null

    for (let i = 0; i <= group.length; i++) {
      const note = group[i]
      if (note && note.overlineCount >= level) {
        if (!spanStart) spanStart = note
        spanLast = note
      } else {
        if (spanStart && spanLast) {
          // Draw overline on previous notes
          const x1 = spanStart.x - spanStart.slotWidth / 4
          const x2 = spanLast.x + spanLast.slotWidth / 4
          els.push(
            <line
              key={`${key}-l${level}-${i}`}
              x1={x1} y1={ly}
              x2={x2} y2={ly}
              stroke="#1a1a1a" strokeWidth={OVERLINE_STROKE_WIDTH} strokeLinecap="butt"
            />
          )
        }
        spanStart = null
        spanLast = null
      }
    }
  }

  return els
}

// ── Tuplet bracket ───────────────────────────────────────────────────────────

function renderTupletBracket(
  group: OverlineNoteInfo[],
  key: string,
  articulationAnchors: Map<string, number>,
): React.ReactElement[] {
  if (group.length === 0 || group[0].tuplet === null) return []
  const els: React.ReactElement[] = []

  const maxLevel = Math.max(...group.map((n) => n.overlineCount))
  const groupTopY = Math.min(...group.map((n) => n.topY))

  // Bracket y is above the primary overline
  const baseY = maxLevel > 0
    ? levelY(groupTopY, 1, maxLevel) - TUPLET_BRACKET_OVERLINE_GAP
    : groupTopY - OVERLINE_BOTTOM_GAP - TUPLET_BRACKET_OVERLINE_GAP
  for (const note of group) articulationAnchors.set(note.noteId, baseY)

  const x1 = group[0].x
  const x2 = group[group.length - 1].x
  const numeral = String(group[0].tuplet!.ratio.actual)

  // Horizontal line
  els.push(
    <line
      key={`${key}-brk`}
      x1={x1} y1={baseY}
      x2={x2} y2={baseY}
      stroke="#1a1a1a" strokeWidth={1} strokeLinecap="square"
    />
  )
  // Left descender
  els.push(
    <line
      key={`${key}-brk-l`}
      x1={x1} y1={baseY}
      x2={x1} y2={baseY + TUPLET_BRACKET_DESCENDER_H}
      stroke="#1a1a1a" strokeWidth={1}
    />
  )
  // Right descender
  els.push(
    <line
      key={`${key}-brk-r`}
      x1={x2} y1={baseY}
      x2={x2} y2={baseY + TUPLET_BRACKET_DESCENDER_H}
      stroke="#1a1a1a" strokeWidth={1}
    />
  )
  // Numeral above bracket
  els.push(
    <text
      key={`${key}-brk-n`}
      x={(x1 + x2) / 2}
      y={baseY - TUPLET_NUMERAL_Y_GAP}
      textAnchor="middle"
      dominantBaseline="auto"
      fontFamily={SCORE_FONT}
      fontSize={TUPLET_NUMERAL_FONT_SIZE}
      fill="#1a1a1a"
    >
      {numeral}
    </text>
  )

  return els
}

// ── renderOverlines ──────────────────────────────────────────────────────────

export function renderOverlines(data: MeasureOverlineData[]): {
  elements: React.ReactElement[]
  articulationAnchors: Map<string, number>
} {
  const elements: React.ReactElement[] = []
  const articulationAnchors = new Map<string, number>()

  for (const md of data) {
    for (const partData of md.parts) {
      const sortedNotes = [...partData.notes].sort((a, b) => a.tickOffset - b.tickOffset)
      const groups = formBeatGroups(sortedNotes, md.division, md.timeSignature)

      for (let gi = 0; gi < groups.length; gi++) {
        const group = groups[gi]
        const key = `ol-m${md.measureIndex}-p${partData.partId}-g${gi}`
        elements.push(...renderGroup(group, key, articulationAnchors))
      }

      // Draw tuplet brackets after all overlines (overwrites group anchors with bracket top)
      for (let gi = 0; gi < groups.length; gi++) {
        const group = groups[gi]
        if (group[0]?.tuplet !== null) {
          const key = `brk-m${md.measureIndex}-p${partData.partId}-g${gi}`
          elements.push(...renderTupletBracket(group, key, articulationAnchors))
        }
      }

      // Notes not in any group (no overlines, no tuplet) fall back to their topY
      for (const note of sortedNotes) {
        if (!articulationAnchors.has(note.noteId)) {
          articulationAnchors.set(note.noteId, note.topY)
        }
      }
    }
  }

  return { elements, articulationAnchors }
}
