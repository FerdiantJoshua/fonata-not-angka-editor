import type { Score, Note, ClipboardPayload, AnnotationSeed, ChordClipboard } from "../types"
import { makeId } from "../accessors/id"
import { noteTicks } from "../accessors/ticks"
import { remapNoteIds, withoutDivisi } from "../accessors/note-factory"
import { partById } from "../accessors/access"
import { chordAt, chordSlotsInRange, type ChordPosition } from "../accessors/chords"
import { setChord } from "./chords"
import { resolveNoteSequence, noteIdToCursorPosition, chordSlotStep } from "./navigation"
import { placeSequence } from "./entry"
import { createAnnotation } from "./annotations"
import { addVerse, setSyllable } from "./lyrics"
import type { CursorPosition } from "../../store/useEditorStore"

// ── Clipboard engine ─────────────────────────────────────────────────────────
// Pure functions only — the internal clipboard singleton lives in ./clipboard.ts. Note IDs inside a
// ClipboardPayload are internal cross-references until remapIds() gives them fresh ones.

// Widens the range so no tuplet group is split and no dot note is separated from its head note.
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
    for (let measureIndex = 0; measureIndex < part.measures.length; measureIndex++) {
      for (const note of part.measures[measureIndex].notes) {
        infoById.set(note.id, { note, measureIndex })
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
    .map((s) => ({ startNoteId: s.startNoteId, endNoteId: s.endNoteId, direction: s.direction }))

  // Partial-overlap spans are dropped, matching the slur rule above.
  const annotations: AnnotationSeed[] = score.annotations
    .filter(
      (a) =>
        a.partId === partId &&
        a.noteId !== null &&
        idSet.has(a.noteId) &&
        (a.endNoteId === null || idSet.has(a.endNoteId)),
    )
    .map((a) => ({
      type: a.type,
      value: a.value,
      italic: a.italic,
      bold: a.bold ?? false,
      noteId: a.noteId as string,
      endNoteId: a.endNoteId,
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
    annotations: score.annotations.filter(
      (a) =>
        (a.noteId === null || !idSet.has(a.noteId)) &&
        (a.endNoteId === null || !idSet.has(a.endNoteId)),
    ),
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

// What to do instead, per rejection reason. Copied notes keep their rhythm, so they only fit
// where the barlines fall as they did at the source.
const PASTE_REJECT_ADVICE: Partial<Record<string, string>> = {
  "dot-split": "A held note (a note and its dots) would be cut by the barline. Paste at the same beat the notes were copied from, or shorten the note that crosses the barline before copying.",
  "tuplet-split": "A tuplet would be cut by the barline. Move the cursor so the whole tuplet lands inside one bar.",
  "over-wide": "The copied notes are longer than the room left, even with a new bar.",
}

// Overwrite-from-cursor paste: writes the payload's notes forward from the cursor using the
// same greedy tick-consuming rules as note entry (placeSequence), then cleans up target-side
// attachments before re-attaching the payload's own slurs/annotations/lyrics via the ID map.
export function pasteAtCursor(score: Score, cursor: CursorPosition, payload: ClipboardPayload): PasteResult {
  const { notes, idMap } = remapIds(payload)
  const result = placeSequence(score, cursor, notes)

  if (result.warning) {
    return { score, newCursor: cursor, rejected: true, rejectionMessage: PASTE_REJECT_ADVICE[result.warning.type] ?? result.warning.message }
  }

  let nextScore = detachNotes(result.score, result.consumedNoteIds ?? [])

  for (const slur of payload.slurs) {
    const startNoteId = idMap[slur.startNoteId]
    const endNoteId = idMap[slur.endNoteId]
    if (!startNoteId || !endNoteId) continue
    nextScore = {
      ...nextScore,
      slurs: [...nextScore.slurs, { id: makeId(), partId: cursor.partId, startNoteId, endNoteId, direction: slur.direction }],
    }
  }

  for (const seed of payload.annotations) {
    const noteId = idMap[seed.noteId]
    if (!noteId) continue
    const pos = noteIdToCursorPosition(nextScore, cursor.partId, noteId)
    if (!pos) continue
    const endNoteId = seed.endNoteId !== null ? idMap[seed.endNoteId] : null
    if (seed.endNoteId !== null && !endNoteId) continue
    nextScore = createAnnotation(nextScore, {
      partId: cursor.partId,
      measureIndex: pos.measureIndex,
      noteId,
      endNoteId: endNoteId ?? null,
      type: seed.type,
      value: seed.value,
      italic: seed.italic,
      bold: seed.bold,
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

// Turns every note in noteIds (within one part) into a fresh-id rest and detaches their slurs,
// annotations and lyric syllables. Shared by cut and delete. Fresh ids keep slot ids from
// ever being reused for different content.
export function clearRangeToRests(
  score: Score,
  partId: string,
  noteIds: string[],
): { score: Score; firstCursor: CursorPosition; lastCursor: CursorPosition } {
  const idSet = new Set(noteIds)
  let firstCursor: CursorPosition | null = null
  let lastCursor: CursorPosition | null = null

  const parts = score.parts.map((p) => {
    if (p.id !== partId) return p
    return {
      ...p,
      measures: p.measures.map((m, mi) => {
        if (!m.notes.some((n) => idSet.has(n.id))) return m
        const notes = m.notes.map((n, ni) => {
          if (!idSet.has(n.id)) return n
          lastCursor = { partId, measureIndex: mi, noteIndex: ni }
          if (firstCursor === null) firstCursor = lastCursor
          return withoutDivisi({ ...n, id: makeId(), type: "rest" as const, degree: null, octave: 0, accidental: null, articulations: [], tied: false })
        })
        return { ...m, notes }
      }),
    }
  })

  const fallback: CursorPosition = { partId, measureIndex: 0, noteIndex: 0 }
  return {
    score: detachNotes({ ...score, parts }, noteIds),
    firstCursor: firstCursor ?? fallback,
    lastCursor: lastCursor ?? fallback,
  }
}

// Cut = delete-to-rest + detach; the caller writes the copy payload to the clipboard separately.
export function cutSelection(
  score: Score,
  partId: string,
  expandedRange: string[],
): { score: Score; newCursor: CursorPosition } {
  const result = clearRangeToRests(score, partId, expandedRange)
  return { score: result.score, newCursor: result.lastCursor }
}

// Delete = same clear-to-rests step as cut, minus the clipboard; the cursor lands on the first rest.
export function deleteSelection(
  score: Score,
  partId: string,
  noteIds: string[],
): { score: Score; newCursor: CursorPosition } {
  const result = clearRangeToRests(score, partId, noteIds)
  return { score: result.score, newCursor: result.firstCursor }
}

// Single-note delete: deleteSelection over the note under the cursor.
export function deleteAtCursor(score: Score, cursor: CursorPosition): { score: Score; newCursor: CursorPosition } {
  const note = partById(score, cursor.partId)?.measures[cursor.measureIndex]?.notes[cursor.noteIndex]
  if (!note) return { score, newCursor: cursor }
  return { score: deleteSelection(score, cursor.partId, [note.id]).score, newCursor: cursor }
}

// ── Chord clipboard (v3.8) ────────────────────────────────────────────────────
// Chord Mode's Ctrl+C / Ctrl+X / Ctrl+V. Cut = copyChords, then clearChordsInRange.

// One entry per chord slot from `from` to `to` (both included), in slot order. null = no chord on that slot.
export function copyChords(score: Score, from: ChordPosition, to: ChordPosition): ChordClipboard {
  return {
    kind: "chords",
    entries: chordSlotsInRange(score, from, to).map((slot) => chordAt(score, slot.measureIndex, slot.tickOffset)?.text ?? null),
  }
}

// Writes the entries slot for slot, starting at `start`. A text overwrites its slot, a null
// clears it. Stops at the score's last slot. One returned score = one undo step.
// `end` is the last slot written (the new cursor position).
export function pasteChords(score: Score, start: ChordPosition, clipboard: ChordClipboard): { score: Score; end: ChordPosition } {
  // Collect the target slots first: clearing an orphaned chord removes its slot, which
  // would shift the walk if slots were looked up while writing.
  const targets: ChordPosition[] = []
  let slot = start
  for (let index = 0; index < clipboard.entries.length; index++) {
    targets.push(slot)
    const next = chordSlotStep(score, slot, "next")
    if (next === slot) break
    slot = next
  }
  let nextScore = score
  targets.forEach((target, index) => {
    nextScore = setChord(nextScore, target.measureIndex, target.tickOffset, clipboard.entries[index] ?? "").score
  })
  return { score: nextScore, end: targets[targets.length - 1] ?? start }
}
