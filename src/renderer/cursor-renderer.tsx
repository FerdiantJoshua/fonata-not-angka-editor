import type { Score } from "@/src/model"
import { voiceLineCount, voiceLinePitch } from "@/src/model/accessors"
import type { LayoutPlan, NoteLayout } from "./layout"
import { flattenRows, noteVisualTopY } from "./layout"
import type { EditorState } from "@/src/store/useEditorStore"

const CURSOR_INPUT_FILL    = "rgba(30, 138, 94, 0.25)"   // emerald tint (#1E8A5E), input mode
const CURSOR_INPUT_STROKE  = "rgba(30, 138, 94, 0.7)"
const CURSOR_SELECT_STROKE = "rgba(30, 138, 94, 0.9)"
const SELECTION_FILL       = "rgba(30, 138, 94, 0.12)"   // lighter tint for selection range
const CURSOR_RADIUS = 2
// Tags the elements to keep scrolled into view (note cursor, lyric caret, chord cursor).
// Read by useScrollCursorIntoView.
export const SCROLL_ANCHOR_SELECTOR = "[data-scroll-anchor]"
const CURSOR_DESCENDER = 6  // px below baseline to extend the cursor rect
const ACTIVE_PART_BAR_WIDTH = 3  // px — active-part row highlight

// Build a flat map of noteId → NoteLayout (+ owning page) for all notes in the plan.
function buildNoteLayoutMap(plan: LayoutPlan): Map<string, { noteLayout: NoteLayout; partId: string; measureIndex: number; pageIndex: number }> {
  const map = new Map<string, { noteLayout: NoteLayout; partId: string; measureIndex: number; pageIndex: number }>()
  for (const row of flattenRows(plan)) {
    for (const ml of row.measures) {
      for (const [id, nl] of Object.entries(ml.noteLayouts)) {
        map.set(id, { noteLayout: nl, partId: nl.partId, measureIndex: ml.measureIndex, pageIndex: row.pageIndex })
      }
    }
  }
  return map
}

// Transient editor overlay — reserves no layout space, so switching parts never reflows.
function renderActivePartHighlight(plan: LayoutPlan, score: Score, activePart: string | null): React.ReactElement[][] {
  const elements: React.ReactElement[][] = plan.pages.map(() => [])
  if (activePart === null) return elements
  const part = score.parts.find((p) => p.id === activePart)
  if (!part || !part.visible) return elements

  const x = plan.marginsPx.left

  for (const row of flattenRows(plan)) {
    // A part hidden in this row has no partContentTops entry — no bar is drawn there.
    const top = row.partContentTops[activePart]
    if (top === undefined) continue
    const nextPartId = row.partOrder[row.partOrder.indexOf(activePart) + 1]
    const bottom = nextPartId !== undefined ? row.partTops[nextPartId] : row.rowContentBottom
    elements[row.pageIndex].push(
      <rect
        key={`active-part-r${row.rowIndex}`}
        x={x}
        y={top}
        width={ACTIVE_PART_BAR_WIDTH}
        height={bottom - top}
        fill={part.color}
        pointerEvents="none"
      />
    )
  }
  return elements
}

// Only draws when the block's own MeasureLayout entry is found at exactly this measureIndex
// (the group's head) — matches the single-navigation-stop invariant.
function renderCollapsedBlockCursor(
  plan: LayoutPlan,
  partId: string,
  measureIndex: number,
  mode: EditorState["mode"],
): { pageIndex: number; element: React.ReactElement } | null {
  for (const row of flattenRows(plan)) {
    const block = row.measures.find((m) => m.isCollapsedBlock && m.measureIndex === measureIndex)
    if (!block) continue
    const top = row.partContentTops[partId]
    if (top === undefined) continue
    const nextPartId = row.partOrder[row.partOrder.indexOf(partId) + 1]
    const bottom = nextPartId !== undefined ? row.partTops[nextPartId] : row.rowContentBottom
    return {
      pageIndex: row.pageIndex,
      element: (
        <rect
          key="cursor-collapsed-block"
          data-scroll-anchor=""
          x={block.x}
          y={top}
          width={block.width}
          height={bottom - top}
          rx={CURSOR_RADIUS}
          ry={CURSOR_RADIUS}
          fill={mode === "input" ? CURSOR_INPUT_FILL : "none"}
          stroke={mode === "input" ? CURSOR_INPUT_STROKE : CURSOR_SELECT_STROKE}
          strokeWidth={mode === "input" ? 1 : 1.5}
          pointerEvents="none"
        />
      ),
    }
  }
  return null
}

// Cursor mark extent. Unsplit note: topY..y. Split note: just the cursor's line.
// Empty next line: one step under the stack. Overlay only, no layout space.
export function cursorVerticalExtent(
  noteLayout: NoteLayout,
  note: { octave: number } & Parameters<typeof voiceLineCount>[0],
  voiceLine: number,
  fontSize: number,
): { top: number; bottom: number } {
  const lineCount = voiceLineCount(note)
  if (lineCount === 1 && voiceLine <= 1) {
    return { top: noteLayout.topY, bottom: noteLayout.y + CURSOR_DESCENDER }
  }
  const lineIndex = Math.min(voiceLine, lineCount + 1) - 1
  const lineY = lineIndex < lineCount ? noteLayout.lineYs[lineIndex] : noteLayout.bottomY + noteLayout.linePitch
  const octave = voiceLinePitch(note, lineIndex + 1)?.octave ?? 0
  return { top: noteVisualTopY(lineY, octave, fontSize), bottom: lineY + CURSOR_DESCENDER }
}

export function renderCursor(
  plan: LayoutPlan,
  score: Score,
  editorState: Pick<EditorState, "mode" | "cursorPosition" | "selection" | "activePart"> & Partial<Pick<EditorState, "cursorVoiceLine">>,
): React.ReactElement[][] {
  const { cursorPosition, mode, selection, activePart } = editorState
  const cursorVoiceLine = editorState.cursorVoiceLine ?? 1
  const fontSize = score.displaySettings.fontSize
  const elements: React.ReactElement[][] = renderActivePartHighlight(plan, score, activePart)
  if (cursorPosition === null) return elements

  const { partId, measureIndex, noteIndex } = cursorPosition

  // Look up the cursor note
  const part = score.parts.find((p) => p.id === partId)
  if (!part) return elements
  const measure = part.measures[measureIndex]
  if (!measure) return elements
  const note = measure.notes[noteIndex]
  if (!note) return elements

  // Find the NoteLayout for the cursor note
  const nlMap = buildNoteLayoutMap(plan)
  const cursorNlEntry = nlMap.get(note.id)
  // No NoteLayout for the cursor note means either a collapsed block (cursorPosition is the
  // group's first measure/note 0) or a part hidden in its row (hideWhenEmpty) — in the latter
  // case the cursor is simply not drawn, but selection highlights elsewhere still are.
  if (!cursorNlEntry && score.measureProperties[measureIndex]?.collapsed) {
    const collapsed = renderCollapsedBlockCursor(plan, partId, measureIndex, mode)
    if (collapsed) elements[collapsed.pageIndex].push(collapsed.element)
    return elements
  }

  // Render selection highlight rects under the cursor
  if (selection !== null && selection.length > 0) {
    for (const noteId of selection) {
      if (noteId === note.id) continue  // cursor note rendered separately below
      const entry = nlMap.get(noteId)
      if (!entry) continue
      const nl = entry.noteLayout
      elements[entry.pageIndex].push(
        <rect
          key={`sel-${noteId}`}
          x={nl.slotX}
          y={nl.topY}
          width={nl.slotWidth}
          height={(nl.bottomY + CURSOR_DESCENDER) - nl.topY}
          rx={CURSOR_RADIUS}
          ry={CURSOR_RADIUS}
          fill={SELECTION_FILL}
          stroke="none"
          pointerEvents="none"
        />
      )
    }
  }

  if (!cursorNlEntry) return elements
  const { noteLayout: cursorNl, pageIndex: cursorPageIndex } = cursorNlEntry

  // Render the cursor rect on top (distinct from selection)
  const extent = cursorVerticalExtent(cursorNl, note, cursorVoiceLine, fontSize)
  const x = cursorNl.slotX
  const y = extent.top
  const width = cursorNl.slotWidth
  const height = extent.bottom - extent.top

  if (mode === "input") {
    elements[cursorPageIndex].push(
      <rect
        key="cursor"
        data-scroll-anchor=""
        x={x}
        y={y}
        width={width}
        height={height}
        rx={CURSOR_RADIUS}
        ry={CURSOR_RADIUS}
        fill={CURSOR_INPUT_FILL}
        stroke={CURSOR_INPUT_STROKE}
        strokeWidth={1}
        pointerEvents="none"
      />
    )
  } else {
    elements[cursorPageIndex].push(
      <rect
        key="cursor"
        data-scroll-anchor=""
        x={x}
        y={y}
        width={width}
        height={height}
        rx={CURSOR_RADIUS}
        ry={CURSOR_RADIUS}
        fill="none"
        stroke={CURSOR_SELECT_STROKE}
        strokeWidth={1.5}
        pointerEvents="none"
      />
    )
  }

  return elements
}
