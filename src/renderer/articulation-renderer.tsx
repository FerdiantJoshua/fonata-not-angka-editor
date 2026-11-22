import type { Score } from "@/src/model"
import { SCORE_FONT } from "@/src/model"
import type { LayoutPlan, NoteLayout } from "./layout"
import { numeralCapH, flattenRows } from "./layout"

// ── Module constants ─────────────────────────────────────────────────────────

const ARTICULATION_ANCHOR_GAP = 2   // px above overline anchor before the first articulation
const ACCENT_FONT_SCALE = 0.9       // font size fraction for accent (>)
const FERMATA_FONT_SCALE = 1.1      // font size fraction for fermata (𝄐)
const STACCATO_Y_OFFSET = 2        // additional px above artY for staccato dot center
const STACCATO_RADIUS = 2
const TENUTO_HALF_WIDTH = 4        // px, half the tenuto dash length
const TENUTO_Y_OFFSET = 3          // px above artY for the tenuto dash
const TENUTO_STROKE_WIDTH = 1.5
const ARTICULATION_STEP = 14      // px vertical step between stacked articulations

export function renderArticulations(
  plan: LayoutPlan,
  score: Score,
  articulationAnchors: Map<string, number>,
): React.ReactElement[][] {
  const fontSize = score.displaySettings.fontSize
  const elements: React.ReactElement[][] = plan.pages.map(() => [])

  const allNoteLayouts = new Map<string, NoteLayout>()
  const noteLayoutPage = new Map<string, number>()
  for (const row of flattenRows(plan)) {
    for (const measure of row.measures) {
      for (const nl of Object.values(measure.noteLayouts)) {
        allNoteLayouts.set(nl.noteId, nl)
        noteLayoutPage.set(nl.noteId, row.pageIndex)
      }
    }
  }

  for (const part of score.parts) {
    for (const measure of part.measures) {
      for (const note of measure.notes) {
        if (note.articulations.length === 0) continue
        const noteLayout = allNoteLayouts.get(note.id)
        if (!noteLayout) continue
        const pageElements = elements[noteLayoutPage.get(note.id) ?? 0]
        const anchor = articulationAnchors.get(note.id) ?? noteLayout.y - numeralCapH(fontSize)
        let artY = anchor - ARTICULATION_ANCHOR_GAP

        for (const art of note.articulations) {
          if (art === "accent") {
            pageElements.push(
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
            pageElements.push(
              <circle
                key={`${note.id}-art-stac`}
                cx={noteLayout.x} cy={artY - STACCATO_Y_OFFSET}
                r={STACCATO_RADIUS} fill="#1a1a1a"
              />
            )
          } else if (art === "tenuto") {
            pageElements.push(
              <line
                key={`${note.id}-art-ten`}
                x1={noteLayout.x - TENUTO_HALF_WIDTH} x2={noteLayout.x + TENUTO_HALF_WIDTH}
                y1={artY - TENUTO_Y_OFFSET} y2={artY - TENUTO_Y_OFFSET}
                stroke="#1a1a1a" strokeWidth={TENUTO_STROKE_WIDTH} strokeLinecap="round"
              />
            )
          } else if (art === "fermata") {
            pageElements.push(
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
