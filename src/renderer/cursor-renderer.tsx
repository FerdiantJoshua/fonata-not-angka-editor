import type { Score } from "@/src/model"
import type { LayoutPlan } from "./layout"
import type { EditorState } from "@/src/store/useEditorStore"

const CURSOR_INPUT_FILL    = "rgba(59, 130, 246, 0.25)"   // blue tint, input mode
const CURSOR_INPUT_STROKE  = "rgba(59, 130, 246, 0.7)"
const CURSOR_SELECT_STROKE = "rgba(59, 130, 246, 0.9)"
const SELECTION_FILL       = "rgba(59, 130, 246, 0.12)"   // lighter tint for selection range
const CURSOR_RADIUS = 2
const CURSOR_DESCENDER = 6  // px below baseline to extend the cursor rect
const ACTIVE_PART_BAR_WIDTH = 3  // px — active-part row highlight (M6 §3.14)

// Build a flat map of noteId → NoteLayout for all notes in the plan.
function buildNoteLayoutMap(plan: LayoutPlan): Map<string, { noteLayout: { slotX: number; topY: number; slotWidth: number; y: number }; partId: string; measureIndex: number }> {
  const map = new Map<string, { noteLayout: { slotX: number; topY: number; slotWidth: number; y: number }; partId: string; measureIndex: number }>()
  for (const row of plan.rows) {
    for (const ml of row.measures) {
      for (const [id, nl] of Object.entries(ml.noteLayouts)) {
        map.set(id, { noteLayout: nl, partId: nl.partId, measureIndex: ml.measureIndex })
      }
    }
  }
  return map
}

// Colored left-margin bar spanning the active part's band in every row (M6 §3.14).
// Transient editor overlay — reserves no layout space, so switching parts never reflows.
function renderActivePartHighlight(plan: LayoutPlan, score: Score, activePart: string | null): React.ReactElement[] {
  if (activePart === null) return []
  const part = score.parts.find((p) => p.id === activePart)
  if (!part || !part.visible) return []

  const partIndex = plan.partOrder.indexOf(activePart)
  if (partIndex < 0) return []
  const nextPartId = plan.partOrder[partIndex + 1]
  const x = score.displaySettings.margins.left

  const elements: React.ReactElement[] = []
  for (const row of plan.rows) {
    // partContentTops excludes the bar-number box row + system annotation band for the
    // first part, so the bar starts at the part's own annotation band (e.g. dynamics).
    const top = row.partContentTops[activePart]
    if (top === undefined) continue
    const bottom = nextPartId !== undefined ? row.partTops[nextPartId] : row.rowContentBottom
    elements.push(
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

// Cursor overlay spanning a collapsed block's full x-extent, within the active part's band
// (M7). Only draws when the block's own MeasureLayout entry is found at exactly this
// measureIndex (the group's head) — matches the single-navigation-stop invariant.
function renderCollapsedBlockCursor(
  plan: LayoutPlan,
  partId: string,
  measureIndex: number,
  mode: EditorState["mode"],
): React.ReactElement[] {
  for (const row of plan.rows) {
    const block = row.measures.find((m) => m.isCollapsedBlock && m.measureIndex === measureIndex)
    if (!block) continue
    const top = row.partContentTops[partId]
    if (top === undefined) continue
    const partIndex = plan.partOrder.indexOf(partId)
    const nextPartId = plan.partOrder[partIndex + 1]
    const bottom = nextPartId !== undefined ? row.partTops[nextPartId] : row.rowContentBottom
    return [
      <rect
        key="cursor-collapsed-block"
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
      />,
    ]
  }
  return []
}

export function renderCursor(
  plan: LayoutPlan,
  score: Score,
  editorState: Pick<EditorState, "mode" | "cursorPosition" | "selection" | "activePart">,
): React.ReactElement[] {
  const { cursorPosition, mode, selection, activePart } = editorState
  const activePartHighlight = renderActivePartHighlight(plan, score, activePart)
  if (cursorPosition === null) return activePartHighlight

  const { partId, measureIndex, noteIndex } = cursorPosition

  // Look up the cursor note
  const part = score.parts.find((p) => p.id === partId)
  if (!part) return activePartHighlight
  const measure = part.measures[measureIndex]
  if (!measure) return activePartHighlight
  const note = measure.notes[noteIndex]
  if (!note) return activePartHighlight

  // Find the NoteLayout for the cursor note
  const nlMap = buildNoteLayoutMap(plan)
  const cursorNlEntry = nlMap.get(note.id)
  if (!cursorNlEntry) {
    // Collapsed multi-rest block: cursorPosition is represented as the group's first
    // measure/note 0 (per editor-state-management), which has no NoteLayout of its own —
    // render a block-spanning cursor overlay instead of a per-note one.
    if (measure.collapsed) {
      return [...activePartHighlight, ...renderCollapsedBlockCursor(plan, partId, measureIndex, mode)]
    }
    return activePartHighlight
  }
  const { noteLayout: cursorNl } = cursorNlEntry

  const elements: React.ReactElement[] = [...activePartHighlight]

  // Render selection highlight rects under the cursor
  if (selection !== null && selection.length > 0) {
    for (const noteId of selection) {
      if (noteId === note.id) continue  // cursor note rendered separately below
      const entry = nlMap.get(noteId)
      if (!entry) continue
      const nl = entry.noteLayout
      elements.push(
        <rect
          key={`sel-${noteId}`}
          x={nl.slotX}
          y={nl.topY}
          width={nl.slotWidth}
          height={(nl.y + CURSOR_DESCENDER) - nl.topY}
          rx={CURSOR_RADIUS}
          ry={CURSOR_RADIUS}
          fill={SELECTION_FILL}
          stroke="none"
          pointerEvents="none"
        />
      )
    }
  }

  // Render the cursor rect on top (distinct from selection)
  const x = cursorNl.slotX
  const y = cursorNl.topY
  const width = cursorNl.slotWidth
  const height = (cursorNl.y + CURSOR_DESCENDER) - cursorNl.topY

  if (mode === "input") {
    elements.push(
      <rect
        key="cursor"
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
    elements.push(
      <rect
        key="cursor"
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
