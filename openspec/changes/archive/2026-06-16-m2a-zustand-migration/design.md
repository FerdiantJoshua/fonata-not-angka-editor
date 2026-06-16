## Context

`src/App.tsx` (369 lines) is the editor shell. It holds **two parallel state trees**:

1. The canonical `score: Score` (`useState(DEMO_SCORE)`), passed to `ScoreCanvas`.
2. A legacy mirror — `voices: LegacyVoice[]`, `scoreSettings: LegacyScoreSettings` — derived from the score via `demoScoreToLegacyVoices()` / `scoreToLegacySettings()` and fed to `Toolbar`, `VoicePanel`, and `PropertiesPanel`.

The legacy mirror exists only because those three panel components were written against an older prototype shape (`app/page.tsx`) and never migrated. The result is duplicated state that can drift (e.g. `handleVoiceToggleVisibility` writes to both trees), ~12 separate `useState` hooks, and prop-drilling adapter casts like `voices as Parameters<typeof VoicePanel>[0]["voices"]`.

M2b will add a keyboard handler plus a `mutations.ts` module, all of which need a single, authoritative score reference and an undo/redo history. Building those on the current dual-tree shell would compound the drift problem. This change consolidates state into one Zustand store and deletes the legacy mirror first.

Spec §4.6 already prescribes the target: a Zustand store holding `score` / `editorState` / `uiState`, mutations through typed actions, zundo snapshotting `score`, 100-step undo limit, and debounced localStorage persistence.

## Goals / Non-Goals

**Goals:**
- One store (`useEditorStore`) as the sole owner of `score`, `editorState`, and `uiState`.
- Panels consume canonical `Score` / `Part` / `Duration` types; `LegacyVoice` / `LegacyScoreSettings` deleted.
- zundo wraps the store with score-only history tracking, ready for M2b to bind undo/redo to.
- Toolbar shortcut labels corrected to `Shift+1`–`Shift+6`; `isDotted` / `isTied` sticky props removed.
- Zero user-visible behavior change (other than corrected shortcut labels).

**Non-Goals:**
- No keyboard handler, cursor rendering, mutations, undo/redo bindings, or localStorage effect — all M2b. The store exposes the *capability* (zundo temporal store, action setters) but App.tsx does not yet call undo/redo or persist.
- No renderer (`src/renderer/`) changes.
- No new voice-management semantics — existing add/remove/rename/reorder behavior is preserved, just rerouted through the store and the canonical `Part` shape.

## Decisions

### Decision 1 — Single store with three slices, `temporal` wrapping `score`

The store is created with `create<EditorStore>()(temporal(set => ({...}), { partialize, limit: 100 }))`.

- `partialize: (state) => ({ score: state.score })` — zundo tracks only `score`, so cursor/panel changes never create undo entries (spec §4.6).
- `limit: 100` — matches the spec's undo step cap.
- Setters: `setScore(score)` replaces wholesale; `setEditorState(patch)` / `setUiState(patch)` shallow-merge a `Partial<>`.

**Alternatives considered:**
- *Three separate stores* (score / editor / ui). Rejected — cross-slice reads (e.g. cursor → score lookup) become awkward, and zundo would need its own store anyway. One store with `partialize` is the idiomatic zundo pattern.
- *Keep `useState`, add zundo manually.* Rejected — reinvents zundo; spec already names Zustand + zundo.

### Decision 2 — Delete the legacy mirror; panels take canonical props

`VoicePanel` receives `parts: Part[]` + `activePartId`. `PropertiesPanel` receives `score: Score` and emits canonical patches. `Toolbar` imports `Duration` from `@/src/model`.

The adapter functions `demoScoreToLegacyVoices`, `scoreToLegacySettings`, `createDefaultLegacyVoices`, and the `LegacyVoice` / `LegacyScoreSettings` types are deleted. Panel-internal field references (e.g. `voice.color`, `settings.timeSignature` string) are updated to canonical equivalents (`part.color`, `score.timeSignature.{numerator,denominator}`).

**Trade-off:** This touches the three panel component files, not just App.tsx. That is intended — leaving them on the legacy shape is exactly the debt this change exists to clear. Each panel migration is an independent task so they can land and be verified separately.

### Decision 3 — Dot/tie are not modes; drop the props now, wire actions in M2b

The current `isDotted` / `isTied` booleans model dot and tie as sticky toggles, which contradicts spec §3.4 (`.` is a one-shot dot insert; `-` toggles `tied` on the cursor note). This change removes the props and the toolbar's mode-toggle wiring. The toolbar's dot button becomes a plain action callback and the tie button reflects the cursor note's `tied` state — but the *handlers* that actually mutate notes arrive with mutations.ts in M2b. For this change, the callbacks are no-op placeholders, the same status quo as today (today's toggles also do nothing to the score).

### Decision 4 — `score` initial value stays `DEMO_SCORE`

The store initializes `score: DEMO_SCORE` so the canvas renders the same demo content as today. No localStorage hydration yet (M2b). `editorState` initializes with `mode: "select"`, `cursorPosition: null`, `activeDuration: "quarter"`, and empty modifiers. `uiState` initializes with both panels expanded, `panelMode: "score"`, `zoom: 1`.

## Risks / Trade-offs

- **Panel migration surface** → Three component files change. Mitigation: one task per panel, each verifiable with `pnpm build` + visual check; behavior is unchanged so regressions are obvious.
- **zundo API drift** (temporal store typing with Zustand v5 + React 19) → Mitigation: pin known-compatible versions; verify `useEditorStore.temporal.getState()` typecheck during task 1; the store is small so an API mismatch surfaces immediately.
- **Hidden coupling in panels to legacy field names** → Mitigation: TypeScript strict mode will flag every stale field reference at build time; migrate field-by-field until `pnpm build` is clean.
- **Voice/part add semantics** — today `handleVoiceAdd` adds a `LegacyVoice` without a real `Part`. Rerouting through the store means "add voice" must create a canonical `Part` (pre-populated measures). Mitigation: reuse the measure-pre-population helper shape the spec §3.1 describes; keep it minimal (empty measures) since full multi-voice is M6.

## Migration Plan

1. Add deps, create the store with all three slices + zundo, typecheck the store in isolation.
2. Migrate App.tsx to read/write the store; delete legacy adapters and the dual-tree sync.
3. Migrate Toolbar, then VoicePanel, then PropertiesPanel — each to canonical props, building clean after each.
4. Fix toolbar shortcut labels; remove `isDotted`/`isTied`.
5. Full `pnpm build` + visual spot-check: canvas, panels, voice add/remove/rename, settings edits all behave as before.

Rollback: revert the branch; no data migration or persisted format change is involved.

## Open Questions

- None blocking. The exact `Part` shape produced by "add voice" (how many empty measures) is a minor detail deferred to whatever M6 finalizes; for now it mirrors the existing 8-empty-measure default.
