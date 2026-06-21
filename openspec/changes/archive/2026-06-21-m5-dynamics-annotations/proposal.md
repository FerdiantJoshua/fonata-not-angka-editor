## Why

Dynamics and text annotations are **data-model-complete but entirely unrendered and uneditable** —
this is M1 known-limitation #2. `Score.annotations` exists and the demo score is populated (3
dynamics, 3 text, 1 key change), yet nothing draws them and there is no input path. M5 closes the
gap: the renderer pass, the vertical layout zone, and a keyboard-first input mode. Resolves spec
§3.11 and §2.5/§2.6 (dynamics zone above each row).

## What Changes

- **New `annotation` editor mode** (`Ctrl+Alt+K`) — keyboard-first, mirrors the lyrics mode. An
  annotation cursor navigates the bands above the staff; the cursor's band sets `partId` (top
  **system band** = `partId:null`, per-part bands = that part). No canvas mouse hit-testing.
- **New annotation render pass (Pass 10)** — draws `dynamic`, `text`, `modulationCue`, and
  `tempoChange` annotations. `tempoChange` is text-only and rendered with a `♩=` prefix.
- **Layout reserves two new bands per row** — a full-width system band atop the row and a per-part
  band above each part's notes (the mirror of M4's per-part lyric bands below).
- **Toolbar dynamics/text palettes** + the right-panel `"annotation"` stub fleshed out (type,
  editable value with presets, italic toggle, delete).
- **Key change keeps `Measure.keyChange`** (NOT migrated to an annotation). `Ctrl+K` (provisional;
  captured via `preventDefault`) opens a new key+mode dialog that writes the measure field; the
  existing `renderKeyChangeLabels` pass is unchanged.
- **BREAKING (model):** drop `"keyChange"` from `AnnotationType` →
  `"dynamic" | "text" | "modulationCue" | "tempoChange"`. Delete the redundant `ann-key-9` demo
  annotation. (Resolves explore Q3 — see `openspec/explore/2026-06-20-m5-dynamics-annotations.md`.)
- **Annotation selection** — `selectedAnnotationId` enables select + `Delete`.

## Capabilities

### New Capabilities

- `annotation-input`: Keyboard-first annotation mode — `Ctrl+Alt+K` entry at the current cursor,
  band navigation (`←`/`→` slots, `↑`/`↓` bands), dynamic-palette / text-field placement,
  `Delete` removal, `Ctrl+K` key-change dialog writing `Measure.keyChange`, `Enter`/`Esc` exit.
- `annotation-renderer`: New SVG pass — dynamics (bold-italic) and text/modulationCue/tempoChange
  rendered in the system + per-part bands, anchored at the note's x; `tempoChange` prefixed `♩=`;
  selection highlight + annotation-cursor overlay for the active slot.

### Modified Capabilities

- `keyboard-input`: Add `Ctrl+Alt+K` (enter annotation mode) + the full annotation-mode keymap;
  add the `Ctrl+K` key-change dialog (provisional, `preventDefault` to override the browser
  omnibox). Handler branches on mode first, so no collision with note/lyric keys.
- `editor-state-management`: Add `mode: "annotation"`; add `selectedAnnotationId: string | null`
  (kept out of `score`, so only the underlying `score.annotations` mutation is an undo step).
- `score-data-model`: Drop `"keyChange"` from `AnnotationType`. `Measure.keyChange` remains the
  single source of truth for key changes (key changes are measure-boundary events).
- `score-mutations`: Add annotation mutations — create/update/delete dynamic, text, modulationCue,
  tempoChange; set/clear `Measure.keyChange`; annotation-cursor band navigation.
- `score-renderer`: Reserve a full-width system annotation band + per-part annotation bands in the
  layout pass; expose `systemAnnotationTop` + `partAnnotationTops` on `RowLayout`; add the
  annotation render pass to the pipeline (keeping `renderKeyChangeLabels` as its own pass).

## Non-Goals

- **Mouse click-to-place / drag-to-reposition** — deferred to v2 (would add an `xOffset` model
  field). M5 repositions by re-anchoring via arrow keys; spec §3.11 is reworded accordingly.
- **Hairpin crescendo/decrescendo graphics** — v2 (text `cresc.`/`decresc.` only in v1).
- **Dynamics affecting playback** — v3.
- **Migrating key changes to annotations** — explicitly rejected (Q3); stays on `Measure`.
- **Richer tempo-change UI** — M5 ships text-only `♩=` tempoChange; polish deferred.
- **MusicXML export of annotations** (§4.4) — M8.

## Impact

- Model: `src/model/types.ts` (`AnnotationType`), `src/store/useEditorStore.ts` (`EditorState`).
- Renderer: NEW `src/renderer/annotation-renderer.tsx`; `src/renderer/layout.ts` (bands);
  `src/components/editor/ScoreCanvas.tsx` (compose Pass 10).
- Input: `src/hooks/useKeyboardHandler.ts`, `src/model/mutations.ts`.
- UI: `components/editor/properties-panel.tsx`, `components/editor/toolbar.tsx`.
- Demo: `src/model/demo-score.ts` (remove `ann-key-9`).
- Spec: bump v16 → v17; rewrite §3.11; update §2.6, §4.3, §4.6, §4.5 pipeline, §8 milestone M5.
