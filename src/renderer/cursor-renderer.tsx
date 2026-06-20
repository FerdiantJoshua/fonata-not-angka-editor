import type { Score } from "@/src/model"
import type { LayoutPlan } from "./layout"
import type { EditorState } from "@/src/store/useEditorStore"

const CURSOR_INPUT_FILL    = "rgba(59, 130, 246, 0.25)"   // blue tint, input mode
const CURSOR_INPUT_STROKE  = "rgba(59, 130, 246, 0.7)"
const CURSOR_SELECT_STROKE = "rgba(59, 130, 246, 0.9)"
const SELECTION_FILL       = "rgba(59, 130, 246, 0.12)"   // lighter tint for selection range
const CURSOR_RADIUS = 2
const CURSOR_DESCENDER = 6  // px below baseline to extend the cursor rect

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

export function renderCursor(
  plan: LayoutPlan,
  score: Score,
  editorState: Pick<EditorState, "mode" | "cursorPosition" | "selection">,
): React.ReactElement[] {
  const { cursorPosition, mode, selection } = editorState
  if (cursorPosition === null) return []

  const { partId, measureIndex, noteIndex } = cursorPosition

  // Look up the cursor note
  const part = score.parts.find((p) => p.id === partId)
  if (!part) return []
  const measure = part.measures[measureIndex]
  if (!measure) return []
  const note = measure.notes[noteIndex]
  if (!note) return []

  // Find the NoteLayout for the cursor note
  const nlMap = buildNoteLayoutMap(plan)
  const cursorNlEntry = nlMap.get(note.id)
  if (!cursorNlEntry) return []
  const { noteLayout: cursorNl } = cursorNlEntry

  const elements: React.ReactElement[] = []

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
