# Exploration: M6 — Multi-voice (SATB)

**Status:** Complete — proposal created at `openspec/changes/m6-multi-voice/` (proposal, design, specs, tasks all done)
**Last updated:** 2026-07-04

## What We're Exploring

Implementing milestone **M6** per `not-angka-editor-spec-v17.md` §8:
> Voice management (up to 5 voices), Mode A layout, voice-aware cursor navigation, shared lyrics (S shares with A, T shares with B), measure duration validation.

**User directive:** shared lyrics (`sharedLyricsWith`, S→A / T→B) will **not** be implemented — remove it from the specs entirely (not just defer).

## Context Gathered

### Already implemented (pre-M6)

| M6 pillar | Status | Where |
|---|---|---|
| Mode A layout (one row per part, aligned barlines) | ✅ done since M1 | `src/renderer/layout.ts` (`partOrder` = visible parts), barline renderer spans all parts |
| Part labels at left margin | ✅ done | `renderPartLabels` in `src/renderer/header-renderer.tsx` |
| `part.visible` honored in layout + all render passes | ✅ done | layout.ts filters `visibleParts` throughout |
| Voice-aware cursor nav (`↑`/`↓` across visible parts, same measure/noteIndex) | ✅ done | `moveCursor(up/down)` in `src/model/mutations.ts:564`; wired in `useKeyboardHandler.ts:468` |
| `Shift+↑/↓` part nav w/ selection collapse | ✅ done (M3) | `useKeyboardHandler.ts:398` |
| Voice panel UI (select, rename, visibility, verses, add/remove buttons) | ✅ done | `components/editor/voice-panel.tsx` |
| App handlers: add/remove/rename/reorder/toggleVisibility | ✅ exist (with gaps below) | `src/App.tsx:94–136` |
| New-score dialog: voice count 1–5, SATB+Dsc default names | ✅ done | `components/editor/new-score-dialog.tsx` (`voiceCount`), `src/App.tsx:242` (`partNames`) |

### Gaps (candidate M6 scope)

1. **No 5-voice cap** on `handleVoiceAdd` (`src/App.tsx:101`); new parts are named `V#` instead of next unused SATB/Dsc default (§3.1).
2. **New-part measures don't mirror structure**: `handleVoiceAdd` builds measures from `score.timeSignature` only. It does not copy `barlineEnd`, `Measure.keyChange` (SSOT is per-measure **across all parts** — `setMeasureKeyChange` writes to every part), or `timeSignatureChange` from existing parts. A part added after a key change at measure 9 would silently lack the key change → invariant break.
3. **Remove-part leaves dangling references**: `handleVoiceRemove` only filters `score.parts` and fixes `activePart`. `score.slurs` (have `partId`), `score.annotations` (`partId`), `editorState.cursorPosition`/`selection`/`selectionAnchor` referencing the removed part are not cleaned up.
4. **Reorder is decorative**: `GripVertical` drag handle has no drag handlers; `onVoiceReorder` exists but is never invoked from the panel.
5. **Measure duration validation not implemented** (§3.14: orange border flag on measures that don't sum to the time signature). `src/model/validation.ts` only has the tuplet-duration invariant. No tick-sum check, no render pass for the flag.
6. **Active voice row highlight on canvas** (§3.14: "colored left border" on the active row) — exists only in the voice panel, not on the score canvas.
7. **Shared lyrics removal** — see below.

### Shared-lyrics removal inventory

Spec text to remove/rewrite (bump v17 → v18 when editing):
- `not-angka-editor-spec-v17.md:171–174` — §2.6 "Lyrics in multi-voice Mode A" paragraph + milestone note
- `not-angka-editor-spec-v17.md:418` — §3.10 "Multi-voice lyrics (deferred to M6)" paragraph
- `not-angka-editor-spec-v17.md:686` — §4.3 data model: `sharedLyricsWith` field
- `not-angka-editor-spec-v17.md:1254,1256` — §8 M4 + M6 milestone rows
- `openspec/specs/score-data-model/spec.md:75` — `sharedLyricsWith` field
- `openspec/specs/score-renderer/spec.md:693` — deferred grouped-under-bottom-part note
- `openspec/config.yaml:29` — "shared lyrics convention" project context line

Code touchpoints if the field is dropped from the model too:
- `src/model/types.ts:59`, `src/App.tsx:110,250`, `src/model/demo-score.ts:438,447`
- (localStorage-persisted scores carrying the field are harmless — extra key ignored)

Related: the reserved "group all lyrics under bottom-most part" `displaySettings` hook (§2.6/§4.2 wording) was deferred *alongside* shared lyrics — decide whether it dies too.

## Open Questions

(none — all resolved)

## Decisions Made

| # | Question | Decision | Rationale |
|---|---|---|---|
| 1 | Shared lyrics (S→A, T→B) | **Cut entirely — full cleanup: all spec text AND the `sharedLyricsWith` code field** | Visually replicable by typing lyrics under whichever part the user prefers (S or A carrier — manual placement is even more flexible than the hardcoded convention). Semantic consumers (MusicXML lyric duplication, playback lyrics, carrier-aware rendering) don't exist in v1; complexity (config UI, renderer indirection, dangling/circular carrier edge cases) outweighs benefit. |
| 2 | Grouped-under-bottom-part `displaySettings` hook | **Remove the reservation too** | It existed to serve the shared-lyrics convention; manual placement covers it. |
| 3 | Part reorder (drag-and-drop) | **Deferred out of M6** — goes into a NEW milestone between M7 and M8: "mouse editing conveniences" (all mouse-driven editing UX). `onVoiceReorder` plumbing stays as-is. | Disproportionate effort for M6; user is planning a dedicated mouse-UX milestone. |
| 4 | Measure duration validation | **In M6, cheap implementation** — tick-sum per (part, measure) during layout + orange border in an existing render pass | Spec §3.14 requires it; cheap to compute; matters more once M8 import lands. |
| 5 | Active-row canvas highlight (§3.14 colored left border) | **In M6 scope** | User confirmed. |
| 6 | Voice count cap | **No cap** — spec's "1–5" (§3.1) and "up to 5 voices" (§8 M6) relaxed to unbounded; S/A/T/B/Dsc. defaults for the first five, then `V6`, `V7`, … | User: no need to cap at 5. |
| 7 | Per-measure structure copy on add-voice | **Confirmed required** — new part clones the measure skeleton (count, `barlineEnd`, `keyChange`, `timeSignatureChange`, `collapsed`) from an existing part, with fresh rest-filled notes | `Measure` lives per-part (Score→Part[]→Measure[]); score-wide attributes are physically duplicated, and `setMeasureKeyChange` already maintains the write-to-all-parts invariant. Skipping the copy desyncs the copies. Hoisting shared fields to a score-level array is a possible future model migration, not M6. |

## Risks & Unknowns

| Risk | Severity | Status |
|---|---|---|
| New part missing `Measure.keyChange` breaks the "keyChange on all parts" invariant | Medium | Resolved — decision #7: clone measure skeleton on add |
| Dangling slur/annotation `partId` after part removal → renderer skips or misdraws | Medium | Open — needs a `removePart` mutation with cleanup |
| Undo/redo: part add/remove goes through `setScore`, so zundo covers it, but `editorState` (cursor) is not in the temporal store → undo of a part removal can leave cursor on a part that exists again (fine) or vice versa | Low | Open — verify during implementation |
| Validation flag with `timeSignatureChange` unrendered (M1 limitation 9): expected sum must respect per-measure time signature or it will false-positive | Medium | Open — decide expected-duration source |

## M6 scope (as decided)

1. Add-voice: no part cap; SATB/Dsc. default naming (then `V6`, `V7`, …); copy per-measure structure (`keyChange`, `barlineEnd`, `timeSignatureChange`, `collapsed`, count) from an existing part with fresh rest-filled notes.
2. Remove-voice: proper `removePart` mutation — filter parts + drop that part's slurs and annotations + fix `cursorPosition`/`selection`/`activePart`.
3. Measure duration validation: tick-sum check + orange border flag (cheap path).
4. Active voice row highlight on canvas (colored left border per §3.14).
5. Shared-lyrics full cleanup (specs + code field + grouped-hook reservation).
6. Spec: v17 → v18 bump; §8 gains a new milestone between M7 and M8 for mouse editing conveniences (part drag-and-drop reorder lands there; likely also click-to-place annotations, note click selection, etc.).

## Next Steps

- Create the OpenSpec change proposal (`m6-multi-voice`) with spec deltas: §2.6, §3.10, §3.14, §4.3, §8 edits + v17→v18 bump + shared-lyrics removal + new mouse-conveniences milestone row
