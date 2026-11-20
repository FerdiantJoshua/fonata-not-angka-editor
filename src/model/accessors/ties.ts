import type { Note, Score } from "../types"

// Tied note id → target note id, for every part.
// Target = next non-dot note of the same voice. Skips the tied note's own sustain dots
// ("5 . . ‿ 5"), across barlines. A rest or the end of the part first = no target.
export function buildTieTargets(score: Score): Map<string, string> {
  const targets = new Map<string, string>()
  for (const part of score.parts) {
    // One flat run per voice, in score order.
    const runs = new Map<number, Note[]>()
    for (const measure of part.measures) {
      for (const note of measure.notes) {
        const run = runs.get(note.voice)
        if (run) run.push(note)
        else runs.set(note.voice, [note])
      }
    }
    for (const run of runs.values()) {
      for (let i = 0; i < run.length; i++) {
        if (!run[i].tied || run[i].type !== "note") continue
        let j = i + 1
        while (j < run.length && run[j].type === "dot") j++
        if (j < run.length && run[j].type === "note") targets.set(run[i].id, run[j].id)
      }
    }
  }
  return targets
}
