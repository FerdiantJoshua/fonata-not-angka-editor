# Proposal: post-m7-5-fixes-and-adjustments

## Why

Manual use of the M7.5 build surfaced nine issues: four outright bugs/paper-cuts in mouse and annotation interaction, three UX adjustments, and two features the product spec already defines but that remain unbuilt (time signature change UI — spec §2.4/§4.3; tuplet keyboard flow — spec §3.5). They were explored and decided in `openspec/explore/2026-07-05-post-m7-5-fixes-and-adjustments.md`; the user wants all nine addressed in one change, quick fixes first.

## What Changes

Ordered by implementation sequence (lightest → heaviest):

**Quick fixes**
1. Annotation glyphs get invisible bounding hit-`<rect>`s (same pattern as lyric hit rects) so a click anywhere on/around the glyph resolves to the annotation, not the underlying note (spec §5.2, §4.5).
2. Deleting an annotation in annotation mode auto-selects the remaining top-of-stack annotation at the same slot/band instead of clearing selection (spec §3.11).
3. Browser text selection is disabled on the score canvas (`user-select: none`) so Shift+Click range selection no longer paints a text-selection overlay (spec §5.2).
4. The right-click "Collapse to multi-rest" honors an active multi-measure selection when the clicked measure lies inside it (falls back to single measure otherwise), matching the `Ctrl+Shift+M`/toolbar path (spec §2.7, §3.8).

**Interaction adjustments**
5. `Alt+↑/↓` in annotation mode cycles selection through co-located (stacked) annotations at the current slot; mouse click selects any specific stack member directly (via #1) (spec §3.11).
6. Line-break UX becomes "break AFTER bar N": toggling on bar N stores `N+1` in `Score.lineBreaks` (storage semantics unchanged — no migration), and the `↵` marker renders beside bar N's right barline (spec §3.15).
7. In lyrics mode, an uncommitted draft syllable is rendered as a transient overlay even when the row has no committed lyrics (no layout band reserved, no reflow) (spec §3.13).

**Time signature change UI** (spec §2.4 rendering, §4.6 state)
8. New `setMeasureTimeSignatureChange` mutation (writes `Measure.timeSignatureChange` across all parts), a time-signature dialog mirroring the key-change dialog (`Ctrl+Shift+K`, new `UiState` fields), and renderer support that draws the new meter at the change measure. Layout beat-boundary math is also fixed to use the effective time signature (closes M1 known limitation #9) so overline grouping matches the displayed meter.

**Tuplet keyboard flow** (spec §3.4.1, §3.5 — already fully specified, unbuilt)
9. Selection-first `Ctrl+2`–`Ctrl+7` toggles tuplets: coalesces `[quarter+dot]`→`half` / `[quarter+3 dots]`→`whole` for members, assigns `tuplet.position`/`ratio`; re-applying the same ratio un-tuplets (re-expands). Includes a capturability spike for `Ctrl+digit` (browser tab switching); falls back to an alternate binding if uncapturable.

Product spec bumps v21 → v22 (spec refinement rules).

## Non-Goals

- No change to stored `lineBreaks` semantics or persisted-score migration (issue 6 is UI-mapping only).
- No mode-aware layout for lyric drafts (transient overlay only; committing reflows as today).
- No MusicXML export of time signature changes or tuplets (M8).
- No reflow/re-barring of existing notes when a time signature changes — measures flag invalid per M6 and stay editable.
- No mouse gesture for creating tuplets; keyboard-only per §3.5.

## Capabilities

### New Capabilities
- `time-signature-input`: dialog, shortcut, mutation, and rendering for mid-score time signature changes.
- `tuplet-input`: selection-first keyboard tuplet toggle (coalesce / un-tuplet) per spec §3.5.

### Modified Capabilities
- `canvas-hit-testing`: annotation glyph hits resolve via bounding rects (not glyph ink); clicking any stacked annotation selects that member.
- `annotation-input`: post-delete auto-reselect; `Alt+↑/↓` stack cycling.
- `mouse-editing`: canvas suppresses native text selection; context-menu collapse honors an active selection range.
- `layout-control`: line-break toggle/marker semantics become "after bar N" (UI mapping; storage unchanged).
- `lyric-renderer`: transient draft overlay when no lyric band exists in the row.
- `score-renderer`: overline beat grouping and tick-slot math honor the effective (mid-score) time signature.

## Impact

- Renderers: `annotation-renderer.tsx`, `barline-renderer.tsx`, `lyric-renderer.tsx`, `layout.ts`, `hit-testing.ts`, `header-renderer.tsx` (or new pass for meter labels).
- Model: `mutations/annotations.ts`, `mutations/measure-ops.ts`, `mutations/entry.ts` or new `mutations/tuplets.ts`, new accessor `annotationsAtSlot`.
- UI/state: `App.tsx`, `ScoreCanvas.tsx`, `useKeyboardHandler.ts`, `useEditorStore.ts` (UiState fields), new `components/editor/time-signature-dialog.tsx`, `index.css`.
- Spec: `not-angka-editor-spec-v21.md` → v22 (`git mv`), `openspec/config.yaml`, `CLAUDE.md` references.
- Tests: vitest additions for tuplet mutation, annotation stack cycling, line-break mapping, hit-testing.
