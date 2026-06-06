## 1. Measure pre-population

- [ ] 1.1 Add a central measure factory (in `src/model/`, e.g. `createMeasure(index, timeSignature, barlineEnd)`) that returns a `Measure` whose `notes` are `numerator` rests of the denominator unit (4/4 → 4 quarter rests, 6/8 → 6 eighth rests). Assign tick offsets correctly. Update `not-angka-editor-spec-v14.md` §3.1/§4.3 only if the factory contract diverges from the spec text (it should match).
- [ ] 1.2 Route the New Score dialog's measure creation through the factory so a fresh score starts with rest-filled measures.
- [ ] 1.3 Run `pnpm build`; visually confirm a new score renders rows of rests.

## 2. Mutation engine — entry model

- [ ] 2.1 Create `src/model/mutations.ts`. Add a tick helper layer: convert a measure's `notes` to/from a tick layout using `DEFAULT_DIVISION` and the duration→ticks mapping; include a greedy largest-first rest decomposition (whole→half→quarter→eighth→sixteenth→thirtysecond) and a quarter-plus-dot decomposition for note durations.
- [ ] 2.2 Implement `insertNoteAtCursor(score, cursor, degree, duration, octave, accidental, articulations)` and `insertRestAtCursor(score, cursor, duration)` covering §3.4.1 Case 1 (equal), Case 2 (shorter → remainder fill), Case 3 (longer → greedy consume of consecutive rests). Return `{ score, newCursor }`. Apply sticky modifiers to notes.
- [ ] 2.3 Implement cross-measure consume + auto-append (§3.4.1 Case 3/4): continue consuming leading rests of subsequent measures; if in the last measure, append a pre-populated measure (task 1 factory) and continue; reject over-wide entries (wider than a full measure) with a validation result and unchanged score.
- [ ] 2.4 Implement whole/half expansion (§3.4 Case 4): expand Whole pitch → `[note q, dot q, dot q, dot q]`, Half pitch → `[note q, dot q]`, Whole/Half rest → 4/2 quarter rests, then place via the greedy-consume path.
- [ ] 2.5 Implement `insertDotAtCursor(score, cursor, duration)` — insert `type:"dot"` after the cursor note with the active duration normalized to quarter-or-shorter; reject on rest or at index 0; allow dot-after-dot; push the sequence right (may overflow → validation flag).
- [ ] 2.6 Implement `deleteAtCursor(score, cursor)` — replace note/dot at cursor with a `type:"rest"` of the same duration; no merging; cursor stays put.
- [ ] 2.7 Implement `moveCursor(score, cursor, "left"|"right"|"up"|"down")`, `moveToNextMeasure`, `moveToPrevMeasure` — clamped, cross-measure for left/right, cross-part for up/down.
- [ ] 2.8 Implement `insertMeasureAfterCursor(score, cursor)` and `deleteMeasureAtCursor(score, cursor)` (pure delete; confirmation is the handler's job).
- [ ] 2.9 Run `pnpm build`; sanity-check each §3.4.1 worked example (quarter/eighth replace, eighth-into-quarter remainder, quarter-consumes-eighth) by temporarily logging or a scratch test.

## 3. Cursor renderer — Pass 7

- [ ] 3.1 Create `src/renderer/cursor-renderer.tsx`. Export `renderCursor(plan: LayoutPlan, score: Score, editorState): React.ReactElement[]`. Resolve `cursorPosition {partId, measureIndex, noteIndex}` → note.id → `NoteLayout` via `plan.rows`. Return `[]` when `cursorPosition` is null.
- [ ] 3.2 Draw a rect from `(slotX, topY)` to `(slotX + slotWidth, baseline + descender)`. Use a filled highlight for `mode:"input"` and an outline-only rect for `mode:"select"`.
- [ ] 3.3 In `src/components/editor/ScoreCanvas.tsx`, accept `editorState` as a prop, add a `cursorElements` useMemo calling `renderCursor`, and append `<g id="cursor">{cursorElements}</g>` after all other layer groups.
- [ ] 3.4 Run `pnpm build`; visually confirm the cursor box appears over the first note and follows `cursorPosition`.

## 4. Keyboard handler

- [ ] 4.1 Create `src/hooks/useKeyboardHandler.ts`. Attach a single `window` keydown listener (cleanup on unmount). Bail when `event.target` is an editable element (input/textarea/contenteditable). `preventDefault()` for handled keys.
- [ ] 4.2 Implement mode handling: `Enter`/`I` → input mode, `Escape` → select mode; reflect via `setEditorState({ mode })`.
- [ ] 4.3 Implement pitch/rest entry (`1`–`7`, `0`) in input mode → call the corresponding mutation with sticky modifiers, then `setScore` + `setEditorState({ cursorPosition: newCursor })`. Surface the validation warning on rejected over-wide entries.
- [ ] 4.4 Implement duration shortcuts `Shift+1`–`Shift+6` → `setEditorState({ activeDuration })` (Whole/Half stored as mode flags consumed by the mutation expansion).
- [ ] 4.5 Implement modifiers: `Shift+↑/↓` (octave shift), `Shift+S/F` + `N` (accidental on selected note), `Shift+A/D/E` (articulations on selected note), `.` (insertDot), `-` (toggle `tied` on selected note).
- [ ] 4.6 Implement navigation: `←/→`, `↑/↓`, `Tab`/`Shift+Tab` → cursor-move mutations.
- [ ] 4.7 Implement measure ops: `Ctrl+Enter` (insert measure), `Ctrl+Backspace` (delete measure; `confirm()` when the measure has any non-rest note).
- [ ] 4.8 Implement undo/redo keys: `Ctrl+Z` → `undo()`, `Ctrl+Shift+Z`/`Ctrl+Y` → `redo()`.
- [ ] 4.9 Reserve M7 keys (`Ctrl+C/V/X`, `Shift+←/→`, `Ctrl+A`, `Ctrl+D`, `Ctrl+Shift+Enter`) as no-ops; consume `Space` (no action); `?` opens the shortcuts modal.
- [ ] 4.10 Mount `useKeyboardHandler` in `src/App.tsx`; remove the inline `?`-only keydown effect. Run `pnpm build`.

## 5. Undo/redo + persistence in the store

- [ ] 5.1 In `src/store/useEditorStore.ts`, expose undo/redo via zundo's `temporal` store: derive `canUndo`/`canRedo` and `undo()`/`redo()` (e.g. a `useTemporalStore` selector hook). Confirm `setEditorState`/`setUiState` do not create history entries (partialize already excludes them).
- [ ] 5.2 Add localStorage persistence: subscribe to `score` changes, debounce 2s, write the `score` slice under a stable key. Ensure rapid edits coalesce to one write.
- [ ] 5.3 Add hydration: on store creation, read the saved `score` from localStorage and use it as the initial value; fall back to the default score if absent/unparseable. Ensure hydration sets the baseline before temporal history starts (loaded score is not an undo step).
- [ ] 5.4 In `src/App.tsx`, wire `TopBar` `onUndo`/`onRedo` to the store actions and `canUndo`/`canRedo` to the derived flags; remove the M2a placeholder `false` literals.
- [ ] 5.5 Run `pnpm build`.

## 6. End-to-end verification

- [ ] 6.1 Enter a single-voice melody: switch to input mode, set a duration, type degrees — confirm notes appear, remainder rests fill correctly, and the cursor advances per §3.4.1.
- [ ] 6.2 Verify longer-than-rest consume and cross-measure/auto-append behavior; verify an over-wide entry is rejected with a warning and no change.
- [ ] 6.3 Verify Whole/Half expansion (quarter-plus-dot run for pitch; quarter rests for rest).
- [ ] 6.4 Verify dot (`.`), tie (`-`), accidentals, octave shift, articulations on the selected/cursor note.
- [ ] 6.5 Verify navigation (`←→`, `↑↓`, `Tab`/`Shift+Tab`), measure insert/delete (with confirmation on non-empty), and cursor styling (filled in input, outline in select).
- [ ] 6.6 Verify undo/redo (`Ctrl+Z` / `Ctrl+Shift+Z`) revert/reapply one keystroke at a time, and that editor/UI changes do not create undo steps.
- [ ] 6.7 Verify persistence: make edits, wait >2s, reload the page — the score is restored from localStorage.
