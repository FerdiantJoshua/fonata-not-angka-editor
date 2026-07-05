import type { Score, Note, ClipboardPayload, AnnotationSeed } from "../types"
import { makeId } from "../accessors/id"
import { noteTicks } from "../accessors/ticks"
import { remapNoteIds } from "../accessors/note-factory"
import { partById } from "../accessors/access"
import { resolveNoteSequence, noteIdToCursorPosition } from "./navigation"
import { placeSequence } from "./entry"
import { createAnnotation } from "./annotations"
import { addVerse, setSyllable } from "./lyrics"
import type { CursorPosition } from "../../store/useEditorStore"

// ── Clipboard engine (M7) ────────────────────────────────────────────────────
// Pure functions only — the internal clipboard singleton itself lives in ./clipboard.ts.
// Original note IDs inside a ClipboardPayload act as internal cross-references (slur
// endpoints, annotation anchors, lyric slots) until remapIds() gives them fresh ones.

// Widen [startId, endId] (inclusive) within partId's voice-1 sequence so no tuplet group is
// split and no type:"dot" note is separated from its head note. Only the range's leading edge
// can ever hold a "stranded" dot — any dot in the interior always has its head earlier in the
// same contiguous range, since a dot immediately follows its head in the note sequence.
export function normalizeSelectionForClipboard(
  score: Score,
  partId: string,
  selection: string[],
): string[] {
  if (selection.length === 0) return selection
  const part = partById(score, partId)
  if (!part) return selection

  const firstNote = findNoteById(score, selection[0])
  const voice = firstNote?.voice ?? 1
  const seq = resolveNoteSequence(score, partId, voice)
  const noteById = new Map<string, Note>()
  for (const m of part.measures) for (const n of m.notes) noteById.set(n.id, n)

  let startIdx = seq.indexOf(selection[0])
  let endIdx = seq.indexOf(selection[selection.length - 1])
  if (startIdx < 0 || endIdx < 0) return selection

  while (startIdx > 0 && noteById.get(seq[startIdx])?.type === "dot") startIdx--

  while (startIdx > 0) {
    const tuplet = noteById.get(seq[startIdx])?.tuplet
    if (!tuplet || tuplet.position === "start") break
    startIdx--
  }
  while (endIdx < seq.length - 1) {
    const tuplet = noteById.get(seq[endIdx])?.tuplet
    if (!tuplet || tuplet.position === "end") break
    endIdx++
  }

  return seq.slice(startIdx, endIdx + 1)
}

function findNoteById(score: Score, noteId: string): Note | undefined {
  for (const part of score.parts) {
    for (const measure of part.measures) {
      const note = measure.notes.find((n) => n.id === noteId)
      if (note) return note
    }
  }
  return undefined
}

export function buildClipboardPayload(
  score: Score,
  partId: string,
  expandedRange: string[],
): ClipboardPayload {
  const part = partById(score, partId)
  const idSet = new Set(expandedRange)
  const notes: Note[] = []
  const noteMeasureIndex = new Map<string, number>()

  if (part) {
    // One pass over the part's notes builds the lookup; expandedRange then resolves in O(1) each.
    const infoById = new Map<string, { note: Note; measureIndex: number }>()
    for (const measure of part.measures) {
      for (const note of measure.notes) {
        infoById.set(note.id, { note, measureIndex: measure.index })
      }
    }
    for (const id of expandedRange) {
      const info = infoById.get(id)
      if (info) {
        notes.push(info.note)
        noteMeasureIndex.set(id, info.measureIndex)
      }
    }
  }

  const firstMeasureIndex = notes.length > 0 ? (noteMeasureIndex.get(notes[0].id) ?? 0) : 0

  const slurs = score.slurs
    .filter((s) => s.partId === partId && idSet.has(s.startNoteId) && idSet.has(s.endNoteId))
    .map((s) => ({ startNoteId: s.startNoteId, endNoteId: s.endNoteId }))

  const annotations: AnnotationSeed[] = score.annotations
    .filter((a) => a.partId === partId && a.noteId !== null && idSet.has(a.noteId))
    .map((a) => ({
      type: a.type,
      value: a.value,
      italic: a.italic,
      noteId: a.noteId as string,
      measureOffset: (noteMeasureIndex.get(a.noteId as string) ?? firstMeasureIndex) - firstMeasureIndex,
    }))

  const lyrics: ClipboardPayload["lyrics"] = []
  if (part) {
    part.lyricLines.forEach((line, verseIndex) => {
      for (const id of expandedRange) {
        const syllable = line.syllables[id]
        if (syllable) lyrics.push({ verseIndex, noteId: id, syllable })
      }
    })
  }

  const tickLength = notes.reduce((sum, n) => sum + noteTicks(n), 0)

  return { schemaVersion: 1, sourcePartId: partId, notes, slurs, annotations, lyrics, tickLength }
}

// Generates fresh IDs for every payload note, returning the remapped notes plus an
// origId → newId map so callers can rewrite slur/annotation/lyric references consistently.
export function remapIds(payload: ClipboardPayload): { notes: Note[]; idMap: Record<string, string> } {
  return remapNoteIds(payload.notes)
}

// Removes every slur, annotation, and lyric syllable referencing any note in noteIds.
// Centralized so paste's target-side cleanup and cut both stay consistent.
export function detachNotes(score: Score, noteIds: string[]): Score {
  const idSet = new Set(noteIds)
  return {
    ...score,
    slurs: score.slurs.filter((s) => !idSet.has(s.startNoteId) && !idSet.has(s.endNoteId)),
    annotations: score.annotations.filter((a) => a.noteId === null || !idSet.has(a.noteId)),
    parts: score.parts.map((p) => ({
      ...p,
      lyricLines: p.lyricLines.map((line) => {
        let changed = false
        const syllables = { ...line.syllables }
        for (const id of noteIds) {
          if (id in syllables) {
            delete syllables[id]
            changed = true
          }
        }
        return changed ? { ...line, syllables } : line
      }),
    })),
  }
}

export interface PasteResult {
  score: Score
  newCursor: CursorPosition
  rejected?: boolean
  rejectionMessage?: string
}

// Overwrite-from-cursor paste: writes the payload's notes forward from the cursor using the
// same greedy tick-consuming rules as note entry (placeSequence), then cleans up target-side
// attachments before re-attaching the payload's own slurs/annotations/lyrics via the ID map.
export function pasteAtCursor(score: Score, cursor: CursorPosition, payload: ClipboardPayload): PasteResult {
  const { notes, idMap } = remapIds(payload)
  const result = placeSequence(score, cursor, notes)

  if (result.warning) {
    return { score, newCursor: cursor, rejected: true, rejectionMessage: result.warning.message }
  }

  let nextScore = detachNotes(result.score, result.consumedNoteIds ?? [])

  for (const slur of payload.slurs) {
    const startNoteId = idMap[slur.startNoteId]
    const endNoteId = idMap[slur.endNoteId]
    if (!startNoteId || !endNoteId) continue
    nextScore = {
      ...nextScore,
      slurs: [...nextScore.slurs, { id: makeId(), partId: cursor.partId, startNoteId, endNoteId, direction: "above" }],
    }
  }

  for (const seed of payload.annotations) {
    const noteId = idMap[seed.noteId]
    if (!noteId) continue
    const pos = noteIdToCursorPosition(nextScore, cursor.partId, noteId)
    if (!pos) continue
    nextScore = createAnnotation(nextScore, {
      partId: cursor.partId,
      measureIndex: pos.measureIndex,
      noteId,
      type: seed.type,
      value: seed.value,
      italic: seed.italic,
    }).score
  }

  for (const lyric of payload.lyrics) {
    const noteId = idMap[lyric.noteId]
    if (!noteId) continue
    let verseCount = partById(nextScore, cursor.partId)?.lyricLines.length ?? 0
    while (verseCount <= lyric.verseIndex) {
      nextScore = addVerse(nextScore, cursor.partId).score
      verseCount++
    }
    nextScore = setSyllable(nextScore, cursor.partId, lyric.verseIndex, noteId, lyric.syllable.text, lyric.syllable.connector).score
  }

  return { score: nextScore, newCursor: result.newCursor }
}

// Cut = copy (payload built by the caller from the expanded range) + delete-to-rest + detach,
// as one logical operation. The caller is responsible for writing `payload` to the clipboard.
// Single pass over the part's measures (previously one full-score scan + rebuild per note);
// each selected note becomes a rest with the same duration/voice/tuplet, exactly like
// deleteAtCursor's replacement shape.
export function cutSelection(
  score: Score,
  partId: string,
  expandedRange: string[],
): { score: Score; newCursor: CursorPosition } {
  const idSet = new Set(expandedRange)
  let newCursor: CursorPosition | null = null

  const parts = score.parts.map((p) => {
    if (p.id !== partId) return p
    return {
      ...p,
      measures: p.measures.map((m, mi) => {
        if (!m.notes.some((n) => idSet.has(n.id))) return m
        const notes = m.notes.map((n, ni) => {
          if (!idSet.has(n.id)) return n
          newCursor = { partId, measureIndex: mi, noteIndex: ni }
          return { ...n, id: makeId(), type: "rest" as const, degree: null, octave: 0, accidental: null, articulations: [], tied: false }
        })
        return { ...m, notes }
      }),
    }
  })

  const nextScore = detachNotes({ ...score, parts }, expandedRange)
  return { score: nextScore, newCursor: newCursor ?? { partId, measureIndex: 0, noteIndex: 0 } }
}
