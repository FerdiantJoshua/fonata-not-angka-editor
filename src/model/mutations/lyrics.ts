import type { Score, Syllable, LyricClipboard, PartShownLookup } from "../types"
import { partById, noteAtCursor } from "../accessors/access"
import { cursorSlotStep } from "./navigation"
import type { CursorPosition } from "../../store/useEditorStore"

// ── Lyric helpers & mutations ───────────────────────────────────────────────────
// Slot navigation (lyricCursorStep) lives in ./navigation as an alias of cursorSlotStep.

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

// Copies one verse's syllables over the listed notes, one entry per slot. Gaps become null so
// a paste can reproduce them. Empty hyphen/extend markers are real entries and are kept.
export function copySyllables(
  score: Score,
  partId: string,
  verseIndex: number,
  noteIds: string[],
): LyricClipboard {
  const line = partById(score, partId)?.lyricLines[verseIndex]
  return { kind: "lyrics", entries: noteIds.map((id) => line?.syllables[id] ?? null) }
}

// Pastes a lyric clipboard 1:1 over slots starting at the cursor, in the target part and verse.
// A null entry deletes the target key; a syllable entry is written as-is. Stops at the part end
// (or the end of the shown slots), so only the slots that fit are written. One score write.
export function pasteSyllables(
  score: Score,
  cursor: CursorPosition,
  verseIndex: number,
  clip: LyricClipboard,
  isPartShownAt?: PartShownLookup,
): { score: Score; newCursor: CursorPosition } {
  const part = partById(score, cursor.partId)
  if (!part || verseIndex < 0 || verseIndex >= part.lyricLines.length || clip.entries.length === 0) {
    return { score, newCursor: cursor }
  }

  const writes: { noteId: string; entry: Syllable | null }[] = []
  let pos = cursor
  let lastPos = cursor
  for (let i = 0; i < clip.entries.length; i++) {
    const note = noteAtCursor(score, pos)
    if (!note) break
    writes.push({ noteId: note.id, entry: clip.entries[i] })
    lastPos = pos
    const next = cursorSlotStep(score, pos, "next", isPartShownAt)
    if (noteAtCursor(score, next)?.id === note.id) break
    pos = next
  }

  const newScore = mapPartById(score, cursor.partId, (p) => ({
    ...p,
    lyricLines: p.lyricLines.map((l, i) => {
      if (i !== verseIndex) return l
      const syllables = { ...l.syllables }
      for (const { noteId, entry } of writes) {
        if (entry === null) delete syllables[noteId]
        else syllables[noteId] = { ...entry }
      }
      return { ...l, syllables }
    }),
  }))
  return { score: newScore, newCursor: lastPos }
}
