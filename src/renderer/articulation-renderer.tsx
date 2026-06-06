import type { Score } from "@/src/model"
import { SCORE_FONT } from "@/src/model"
import type { LayoutPlan, NoteLayout } from "./layout"
import { numeralCapH } from "./layout"

// ── Module constants ─────────────────────────────────────────────────────────

const ARTICULATION_ANCHOR_GAP = 2   // px above overline anchor before the first articulation
const ACCENT_FONT_SCALE = 0.9       // font size fraction for accent (>)
const FERMATA_FONT_SCALE = 1.1      // font size fraction for fermata (𝄐)
const STACCATO_Y_OFFSET = 2        // additional px above artY for staccato dot center
const STACCATO_RADIUS = 2
const ARTICULATION_STEP = 14       // px vertical step between stacked articulations

export function renderArticulations(
  plan: LayoutPlan,
  score: Score,
  articulationAnchors: Map<string, number>,
): React.ReactElement[] {
  const fontSize = score.displaySettings.fontSize
  const elements: React.ReactElement[] = []

  const allNoteLayouts = new Map<string, NoteLayout>()
  for (const row of plan.rows) {
    for (const measure of row.measures) {
      for (const nl of Object.values(measure.noteLayouts)) {
        allNoteLayouts.set(nl.noteId, nl)
      }
    }
  }

  for (const part of score.parts) {
    for (const measure of part.measures) {
      for (const note of measure.notes) {
        if (note.articulations.length === 0) continue
        const noteLayout = allNoteLayouts.get(note.id)
        if (!noteLayout) continue
        const anchor = articulationAnchors.get(note.id) ?? noteLayout.y - numeralCapH(fontSize)
        let artY = anchor - ARTICULATION_ANCHOR_GAP

        for (const art of note.articulations) {
          if (art === "accent") {
            elements.push(
              <text
                key={`${note.id}-art-accent`}
                x={noteLayout.x} y={artY}
                textAnchor="middle" dominantBaseline="auto"
                fontFamily={SCORE_FONT} fontSize={fontSize * ACCENT_FONT_SCALE}
                fill="#1a1a1a"
              >
                &gt;
              </text>
            )
          } else if (art === "staccato") {
            elements.push(
              <circle
                key={`${note.id}-art-stac`}
                cx={noteLayout.x} cy={artY - STACCATO_Y_OFFSET}
                r={STACCATO_RADIUS} fill="#1a1a1a"
              />
            )
          } else if (art === "fermata") {
            elements.push(
              <text
                key={`${note.id}-art-ferm`}
                x={noteLayout.x} y={artY}
                textAnchor="middle" dominantBaseline="auto"
                fontFamily={SCORE_FONT} fontSize={fontSize * FERMATA_FONT_SCALE}
                fill="#1a1a1a"
              >
                𝄐
              </text>
            )
          }
          artY -= ARTICULATION_STEP
        }
      }
    }
  }

  return elements
}
