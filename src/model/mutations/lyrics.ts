import type { Score, Syllable } from "../types"
import { partById } from "../accessors/access"
import type { CursorPosition } from "../../store/useEditorStore"

// ── Lyric helpers & mutations ───────────────────────────────────────────────────
// Slot navigation (lyricCursorStep) lives in ./navigation as an alias of cursorSlotStep.
// Lyric copy/paste (copySyllables / pasteSyllables) lives with every other clipboard kind in ./clipboard-ops.

// Internal: replace one part by id, leaving others untouched.
function mapPartById(score: Score, partId: string, fn: (part: Score["parts"][number]) => Score["parts"][number]): Score {
  return { ...score, parts: score.parts.map((p) => (p.id === partId ? fn(p) : p)) }
}

// Create verse 1 if the part has no lyric lines. Returns the index of the first verse.
export function ensureFirstVerse(score: Score, partId: string): { score: Score; verseIndex: number } {
  const part = partById(score, partId)
  if (!part) return { score, verseIndex: 0 }
  if (part.lyricLines.length > 0) return { score, verseIndex: 0 }
  const newScore = mapPartById(score, partId, (p) => ({
    ...p,
    lyricLines: [{ verseNumber: 1, syllables: {} }],
  }))
  return { score: newScore, verseIndex: 0 }
}

// Append a new empty verse with the next verseNumber. Returns its index.
export function addVerse(score: Score, partId: string): { score: Score; verseIndex: number } {
  const part = partById(score, partId)
  if (!part) return { score, verseIndex: 0 }
  const nextNumber = part.lyricLines.length + 1
  const newScore = mapPartById(score, partId, (p) => ({
    ...p,
    lyricLines: [...p.lyricLines, { verseNumber: nextNumber, syllables: {} }],
  }))
  return { score: newScore, verseIndex: nextNumber - 1 }
}

// Remove the verse at verseIndex; renumber remaining verses contiguously from 1.
export function removeVerse(score: Score, partId: string, verseIndex: number): { score: Score } {
  const newScore = mapPartById(score, partId, (p) => ({
    ...p,
    lyricLines: p.lyricLines
      .filter((_, i) => i !== verseIndex)
      .map((line, i) => ({ ...line, verseNumber: i + 1 })),
  }))
  return { score: newScore }
}

// Move the verse at fromIndex to toIndex (clamped); renumber all verses contiguously from 1.
export function moveVerse(score: Score, partId: string, fromIndex: number, toIndex: number): { score: Score } {
  const part = partById(score, partId)
  if (!part) return { score }
  const clampedTo = Math.max(0, Math.min(toIndex, part.lyricLines.length - 1))
  if (fromIndex < 0 || fromIndex >= part.lyricLines.length || fromIndex === clampedTo) return { score }

  const newScore = mapPartById(score, partId, (p) => {
    const lines = [...p.lyricLines]
    const [moved] = lines.splice(fromIndex, 1)
    lines.splice(clampedTo, 0, moved)
    return { ...p, lyricLines: lines.map((line, i) => ({ ...line, verseNumber: i + 1 })) }
  })
  return { score: newScore }
}

// Single commit path: write (or clear) the syllable for noteId in the given verse.
// Empty text + "none" removes the syllable; empty text + "extend" stores a melisma
// continuation { text: "", connector: "extend" }.
export function setSyllable(
  score: Score,
  partId: string,
  verseIndex: number,
  noteId: string,
  text: string,
  connector: Syllable["connector"],
): { score: Score } {
  const part = partById(score, partId)
  if (!part || verseIndex < 0 || verseIndex >= part.lyricLines.length) return { score }
  const newScore = mapPartById(score, partId, (p) => ({
    ...p,
    lyricLines: p.lyricLines.map((line, i) => {
      if (i !== verseIndex) return line
      const syllables = { ...line.syllables }
      if (text === "" && connector === "none") {
        delete syllables[noteId]
      } else {
        syllables[noteId] = { text, connector }
      }
      return { ...line, syllables }
    }),
  }))
  return { score: newScore }
}

// Clears the given verse's syllables (including connector-only markers) on every listed note,
// in a single score write. Notes are untouched.
export function clearSyllables(
  score: Score,
  partId: string,
  verseIndex: number,
  noteIds: string[],
): { score: Score } {
  const part = partById(score, partId)
  if (!part || verseIndex < 0 || verseIndex >= part.lyricLines.length) return { score }
  const line = part.lyricLines[verseIndex]
  if (!noteIds.some((id) => id in line.syllables)) return { score }
  const newScore = mapPartById(score, partId, (p) => ({
    ...p,
    lyricLines: p.lyricLines.map((l, i) => {
      if (i !== verseIndex) return l
      const syllables = { ...l.syllables }
      for (const id of noteIds) delete syllables[id]
      return { ...l, syllables }
    }),
  }))
  return { score: newScore }
}
