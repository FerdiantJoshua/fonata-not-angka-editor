# M2 Keyboard Input — Exploration Notes
**Date:** 2026-06-06  
**Status:** All decisions resolved. Ready to propose.  
**Next action:** `opsx:propose` each change in order — M2a (Zustand migration + panel cleanup) first, then M2b (keyboard input). All design decisions are in §2 and §6 of this document. Spec updated to v0.14.

---

## 1. Codebase Assessment (as of M1 completion)

### What exists and is correct
- Canonical data model: `src/model/` (types, constants, key-mapping, validation, demo-score)
- 6-pass SVG renderer: layout → notes → overlines → articulations → barlines → header
- `ScoreCanvas.tsx` — pure function component, wired correctly with `useMemo`
- Toolbar UI with correct button layout (wrong shortcut labels, fixable)

### What is broken / mismatched

**1. Toolbar shortcut labels use the old denominator scheme.**  
Currently shows `"1", "2", "4", "8", "6", "3"`. Spec §3.4/§7.15 resolved to sequential `Shift+1`–`Shift+6`.

**2. `isDotted: boolean` in App.tsx is semantically wrong.**  
Dot is treated as a sticky input mode (toggle). Spec says `.` inserts an independent `type:"dot"` Note with the active duration — it is a one-shot action, not a sticky mode. There is no "dotted mode" concept in the data model.

**3. `isTied: boolean` in App.tsx is semantically wrong.**  
Tie is treated as a sticky editor-wide mode. The correct model: `-` toggles `Note.tied` on the *currently selected note*, exactly like `Shift+S` toggles `Note.accidental`. The toolbar Tie button's active state reflects the current note's `tied` property (not a global mode), and pressing it again on the same note turns the tie off. Implementation: `note.tied = !note.tied` on the cursor note — no `editorState.isTied` field needed.

**4. `canUndo=false / canRedo=false` are placeholder stubs.**  
Undo/redo has no implementation.

**5. App.tsx keyboard handler only handles `?`.**  
All M2 keyboard shortcuts from spec §3.3, §3.4, §3.8 are unimplemented.

**6. `ScoreCanvas` ignores `cursorPosition` and `selectedNoteId`.**  
Both props are received but not rendered. No cursor overlay exists.

**7. No score mutation functions exist anywhere.**  
`insertNote`, `deleteAtCursor`, `moveCursor`, etc. — all missing.

**8. No Zustand or zundo in `package.json`.**  
Spec says "Zustand + zundo planned for M2+". Neither is installed.

**9. `App.tsx` is a 370-line monolith** with ~12 separate `useState` calls.  
Keyboard handling added inline would make this ~600+ lines.

**10. Legacy adapter types (`LegacyVoice`, `LegacyScoreSettings`) duplicate canonical types.**  
These exist only to bridge panel components that haven't been migrated to canonical `Score`/`Part` types. They should be removed.

---

## 2. Design Decisions Made in This Session

### 2a. Note entry model: Replace with remainder fill

When entering a note of duration `d` at a cursor position containing a rest of duration `D`:

- **If `d == D`:** simple 1:1 replace.
- **If `d < D` (note shorter than rest):** replace the rest with `[note_d, remainder_rests]`.  
  Remainder rests fill the remaining `D − d` ticks using the greedy algorithm (largest standard durations first, down to the same granularity as `d`).
- **If `d > D` (note longer than rest):** TBD — see Open Questions §4.

**Worked example (4/4, measure starts as `[0q, 0q, 0q, 0q]`):**
```
User presses Shift+4 (eighth), then types degree "4":
→ replace position 0 (0q) with [4e, 0e]
→ measure becomes: [4e, 0e, 0q, 0q, 0q]
→ cursor advances to position 1 (the new 0e)
Total ticks: 0.5 + 0.5 + 1 + 1 + 1 = 4q ✓
```

**Remainder fill algorithm** (greedy, from top):
- `remaining_ticks = rest.ticks − note.ticks`
- Fill with the largest rest duration ≤ remaining, subtract, repeat.
- E.g., remaining = 3 eighths (= quarter + eighth):
  - Insert `[0q, 0e]` — total 2 rests
- E.g., remaining = 1 eighth:
  - Insert `[0e]`

This is the standard "auto-rest insertion" approach used by Finale/Sibelius step-input.

### 2b. Measures are always pre-populated with rests

When a new measure is created, it is populated with quarter rests to fill the time signature.  
- 4/4 → `[0q, 0q, 0q, 0q]`
- 3/4 → `[0q, 0q, 0q]`
- 6/8 → `[0e, 0e, 0e, 0e, 0e, 0e]`

This means the cursor always has a real element to land on. No ghost/placeholder cell is needed.

The validation flag (orange border) from spec §3.14 still applies — but with the remainder-fill model it should rarely trigger during normal entry.

### 2c. Change structure: M2a + M2b (two changes)

**M2a — Zustand migration + panel cleanup** (no new behavior, pure refactor):
- Install `zustand` + `zundo`
- Create `src/store/useEditorStore.ts` (see §3 below)
- Migrate App.tsx from scattered `useState` to store hooks
- Migrate `Toolbar` → import `Duration` from `@/src/model` (remove local redefinition)
- Migrate `VoicePanel` → accept `Part[]` instead of `LegacyVoice[]`
- Migrate `PropertiesPanel` → accept `score: Score` instead of `LegacyScoreSettings`
- Remove `LegacyVoice` and `LegacyScoreSettings` adapter types from App.tsx
- Fix toolbar shortcut labels (`Shift+1`–`Shift+6`)
- Remove `isDotted` and `isTied` as sticky state (replaced by one-shot actions in M2b)

**M2b — Keyboard input proper** (all new behavior):
- `src/model/mutations.ts` — pure score mutation functions
- `src/hooks/useKeyboardHandler.ts` — all keyboard shortcuts §3.3, §3.4, §3.8
- Cursor rendering pass (new SVG overlay, Pass 7 in ScoreCanvas)
- Input mode: `"select" | "input"` tracked in editorState
- Full note entry: insertNote, insertRest, insertDot, deleteAtCursor
- Whole/half duration expansion on insert (§3.4 table)
- Cursor navigation: ←→, Tab/Shift+Tab, ↑↓ (voice)
- Measure-level: Ctrl+Enter (insert measure), Ctrl+Backspace (delete measure)
- Undo/redo: Ctrl+Z, Ctrl+Shift+Z / Ctrl+Y (via zundo)
- localStorage auto-save (debounced 2s)

**Not in M2b** (deferred):
- Copy/paste/cut (Ctrl+C/V/X) — complex, deferred unless trivial
- Ctrl+A (select all) — depends on selection range model
- Ctrl+D (duplicate measure) — deferred
- Ctrl+Shift+Enter (force line break) — M7 (Layout control)
- Selection range (Shift+←/→) — deferred to M3 (slur input uses it)

---

## 3. Proposed Zustand Store Shape (M2a)

```typescript
// src/store/useEditorStore.ts

interface CursorPosition {
  partId: string
  measureIndex: number
  noteIndex: number        // index into Measure.notes[]
}

interface EditorState {
  mode: "select" | "input"
  cursorPosition: CursorPosition | null
  selection: string[] | null           // selected noteIds (for future range selection)
  activeDuration: Duration             // sticky duration mode
  activeAccidental: Accidental | null  // sticky accidental (applied on next note)
  activeOctaveShift: number            // sticky octave offset (applied on next note)
  activeArticulations: ArticulationMark[]
  activePart: string | null            // which part row has keyboard focus
}

interface UiState {
  leftPanelCollapsed: boolean
  rightPanelCollapsed: boolean
  panelMode: "score" | "note" | "slur" | "annotation"
  shortcutsModalOpen: boolean
  newScoreDialogOpen: boolean
  zoom: number
}

// Zustand store (zundo tracks score for undo/redo)
interface EditorStore {
  score: Score
  editorState: EditorState
  uiState: UiState
  // Actions are methods on the store
  setScore: (score: Score) => void
  setEditorState: (patch: Partial<EditorState>) => void
  setUiState: (patch: Partial<UiState>) => void
}
```

zundo is configured to snapshot `score` only (not `editorState` or `uiState`) on every `setScore` call.

---

## 4. Cursor Rendering (M2b)

**New Pass 7 in ScoreCanvas:** `renderCursor(plan, editorState) → SVG elements`

Rendered last in SVG DOM order (always on top). Draws a highlight rectangle around the `NoteLayout` bounding box at `editorState.cursorPosition`.

Lookup path:
```
cursorPosition { partId, measureIndex, noteIndex }
  → score.parts[partId].measures[measureIndex].notes[noteIndex]
  → note.id
  → plan.rows[r].measures[m].noteLayouts[note.id]
  → NoteLayout { x, y, slotX, slotWidth, topY }
  → draw rect from (slotX, topY) to (slotX+slotWidth, baseline+descender)
```

Two cursor states:
- **Input mode:** solid colored rect (e.g. blue tint with full opacity)
- **Select mode:** outline rect only (border, no fill)

Empty measure position (all rests): cursor still has a note to land on since measures are pre-populated.

---

## 5. Score Mutations (M2b)

All mutation functions live in `src/model/mutations.ts`. They are **pure functions**:  
`(score: Score, ...) → Score` — no side effects, no store access.

Planned mutations:
- `insertNoteAtCursor(score, cursor, degree, duration, octave, accidental, articulations) → { score, newCursor }`
- `insertRestAtCursor(score, cursor, duration) → { score, newCursor }`
- `insertDotAtCursor(score, cursor, duration) → { score, newCursor }`
- `deleteAtCursor(score, cursor) → { score, newCursor }` — replaces note with rest; remainder fill if needed
- `moveCursor(score, cursor, direction: "left"|"right"|"up"|"down") → CursorPosition`
- `moveToNextMeasure(score, cursor) → CursorPosition` — Tab
- `moveToPrevMeasure(score, cursor) → CursorPosition` — Shift+Tab
- `insertMeasureAfterCursor(score, cursor) → { score, newCursor }` — Ctrl+Enter
- `deleteMeasureAtCursor(score, cursor) → { score, newCursor }` — Ctrl+Backspace

The keyboard handler calls these and then calls `store.setScore(newScore)` + `store.setEditorState({ cursorPosition: newCursor })`.

---

## 6. Resolved Decisions (from exploration session 2026-06-06)

### 6a. Note longer than rest at cursor ✅
**Decision:** Option 1 — greedy consume, like MuseScore.  
The editor consumes subsequent *consecutive rests* until enough ticks are accumulated to fit the new note. Stops at the first non-rest note (never overwrites real notes). If the measure runs out of rests before enough ticks are accumulated, consumption continues into the next measure. If the current measure is the *last* measure in the part, a new measure is automatically appended (pre-populated with rests per §3.1) and consumption continues.  
If even after the new measure there are still not enough ticks (note wider than a full measure), the entry is rejected with a validation warning.  
**Captured in spec:** §3.4.1 (Note Entry Model), v0.14.

### 6b. Whole/half expansion overflow ✅
**Decision:** Same greedy-consume rule as 6a — if the expanded whole/half sequence needs more ticks than the current measure has rests, consumption crosses into subsequent measures. If this is the last measure, auto-append a new pre-populated measure and continue.  
**Captured in spec:** §3.4.1 (Case 4 — Whole/Half expansion), v0.14.

### 6c. Delete behavior ✅
**Decision:** Replace the note at cursor with a rest of the **same duration**. No adjacent-rest merging. If the element is `type:"dot"`, replace it with `type:"rest"` of the same duration. Cursor stays on the new rest (does not advance).  
**Captured in spec:** §3.3 Delete/Backspace row, v0.14.

### 6d. Compound time signature initialization ✅
**Decision:** Pre-population uses the time signature denominator as the unit duration, and numerator as count. 6/8 → 6 eighth rests. Beat-grouping is handled by the overline renderer; measure initialization does not need to know about compound beat structure. No action needed beyond what is already in spec.

### 6e. Deferred shortcuts ✅
**Decision:** The following §3.8 shortcuts are deferred to M7 (not M2):
- `Ctrl+C / V / X` — copy/paste/cut
- `Shift+←/→` — selection range
- `Ctrl+A` — select all in voice
- `Ctrl+D` — duplicate measure
- `Ctrl+Shift+Enter` — force line break (already M7 in Layout control)

`Space` in v1: key is consumed (prevents page scroll) but does nothing. Audio playback is v2.  
**Captured in spec:** §3.8 annotations, §8 M2 and M7 milestone descriptions, v0.14.

---

## 7. Files That Change in Each Change

### M2a — Zustand migration

| File | Change |
|---|---|
| `package.json` | Add `zustand`, `zundo` |
| `src/store/useEditorStore.ts` | **New** — Zustand store |
| `src/App.tsx` | Replace useState with store hooks; remove adapter types |
| `components/editor/toolbar.tsx` | Import Duration from `@/src/model`; fix shortcut labels; remove `isDotted`/`isTied` props |
| `components/editor/voice-panel.tsx` | Accept `Part[]` instead of `LegacyVoice[]` |
| `components/editor/properties-panel.tsx` | Accept `score: Score` instead of `LegacyScoreSettings` |

### M2b — Keyboard input

| File | Change |
|---|---|
| `src/model/mutations.ts` | **New** — pure score mutation functions |
| `src/hooks/useKeyboardHandler.ts` | **New** — all keyboard shortcuts |
| `src/renderer/cursor-renderer.tsx` | **New** — Pass 7, cursor/selection overlay |
| `src/components/editor/ScoreCanvas.tsx` | Add cursor pass, pass `editorState` |
| `src/store/useEditorStore.ts` | Add mutation-calling actions |
| `src/App.tsx` | Wire `useKeyboardHandler`; remove placeholder `canUndo/canRedo` stubs |

---

## 8. Spec Sections Affected

When writing proposals:
- **M2a** touches: nothing in the product spec (pure refactor)
- **M2b** touches: §3.2, §3.3, §3.4, §3.8, §3.18 (localStorage), §4.5 (Pass 7 cursor), §4.6 (Zustand + zundo state management). May resolve or add notes to open questions.

The "always pre-populate with rests" behavior should be added to the product spec under §3.1 (Score Setup) or §3.2 (Note Input Philosophy) and §4.3 (Measure model).

The "fill remainder" algorithm should be specified under §3.4 (Keyboard Shortcuts — Duration) as a new subsection, similar to §2.2.1 (Beam Grouping Algorithm).
