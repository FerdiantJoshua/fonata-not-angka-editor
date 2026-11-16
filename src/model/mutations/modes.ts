import type { Score } from "../types"
import { partById, noteAtCursor } from "../accessors/access"
import { chordAt, noteStartChordTick, type ChordPosition } from "../accessors/chords"
import { setChord } from "./chords"
import { chordCursorNotePosition, nearestChordSlot } from "./navigation"
import { findAnnotationAtSlot } from "./annotations"
import { ensureFirstVerse, setSyllable } from "./lyrics"
import { collapseSelection } from "./selection"
import type { CursorPosition, EditorState, UiState } from "../../store/useEditorStore"

// ── Mode entry / exit ─────────────────────────────────────────────────────────
// One shared path for the keyboard (Enter/I, Escape, Ctrl+Alt+K, Ctrl+Alt+L, Ctrl+Alt+C) and the
// toolbar mode buttons, so the two can't disagree. Same pattern as resolveVoltaAction/applyVoltaAction.

export type EditorMode = EditorState["mode"]

// Why a mode switch was refused. The caller turns it into a toast (MODE_REJECT_MESSAGE).
export type ModeRejectReason = "chords-hidden"

export const MODE_REJECT_MESSAGE: Record<ModeRejectReason, { title: string; description: string }> = {
  "chords-hidden": { title: "Chords are hidden", description: "Turn on Show Chords in the score settings to edit chords." },
}

export interface ModeResult {
  score: Score                        // same object when nothing in the score changed (no undo entry)
  editorStatePatch: Partial<EditorState>
  uiStatePatch: Partial<UiState>
  rejected?: ModeRejectReason         // set = nothing changed: same score, empty patches
}

// ── Chord Mode helpers (v3.8) ─────────────────────────────────────────────────

// The chord cursor's slot, or null outside chord mode / without a cursor.
export function chordCursorPosition(editorState: Pick<EditorState, "cursorPosition" | "chordTickOffset">): ChordPosition | null {
  const { cursorPosition, chordTickOffset } = editorState
  if (!cursorPosition || chordTickOffset === null) return null
  return { measureIndex: cursorPosition.measureIndex, tickOffset: chordTickOffset }
}

// Saves the chord draft at the chord cursor's slot. Same rules as commitLyricDraft:
//   - non-empty draft  -> creates or replaces the chord there
//   - empty draft      -> removes the chord there, if any
//   - nothing to change -> the same score, so no undo entry
export function commitChordDraft(
  score: Score,
  editorState: Pick<EditorState, "cursorPosition" | "chordTickOffset" | "chordDraft">,
): Score {
  const position = chordCursorPosition(editorState)
  if (!position) return score
  return setChord(score, position.measureIndex, position.tickOffset, editorState.chordDraft).score
}

// Editor-state patch that puts the chord cursor on `position`:
//   - chordTickOffset = the slot's tick,
//   - cursorPosition  = the part's note sounding there (the one cursor follows the chord cursor),
//   - chordDraft      = the chord stored on that slot, or "".
export function chordCursorPatch(score: Score, partId: string, position: ChordPosition): Partial<EditorState> {
  return {
    cursorPosition: chordCursorNotePosition(score, partId, position),
    chordTickOffset: position.tickOffset,
    chordDraft: chordAt(score, position.measureIndex, position.tickOffset)?.text ?? "",
  }
}

// Writes the in-progress lyric draft into the cursor note's syllable. Returns the same score
// when nothing changes, so pure navigation creates no undo entry.
export function commitLyricDraft(
  score: Score,
  editorState: Pick<EditorState, "cursorPosition" | "activeLyricLine" | "lyricDraft">,
  connector: "none" | "hyphen" | "extend" | "preserve",
): Score {
  const { cursorPosition, activeLyricLine, lyricDraft } = editorState
  if (!cursorPosition) return score
  const part = partById(score, cursorPosition.partId)
  const curNoteId = noteAtCursor(score, cursorPosition)?.id ?? null
  if (!curNoteId || !part) return score
  const existing = part.lyricLines[activeLyricLine]?.syllables[curNoteId]
  const conn = connector === "preserve" ? (existing?.connector ?? "none") : connector
  const willClear = lyricDraft === "" && (
    conn === "none" ||
    (connector === "preserve" && (existing?.text ?? "") !== "")
  )
  if (willClear) {
    if (!existing) return score
    return setSyllable(score, cursorPosition.partId, activeLyricLine, curNoteId, "", "none").score
  } else if (existing && existing.text === lyricDraft && existing.connector === conn) {
    return score
  }
  return setSyllable(score, cursorPosition.partId, activeLyricLine, curNoteId, lyricDraft, conn).score
}

// The cursor to enter a mode at: the current one, else the start of the active (or first visible) part.
function cursorOrFirstPart(score: Score, editorState: EditorState, preferActivePart: boolean): CursorPosition | null {
  if (editorState.cursorPosition) return editorState.cursorPosition
  const part =
    (preferActivePart ? score.parts.find((p) => p.id === editorState.activePart && p.visible) : undefined) ??
    score.parts.find((p) => p.visible) ??
    score.parts[0]
  return part ? { partId: part.id, measureIndex: 0, noteIndex: 0 } : null
}

// Switches the editor to `target`. Leaving lyrics mode commits the draft first (preserving the
// slot's connector). Leaving chord mode saves the chord draft first. Re-entering the current mode
// is a no-op, except annotation mode (re-resolves the annotation under the cursor, as Ctrl+Alt+K
// pressed again does). Entering chord mode is refused while chords are hidden (`rejected`).
// `chordStart` puts the chord cursor on a given slot (a click on a chord) instead of the note cursor's.
export function enterMode(score: Score, editorState: EditorState, target: EditorMode, chordStart?: ChordPosition): ModeResult {
  const noChange: ModeResult = { score, editorStatePatch: {}, uiStatePatch: {} }
  const from = editorState.mode
  if (from === target && target !== "annotation") return noChange
  // Refuse before committing anything, so a refusal changes nothing.
  if (target === "chord" && !score.displaySettings.showChords) return { ...noChange, rejected: "chords-hidden" }

  let nextScore = score
  const editorStatePatch: Partial<EditorState> = { mode: target }
  const uiStatePatch: Partial<UiState> = {}

  // ── Leaving the current mode ──
  if (from === "lyrics") {
    nextScore = commitLyricDraft(score, editorState, "preserve")
    editorStatePatch.lyricDraft = ""
    Object.assign(editorStatePatch, collapseSelection(editorState))
  } else if (from === "annotation") {
    uiStatePatch.panelMode = "score"
  } else if (from === "chord") {
    nextScore = commitChordDraft(score, editorState)
    Object.assign(editorStatePatch, { chordDraft: "", chordTickOffset: null, chordSelectionAnchor: null })
  }

  // ── Entering the target mode ──
  if (target === "select") {
    if (from === "input") {
      editorStatePatch.selectedSlurId = null
      editorStatePatch.selectedMeasureIndex = null
    }
    return { score: nextScore, editorStatePatch, uiStatePatch }
  }

  if (target === "input") {
    const pos = cursorOrFirstPart(nextScore, editorState, false)
    if (!pos) return noChange
    if (!editorState.cursorPosition) {
      editorStatePatch.cursorPosition = pos
      editorStatePatch.activePart = pos.partId
    }
    return { score: nextScore, editorStatePatch, uiStatePatch }
  }

  const pos = cursorOrFirstPart(nextScore, editorState, true)
  if (!pos) return noChange

  if (target === "annotation") {
    const curNote = noteAtCursor(nextScore, pos)
    const existing = findAnnotationAtSlot(nextScore, pos.partId, pos.measureIndex, curNote?.id ?? null)
    Object.assign(editorStatePatch, {
      cursorPosition: pos,
      activePart: pos.partId,
      annotationBand: "part" as const,
      selectedAnnotationId: existing?.id ?? null,
      selection: null,
      selectionAnchor: null,
    })
    uiStatePatch.panelMode = "annotation"
    return { score: nextScore, editorStatePatch, uiStatePatch }
  }

  if (target === "chord") {
    // Start on the slot where the note under the cursor starts (first slot of the score with no cursor).
    const wanted = chordStart ?? {
      measureIndex: pos.measureIndex,
      tickOffset: noteStartChordTick(nextScore, pos.partId, pos.measureIndex, pos.noteIndex) ?? 0,
    }
    const slot = nearestChordSlot(nextScore, wanted)
    if (!slot) return noChange
    Object.assign(editorStatePatch, {
      ...chordCursorPatch(nextScore, pos.partId, slot),
      activePart: pos.partId,
      chordSelectionAnchor: null,
      selection: null,
      selectionAnchor: null,
    })
    return { score: nextScore, editorStatePatch, uiStatePatch }
  }

  // target === "lyrics": lazily create verse 1, start the draft from the slot's existing text.
  const ensured = ensureFirstVerse(nextScore, pos.partId)
  nextScore = ensured.score
  const note = noteAtCursor(nextScore, pos)
  const draft = (note && partById(nextScore, pos.partId)?.lyricLines[ensured.verseIndex]?.syllables[note.id]?.text) || ""
  Object.assign(editorStatePatch, {
    cursorPosition: pos,
    activePart: pos.partId,
    activeLyricLine: ensured.verseIndex,
    lyricDraft: draft,
    selection: null,
    selectionAnchor: null,
  })
  return { score: nextScore, editorStatePatch, uiStatePatch }
}

// Clears the cursor, every selection and the right panel, leaving the mode alone. A typed lyric
// draft is committed first. Shared by Escape and a click on the void, so the two are identical.
// Chord mode is the one exception: it has no meaning without a cursor, so it saves its draft
// and returns to select mode.
export function deselectAll(score: Score, editorState: EditorState): ModeResult {
  const nextScore =
    editorState.mode === "lyrics" ? commitLyricDraft(score, editorState, "preserve")
    : editorState.mode === "chord" ? commitChordDraft(score, editorState)
    : score
  return {
    score: nextScore,
    editorStatePatch: {
      ...(editorState.mode === "chord" ? { mode: "select" as const } : {}),
      lyricDraft: "",
      cursorPosition: null,
      selection: null,
      selectionAnchor: null,
      selectedAnnotationId: null,
      selectedSlurId: null,
      selectedMeasureIndex: null,
      selectedVoltaId: null,
    },
    uiStatePatch: { panelMode: "none" },
  }
}

// Escape, in stages: a range selection collapses to the single cursor slot; a single selection
// clears the cursor; with no cursor left it returns to select mode. Never touches the score
// except to commit a lyric draft.
export function escapeStep(score: Score, editorState: EditorState): ModeResult {
  if (editorState.selection && editorState.selection.length > 1) {
    return { score, editorStatePatch: collapseSelection(editorState), uiStatePatch: {} }
  }
  if (editorState.cursorPosition) return deselectAll(score, editorState)
  return enterMode(score, editorState, "select")
}

// Chord mode only: saves the draft, then puts the chord cursor on the slot nearest to `wanted`
// (a clicked chord, or the start of a clicked note). `partId` switches the active part too.
// The range, if any, collapses.
export function moveChordCursor(score: Score, editorState: EditorState, wanted: ChordPosition, partId?: string): ModeResult {
  const noChange: ModeResult = { score, editorStatePatch: {}, uiStatePatch: {} }
  const targetPartId = partId ?? editorState.cursorPosition?.partId
  if (editorState.mode !== "chord" || !targetPartId) return noChange
  const nextScore = commitChordDraft(score, editorState)
  const slot = nearestChordSlot(nextScore, wanted)
  if (!slot) return { ...noChange, score: nextScore }
  return {
    score: nextScore,
    editorStatePatch: {
      ...chordCursorPatch(nextScore, targetPartId, slot),
      activePart: targetPartId,
      chordSelectionAnchor: null,
      selection: null,
      selectionAnchor: null,
    },
    uiStatePatch: {},
  }
}
