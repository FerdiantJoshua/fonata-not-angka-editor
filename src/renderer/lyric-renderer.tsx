import type { Score } from "@/src/model"
import { SCORE_FONT } from "@/src/model"
import type { LayoutPlan, RowLayout, NoteLayout } from "./layout"
import { LYRIC_LINE_H, LYRIC_FIRST_BASELINE_GAP } from "./layout"
import { resolveNoteSequence } from "@/src/model/mutations"
import { lyricHitValue } from "./hit-testing"
import type { EditorState } from "@/src/store/useEditorStore"

// ── Tunable visual constants ───────────────────────────────────────────────────
const LYRIC_FONT_SCALE = 0.82          // lyric text size relative to score fontSize
const LYRIC_TEXT_FILL = "#1a1a1a"
const HYPHEN_GAP_SPACING = 26          // px — target gap per distributed hyphen
const HYPHEN_MAX = 8                   // cap on distributed hyphens per gap
const EXTEND_LINE_OFFSET = 2           // px below the lyric baseline
const EXTEND_LINE_THICKNESS = 1
const CARET_WIDTH = 1

// ── Cached canvas text measurement ──────────────────────────────────────────────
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
      ctx.font = `${size}px serif`
      w = ctx.measureText(text).width
    }
  } catch {
    // fall through to estimate
  }
  _measureCache.set(key, w)
  return w
}

interface SlotEntry {
  id: string
  nl: NoteLayout
  row: RowLayout
}

// Pass 9 — lyric renderer (M4).
// Renders, for each visible part and each verse, syllable text centered on noteheads,
// hyphen connectors (distributed across wide gaps), and extend/melisma lines. The active
// lyric-cursor slot shows the live draft + a caret while in lyrics mode.
export function renderLyrics(
  plan: LayoutPlan,
  score: Score,
  editorState: Pick<EditorState, "mode" | "cursorPosition" | "activeLyricLine" | "lyricDraft">,
): React.ReactElement[] {
  const elements: React.ReactElement[] = []
  const fontSize = score.displaySettings.fontSize * LYRIC_FONT_SCALE

  // noteId → { NoteLayout, RowLayout }
  const layoutMap = new Map<string, { nl: NoteLayout; row: RowLayout }>()
  for (const row of plan.rows) {
    for (const ml of row.measures) {
      for (const id in ml.noteLayouts) {
        layoutMap.set(id, { nl: ml.noteLayouts[id], row })
      }
    }
  }

  // Active cursor note id (lyrics mode only)
  let cursorNoteId: string | null = null
  if (editorState.mode === "lyrics" && editorState.cursorPosition) {
    const { partId, measureIndex, noteIndex } = editorState.cursorPosition
    cursorNoteId =
      score.parts.find((p) => p.id === partId)?.measures[measureIndex]?.notes[noteIndex]?.id ?? null
  }

  for (const part of score.parts) {
    if (!part.visible || part.lyricLines.length === 0) continue

    const seq = resolveNoteSequence(score, part.id, 1)
    const entries: (SlotEntry | null)[] = seq.map((id) => {
      const e = layoutMap.get(id)
      return e ? { id, nl: e.nl, row: e.row } : null
    })

    const baselineOf = (entry: SlotEntry, verse: number): number | null => {
      const top = entry.row.partLyricTops[part.id]
      if (top === undefined) return null
      return top + verse * LYRIC_LINE_H
    }

    // Transient draft overlay (M7.5-fix design D7): when the active lyrics-mode cursor
    // sits in a row with no reserved lyric band for this part (no committed syllables in
    // that row yet), compute a would-be baseline without reserving any layout space —
    // content bottom = the next visible part's content top, or the row's content bottom
    // if this is the last visible part.
    const fallbackBaseline = (entry: SlotEntry, verse: number): number => {
      const visibleParts = score.parts.filter((p) => p.visible)
      const partIdx = visibleParts.findIndex((p) => p.id === part.id)
      const nextPart = visibleParts[partIdx + 1]
      const contentBottom = nextPart
        ? (entry.row.partTops[nextPart.id] ?? entry.row.rowContentBottom)
        : entry.row.rowContentBottom
      return contentBottom + LYRIC_FIRST_BASELINE_GAP + verse * LYRIC_LINE_H
    }

    for (let v = 0; v < part.lyricLines.length; v++) {
      const verse = part.lyricLines[v]
      const sylOf = (i: number) => (entries[i] ? verse.syllables[entries[i]!.id] : undefined)
      const textOf = (i: number): string => {
        if (
          editorState.mode === "lyrics" &&
          v === editorState.activeLyricLine &&
          entries[i] !== null &&
          entries[i]!.id === cursorNoteId
        ) return editorState.lyricDraft
        return sylOf(i)?.text ?? ""
      }

      // ── Syllable text + active-slot draft/caret ──
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i]
        if (!entry) continue

        const isActive =
          editorState.mode === "lyrics" &&
          v === editorState.activeLyricLine &&
          entry.id === cursorNoteId

        let baseline = baselineOf(entry, v)
        let isDraftOverlay = false
        if (baseline === null) {
          if (!isActive) continue
          baseline = fallbackBaseline(entry, v)
          isDraftOverlay = true
        }

        const text = isActive ? editorState.lyricDraft : textOf(i)

        // Invisible hit target spanning the slot, so an empty (untyped) slot is still
        // clickable to enter lyrics mode there (M7.5 §5.2 — "including an empty slot").
        // Skipped for the transient draft overlay: no reserved band exists there yet, and
        // the cursor is already active at this slot.
        if (!isDraftOverlay) {
          elements.push(
            <rect
              key={`lyrhit-${part.id}-${v}-${entry.id}`}
              x={entry.nl.slotX}
              y={baseline - fontSize}
              width={entry.nl.slotWidth}
              height={fontSize + 4}
              fill="transparent"
              data-hit={lyricHitValue(part.id, v, entry.id)}
              style={{ cursor: "pointer" }}
            />
          )
        }

        if (text !== "") {
          elements.push(
            <text
              key={`lyr-${part.id}-${v}-${entry.id}`}
              x={entry.nl.x}
              y={baseline}
              textAnchor="middle"
              dominantBaseline="auto"
              fontFamily={SCORE_FONT}
              pointerEvents={isDraftOverlay ? "none" : undefined}
              fontSize={fontSize}
              fill={LYRIC_TEXT_FILL}
            >
              {text}
            </text>
          )
        }

        if (isActive) {
          const caretX = entry.nl.x + measureText(text, fontSize) / 2 + 1
          elements.push(
            <rect
              key={`lyrcaret-${part.id}-${v}-${entry.id}`}
              x={caretX}
              y={baseline - fontSize * 0.8}
              width={CARET_WIDTH}
              height={fontSize}
              fill={LYRIC_TEXT_FILL}
              pointerEvents="none"
            />
          )
        }
      }

      // ── Hyphen connectors ──
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i]
        if (!entry || sylOf(i)?.connector !== "hyphen") continue

        // Next sung syllable (non-empty text), or the active cursor slot (even if draft is still empty)
        let j = -1
        for (let k = i + 1; k < entries.length; k++) {
          if (!entries[k]) continue
          const isActiveCursor =
            editorState.mode === "lyrics" &&
            v === editorState.activeLyricLine &&
            entries[k]!.id === cursorNoteId
          if (textOf(k) !== "" || isActiveCursor) { j = k; break }
        }

        const baseline = baselineOf(entry, v)
        if (baseline === null) continue
        const leftEdge = entry.nl.x + measureText(textOf(i), fontSize) / 2

        const ej = j >= 0 ? entries[j]! : null
        let rightEdge: number
        if (j >= 0 && ej !== null && ej.row.rowIndex === entry.row.rowIndex) {
          // Same-row next syllable: distribute hyphens between the two text edges
          rightEdge = ej.nl.x - measureText(textOf(j), fontSize) / 2
        } else {
          // Cross-row or no next syllable: extend hyphens to the row's right content edge
          const lastMeasure = entry.row.measures[entry.row.measures.length - 1]
          rightEdge = lastMeasure.x + lastMeasure.width
        }

        const gap = rightEdge - leftEdge
        if (gap <= 2) continue

        const count = Math.max(1, Math.min(Math.floor(gap / HYPHEN_GAP_SPACING), HYPHEN_MAX))
        for (let h = 1; h <= count; h++) {
          const hx = leftEdge + (gap * h) / (count + 1)
          elements.push(
            <text
              key={`lyrhy-${part.id}-${v}-${entry.id}-${h}`}
              x={hx}
              y={baseline}
              textAnchor="middle"
              dominantBaseline="auto"
              fontFamily={SCORE_FONT}
              fontSize={fontSize}
              fill={LYRIC_TEXT_FILL}
            >
              -
            </text>
          )
        }
      }

      // ── Extend / melisma lines ──
      // Each empty extend slot (committed text === "") gets its own underline spanning
      // the full slot width. Slots with text never receive an underline.
      // Orphaned extends (no prior syllable chain) are skipped.
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i]
        if (!entry || sylOf(i)?.connector !== "extend") continue
        if ((sylOf(i)?.text ?? "") !== "") continue

        // Verify there is a non-empty syllable somewhere before this in the chain.
        // Walk backward: stop at null entries (gap) or non-extend connectors.
        let inChain = false
        for (let k = i - 1; k >= 0; k--) {
          const prevSyl = sylOf(k)
          if (!prevSyl) break
          if (prevSyl.text !== "") { inChain = true; break }
          if (prevSyl.connector !== "extend") break
        }
        if (!inChain) continue

        const baseline = baselineOf(entry, v)
        if (baseline === null) continue
        const y = baseline + EXTEND_LINE_OFFSET
        const startX = entry.nl.slotX
        const endX = entry.nl.slotX + entry.nl.slotWidth

        elements.push(
          <line
            key={`lyrext-${part.id}-${v}-${entry.id}`}
            x1={startX}
            y1={y}
            x2={endX}
            y2={y}
            stroke={LYRIC_TEXT_FILL}
            strokeWidth={EXTEND_LINE_THICKNESS}
            pointerEvents="none"
          />
        )
      }
    }
  }

  return elements
}
