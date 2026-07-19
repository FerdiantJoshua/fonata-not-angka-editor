# Proposal: select-mode-editing-and-layout-fixes

## Why

Hands-on use of the M7.5 build surfaced that select mode is read-only in practice (the properties panel's note editor is a stub, toolbar buttons are disabled outside input mode) and three long-standing polish bugs: line breaks on collapsed multi-rests land in the wrong place, a key change's tonic mode leaks to the whole score, and key/time-signature-change labels overlap tall overline stacks and tuplet brackets. This change makes select mode a first-class editing mode and fixes the three defects. Spec bump: v23 → v24 (§3.4/§3.11 select-mode editing, §3.13 block-aware line breaks, §2.4/§4.3 per-change tonic mode, §4.5 label band).

## What Changes

- **Select-mode editing** (spec §3.4.1, §7.1): in select mode, pressing `1`–`7` replaces the pitch of the note under the cursor in place (duration/tuplet/voice preserved, cursor does not move); `Shift+1`–`6` re-places the cursor note at the new duration using the same tick-consume/rest-fill resolution as note insert, preserving the note's pitch identity (cursor does not move; cursor note only — range selections are not batch-edited).
- **Toolbar as note inspector** (spec §2.x toolbar): in select mode, duration/octave/accidental/articulation/tie buttons reflect the cursor note's actual state and clicking applies the mutation immediately. In input mode, the duration buttons keep showing/setting `activeDuration` (applied at next insert); all other buttons apply to the cursor note immediately, identical to their keyboard shortcuts.
- **BREAKING (internal)**: `EditorState.activeAccidental` and `activeArticulations` become vestigial and are removed — accidentals/articulations are always applied to an existing note, never pre-armed for the next insert. `insertNoteAtCursor` no longer receives them.
- **`handleNotePropertyChange` implemented** in `App.tsx`: the properties panel's note form drives the same per-property mutations.
- **Block-aware line break** (spec §3.13): toggling a forced break with a collapsed multi-rest block as the target maps to the block's **first** measure (break before the block; `↵` marker at the block's start), replacing today's inconsistent behavior (marker at the block's right edge, stored index inside the group, break lands mid-group after a later expand).
- **Per-key-change tonic mode** (spec §2.4): `Measure.keyChange` becomes `{ key, tonicMode }` so a key change's tonic mode is localized to that change instead of rewriting `Score.tonicMode`. Dialog seeds from the effective tonic mode at the measure; stale persisted string-shaped `keyChange` data is read tolerantly.
- **Label vertical space** (spec §4.5 layout): rows containing a key-change or time-signature-change label reserve a conditional label band (same pattern as annotation bands) so labels never overlap overlines/tuplet brackets.

## Non-Goals

- Batch-editing a multi-note range selection (duration/pitch replace operates on the cursor note only).
- A separate "edit mode" distinct from select mode — select mode *is* the edit mode.
- "Break after block" gesture for collapsed multi-rests (only break-before is offered).
- Migration tooling for persisted scores beyond tolerant reads.

## Capabilities

### New Capabilities

- `select-mode-editing`: in-place pitch replace and duration re-place on the cursor note in select mode; toolbar/properties-panel as a two-way note inspector.

### Modified Capabilities

- `keyboard-input`: `1`–`7` and `Shift+1`–`6` gain select-mode semantics; accidental/articulation entry state removed from insert flow.
- `editor-state-management`: `activeAccidental`/`activeArticulations` removed from `EditorState`.
- `score-data-model`: `Measure.keyChange` shape change (`string | null` → `{ key, tonicMode } | null`).
- `score-mutations`: `replaceInPlaceAtCursor` cursor no longer advances; new duration-replace mutation; `setMeasureKeyChange` takes tonic mode; block-aware `toggleLineBreakAfterMeasure`.
- `layout-control`: line-break toggle targeting a collapsed block maps to the group head.
- `score-renderer`: conditional per-row label band reservation for key/meter-change labels; key-change labels render with their own tonic mode.

## Impact

- `src/model/types.ts`, `mutations/entry.ts`, `mutations/annotations.ts`, `mutations/measure-ops.ts`, `accessors/access.ts` (effective tonic mode walk)
- `src/hooks/useKeyboardHandler.ts`, `src/App.tsx`, `components/editor/toolbar.tsx`, `components/editor/properties-panel.tsx`, `components/editor/key-change-dialog.tsx`
- `src/renderer/layout.ts`, `header-renderer.tsx`, `barline-renderer.tsx` (marker position)
- `src/store/useEditorStore.ts` (EditorState fields), persisted localStorage data (tolerant read)
- `src/model/demo-score.ts` + `sample/demo-score-sample.json` (keyChange shape, kept in sync)
- Product spec `not-angka-editor-spec-v23.md` → `not-angka-editor-spec-v24.md`
