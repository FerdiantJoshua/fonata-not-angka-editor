## Why

`src/App.tsx` is a 370-line monolith holding ~12 scattered `useState` calls plus legacy adapter types (`LegacyVoice`, `LegacyScoreSettings`) that duplicate the canonical model. M2 keyboard input would add a large keyboard handler and many score mutations on top of this, pushing the file past 600 lines and entangling editor state with UI concerns. This change establishes the centralized Zustand store and migrates the panel components onto the canonical model **before** any new behavior lands, so M2b can build on a clean foundation. This is a pure refactor — no user-visible behavior changes.

## What Changes

- Install `zustand` and `zundo` (no other dependency changes).
- Add `src/store/useEditorStore.ts` — a Zustand store holding `score`, `editorState`, and `uiState`, with typed setter actions (`setScore`, `setEditorState`, `setUiState`). zundo is configured to snapshot `score` only. (Undo/redo and localStorage wiring are deferred to M2b.)
- Migrate `src/App.tsx` from scattered `useState` calls to store hooks. **BREAKING** (internal only): the `LegacyVoice` and `LegacyScoreSettings` adapter types are removed.
- Migrate `components/editor/toolbar.tsx` to import `Duration` from `@/src/model` (remove the local redefinition); fix the duration shortcut labels to the sequential `Shift+1`–`Shift+6` scheme (spec §3.4); remove the `isDotted` and `isTied` sticky-state props (dot/tie become one-shot actions in M2b).
- Migrate `components/editor/voice-panel.tsx` to accept `Part[]` instead of `LegacyVoice[]`.
- Migrate `components/editor/properties-panel.tsx` to accept `score: Score` instead of `LegacyScoreSettings`.

## Capabilities

### New Capabilities
- `editor-state-management`: The centralized editor store contract — what `score` / `editorState` / `uiState` hold, that all score reads/writes flow through the store, that mutations go through typed actions (no direct state mutation), and that zundo snapshots `score`. Corresponds to spec §4.6. (Undo/redo step limit and localStorage persistence are described here as forward-looking but implemented in M2b.)

### Modified Capabilities
_(none — no existing capability spec's requirements change. The product spec §4.6 already documents the target store; this change implements its skeleton.)_

## Impact

- `package.json` — add `zustand`, `zundo`
- `src/store/useEditorStore.ts` — **new**
- `src/App.tsx` — replace `useState` with store hooks; remove adapter types
- `components/editor/toolbar.tsx` — import `Duration` from model; fix shortcut labels; drop `isDotted`/`isTied` props
- `components/editor/voice-panel.tsx` — accept `Part[]`
- `components/editor/properties-panel.tsx` — accept `score: Score`
- Spec touched: §4.6 (State Management). No open questions resolved or introduced.

## Non-Goals

- No keyboard handling, cursor rendering, or score mutations — all M2b.
- No undo/redo or localStorage behavior wired to the UI — store is prepared but the actions/effects land in M2b.
- No changes to the renderer pipeline or any `src/renderer/` file.
- No new user-visible behavior; the editor looks and behaves identically after this change (aside from corrected toolbar shortcut labels).
