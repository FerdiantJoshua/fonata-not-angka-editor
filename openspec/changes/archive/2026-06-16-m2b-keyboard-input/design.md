## Context

M2a leaves the editor with a centralized store (`useEditorStore`) and canonical panels, but it is read-only. The keyboard handler in `App.tsx` only handles `?`; `ScoreCanvas` receives `cursorPosition` and `selectedNoteId` but renders neither; there are no score mutation functions; zundo wraps the store but nothing calls undo/redo; nothing persists to localStorage.

This change implements the actual editing loop required by milestone M2 (§8): keyboard-driven single-voice melody entry. The product spec already resolved every design decision in the 2026-06-06 exploration and captured them in v0.14 — notably the **Replace-with-Remainder-Fill** entry model (§3.4.1), measure pre-population with rests (§3.1), greedy cross-measure consume with auto-append (§3.4.1 Case 3/4), and the deferral of copy/paste/selection-range to M7 (§3.8).

The renderer is a pure 6-pass pipeline; the cursor is added as a final Pass 7 overlay so it composites on top without disturbing existing passes.

## Goals / Non-Goals

**Goals:**
- A visible cursor that tracks `editorState.cursorPosition`, styled by `mode`.
- A pure `mutations.ts` implementing the full §3.4.1 entry model, delete, dot, navigation, and measure ops.
- A `useKeyboardHandler` hook dispatching all M2 shortcuts (§3.3, §3.4, §3.8).
- Working undo/redo via zundo and debounced localStorage auto-save with hydration.
- A user can write a single-voice melody end-to-end by keyboard.

**Non-Goals:**
- Slur/tie arc rendering (only the `tied` flag toggles) — M3.
- Lyrics/dynamics/annotation input — M4/M5.
- Multi-voice cursor semantics beyond moving between existing part rows — M6.
- Copy/paste/cut, selection range, select-all, duplicate-measure, force line break — M7.
- Measure justification and collapse-group rendering — carried-over M1 limitations.

## Decisions

### Decision 1 — Pure mutations module, handler orchestrates

`mutations.ts` functions are `(score, …) → { score, newCursor }` with no store access (mirrors the renderer's pure-function discipline). `useKeyboardHandler` is the only orchestrator: it reads `editorState`, calls a mutation, then calls `setScore(result.score)` + `setEditorState({ cursorPosition: result.newCursor })`. This keeps the entry algorithm unit-testable in isolation and means undo history (driven by `setScore`) gets exactly one entry per keystroke.

**Alternative considered:** mutations as store actions that read/write state directly. Rejected — couples the algorithm to Zustand, hurts testability, and risks multiple `setScore` calls per keystroke polluting undo history.

### Decision 2 — Tick-based engine for the entry model

The remainder-fill and greedy-consume rules are easiest to reason about in ticks. Each mutation converts the affected measure's `notes` to a tick layout (using `DEFAULT_DIVISION` and the duration→ticks mapping already in the model), performs the replace/consume/fill in tick space, then re-materializes `notes` with a greedy largest-first decomposition (whole→half→quarter→eighth→sixteenth→thirtysecond). Whole/half only appear inside the expansion path and are otherwise decomposed to quarter-plus-dot runs, preserving the model invariant that non-tuplet notes never store `half`/`whole`.

**Alternative considered:** index-splicing without a tick model. Rejected — the longer-than-rest and cross-measure cases require tick arithmetic anyway; doing it ad hoc per case invites off-by-one bugs.

### Decision 3 — Cursor as Pass 7, addressed by index then resolved to NoteLayout

`cursorPosition` is `{ partId, measureIndex, noteIndex }` (index into `Measure.notes`), which survives mutations better than a noteId for "where the cursor sits after insert" (the new element may not have a stable id yet). The cursor pass resolves `noteIndex → note.id → NoteLayout` to get the bounding box (`slotX, slotWidth, topY`, baseline + descender) and draws a rect. Input mode = filled; select mode = outline. Because every measure is rest-pre-populated, there is always a `NoteLayout` to land on — no empty-cell branch.

**Alternative considered:** storing the cursor as a noteId. Rejected — after an insert that creates remainder rests, "advance to the first remainder rest" is naturally an index, and ids of freshly created rests are incidental.

### Decision 4 — Pre-populate measures centrally

A single measure factory (extending the existing measure creation used by App/new-score) produces `numerator` rests of the denominator unit. All measure creation paths — new score, `insertMeasureAfterCursor`, auto-append during consume — route through it so the "cursor always has an element" invariant holds everywhere.

### Decision 5 — zundo bindings and persistence in the store; handler/App just call them

Undo/redo bindings (`undo`, `redo`, `canUndo`, `canRedo` derived from `useEditorStore.temporal`) live in the store/hook layer. localStorage persistence is a store subscription: subscribe to `score` changes, debounce 2s, write; on store creation, hydrate the initial `score` from localStorage (falling back to the default). The keyboard handler and `TopBar` only call `undo()`/`redo()`; they do not own history or persistence logic.

**Alternative considered:** a React `useEffect` in App.tsx for persistence. Acceptable, but a store-level subscription keeps persistence independent of component mount/unmount and colocated with the state it saves. Either is fine; the store subscription is preferred.

### Decision 6 — Confirmation for destructive measure delete

`Ctrl+Backspace` on a non-empty measure (any non-rest note present) requires confirmation before deleting (§3.8). The mutation is pure (it just deletes); the handler gates the call behind a confirm dialog. Empty measures delete without prompting.

## Risks / Trade-offs

- **Entry-model edge cases** (longer-than-rest spanning multiple measures, over-wide rejection, whole/half expansion overflow) → Mitigation: drive the tick engine from the §3.4.1 worked examples as test fixtures; each spec scenario is a test case.
- **Cursor index invalidation after mutation** → Mitigation: every mutation returns `newCursor` computed against the *post-mutation* score, so the handler never reuses a stale index.
- **Undo granularity** (one entry per keystroke vs per logical edit) → Accepted: one `setScore` per keystroke = one undo step, which matches user expectation for step input. Whole/half expansion is a single `setScore`, so it undoes atomically.
- **localStorage write thrash** → Mitigation: 2s debounce per §3.18; only the `score` slice is serialized.
- **Keyboard focus stealing** (global listener vs dialog inputs) → Mitigation: the handler bails when the event target is an editable element, so dialog typing is unaffected.
- **Persistence/undo interaction on hydrate** → Mitigation: hydration sets the initial store value before the temporal history starts, so the loaded score is the baseline, not an undoable step.

## Migration Plan

1. Add the central measure factory (pre-populate with rests); route new-score creation through it.
2. Implement `mutations.ts` with the tick engine; cover all §3.4.1 cases.
3. Add the cursor pass (Pass 7) and wire it into `ScoreCanvas`; pass `editorState`.
4. Implement `useKeyboardHandler`; mount it in `App.tsx`.
5. Add zundo undo/redo bindings + localStorage persist/hydrate in the store; wire `TopBar`.
6. Verify end-to-end: enter a melody, navigate, delete, dot, tie, undo/redo, reload (persistence).

Rollback: revert the branch. localStorage key can be cleared; no server-side or format migration involved.

## Open Questions

- None blocking. All entry-model and shortcut-scope decisions were resolved in the 2026-06-06 exploration and captured in spec v0.14. The exact localStorage key name and schema-version wrapper are implementation details (align with the `.notangka` versioning convention in §3.18 when convenient, but a plain `score` JSON blob is acceptable for M2).
