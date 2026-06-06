## Why

After M2a, the editor has a centralized store and canonical panels but is still read-only: the keyboard handler only responds to `?`, no cursor is drawn, and there are no score mutation functions. M2 (spec §8) requires a user to write a single-voice melody by keyboard. This change delivers that — the cursor, note input mode, all entry/navigation/measure shortcuts, undo/redo, and auto-save. It implements spec §3.2, §3.3, §3.4, §3.4.1, §3.8, §4.5 (cursor pass), §4.6, and §3.18 (localStorage).

## What Changes

- **`src/model/mutations.ts`** (new): pure `(score, …) → { score, newCursor }` functions implementing the §3.4.1 entry model — `insertNoteAtCursor`, `insertRestAtCursor`, `insertDotAtCursor`, `deleteAtCursor`, `moveCursor`, `moveToNextMeasure`/`moveToPrevMeasure`, `insertMeasureAfterCursor`, `deleteMeasureAtCursor`. Includes the greedy remainder-fill and greedy rest-consume algorithms and whole/half expansion.
- **Measures pre-populated with rests** (§3.1): a new measure is filled with `timeSignature.numerator` rests of the denominator unit, so the cursor always lands on a real element.
- **`src/hooks/useKeyboardHandler.ts`** (new): global keydown handler dispatching all M2 shortcuts (§3.3, §3.4, §3.8) to mutations + store actions; respects `mode: "select" | "input"`; consumes deferred/`Space` keys without acting.
- **`src/renderer/cursor-renderer.tsx`** (new): Pass 7 — a cursor/selection overlay rendered last (on top). Solid highlight in input mode, outline in select mode.
- **`ScoreCanvas.tsx`**: add the cursor pass and accept `editorState`.
- **`useEditorStore.ts`**: bind undo/redo to zundo's temporal store (`canUndo`/`canRedo`, `undo()`/`redo()`); add debounced (2s) localStorage auto-save of `score`; hydrate from localStorage on load.
- **`src/App.tsx`**: mount `useKeyboardHandler`; wire `TopBar` undo/redo to the store; remove the placeholder `canUndo`/`canRedo` literals.

**Deferred (not in this change):** copy/paste/cut, selection range (`Shift+←/→`), `Ctrl+A`, `Ctrl+D`, force line break — all M7 per §3.8. `Space` is consumed but inert (audio is v2).

## Capabilities

### New Capabilities
- `keyboard-input`: Cursor model, `select`/`input` modes, and the full keyboard shortcut surface for M2 (pitch, duration, octave/accidental/articulation modifiers, navigation, measure insert/delete, undo/redo). Maps to spec §3.2–§3.4, §3.8.
- `score-mutations`: Pure score-mutation functions and the Replace-with-Remainder-Fill entry model — equal/shorter/longer-than-rest cases, greedy cross-measure consume with auto-append, whole/half expansion, dot insertion, delete-to-rest, and measure-level mutations. Maps to spec §3.1, §3.4.1.
- `score-persistence`: Debounced localStorage auto-save and load-time hydration of `score`. Maps to spec §3.18, §4.6.

### Modified Capabilities
- `score-renderer`: The rendering pipeline gains **Pass 7 — Cursor overlay**, rendered last so it sits above all other layers. Adds the cursor-renderer contract and its lookup path from `cursorPosition` to a `NoteLayout` bounding box.

## Impact

- `src/model/mutations.ts` — **new**
- `src/model/constants.ts` / measure factory — pre-populate measures with rests
- `src/hooks/useKeyboardHandler.ts` — **new**
- `src/renderer/cursor-renderer.tsx` — **new**
- `src/components/editor/ScoreCanvas.tsx` — wire Pass 7; accept `editorState`
- `src/store/useEditorStore.ts` — undo/redo bindings; localStorage persist + hydrate
- `src/App.tsx` — mount handler; wire undo/redo
- Specs touched: §3.1, §3.2, §3.3, §3.4, §3.4.1, §3.8, §4.5, §4.6, §3.18. Resolves the M2 keyboard-input scope; no new open questions (all design decisions resolved in the 2026-06-06 exploration).

## Non-Goals

- No slur/tie rendering beyond toggling `Note.tied` (arc rendering is M3).
- No lyrics, dynamics, or annotation input (M4–M5).
- No multi-voice cursor semantics beyond the existing single melody per part; full SATB voice management is M6.
- No copy/paste, selection range, select-all, duplicate-measure, or force-line-break (M7).
- No measure justification/stretching or collapse-group rendering (carried over M1 limitations).
- No audio (`Space` is inert) — v2.
