import type { Score } from "@/src/model"
import type { LayoutPlan } from "./layout"
import type { EditorState } from "@/src/store/useEditorStore"

const CURSOR_INPUT_FILL   = "rgba(59, 130, 246, 0.25)"   // blue tint, input mode
const CURSOR_INPUT_STROKE = "rgba(59, 130, 246, 0.7)"
const CURSOR_SELECT_STROKE = "rgba(59, 130, 246, 0.9)"
const CURSOR_RADIUS = 2
const CURSOR_DESCENDER = 6  // px below baseline to extend the cursor rect

export function renderCursor(
  plan: LayoutPlan,
  score: Score,
  editorState: Pick<EditorState, "mode" | "cursorPosition">,
): React.ReactElement[] {
  const { cursorPosition, mode } = editorState
  if (cursorPosition === null) return []

  const { partId, measureIndex, noteIndex } = cursorPosition

  // Look up the note
  const part = score.parts.find((p) => p.id === partId)
  if (!part) return []
  const measure = part.measures[measureIndex]
  if (!measure) return []
  const note = measure.notes[noteIndex]
  if (!note) return []

  // Find the NoteLayout in the plan
  let noteLayout = null
  for (const row of plan.rows) {
    for (const ml of row.measures) {
      if (ml.measureIndex === measureIndex) {
        const nl = ml.noteLayouts[note.id]
        if (nl) { noteLayout = nl; break }
      }
    }
    if (noteLayout) break
  }
  if (!noteLayout) return []

  const x = noteLayout.slotX
  const y = noteLayout.topY
  const width = noteLayout.slotWidth
  const height = (noteLayout.y + CURSOR_DESCENDER) - noteLayout.topY

  if (mode === "input") {
    return [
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
      />,
    ]
  } else {
    return [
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
      />,
    ]
  }
}
