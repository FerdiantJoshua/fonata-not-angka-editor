// Pure re-export barrel. The mutation engine was split by concern (2026-07-05);
// every import site keeps using "@/src/model/mutations" unchanged.
//
//   entry.ts         — tick-consume placement engine (placeSequence), note/rest/dot
//                      insertion, delete-to-rest, per-note toggles
//   navigation.ts    — cursor movement, collapsed-block stops, note-sequence
//                      resolution, cursorSlotStep (+ annotation/lyric aliases)
//   selection.ts     — range selection + slur toggle
//   annotations.ts   — annotation CRUD + Measure.keyChange writes (M5)
//   lyrics.ts        — verse management + syllable commits (M4); lyric copy/paste is in clipboard-ops
//   annotation-clipboard.ts — annotation-only copy / paste (Annotation mode, v37)
//   parts.ts         — addPart / removePart (M6)
//   clipboard-ops.ts — every clipboard kind's copy / paste / cut: notes (M7), lyrics,
//                      annotations (v36), chords (v3.8)
//   measure-ops.ts   — measure insert/delete/duplicate, line breaks,
//                      multi-rest collapse/expand (M2b + M7)
//   tuplets.ts       — selection-first tuplet toggle (apply / un-tuplet), spec §3.5
//   repeats.ts       — repeatStart/repeatEnd/repetitionCount setters (v31)
//   voltas.ts        — volta CRUD + resolveVoltaAction (v31)
//   divisi.ts        — split-pitch (Note.divisi) set / update / remove on voice lines 2-3
//   mid-bar-breaks.ts — add / remove / restyle a break inside a bar (v3.11)
//   chords.ts        — setChord / clearChordsInRange + chord shifts for measure edits (v3.8)
//   modes.ts         — enterMode / commitLyricDraft: mode switching shared by keys and toolbar

export * from "./entry"
export * from "./navigation"
export * from "./selection"
export * from "./annotations"
export * from "./lyrics"
export * from "./parts"
export * from "./clipboard-ops"
export * from "./measure-ops"
export * from "./tuplets"
export * from "./new-score"
export * from "./repeats"
export * from "./voltas"
export * from "./modes"
export * from "./divisi"
export * from "./divisi-extraction"
export * from "./anacrusis"
export * from "./force-edit"
export * from "./chords"
export * from "./mid-bar-breaks"
