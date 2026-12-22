import type { Score } from "@/src/model"
import { SCORE_FONT, resolveLyricFontSize } from "@/src/model"
import type { LayoutPlan, RowLayout, NoteLayout } from "./layout"
import { lyricLineHeight, lyricFirstBaselineGap, flattenRows } from "./layout"
import { resolveNoteSequence } from "@/src/model/mutations"
import { lyricHitValue } from "./hit-testing"
import type { EditorState } from "@/src/store/useEditorStore"

// ── Tunable visual constants ───────────────────────────────────────────────────
const LYRIC_TEXT_FILL = "#1a1a1a"
const LYRIC_SELECTION_FILL = "rgba(30, 138, 94, 0.18)"   // lyric range highlight (screen-only)
const LYRIC_SELECTION_PAD_BOTTOM = 4                     // px — highlight extends below the baseline for descenders
const HYPHEN_GAP_SPACING = 26          // px — target gap per distributed hyphen
const HYPHEN_MAX = 8                   // cap on distributed hyphens per gap
const EXTEND_LINE_OFFSET = 2           // px below the lyric baseline
const EXTEND_DOT_DIAMETER = 1.2        // px — stroke width; with round caps and a 0-length dash, one dot's diameter
const EXTEND_DOT_GAP = 4.5             // px — dot centre to dot centre
const EXTEND_EDGE_GAP = 3              // px — breathing room between a melisma line and the text/note it meets
const CARET_WIDTH = 1
const VERSE_NUMBER_GAP = 4                 // px between a verse number and the row's left edge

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

// Verse numbers (Print finishing): `1.` `2.` … left of a row, on each verse's baseline, for a part that shows
// text in two or more verses there.
export function renderVerseNumbers(plan: LayoutPlan, score: Score): React.ReactElement[][] {
  const elements: React.ReactElement[][] = plan.pages.map(() => [])
  const fontSize = resolveLyricFontSize(score.displaySettings)

  for (const row of flattenRows(plan)) {
    const noteIds = row.measures.flatMap((measure) => Object.keys(measure.noteLayouts))
    for (const part of score.parts) {
      const tops = row.partLyricTops[part.id]
      if (!tops) continue
      const sungVerses = part.lyricLines.flatMap((verse, verseIndex) =>
        tops[verseIndex] !== undefined && noteIds.some((id) => !!verse.syllables[id]?.text) ? [verseIndex] : [])
      if (sungVerses.length < 2) continue
      for (const verseIndex of sungVerses) {
        elements[row.pageIndex].push(
          <text
            key={`verse-r${row.rowIndex}-${part.id}-${verseIndex}`}
            x={row.contentX - VERSE_NUMBER_GAP}
            y={tops[verseIndex]}
            textAnchor="end"
            dominantBaseline="auto"
            fontFamily={SCORE_FONT}
            fontSize={fontSize}
            fontWeight="bold"
            fill={LYRIC_TEXT_FILL}
          >
            {`${part.lyricLines[verseIndex].verseNumber}.`}
          </text>,
        )
      }
    }
  }
  return elements
}

export function renderLyrics(
  plan: LayoutPlan,
  score: Score,
  editorState: Pick<EditorState, "mode" | "cursorPosition" | "activeLyricLine" | "lyricDraft" | "selection">,
): React.ReactElement[][] {
  const elements: React.ReactElement[][] = plan.pages.map(() => [])
  const fontSize = resolveLyricFontSize(score.displaySettings)
  const lineHeight = lyricLineHeight(fontSize)
  const firstBaselineGap = lyricFirstBaselineGap(fontSize)

  // noteId → { NoteLayout, RowLayout }
  const layoutMap = new Map<string, { nl: NoteLayout; row: RowLayout }>()
  for (const row of flattenRows(plan)) {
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
      return entry.row.partLyricTops[part.id]?.[verse] ?? null
    }

    // When this verse has no reserved band yet in this row (either the whole part has
    // none, or just this verse is hidden because it's empty elsewhere in the row),
    // compute a would-be baseline without reserving layout space. If other verses of
    // this part are already reserved in this row, stack right below the last one so the
    // draft doesn't overlap the next part; otherwise fall back to the next part's top.
    const fallbackBaseline = (entry: SlotEntry, verse: number): number => {
      const reservedTops = entry.row.partLyricTops[part.id]
      const reservedValues = reservedTops ? Object.values(reservedTops) : []
      if (reservedValues.length > 0) {
        return Math.max(...reservedValues) + lineHeight
      }
      const nextPartId = entry.row.partOrder[entry.row.partOrder.indexOf(part.id) + 1]
      const contentBottom = nextPartId !== undefined
        ? (entry.row.partTops[nextPartId] ?? entry.row.rowContentBottom)
        : entry.row.rowContentBottom
      return contentBottom + firstBaselineGap + verse * lineHeight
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

      // ── Range selection highlight (screen-only, active verse of the selection's part) ──
      if (
        editorState.mode === "lyrics" &&
        v === editorState.activeLyricLine &&
        editorState.selection && editorState.selection.length > 0 &&
        editorState.cursorPosition?.partId === part.id
      ) {
        const selected = new Set(editorState.selection)
        for (const entry of entries) {
          if (!entry || !selected.has(entry.id)) continue
          const baseline = baselineOf(entry, v)
          if (baseline === null) continue
          elements[entry.row.pageIndex].push(
            <rect
              key={`lyrsel-${part.id}-${v}-${entry.id}`}
              className="screen-only"
              x={entry.nl.slotX}
              y={baseline - fontSize}
              width={entry.nl.slotWidth}
              height={fontSize + LYRIC_SELECTION_PAD_BOTTOM}
              fill={LYRIC_SELECTION_FILL}
              pointerEvents="none"
            />
          )
        }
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

        // Empty (untyped) slots stay clickable too; skipped for the draft overlay since the cursor is already there.
        if (!isDraftOverlay) {
          elements[entry.row.pageIndex].push(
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
          elements[entry.row.pageIndex].push(
            <text
              key={`lyr-${part.id}-${v}-${entry.id}`}
              x={entry.nl.x}
              y={baseline}
              textAnchor="middle"
              dominantBaseline="auto"
              fontFamily={SCORE_FONT}
              pointerEvents="none"   // clicks fall through to the syllable hit rect beneath
              fontSize={fontSize}
              fill={LYRIC_TEXT_FILL}
            >
              {text}
            </text>
          )
        }

        if (isActive) {
          const caretX = entry.nl.x + measureText(text, fontSize) / 2 + 1
          elements[entry.row.pageIndex].push(
            <rect
              key={`lyrcaret-${part.id}-${v}-${entry.id}`}
              data-scroll-anchor=""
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
          elements[entry.row.pageIndex].push(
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
      // One dotted <line> per row segment of a run of extend slots. A note ends where the part's
      // next note begins, not at its tick column (shared with other parts, so possibly split).
      const isExtendSlot = (i: number): boolean => {
        if (!entries[i] || sylOf(i)?.connector !== "extend" || (sylOf(i)?.text ?? "") !== "") return false
        // Orphaned extends (no prior non-empty syllable in the chain) are skipped.
        for (let k = i - 1; k >= 0; k--) {
          const prevSyl = sylOf(k)
          if (!prevSyl) return false
          if (prevSyl.text !== "") return true
          if (prevSyl.connector !== "extend") return false
        }
        return false
      }

      for (let i = 0; i < entries.length; i++) {
        if (!isExtendSlot(i) || (i > 0 && isExtendSlot(i - 1))) continue

        let runEnd = i
        while (runEnd + 1 < entries.length && isExtendSlot(runEnd + 1)) runEnd++

        let segmentStart = i
        while (segmentStart <= runEnd) {
          const first = entries[segmentStart]!
          let segmentEnd = segmentStart
          while (segmentEnd + 1 <= runEnd && entries[segmentEnd + 1]!.row.rowIndex === first.row.rowIndex) segmentEnd++
          const last = entries[segmentEnd]!

          const baseline = baselineOf(first, v)
          if (baseline !== null) {
            // Start: right edge of the sung syllable when it sits on this row, else the first extended note.
            const sung = segmentStart === i ? entries[i - 1] : null
            const startX = sung && sung.row.rowIndex === first.row.rowIndex
              ? sung.nl.x + measureText(textOf(i - 1), fontSize) / 2 + EXTEND_EDGE_GAP
              : first.nl.slotX

            // End: next note on this row, else the row's right content edge; no next note at all
            // → the last slot's right edge.
            const next = segmentEnd + 1 < entries.length ? entries[segmentEnd + 1] : undefined
            let endX: number
            if (segmentEnd + 1 >= entries.length) {
              endX = last.nl.slotX + last.nl.slotWidth
            } else if (next && next.row.rowIndex === last.row.rowIndex) {
              endX = next.nl.slotX - EXTEND_EDGE_GAP
            } else {
              const lastMeasure = last.row.measures[last.row.measures.length - 1]
              endX = lastMeasure.x + lastMeasure.width
            }

            if (endX > startX) {
              const y = baseline + EXTEND_LINE_OFFSET
              elements[first.row.pageIndex].push(
                <line
                  key={`lyrext-${part.id}-${v}-${first.id}`}
                  x1={startX}
                  y1={y}
                  x2={endX}
                  y2={y}
                  stroke={LYRIC_TEXT_FILL}
                  strokeWidth={EXTEND_DOT_DIAMETER}
                  strokeLinecap="round"
                  strokeDasharray={`0 ${EXTEND_DOT_GAP}`}
                  pointerEvents="none"
                />
              )
            }
          }
          segmentStart = segmentEnd + 1
        }
        i = runEnd
      }
    }
  }

  return elements
}
