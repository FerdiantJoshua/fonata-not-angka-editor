## 1. Install dependencies and create the store

- [x] 1.1 Add `zustand` and `zundo` to `package.json` via `pnpm add zustand zundo`. Confirm versions are compatible with React 19 / Zustand v5.
- [x] 1.2 Create `src/store/useEditorStore.ts`. Define the `CursorPosition`, `EditorState`, `UiState`, and `EditorStore` interfaces exactly as in spec §4.6 and the editor-state-management spec: `EditorState` = `{ mode, cursorPosition, selection, activeDuration, activeAccidental, activeOctaveShift, activeArticulations, activePart }`; `UiState` = `{ leftPanelCollapsed, rightPanelCollapsed, panelMode, shortcutsModalOpen, newScoreDialogOpen, zoom }`. Import `Score`, `Duration`, `Accidental`, `ArticulationMark` from `@/src/model`.
- [x] 1.3 Create the store with `create<EditorStore>()(temporal(set => ({ ... }), { partialize: (s) => ({ score: s.score }), limit: 100 }))`. Initialize `score: DEMO_SCORE`; `editorState` with `mode: "select"`, `cursorPosition: null`, `selection: null`, `activeDuration: "quarter"`, `activeAccidental: null`, `activeOctaveShift: 0`, `activeArticulations: []`, `activePart: null`; `uiState` with both panels expanded, `panelMode: "score"`, `shortcutsModalOpen: false`, `newScoreDialogOpen: false`, `zoom: 1`.
- [x] 1.4 Implement `setScore(score)` (wholesale replace), `setEditorState(patch)` and `setUiState(patch)` (shallow-merge `Partial<>` into the slice). Do NOT add undo/redo bindings or localStorage here — those are M2b.
- [x] 1.5 Run `pnpm build` to confirm the store and its `temporal` typing compile cleanly under TypeScript strict mode.

## 2. Migrate App.tsx onto the store

- [x] 2.1 In `src/App.tsx`, replace the `score`/`zoom`/`activeDuration`/`activeAccidental`/`octaveShift`/`activeArticulations`/`selectedNoteId`/`cursorPosition`/`leftPanelCollapsed`/`rightPanelCollapsed`/`panelMode`/`shortcutsModalOpen`/`newScoreDialogOpen` `useState` calls with reads from `useEditorStore` and its `setEditorState`/`setUiState`/`setScore` actions. Map `selectedNoteId` onto `editorState.selection` (single-element) or keep a dedicated field if cleaner — but do not reintroduce a parallel `useState`.
- [x] 2.2 Delete the `LegacyVoice` and `LegacyScoreSettings` type definitions, the `demoScoreToLegacyVoices`, `scoreToLegacySettings`, `createDefaultLegacyVoices`, and `createEmptyMeasures` helpers, and the `voices`/`activeVoiceId`/`scoreSettings` legacy `useState` plus the `useEffect` that seeds them.
- [x] 2.3 Rewrite `handleVoiceToggleVisibility`, `handleVoiceAdd`, `handleVoiceRemove`, `handleVoiceRename`, `handleVoiceReorder` to operate on `score.parts` through `setScore` only (no second legacy tree). "Add voice" creates a canonical `Part` with the existing default of 8 empty measures and a generated id. Track the focused part via `editorState.activePart`.
- [x] 2.4 Replace the `isDotted`/`isTied` `useState` and their toggle handlers with no-op placeholder callbacks (real handlers arrive in M2b). Remove `isSlurActive` if it is purely a sticky-mode placeholder, or leave it as a local UI flag if the toolbar still needs it — document the choice in a code comment.
- [x] 2.5 Remove the `canUndo`/`canRedo` `useState(false)` stubs; pass `false` literals to `TopBar` for now (M2b wires them to zundo). Keep `onUndo`/`onRedo` as no-ops for this change.
- [x] 2.6 Run `pnpm build`; resolve all type errors. Visually confirm the canvas still renders the demo score.

## 3. Migrate Toolbar to canonical types

- [x] 3.1 In `components/editor/toolbar.tsx`, remove any local `Duration` redefinition and import `Duration` from `@/src/model`.
- [x] 3.2 Update the duration strip shortcut labels to the sequential scheme: Whole→`Shift+1`, Half→`Shift+2`, Quarter→`Shift+3`, Eighth→`Shift+4`, Sixteenth→`Shift+5`, 32nd→`Shift+6` (spec §3.4). Keep the existing button glyphs/labels (`𝅝`/`♩`/etc.) unchanged.
- [x] 3.3 Remove the `isDotted` / `onDottedToggle` / `isTied` / `onTiedToggle` props from the toolbar's prop interface. Replace the dot control with a single one-shot `onDot` action prop and the tie control with an `onTie` action prop plus a `tieActive: boolean` (reflecting the cursor note's `tied` state, supplied as `false` for now). Update `src/App.tsx` to pass the new props.
- [x] 3.4 Run `pnpm build`; visually confirm the toolbar renders with corrected labels and the active-duration highlight still works.

## 4. Migrate VoicePanel to canonical Part[]

- [x] 4.1 In `components/editor/voice-panel.tsx`, change the prop type from `LegacyVoice[]` to `Part[]` (imported from `@/src/model`) and `activeVoiceId` to `activePartId`. Update internal field references: `voice.name` → `part.name`, `voice.color` → `part.color`, `voice.visible` → `part.visible`, `voice.id` → `part.id`.
- [x] 4.2 Update `src/App.tsx` to pass `score.parts` and `editorState.activePart` directly, removing the `as Parameters<...>` cast.
- [x] 4.3 Run `pnpm build`; visually confirm the voice list shows the demo parts (Soprano, Alto) with correct colors, and that select/toggle/add/remove/rename/reorder still work.

## 5. Migrate PropertiesPanel to canonical Score

- [x] 5.1 In `components/editor/properties-panel.tsx`, change the score-settings prop from `LegacyScoreSettings` to `score: Score`. Read fields from canonical locations: `score.title`, `score.subtitle`, `score.composer`, `score.timeSignature.{numerator,denominator}`, `score.tempo.{bpm,label}`, `score.displaySettings.*`, `score.measuresPerRow`, `score.footerText`.
- [x] 5.2 Change `onScoreSettingsChange` / `onDisplaySettingsChange` to emit `Partial<Score>` / `Partial<DisplaySettings>` patches against the canonical shape. Update `src/App.tsx` handlers to apply these via `setScore`.
- [x] 5.3 Update the note-properties read path: derive the selected-note properties directly from `score` + `editorState.selection`/`cursorPosition` (the existing `noteProperties` memo logic, minus the `dotted`/`inSlur` placeholder fields if they no longer map). Remove the `as Parameters<...>` casts.
- [x] 5.4 Run `pnpm build`; visually confirm Score-settings mode shows title/composer/time/tempo correctly and edits update the canvas; Note mode shows a clicked note's properties.

## 6. Final verification

- [x] 6.1 Run `pnpm build` — zero TypeScript errors; confirm `LegacyVoice` and `LegacyScoreSettings` no longer appear anywhere in the codebase (grep).
- [x] 6.2 Manual spot-check parity with pre-change behavior: canvas renders demo score; voice add/remove/rename/reorder/visibility; score settings + display settings edits reflect on canvas; clicking a note opens Note properties; `?` opens the shortcuts modal; New Score dialog opens.
- [x] 6.3 Confirm no undo/redo or localStorage behavior was introduced (those are M2b); `canUndo`/`canRedo` are `false`.
