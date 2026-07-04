# Proposal: m6-multi-voice

## Why

M6 (Multi-voice / SATB) is the next milestone in spec §8. Most of Mode A already exists (multi-part layout, aligned barlines, `↑`/`↓` part navigation, voice panel), but part management has correctness gaps — adding a part does not clone the per-measure structure (`keyChange`, `barlineEnd`, `timeSignatureChange`), breaking the cross-part invariant that `setMeasureKeyChange` maintains; removing a part leaves dangling slur/annotation `partId` references. Measure duration validation (§3.14 orange border) and the active-row canvas highlight are unimplemented. Separately, the user has decided **not** to implement shared lyrics (`sharedLyricsWith`) — manual lyric placement under the preferred carrier part achieves the same printed result with none of the complexity — so it must be removed from the specs and the model entirely.

## What Changes

- **Add voice (hardened):** no part-count cap (relaxes §3.1 "1–5" and §8 "up to 5 voices"); default names take the next unused of S, A, T, B, Dsc., then `V6`, `V7`, …; new part clones the measure skeleton (count, `barlineEnd`, `keyChange`, `timeSignatureChange`, `collapsed`/`collapseGroupSize`) from an existing part with fresh rest-filled notes (fresh IDs).
- **Remove voice (cleaned up):** new pure `removePart` mutation in `src/model/mutations.ts` — filters the part, drops that part's slurs and part-anchored annotations (system `partId: null` annotations untouched), and repairs `cursorPosition`/`selection`/`selectionAnchor`/`activePart`. Removal of the last remaining part stays blocked.
- **Measure duration validation:** per-(part, measure) tick-sum check computed during layout; measures whose notes do not sum to the time signature's tick total are flagged with an orange border on the canvas. Incomplete measures remain editable (flag, not error).
- **Active voice row highlight:** colored left border on the active part's row on the score canvas (§3.14), following `editorState.activePart`; transient overlay that reserves no layout space.
- **BREAKING (model): shared lyrics removed entirely.** `Part.sharedLyricsWith` deleted from `src/model/types.ts`, `src/App.tsx`, `src/model/demo-score.ts`. All spec text removed: §2.6 shared-lyrics paragraph + milestone note (including the reserved grouped-under-bottom-part `displaySettings` hook), §3.10 multi-voice-lyrics paragraph, §4.3 field, §8 M4/M6 rows, `openspec/config.yaml` context line. Resolves the M4 deferral note; introduces no new open questions.
- **Spec bump v17 → v18** (`git mv`), with §3.1, §3.14, §8 updates; §8 gains a new milestone row between M7 and M8 — "mouse editing conveniences" — which receives part drag-and-drop reorder (deferred out of M6; the voice-panel grip stays decorative for now).

## Non-Goals

- Mode B (two voices per row) — v2 (§2.6).
- Part drag-and-drop reorder — deferred to the new mouse-conveniences milestone.
- Rendering `timeSignatureChange` / honoring it in beat grouping (M1 limitation 9) — the validation check reads the effective time signature so it won't false-positive, but layout behavior is unchanged.
- Hoisting shared measure attributes to a score-level array — future model migration, not M6.
- MusicXML concerns (M8).

## Capabilities

### New Capabilities

- `part-management`: adding, removing, renaming, hiding parts; measure-skeleton cloning on add; reference cleanup on remove; naming defaults; no count cap.
- `measure-validation`: per-measure tick-sum completeness check and its orange-border canvas flag.

### Modified Capabilities

- `score-data-model`: `Part.sharedLyricsWith` field removed (**BREAKING** for persisted scores — extra key is ignored on load, so migration is a no-op).
- `score-renderer`: active-row highlight overlay; orange invalid-measure border; removal of the grouped-under-bottom-part lyric hook note.
- `score-mutations`: new `removePart` mutation; add-part measure-skeleton cloning contract.

## Impact

- Code: `src/model/types.ts`, `src/model/mutations.ts`, `src/App.tsx`, `src/model/demo-score.ts`, `src/renderer/layout.ts`, `src/renderer/barline-renderer.tsx` (or dedicated overlay), `src/components/editor/ScoreCanvas.tsx`, `components/editor/voice-panel.tsx`.
- Specs: `not-angka-editor-spec-v17.md` → `v18.md`; `openspec/specs/score-data-model`, `score-renderer`, `score-mutations` deltas; `openspec/config.yaml`; `CLAUDE.md` references.
- Persistence: localStorage scores with `sharedLyricsWith` load unchanged (field ignored).
