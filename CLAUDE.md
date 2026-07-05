# Not Angka Editor — Claude Context

## Project Overview

A keyboard-first, web-based editor for **not angka** (solmisasi) — the Indonesian music notation system that uses numerals 1–7 instead of staff notation. Target users: choir directors, arrangers, music teachers.

The primary goal of v1 is a **print-ready, WYSIWYG score editor**. Audio playback is v2.

## Tech Stack (Actual — as of M1 completion)

| Layer | In use |
|---|---|
| Framework | **Vite 6** + React 19 + TypeScript |
| Language | TypeScript (strict mode) |
| Styling | Tailwind CSS v4 via `@tailwindcss/vite` plugin (NOT PostCSS) |
| UI components | Radix UI (shadcn/ui convention) — see `components/ui/` |
| Score rendering | Custom SVG renderer — `src/components/editor/ScoreCanvas.tsx` |
| State | **Zustand** (`useEditorStore`) + **zundo** middleware (undo/redo) — M2a complete |
| Dev | `pnpm` — run `pnpm dev` to start |

**The Next.js → Vite migration is complete.** `next.config.mjs`, `postcss.config.mjs`, `next-env.d.ts`, and `app/layout.tsx` have been deleted. The entry point is `index.html` → `src/main.tsx` → `src/App.tsx`.

## File Map and Migration Status

The M1 migration was **additive**: a new `src/` tree was created alongside the existing `app/` + `components/` tree rather than migrating files in place. This means there are two categories of old files — actively used ones and orphaned ones. Do not blindly delete anything without reading this section.

### New files (created in M1)

```
index.html                                    — Vite entry point; loads EB Garamond from Google Fonts
src/
  main.tsx                                    — createRoot entry point
  App.tsx                                     — editor shell: imports panels from @/components/editor, wires ScoreCanvas
  index.css                                   — Tailwind v4 @import, score CSS variables (copied from app/globals.css)

  model/
    types.ts                                  — canonical type definitions (Score, Part, Measure, Note, …)
    constants.ts                              — DEFAULT_DIVISION=120, OVERLINE_COUNT, BASE_NOTE_WIDTH, etc.
    key-mapping.ts                            — KeySignature ↔ display name, relativeMinorName()
    validation.ts                             — assertNonTupletDurationValid(), validateNotes()
    demo-score.ts                             — DEMO_SCORE: Score (31 measures × 4 parts: M0–M20 feature coverage + "Bagimu Negeri" appended M21–M30; mirrors sample/demo-score-sample.json — keep the two in sync; includes deliberate invalid-measure fixtures: Soprano M15 under-full, Alto M16 over-full, and a 3/4 timeSignatureChange at M17 reverted at M18)
    index.ts                                  — single re-export point; always import from here, never individual files

  renderer/
    layout.ts                                 — Pass 1: computeLayout(), computeDivision(), TickSlot, NoteLayout, LayoutPlan; also exports numeralCapH(), noteVisualTopY(), OVERLINE_BOTTOM_GAP/STROKE_WIDTH/INTER_GAP; M6: computeInvalidMeasures() → LayoutPlan.invalidMeasures (per-(part,measure) tick-sum completeness, timeSignatureChange-aware)
    note-renderer.tsx                         — Pass 2: renderNotes() → SVG elements + MeasureOverlineData[]
    overline-renderer.tsx                     — Pass 3: renderOverlines() → overline <line> elements + tuplet brackets + articulationAnchors Map
    articulation-renderer.tsx                 — Pass 4: renderArticulations() → accent/staccato/fermata above overline anchors
    barline-renderer.tsx                      — Pass 5: renderBarlines() → barlines (span partTops[first] to rowContentBottom) + bar number boxes; M6: orange stroke-only border over flagged LayoutPlan.invalidMeasures regions (top edge = RowLayout.partContentTops)
    header-renderer.tsx                       — Pass 6: renderHeader(), renderFooter(), renderKeyChangeLabels(), renderPartLabels(), formatKeyLabel()

  components/editor/
    ScoreCanvas.tsx                           — assembles all 8 renderer passes; fixed A4 width (794px); useMemo for each pass

  store/
    useEditorStore.ts                         — Zustand store: score, editorState, uiState + setScore/setEditorState/setUiState; zundo temporal wrapper (partialize: score only, limit: 100); useTemporalStore() hook for undo/redo/canUndo/canRedo; localStorage auto-save (2s debounce) + hydration on load

  model/                                      — restructured into subfolders (2026-07-05, post-refactor): root = data (types/constants/key-mapping/validation/demo-score) + index; accessors/ = non-mutating helpers & construction; mutations/ = pure score mutations
    accessors/
      index.ts                                — barrel; import path "@/src/model/accessors"
      access.ts                               — partById(), measureAtCursor(), noteAtCursor() read helpers
      ticks.ts                                — single source of tick arithmetic: DURATION_DENOMINATOR, durationTicks(), noteTicks() (unrounded, entry engine), computeNoteTicks() (rounded, layout engine)
      id.ts                                   — makeId(prefix = "n"), the ONLY id generator
      factory.ts                              — createMeasure(index, timeSignature, barlineEnd): pre-populates notes with rests per §3.1 (via makeRest)
      note-factory.ts                         — makeRest(), makeDot(), remapNoteIds(), greedyFill() (shared engine behind rest/dot/pitch-and-dot fills)
    clipboard.ts                              — the M7 internal-clipboard singleton (setClipboard/getClipboard/readClipboardForPaste); STATEFUL, so it lives at the model root (import path "@/src/model/clipboard"), not inside accessors/
    mutations/
      index.ts                                — barrel; import path "@/src/model/mutations" (unchanged from before the split)
      entry.ts                                — placeSequence (decomposed: buildConsumeChain/trimChain/distributeSequence/validateDotAndTupletPlacement; copy-on-write clone — untouched parts/measures keep reference identity), insert note/rest/dot, deleteAtCursor, per-note toggles
      navigation.ts                           — moveCursor, moveToNext/PrevMeasure, groupHeadAndSize, resolveNoteSequence, noteIdToCursorPosition, stepInSequence, cursorSlotStep (+ annotationCursorStep/lyricCursorStep aliases)
      selection.ts                            — extendSelection, collapseSelection, toggleSlurOnSelection
      annotations.ts                          — annotation CRUD, findAnnotationAtSlot, setMeasureKeyChange (M5)
      lyrics.ts                               — ensureFirstVerse, addVerse, removeVerse, setSyllable (M4)
      parts.ts                                — addPart (single forward time-signature walk), removePart (M6)
      clipboard-ops.ts                        — normalizeSelectionForClipboard, buildClipboardPayload (map-based), remapIds, detachNotes, pasteAtCursor, cutSelection (single-pass) (M7)
      measure-ops.ts                          — insert/delete/duplicate measure, shiftMeasureIndicesForInsert/ForDelete, toggleLineBreak, resolveCollapseAction (shared by Ctrl+Shift+M and toolbar), collapseMeasures/expandMeasures
      measure-ops.test.ts                     — vitest: deleteMeasureAtCursor bookkeeping scenarios + placeSequence structural-sharing check

  hooks/
    useKeyboardHandler.ts                     — global keydown handling for all M2–M7 shortcuts. Since the 2026-07-05 refactor: module-level exported handlers (handleGlobalKey / handleAnnotationModeKey / handleLyricsModeKey / handleNoteEntryModeKey / dispatchKeyDown) taking a KeyContext — unit-testable without React; the hook registers ONE window listener (useEffect []) reading the latest store slice through a ref; plain-arrow navigation is one NAV_DIRECTION-map block; / and \ accidental toggles share a branch
    useKeyboardHandler.test.ts                — vitest: per-mode representative keys, arrow-map navigation, Ctrl+Shift+M dispatch

  renderer/
    cursor-renderer.tsx                       — Pass 7: renderCursor() → cursor rect over the active note (filled in input mode, outline in select mode); M3: also renders light selection highlight rects for all notes in editorState.selection; M6: renders a transient colored left-margin bar spanning editorState.activePart's band in every row (top edge = RowLayout.partContentTops, so the top-most part's bar starts at its own dynamics band, not the bar-number box)
    slur-renderer.tsx                         — Pass 8: renderSlurs() → Bézier arc paths for all Score.slurs; same-row arcs above slurBandTop; row-split arcs clamped to row content edges
    lyric-renderer.tsx                        — Pass 9: renderLyrics() → syllable text, hyphen connectors, extend lines (M4)
    annotation-renderer.tsx                   — Pass 10: renderAnnotations() → dynamics/text/modulationCue/tempoChange glyphs in system + per-part bands; selection highlight + transient annotation cursor (M5)

components/editor/key-change-dialog.tsx       — M5: Ctrl+K key + tonicMode dialog; writes Measure.keyChange via setMeasureKeyChange

vite.config.ts                                — @vitejs/plugin-react + @tailwindcss/vite; @ alias → project root
tsconfig.json                                 — Vite-compatible; "types": ["vite/client"]; paths: @/* → ./*
```

### Old files — still active (do NOT delete or move)

These files live under `components/` (root level) and are imported directly by `src/App.tsx`. The `@` alias points to the project root, so `@/components/editor/toolbar` resolves correctly. **They must stay at their current paths.**

```
components/editor/
  toolbar.tsx                   — active; imported by src/App.tsx; migrated to canonical Duration (M2a)
  top-bar.tsx                   — active; imported by src/App.tsx
  voice-panel.tsx               — active; imported by src/App.tsx; migrated to canonical Part[] (M2a)
  properties-panel.tsx          — active; imported by src/App.tsx; migrated to canonical Score (M2a)
  keyboard-shortcuts-modal.tsx  — active; imported by src/App.tsx
  new-score-dialog.tsx          — active; imported by src/App.tsx

components/ui/                  — all ~50 files active; used by the panel components above
hooks/
  use-mobile.ts                 — active; imported by components/ui/sidebar.tsx
  use-toast.ts                  — active; imported by components/ui/toaster.tsx
```

These panel components were migrated to the canonical `Score`/`Part` model in M2a. `LegacyVoice` and `LegacyScoreSettings` no longer exist anywhere in the codebase.

### Old files — orphaned (safe to delete, not yet done)

These files have no remaining importers. They were not deleted in M1 because the task spec only listed specific Next.js files for deletion (`next.config.mjs`, `next-env.d.ts`, `app/layout.tsx`, `postcss.config.mjs`). Clean-up is deferred to a dedicated housekeeping task.

```
app/page.tsx                            — OLD editor shell (Next.js page); replaced by src/App.tsx
                                          Still contains prototype type definitions — do NOT copy from it
app/globals.css                         — OLD CSS; replaced by src/index.css
components/editor/score-canvas.tsx      — OLD SVG renderer; replaced by src/components/editor/ScoreCanvas.tsx
components/theme-provider.tsx           — was only used by app/layout.tsx (deleted in M1); now unreferenced
```

> **Rule for future sessions:** Before deleting orphaned files, confirm with the user. `app/page.tsx` in particular contains the old prototype rendering logic which may be useful as a reference during M2 panel migration.

not-angka-editor-spec-v21.md             — product specification (source of truth)
openspec/                                — OpenSpec change management directory

## Working Principles

- **Spec is source of truth.** Before implementing anything, check alignment with `not-angka-editor-spec-v21.md` (v21 bumped from v20 in the m7-5-mouse-editing refinement turn: §5.2 rewritten to the full decided-gesture list, §4.5 hit-testing rewritten to the hybrid LayoutPlan+`data-hit` approach, §3.7/§3.11/§3.13/§3.15 M7.5 mouse-gesture details, §8 M7.5 row rewritten to final scope; v20 bumped from v19 in the m7-layout-editing-conveniences refinement turn: §8 M7 row rewritten to remaining scope, §3.11/§3.13/§3.15 M7.5 boundary fixes, §2.7 per-voice → measure-column collapse wording, full §3.8 clipboard/select-all/duplicate-measure semantics; v19 was the post-M6 refinement bump).
- **No implementation without spec.** If a feature isn't in the spec, add it as an open question first, discuss with user, then implement.
- **Code beats archived specs on naming/shape gaps.** When the implementation and an archived capability spec disagree on a field name, field presence, or interface shape, treat the code as SSOT. Archived specs are not always kept in sync with implementation detail changes. Flag the gap in CLAUDE.md rather than silently propagating the stale spec name into new delta specs.
- **Score canvas is a pure SVG renderer.** It takes props and renders SVG — no internal state for score data.
- **WYSIWYG.** The canvas must render identically in print mode.
- **Model import rule.** Sanctioned import paths since the 2026-07-05 subfolder restructure: `@/src/model` (types, constants, key-mapping, validation, DEMO_SCORE), `@/src/model/accessors` (stateless read helpers, tick math, id, factories), `@/src/model/mutations` (all pure score mutations), and `@/src/model/clipboard` (the one stateful singleton, kept at the root on purpose). Never import individual files beneath the accessors/mutations barrels (e.g. `@/src/model/types`, `@/src/model/mutations/entry`). Known grandfathered exception: `useEditorStore.ts` imports `@/src/model/demo-score` directly.
- **Variable naming — use full names in code and specs.** The user has renamed short variables to full names for readability: `noteLayout` (not `nl`), `fontSize` (not `fs`), `displaySettings` (not `ds`). Use full names in all new code and spec text. Exceptions: `r` for radius, `i`/`j`/`k` for loop indices, and other universally obvious abbreviations.

## Post-M6 Refinements (2026-07-04, after the M6 archive)

Spec bumped v18 → v19 (`not-angka-editor-spec-v19.md`); living capability specs under `openspec/specs/` updated to match (archived change folders untouched).

- **Active part follows the cursor** (`src/hooks/useKeyboardHandler.ts`): every cursor-moving key (`←`/`→`/`↑`/`↓`, `Shift+↑`/`↓`, `Tab`/`Shift+Tab`, Enter initial placement) now also sets `editorState.activePart` to the cursor's part. Previously only voice-panel selection, lyrics-mode Tab, and annotation-mode ↑/↓ updated it, so the M6 highlight bar didn't track normal navigation.
- **`RowLayout.partContentTops`** (`src/renderer/layout.ts`): partId → the part's visual content top (its own annotation band + note content). Equals `partTops` for non-first parts; for the first part it excludes the bar-number box row and the system annotation band. Consumed by the active-part highlight bar (Pass 7) and the invalid-measure orange border (Pass 5), so neither covers the bar-number box for the top-most part.
- **Voice color editing** (`components/editor/voice-panel.tsx` + `src/App.tsx`): each voice row has a color swatch (`<input type="color">`) writing to `Part.color` via `handleVoiceColorChange`; all panel border indicators now derive from `Part.color` (the old name-keyed `voiceColorMap` is gone — it silently broke for renamed parts). `resolveColorToHex()` seeds the picker: computed-style probe + 1×1 canvas **pixel readback** — required because Chrome keeps `oklch(...)` unresolved through both `getComputedStyle().color` and canvas `fillStyle` serialization.
- **Demo score regenerated** (`src/model/demo-score.ts`, mirrors `sample/demo-score-sample.json`): 31 measures × 4 parts (S/A/T/B). M0–M20 = original feature coverage + M6 fixtures (Soprano M15 deliberately under-full, Alto M16 deliberately over-full, M17 `timeSignatureChange` to 3/4 with valid content, M18 back to 4/4); M21–M30 = "Bagimu Negeri" appended (Tenor/Bass carry it; their M0–M20 are rest-filled skeletons). Soprano has 2 verses. The file is generated from the sample JSON — keep both in sync when editing either.

## Code-Quality Consolidation Refactor (2026-07-05, refactor-code-quality-consolidation)

**All 7 task groups complete (32/32). Not yet archived.** Behavior-preserving except one deliberate fix (below). `pnpm build` clean, `pnpm test` 18/18, full in-browser QA sweep against the demo score passed (entry, modifiers, selection/slur, clipboard, duplicate, line break, collapse-reject toast, lyrics mode, annotation mode, measure delete, undo-to-baseline).

- **mutations.ts is now a pure re-export barrel** over 8 concern modules (`entry`, `navigation`, `selection`, `annotations`, `lyrics`, `parts`, `clipboard-ops`, `measure-ops`) plus shared foundations (`ticks`, `id`, `access`, `note-factory`) — see the file map above. No import site changed.
- **Behavior fix — `deleteMeasureAtCursor` bookkeeping** (spec delta in the change's `specs/score-mutations/spec.md`): now shifts `Score.lineBreaks` and `Annotation.measureIndex` down past the deleted measure (entries AT the deleted index are dropped), and detaches slurs/annotations/lyric syllables referencing the deleted measure's notes. Previously the model went silently inconsistent (note-anchored annotations still *rendered* correctly because annotation-renderer resolves by `noteId`, which masked it) — annotation-mode selection via `findAnnotationAtSlot`, cross-row band reservation, `noteId:null` anchors, and lineBreaks all read the stale index.
- **`placeSequence` is copy-on-write**: only the cursor part (and auto-appended measures) is cloned; untouched parts/measures keep reference identity (unit-tested), improving ScoreCanvas memo hits. zundo semantics unchanged.
- **Keyboard handler**: module-level exported per-mode handlers over a `KeyContext`; single window listener via ref (no re-subscribe per keystroke); `resolveCollapseAction` (measure-ops) is the single collapse/expand command shared by Ctrl+Shift+M and the toolbar button.
- **"Dsc" vs "Dsc." inconsistency fixed** — `PART_NAME_DEFAULTS`/`PART_COLOR_MAP`/`PART_COLOR_FALLBACK` in constants.ts are the single source (canonical `"Dsc."`); `handleCreateScore` consumes them.
- **Constants**: `MAX_OCTAVE` (±4, note pitch) vs `MAX_OCTAVE_SHIFT` (±2, entry state) both in constants.ts; `ANNOTATION_STACK_STEP_EXTRA` exported from layout.ts and imported by annotation-renderer (the "must match" comment pair is gone); header-height offsets in layout.ts are named constants (still a budget mirroring header-renderer, not shared coordinates).
- **Vitest introduced** (`pnpm test`, `vitest.config.ts` standalone with the `@` alias only, environment node): 18 tests across `useKeyboardHandler.test.ts` and `measure-ops.test.ts`. Test fixtures build scores via `createMeasure` — they import only types from the store module (importing its runtime would execute zustand + localStorage hydration in node).
- **`.claude/launch.json`** now pins vite to port 5180 with `--strictPort` (5173/5174 were occupied by user-run dev servers; the preview tooling needs the port it assigns to match the port vite binds).
- Removed: `greedyRestFill`'s redundant whole/half loops (identical output via the quarter ladder), layout.ts's unused `SCORE_FONT` re-export, `App.tsx`'s `useCallback(...)()` `noteProperties` (now `useMemo`), per-slur `resolveNoteSequence` recomputation in `isSlurActive`.

## M7.5 Implementation Status (m7-5-mouse-editing)

**All tasks (1–8) complete and manually verified in-browser. Not yet archived.**

### What was built (M7.5 — Mouse editing conveniences)

- **Spec bumped v20 → v21** (`not-angka-editor-spec-v21.md`). §5.2 rewritten to the full decided-gesture list (single/double click, empty-space click, Shift+Click w/ cross-part toast, slur/annotation/lyric/header/block/marker clicks, right-click menu); §4.5 rewritten to the hybrid hit-testing wording (pure `LayoutPlan` lookup + declarative `data-hit` overlay attributes — explicitly not DOM bounding-box tracking); §3.7 documents `selectedSlurId`; §3.11/§3.13/§3.15 get their M7.5 mouse-gesture detail; §8 M7.5 row rewritten to final scope.
- **`src/renderer/hit-testing.ts`** (NEW): `HitRegion` discriminated union (`note`, `collapsedBlock`, `header`, `deadSpace`, `slur`, `annotation`, `lyric`, `lineBreak`) + pure `hitTest(x, y, plan, score)` walking row → part band → measure → slot, with empty-measure-space clamping to the last/first slot. `data-hit` attribute-name constants and value builders/parser (`slurHitValue`/`annotationHitValue`/`lyricHitValue`/`lineBreakHitValue`/`parseDataHit`) are centralized here so every pass and the pointer handler share one vocabulary. `resolveAnnotationDropTarget(x, y, plan, score)` is a separate function for annotation drag-drop — unlike `hitTest`, it also recognizes the system annotation band (the zone above the first part's own content, which `hitTest` deliberately treats as dead space for ordinary note clicks).
- **`src/renderer/hit-testing.test.ts`** (NEW): vitest coverage for note-slot resolution, empty-space clamping, collapsed-block hits, header/dead-space resolution, slot-boundary rounding, and `data-hit` value round-tripping.
- **`data-hit` emission** in existing passes: `slur-renderer.tsx` (every arc segment gets a visible-stroke path plus an invisible ~6px-wide hit-corridor path, both carrying the same `data-hit`; ties are untouched — no hit target), `annotation-renderer.tsx` (glyph `<text>` elements), `lyric-renderer.tsx` (a transparent per-slot hit `<rect>` so even an untyped/empty syllable slot is clickable), `barline-renderer.tsx` (the `↵` marker `<text>`).
- **`src/components/editor/ScoreCanvas.tsx`**: gained the full pointer pipeline — `onClick`/`onDoubleClick`/`onContextMenu` resolve a region via `resolveEventRegion()` (`closest("[data-hit]")` first, `hitTest()` geometric fallback via `getScreenCTM().inverse()` coordinate conversion) and report `onHit(region, gesture)`; the dead `onNoteClick("", -1, "")` stub is gone. A separate `onPointerDown`/`onPointerMove`/`onPointerUp` trio implements annotation drag-to-reanchor: a >4px move from a pointerdown on an annotation `data-hit` target upgrades to a drag (translucent ghost `<text>` following the pointer, `setPointerCapture` for reliable tracking), and drop resolves via `resolveAnnotationDropTarget`; `Escape` cancels via a scoped `keydown` listener that only attaches while a drag is in progress. `ScoreCanvas` itself stays a pure renderer — it never calls `setScore`/`setEditorState` directly.
- **`src/App.tsx`**: `handleCanvasHit` (replacing `handleNoteClick`/`handleCanvasClick`) is the single state-dispatch point for every `HitRegion` × gesture combination — single/double click, `Shift+Click` range selection (reusing `resolveNoteSequence` index math, rejecting cross-part with a toast), header click → Score Settings, collapsed-block click/double-click, slur click → `selectedSlurId`, annotation click → select + enter annotation mode (`handleAnnotationRegionHit`, resolving a `CursorPosition` from the annotation's own anchor), lyric click → lyrics mode at that slot/verse (`handleLyricRegionHit`), `↵` marker click → `toggleLineBreak`. A separate `contextMenuTarget` state (`{ partId, measureIndex }`, re-validated through `partById` before every mutation — never a stale object reference) backs the Radix `ContextMenu` wrapping `ScoreCanvas` (`className="contents"` on the trigger so it doesn't disturb the flex layout); its items call the existing M7 mutations directly (`insertMeasureAfterCursor`, `deleteMeasureAtCursor`, `duplicateMeasure`, `collapseMeasures`/`expandMeasures`, `toggleLineBreak`), each behind a `withValidTarget()` re-validation + toast-on-stale-region guard.
- **`src/store/useEditorStore.ts`**: `EditorState.selectedSlurId: string | null` (transient, outside zundo history, like `selectedAnnotationId`). Its clearing rule ("cleared by `Escape`, and by any cursor move, selection change, or mode change") is centralized once in `setEditorState` itself — the reducer compares the incoming patch's `cursorPosition`/`selection`/`mode` against the previous values and auto-clears `selectedSlurId` when any changed and the patch didn't explicitly set it — rather than scattering clear-calls across every keyboard/mouse handler that touches the cursor.
- **`src/model/mutations/selection.ts`**: `removeSlurById(score, slurId)` — the mutation behind mouse slur deletion (filters `score.slurs`, one undo step, never touches notes).
- **`src/model/mutations/annotations.ts`**: `reanchorAnnotation(score, id, { partId, measureIndex, noteId })` — the drag-drop re-anchor mutation (one undo step).
- **`src/model/mutations/parts.ts`**: `reorderParts(score, partId, toIndex)` — splices `score.parts` only; part IDs are stable so `cursorPosition`/`selection`/`activePart`/slurs/annotations/lyrics need no repair (unit-tested in `parts.test.ts`). Replaces the inline splice that used to live directly in `App.tsx`'s `handleVoiceReorder`.
- **`src/hooks/useKeyboardHandler.ts`**: `Delete`/`Backspace` gained a `selectedSlurId` branch (calls `removeSlurById`) placed **before** the existing delete-to-rest path; `Escape` now also clears `selectedSlurId` alongside its existing `mode: "select"` reset. Branch-ordering is unit-tested (`useKeyboardHandler.test.ts`).
- **`components/editor/voice-panel.tsx`**: the previously decorative grip handle is now the functional drag handle — native HTML5 `draggable`/`onDragStart`/`onDragOver`/`onDrop`/`onDragEnd` on each part row (the whole row is `draggable`, not just the grip icon, since HTML5 DnD requires the `draggable` attribute on the element that receives the drag gesture; the grip icon remains the visual/cursor affordance) with a drop-indicator bar and opacity dimming on the dragged row; wired to `reorderParts` via `App.tsx`'s updated `handleVoiceReorder(partId, toIndex)` signature (previously `(fromIndex, toIndex)`).

### Verification notes (M7.5)

- All 24 tasks manually verified in the browser against the live demo score (localhost:5173 — not 5183; that port was never actually bound this session, `netstat` showed the dev server on 5173) via Chrome DevTools MCP tooling, dispatching real `MouseEvent`/`DragEvent`/`KeyboardEvent`s at coordinates computed from a **live re-import of the actual renderer modules** (`await import('/src/renderer/layout.ts')` etc. — Vite serves `.ts` as ES modules directly, so `computeLayout()` could be called with the real persisted score to get exact `LayoutPlan` coordinates rather than guessing pixel positions): single click (cursor + select mode + panel switch), double click (input-mode cursor fill confirmed via `<rect fill>` inspection), `Shift+Click` range selection (highlight-rect count) and its cross-part toast rejection, slur click-select (arc recolors to the selection color) + `Delete` removing only the slur (notes confirmed still rests, not deleted) + `Ctrl+Z` restore, annotation click (panel switches to `ANNOTATION` with the clicked annotation's editor shown), `↵` marker click-removal + undo restore, lyric syllable click (caret rendered in the `#lyrics` group), header click (panel switches to `SCORE SETTINGS`), collapsed-block single click (block-spanning cursor rect, width matching the block) and double-click (block's thick bars disappear — expanded), right-click context menu (`role="menuitem"` items enumerated, `Duplicate measure` executed end-to-end, `Collapse to multi-rest` on a non-rest measure produced the existing reject toast), and voice-panel drag reorder (`DragEvent` sequence with yields between dispatches so React's state updates commit between `dragstart`/`dragover`/`drop`) confirmed via the resulting `score.parts` order + undo restore. Print CSS (`.screen-only` + its `@media print` rule) confirmed still present and unaffected.
- **Testing gotcha worth remembering**: `document.querySelector('svg')` on this page matches the *first* `<svg>` in DOM order, which is a small lucide-react icon in the top bar — **not** the score canvas. Scope any programmatic SVG queries via `document.querySelector('#notes').closest('svg')` (or similar) instead. Cost real time this session chasing a phantom "clicks on the svg root don't dispatch" bug that was actually just the wrong element.
- **Testing gotcha #2**: synthetic `DragEvent`/pointer sequences dispatched back-to-back in the same synchronous script tick can read stale React state (e.g. `dragover`'s handler seeing `draggingPartId` as still `null` from before `dragstart`'s `setState` committed) — insert a `setTimeout(r, ~50ms)` between dispatches when testing multi-step gesture sequences.
- **`pnpm build` and `pnpm test` both clean** (37 vitest tests across 4 files, including the new `hit-testing.test.ts` and `parts.test.ts`).

### Known limitations / deferred (M7.5)

- **Voice-panel drag handle is the whole row, not just the grip icon** — HTML5 `draggable` must live on the element that starts the gesture; restricting it to just the grip icon would need either nesting a separate draggable wrapper or pointer-event-based DnD instead of native HTML5 DnD. Deferred as a minor UX polish item, not a functional gap.
- **Collapse-to-multi-rest via the context menu targets only the single right-clicked measure** (`collapseMeasures(score, measureIndex, 1)`), not an arbitrary multi-measure range — the existing `Ctrl+Shift+M` / toolbar path (driven by `editorState.selection`) remains the way to collapse a wider rest-only range in one action. Extending the context-menu item to respect an active range selection is a natural follow-up if it proves too limited in practice.
- **Annotation drag ghost is a plain translucent `<text>`**, not a full visual clone of the glyph's styling (bold/italic per type) — cosmetic, not functional.

## M7 Implementation Status (m7-layout-editing-conveniences)

**Tasks 1–6 complete and manually verified in-browser. Task 7 (fixture script, manual QA, this doc) is 7.1/7.2/7.3 — all now done. Not yet archived.**

### What was built (M7 — Layout control + editing conveniences)

- **Spec bumped v19 → v20** (`not-angka-editor-spec-v21.md`). §8 M7 row rewritten to the remaining scope (bar numbers/`Shift+←→`/measures-per-row were already shipped in M1/M3/M1); §3.11 "v2" → M7.5 for annotation mouse interactions; §2.7 reworded from per-voice to measure-column collapse (Mode A's aligned barlines make per-voice collapse geometrically impossible); full §3.8 copy/paste/cut/select-all/duplicate-measure semantics written; §3.13/§3.15 get the M7/M7.5 boundary note (keyboard+toolbar in M7, context menu + click-to-remove in M7.5).
- **`src/model/types.ts`**: `ClipboardPayload` + `AnnotationSeed` types added (`schemaVersion: 1`, notes/slurs/annotations/lyrics/tickLength). Original note IDs inside a payload are internal cross-references until `remapIds` gives them fresh ones.
- **`src/model/clipboard.ts`** (NEW): module-level singleton (`setClipboard`/`getClipboard`/`readClipboardForPaste`), deliberately outside the Zustand store so clipboard ops create no undo entries and nothing persists to localStorage. Best-effort mirrors to `navigator.clipboard` as JSON; every deviation (permission denied, foreign/unparseable content, mirror failure) is `console.warn`-logged and toasted via `hooks/use-toast.ts`, never blocking the internal clipboard.
- **`src/model/mutations.ts`** (M7 additions):
  - `noteTicks()` is now tuplet-aware (`durationTicks(duration) * ratio.normal/ratio.actual` when `note.tuplet` is set) — previously tuplet notes were never passed through this path, since regular note entry never produces them; paste can carry tuplet notes copied from existing content, so this had to be fixed for tick math to stay correct.
  - `normalizeSelectionForClipboard`, `buildClipboardPayload`, `remapIds`, `detachNotes` (shared by paste and cut), `pasteAtCursor` (overwrite-from-cursor reusing `placeSequence`, with a new atomic-tuplet-group rejection check — see below), `cutSelection`.
  - `placeSequence` (the shared tick-consume engine used by note/rest/dot entry AND now paste) gained: `consumedNoteIds` in its return (the original target note IDs it overwrote, for paste's target-side cleanup) and a post-distribution validation that rejects (returns the *original* unmutated score + a `"tuplet-split"` warning) if any tuplet group in the inserted sequence would land split across two measures. Regular note-entry callers never pass tuplet notes, so this is a no-op for them.
  - `shiftMeasureIndicesForInsert()` extracted and now used by both `insertMeasureAfterCursor` (which previously did **not** shift `Score.lineBreaks` or `Annotation.measureIndex` — a pre-existing gap, fixed here) and the new `duplicateMeasure`.
  - `duplicateMeasure`, `toggleLineBreak`, `collapseMeasures`/`expandMeasures` (measure-column scope, all-rest-in-every-part precondition, `CollapseRejectReason` for toast feedback), `groupHeadAndSize()` helper + collapsed-block-aware `moveCursor`/`moveToNextMeasure`/`moveToPrevMeasure` (single navigation stop).
  - `noteIdToCursorPosition` is now exported (was already internal; `Ctrl+A` and clipboard code need it).
- **`src/hooks/useKeyboardHandler.ts`**: `Ctrl+C`/`X`/`V` (copy/cut/paste, auto-expand + full-fidelity payload), `Ctrl+A` (select-all in cursor's part), `Ctrl+D` (duplicate measure), `Ctrl+Shift+Enter` (line-break toggle, replacing the old reserved no-op), `Ctrl+Shift+M` (collapse selection / expand block under cursor). A `scoreForEdit()` helper runs before every content-mutating key (pitch/rest entry, dot, delete, accidental/articulation/tie toggles, octave shift) — if the cursor is on a collapsed block it expands first (its own `setScore` call, one undo step) before the edit proceeds (a second undo step).
- **`src/renderer/layout.ts`**: collapsed groups are folded into a single `PrelimMeasure`/`MeasureLayout` entry (`isCollapsedBlock`/`collapsedCount`, fixed `COLLAPSED_BLOCK_WIDTH`) — interior measures produce no entry at all, so `computeInvalidMeasures`, lyric-band detection, and height-budget computation all skip them automatically by construction rather than needing per-site special-casing. Fixed a **latent bug** in `packMeasuresIntoRows`: it checked `lineBreakSet.has(mi)` using the *loop index*, which only ever coincided with `pm.measureIndex` because every prior measure produced exactly one array entry — collapsed blocks break that 1:1 correspondence, so line-break matching now goes through `pmHasForcedBreak()` keyed on `pm.measureIndex` (snapping to the group's first measure when the break falls inside it).
- **`src/renderer/barline-renderer.tsx`**: collapsed-block rendering (thick bar per visible part band + measure-count label above the top part, using the *last* underlying measure's `barlineEnd` for the block's closing barline) and `↵` line-break markers (`.screen-only` CSS class, `text` elements near each flagged measure's start barline).
- **`src/renderer/cursor-renderer.tsx`**: when the cursor's note has no `NoteLayout` (i.e. it's on a collapsed block), a block-spanning cursor rect is drawn instead, using the same part-band geometry as the active-part highlight.
- **`src/index.css`**: `.screen-only { display: none !important }` inside `@media print`, same convention as the existing cursor/selection print exclusions.
- **`src/App.tsx`**: `<Toaster />` mounted (previously imported nowhere in the Vite tree — M5/M6 toasts were silently inert until now); toolbar collapse/expand button wiring mirrors the keyboard handler's `Ctrl+Shift+M` logic.
- **`components/editor/toolbar.tsx`**: collapse/expand button (`collapseState: "collapse" | "expand" | "disabled"`), disabled when there's no rest-only-column selection and the cursor isn't on a block.

### Verification notes (M7)

- A throwaway `tsx` fixture script (not committed) verified: copy/paste round-trips with slurs/annotations/lyrics remapped and no ID collisions across repeated pastes; paste-at-score-end auto-append; a straddling half-note-triplet payload (480 ticks, hand-built since there's no coalesce-to-tuplet mutation yet to drive it end-to-end — see Known limitations) is rejected when it would split across a measure boundary and accepted at a clean boundary; cut leaves rest-filled, tick-complete measures; `duplicateMeasure`'s index/lineBreaks/annotation shift bookkeeping matches `insertMeasureAfterCursor` exactly for the same insertion point.
- Manually verified against the real demo score in the browser (isolated context, so the repo's demo data was untouched): copy/paste of a 4-note quarter-note run across the Soprano→Tenor measure boundary correctly split the lyric syllables (`In`/`do`/`ne`/`sia`) across the two target measures matching where each note landed, with no invalid-measure flag; `Ctrl+D` duplicated a measure column across all 4 parts including a slur, in one undo step; `Ctrl+Shift+Enter` toggled a `↵` marker on/off with the row reflowing each time; collapsing a rest-only column across all 4 parts rendered the thick-bar block with count label and continued bar numbering correctly on the next row, while collapsing a column where any part had real notes correctly rejected with a toast; the cursor treated the collapsed block as a single stop (arrow-right from before it lands once on the block, then again past it) and typing a pitch on the block auto-expanded it first, producing exactly two undo steps (expand, then entry) as designed.
- **Found: copying an arbitrary sub-range of existing eighth/tuplet content can produce a payload whose `tickLength` isn't evenly representable by the rest-duration ladder (quarter/eighth/sixteenth/32nd)** — e.g. a triplet member's effective tick length (`durationTicks × ratio.normal/ratio.actual`) can land on a value like 40 ticks, which `greedyRestFill` can't decompose exactly (40 = one sixteenth (30) + an unrepresentable 10-tick remainder), leaving the target measure's tick sum short and triggering the (correct, pre-existing) M6 invalid-measure flag. This is a data-model granularity limitation shared by the whole tick engine, not specific to paste — DEFAULT_DIVISION=120 was chosen to natively cover eighths/sixteenths/32nds/triplets/quintuplets, but arbitrary tuplet ratios combined with sub-range copies can still produce non-representable remainders. Not fixed in M7 (out of scope — paste behaves exactly as spec'd: measures stay editable, just flagged); worth a follow-up if it proves common in practice.

### Known limitations / deferred (M7)

- **Tasks 7.1 (fixture script) and 7.2 (manual browser verification) were initially deferred** by user request within the same session due to a token-budget concern, then completed later in the same session once the budget was reset — see Verification notes above.
- **No coalesce-to-tuplet mutation exists yet** (the spec's §3.4.1 selection-first `Ctrl+2`–`Ctrl+7` tuplet flow) — tuplets only exist in the demo score's hardcoded fixtures and in the renderer. This predates M7 and isn't part of its scope, but it meant the tuplet-reject-path fixture test had to hand-construct `Note` objects with `tuplet` fields directly rather than driving the real UI flow.
- **Right-click context menu** (insert/delete/duplicate measure, collapse/expand, force/remove line break) and **click-to-remove line-break markers** are M7.5, per the spec's M7/M7.5 boundary.
- **System-clipboard mirror correctness across browser permission states** was not exhaustively tested (would require driving actual OS-level clipboard permission prompts) — the internal clipboard remains the source of truth regardless, per design.

## M6 Implementation Status (m6-multi-voice)

**All tasks complete and archived (2026-07-04).**

### What was built (M6 — Multi-voice hardening)

- **Spec bumped v17 → v18** (since renamed to `not-angka-editor-spec-v19.md` in the post-M6 refinement pass). Shared lyrics (`sharedLyricsWith`, S→A/T→B carrier convention) removed entirely from spec text and code — manual lyric placement under the preferred carrier part achieves the same printed result. §3.1 voice count is now unbounded (defaults S, A, T, B, Dsc., then V6, V7, …); §8 M6 row rewritten to the implemented scope; a new §8 milestone row inserted between M7 and M8 for **mouse editing conveniences** (part drag-and-drop reorder, click-to-select, click-to-place/drag annotations — scope to be specced when that milestone is proposed).
- **`src/model/types.ts`**: `Part.sharedLyricsWith` deleted. Removed from both construction sites in `src/App.tsx` and both demo-score parts.
- **`src/model/mutations.ts`** (M6 additions): `addPart(score) → { score, newPartId }` — clones the measure skeleton (`index`, `barlineEnd`, `keyChange`, `timeSignatureChange`, `collapsed`, `collapseGroupSize`) from `score.parts[0]` for every measure, with fresh rest-filled notes (fresh `makeId()` IDs) built via `createMeasure` against each measure's *effective* time signature (walks `timeSignatureChange` marks from measure 0, not just the score-level default). Naming: first unused of `["S","A","T","B","Dsc."]`, else `V<n>` where `n = existing part count + 1`, bumped past collisions. Color: the matching `--voice-*` CSS var for S/A/T/B, else `var(--primary)`. `removePart(score, partId, editorState) → { score, editorState }` — filters the part, drops its slurs and part-anchored annotations (`partId: null` system annotations untouched), and repairs `cursorPosition`/`activePart` to the nearest surviving visible part (same measure index, note index clamped); clears `selection`/`selectionAnchor` when they belonged to the removed part. No-ops when `partId` is the sole remaining part.
- **`src/App.tsx`**: `handleVoiceAdd`/`handleVoiceRemove` now delegate entirely to `addPart`/`removePart` (pure store plumbing only, no inline part construction/filtering).
- **`src/renderer/layout.ts`**: `computeInvalidMeasures()` (Phase 1b) computes, per `(part, measure)`, whether voice-1 notes sum to the expected tick total (`numerator × 4 × division / denominator`) for the *effective* time signature at that measure (walks `timeSignatureChange` marks even though layout doesn't otherwise render them, so mid-score meter changes never false-positive). Exposed as `LayoutPlan.invalidMeasures: Set<string>` keyed `` `${partId}:${measureIndex}` ``.
- **`src/renderer/barline-renderer.tsx`** (Pass 5): draws a stroke-only orange (`#f59e0b`) rectangle over each flagged part-band region (measure's x-extent, that part's vertical band in the row). Purely a visual flag — never affects layout geometry, and incomplete measures remain fully editable.
- **`src/renderer/cursor-renderer.tsx`** (Pass 7): renders a ~3px-wide colored left-margin bar (`part.color`) spanning `editorState.activePart`'s band in every row. Transient overlay — reserves no layout space, so switching the active part via `↑`/`↓` or the voice panel never reflows the score. Skipped when the active part is hidden or `activePart` is `null`.
- **`src/components/editor/ScoreCanvas.tsx`**: `editorState` prop type widened to include `activePart`; the existing `cursorElements` memo already depended on the whole `editorState` object, so no new memoization wiring was needed for the highlight to update correctly.

### Verification notes (M6)

- Manually verified against the real demo score (via an isolated browser context, so no localStorage state was touched): adding a voice after the measure-index-9 `keyChange: "Db"` correctly inherits the key change and barlines; removing Alto (which carries the `ann-cresc` text annotation) correctly dropped that annotation while system/other-part annotations (`unis.`, `rit.`) survived; adding voices past Dsc. produced `V8` (not `V6`) because the demo score's pre-existing "Soprano"/"Alto" full names plus 5 added abbreviated defaults meant 7 parts existed at that point — `V<n> = part count + 1` is exactly per design, just easy to misread if you assume a from-scratch SATB score.
- **Found: a pre-existing tick-sum bug in `src/model/demo-score.ts`.** Both Soprano's and Alto's measure at array index 9 (the one with `keyChange: "Db"`) summed to 510 ticks, not the 480 a 4/4 measure expects — the last note in each (`s9-8`/`a9-8`) was an `"eighth"` (60 ticks) where the measure's own inline comment implies a `"sixteenth"` (30 ticks) was intended. Existed since M1, invisible until the M6 validation flag caught it. **Fixed in the post-M6 demo-score regeneration** (`s9-8`/`a9-8` are now sixteenths); deliberate invalid measures were added instead (Soprano M15 under-full, Alto M16 over-full) so the flag stays exercised on purpose-built fixtures.
- Synthetic fixture checks (via a throwaway `tsx` script, not committed) confirmed: a complete 4/4 measure is never flagged, an under-full measure is flagged, and a measure under a `timeSignatureChange` to 3/4 whose notes correctly sum to 3 beats is *not* falsely flagged.

### Known limitations / deferred (M6)

- **Part drag-and-drop reorder** — deferred to the new "mouse editing conveniences" milestone (§8, between M7 and M8). `onVoiceReorder` plumbing in `src/App.tsx`/`components/editor/voice-panel.tsx` is unchanged (the grip handle remains decorative).
- **Measure validation is currently unreachable via keyboard note entry alone** — the tick-based entry engine keeps measures complete by construction, so in practice the flag only guards future import/structural-edit paths (or pre-existing data bugs, as found above) rather than everyday editing mistakes.
- **Voice count cap removed** — no upper limit on `addPart`; extremely tall multi-part rows on one A4 page are a pre-existing pagination concern independent of this change.

## M5 Implementation Status (m5-dynamics-annotations)

**All tasks complete. Archive pending.**

### What was built (M5 — Dynamics & annotations)

- **Spec bumped v16 → v17** (`not-angka-editor-spec-v17.md`). §3.11 rewritten to the keyboard-first flow; §2.6 (two annotation bands), §4.3 (`AnnotationType` drops `keyChange`), §4.5 (Pass 10), §4.6 (`mode:"annotation"`, `selectedAnnotationId`), §8 (M5 row) updated. References in `openspec/config.yaml` + this file point at v17.
- **`src/model/types.ts`**: `AnnotationType` is now `"dynamic" | "text" | "modulationCue" | "tempoChange"` (`keyChange` removed). `Measure.keyChange` is unchanged and remains the SSOT for key changes.
- **`src/store/useEditorStore.ts`**: `EditorState` adds `mode:"annotation"`, `selectedAnnotationId: string | null`, and `annotationBand: "system" | "part"` (implementation field — `CursorPosition.partId` cannot be null, so the band that determines `partId:null` vs a part is tracked separately). `UiState` adds `keyChangeDialogOpen` + `keyChangeMeasureIndex`. zundo still partializes on `score` only.
- **`src/model/mutations.ts`** (M5 additions): `createAnnotation`, `upsertDynamic` (replace-or-create at a slot), `updateAnnotation`, `deleteAnnotation`, `findAnnotationAtSlot`, `setMeasureKeyChange` (writes/clears `Measure.keyChange` across all parts; never touches `score.annotations`), `annotationCursorStep` (clamped slot step, reuses `resolveNoteSequence` + `stepInSequence`). IDs use the existing internal `makeId()` — **`uuid()` does not exist** in `lib/utils.ts` despite the M3 note/tasks claiming it; `makeId()` is the real id helper.
- **`src/hooks/useKeyboardHandler.ts`**: `Ctrl+Alt+K` enters annotation mode (sets `panelMode:"annotation"`); `Ctrl+K` opens the key-change dialog (`preventDefault`, `mode !== "lyrics"`); a `mode === "annotation"` branch (placed before lyrics/note-entry) handles `←/→` (slot nav), `↑/↓` (band nav over stack `[system, part0, part1, …]`), `Delete`/`Backspace` (delete selected), `Enter`/`Escape` (exit to select). Uses `e.code === "KeyK"` for layout-independent K detection.
- **`src/renderer/layout.ts`**: `RowLayout` adds `partAnnotationTops: Record<partId, number>` + `systemAnnotationTop: number | null`. A band reserves height ONLY when populated by ≥1 annotation in the row; the system band sits at the row top, per-part bands above each part's notes (first part's band sits below the bar-number/key-change row). The annotation cursor reserves NO space, so entering/exiting annotation mode never reflows the score. `ANNOTATION_FONT_SCALE` exported (shared with the renderer). Note: the measure-layout loop now reads `partBaselines[part.id]` (which folds in the band shift) instead of `partTops + maxAbove`.
- **`src/renderer/annotation-renderer.tsx`** (Pass 10, NEW): `renderAnnotations(plan, score, editorState)`. Left-aligned at the anchor's slot left edge (`noteId` → `NoteLayout.slotX`; `noteId:null` → measure's first slot). Dynamics bold-italic; text/modulationCue italic per `Annotation.italic`; `tempoChange` rendered `♩=`+value (prefix presentation-only). A runtime `RENDERABLE` type-guard skips any legacy `keyChange`-typed annotation in stale persisted data. Draws the selection highlight + the transient cursor (full-width `ALL` guide for the system band; localized caret + part initial for a part band).
- **`src/components/editor/ScoreCanvas.tsx`**: Pass 10 composed after lyrics (`<g id="annotations">`), memoized on `score`/`plan`/relevant `editorState` fields. `renderKeyChangeLabels` stays its own pass.
- **`components/editor/toolbar.tsx`**: dynamics palette (`pp p mp mf f ff sfz`) + a text-annotation group (`T` text, `[ ]` modulationCue, `♩=` tempoChange), enabled only in annotation mode; the mode indicator shows "Annotation Mode". `ToolbarButton` gained a `disabled` prop.
- **`components/editor/properties-panel.tsx`**: `"annotation"` panel mode fleshed out (`AnnotationForm`) — type display, editable value with presets (`cresc.`/`decresc.`/`a tempo`/`rit.`/`unis.`/`div.`), italic toggle, delete; empty-state hint when nothing is selected.
- **`components/editor/key-change-dialog.tsx`** (NEW) + `src/App.tsx` wiring: combined key + `tonicMode` selector; Apply calls `setMeasureKeyChange` (and updates `score.tonicMode` if changed); Remove clears the key change. App holds all annotation handlers (place dynamic, add text, edit value/italic, delete) and computes the annotation slot from `cursorPosition` + `annotationBand`.
- **`src/model/demo-score.ts`**: redundant `ann-key-9` annotation deleted; `{ keyChange:"Db" }` stays on the two index-9 measures.

### Known limitations / deferred (M5)

- **Mouse click-to-place / drag-to-reposition** — deferred to v2 (would add an `xOffset` model field). M5 repositions by re-anchoring via arrow keys.
- **`Ctrl+K` binding** is provisional (browser omnibox; captured via `preventDefault`). `Ctrl+Alt+<letter>` mode entry can collide with AltGr on international layouts — accepted minor risk; the entry guards only on `ctrlKey && altKey`.
- **Densely co-located system annotations** at adjacent slots can visually crowd (no horizontal collision resolution beyond band separation); fine for typical scores.
- **MusicXML export of annotations** (§4.4) is M8.

## M3 Implementation Status (m3-slur-input-renderer)

**All tasks complete. Archive pending.**

### What was built (M3 — Slur input + renderer)

- **`src/model/types.ts`**: Added `selectionAnchor: CursorPosition | null` to the `EditorState` interface.
- **`src/model/mutations.ts`** (M3 additions): `resolveNoteSequence` (ordered note-ID list for a part+voice across all measures); `extendSelection` (moves cursor and recomputes `selection` array from anchor to new cursor); `collapseSelection` (clears anchor + selection to `null`); `toggleSlurOnSelection` (trim-endpoints, remove-if-all-covered, else append new `Slur` to `score.slurs`).
- **`src/hooks/useKeyboardHandler.ts`** (M3 additions): `Shift+←`/`→` wired to `extendSelection`; plain navigation (`←`/`→`/`↑`/`↓`/`Tab`/`Shift+Tab`) collapses selection before moving; pitch entry (`1–7`, `0`) collapses selection before inserting; `Shift+↑`/`Shift+↓` collapse + move to adjacent part (octave shift **reassigned** from `Shift+↑/↓` to `Ctrl+↑/↓` to free up `Shift+arrow` for selection); `Ctrl+Shift+S` calls `toggleSlurOnSelection`.
- **`src/renderer/cursor-renderer.tsx`** (M3 update): renders light selection highlight rects for all notes in `editorState.selection` before the cursor rect, so the cursor note stands out.
- **`src/renderer/slur-renderer.tsx`** (Pass 8): `renderSlurs(plan, score) → ReactElement[]`; resolves start/end `NoteLayout`s and row membership; same-row slurs → single quadratic Bézier above `rowLayout.slurBandTop`; row-split slurs → two clamped arc segments; 3+ row spans → full-width shallow arc on interior rows.
- **`src/renderer/layout.ts`** (M3 update): `slurBandTop` added to `RowLayout`; `computeLayout` iterates `score.slurs` per row, accumulates `aboveStack` for all notes under any slur, adds `SLUR_CLEARANCE_GAP + ARC_STROKE_THICKNESS` to `maxAbove` so `partTops` shift correctly.
- **`src/renderer/note-renderer.tsx`** (M3 update): `renderTieArc` detects cross-row ties via `noteRowIndex(plan, measureIndex)` helper; renders start-row and end-row segments instead of a single diagonal Bézier when endpoints are in different rows.
- **`src/components/editor/ScoreCanvas.tsx`**: Pass 8 (`renderSlurs`) added, wrapped in `useMemo` keyed on `score.slurs` and `plan`.
- **`components/editor/toolbar.tsx`**: Slur button wired to `toggleSlurOnSelection`; active state derived from whether every note in `selection` is inside an existing slur on `activePart`; removed `isSlurActive` local state flag.
- **`lib/utils.ts`**: `uuid()` helper added (used by `toggleSlurOnSelection` for `Slur.id` generation).

### Known limitations carried from M2 (still applies)

Items 1–2, 4–5, 7–9 from the M1 known limitations list remain open. M3 resolved items 3 and 6.

---

## M2 Implementation Status (M2a: Zustand migration + M2b: Keyboard input)

**Both M2a and M2b are complete and archived.**

### What was built (M2a — Zustand migration)

- **`src/store/useEditorStore.ts`**: Zustand store with `score`, `editorState`, `uiState` slices. zundo temporal wrapper partializes on `score` only (limit: 100). `setScore`/`setEditorState`/`setUiState` are the only mutation paths. `useTemporalStore()` exposes `undo`/`redo`/`canUndo`/`canRedo`.
- **Panel migration**: `toolbar.tsx` → canonical `Duration`; `voice-panel.tsx` → `Part[]`; `properties-panel.tsx` → `Score`. `LegacyVoice` and `LegacyScoreSettings` are gone.
- **`src/App.tsx`** replaced all `useState` score/ui fields with store reads; removed all legacy adapters.

### What was built (M2b — Keyboard input)

- **`src/model/factory.ts`**: `createMeasure()` — pre-populates with `numerator` rests of the denominator unit (§3.1). All measure creation paths route through it.
- **`src/model/mutations.ts`**: Pure tick-based entry engine implementing §3.4.1 Cases 1–4. Greedy remainder fill and greedy rest consume with cross-measure/auto-append; whole/half expansion to quarter-plus-dot runs; dot insertion; delete-to-rest; navigation; measure insert/delete; accidental/articulation/tie/octave toggles.
- **`src/renderer/cursor-renderer.tsx`** (Pass 7): cursor rect over the active `NoteLayout` bounding box. Filled highlight in input mode; outline in select mode.
- **`src/hooks/useKeyboardHandler.ts`**: Global keydown handler — pitch entry (`1–7`, `0`), duration shortcuts (`Shift+1–6`; accepts both US symbol keys `!@#$%^` and digit+shift for cross-layout compatibility), octave (`Ctrl+↑/↓`; `Shift+↑/↓` was reassigned in M3), accidentals (`Shift+S`/`Shift+F`/`N` plus `/` and `\` quick aliases), articulations (`Shift+A/D/E`), dot/tie (`.`/`-`), navigation, measure ops, undo/redo, M7 no-ops, Space consumed, `?` opens modal.
- **`useEditorStore.ts`** (M2b additions): localStorage auto-save (2s debounce, key `not-angka-score-v1`); hydration from localStorage on store creation (loaded score is baseline, not an undo step); undo/redo wired via `useTemporalStore`.

### Known limitations carried from M1 (still applies)

Items 1–9 from the M1 known limitations list remain open. M2 did not address them.

---

## M1 Implementation Status (m1-data-model-renderer)

**All tasks complete and archived.**

### What was built
- **Vite migration**: `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/main.tsx`, `src/index.css`, `src/App.tsx`. The `@` alias maps to the project root (not `src/`), which keeps all existing `@/components/editor/...` imports working without changes.
- **Canonical data model**: `src/model/` — complete type system, constants, key mapping, validation, demo score.
- **Demo score**: 15 measures × 2 parts (Soprano + Alto). Exercises all 5 tuplet types, all accidentals, all articulations, all barline types, double-dotted notes, half-note triplets (only legal use of `duration: "half"`), thirtysecond notes, lyric extend on a dot slot, key change to Db at M9.
- **Layout engine** (`src/renderer/layout.ts`): TickSlot grid, LCM-based `computeDivision()`, row packing with hard-cap + width-overflow triggers, `assertTickAlignment()` smoke test.
- **Note renderer** (`src/renderer/note-renderer.tsx`): numerals, octave dots, accidental slash lines, dot circles, tie arcs, `MeasureOverlineData[]` output for next pass. Articulations are NOT rendered here — deferred to Pass 4.
- **Overline renderer** (`src/renderer/overline-renderer.tsx`): beat-group formation (Rule 1 beat boundary + Rule 2 tuplets), top-down stacking, primary/secondary overlines, tuplet brackets with numeral. Also returns `articulationAnchors: Map<string, number>` (noteId → top of overline/bracket y).
- **Articulation renderer** (`src/renderer/articulation-renderer.tsx`): accent `>`, staccato dot, fermata `𝄐` rendered above overline anchors from Pass 3. Separate pass ensures articulations always appear above overlines in SVG DOM order.
- **Barline renderer** (`src/renderer/barline-renderer.tsx`): all 5 barline types, bar number boxes per row. Barlines span `partTops[firstPartId]` to `rowContentBottom`.
- **Header renderer** (`src/renderer/header-renderer.tsx`): title/subtitle/composer/lyricist/arranger, key+time+tempo line, footer, inline key change labels using `formatKeyLabel()`.
- **ScoreCanvas** (`src/components/editor/ScoreCanvas.tsx`): wires all 6 passes with `useMemo`, fixed 794px A4 canvas width (no ResizeObserver), DEV-mode `assertTickAlignment` on every layout.
- **Dynamic row heights** (`src/renderer/layout.ts`): row height is now computed per-row from actual note content (numeral cap + octave dots + overlines + tuplet bracket + articulations above baseline; descenders + octave dots below). `NoteLayout.topY` and `RowLayout.rowContentBottom` added. `numeralCapH()` and `noteVisualTopY()` are now exported from `layout.ts` for use by all renderer passes.

### Known limitations in the M1 implementation

These are **not bugs** — they are deliberate simplifications for M1 that M2+ should address:

1. **Lyric rendering** is layout-only in M1. The layout engine correctly widens dot/note slots to fit syllable text widths, but the actual syllable text is not rendered as SVG text elements. Full lyric rendering (syllable text below notes, hyphen connectors, extend lines) is M4.

2. **Annotation rendering** — ✅ **Implemented in M5.** `src/renderer/annotation-renderer.tsx` (Pass 10) renders `dynamic`/`text`/`modulationCue`/`tempoChange` in the system + per-part bands; keyboard-first `annotation` mode (`Ctrl+Alt+K`) creates/edits/deletes them. See the M5 status section below.

3. **Slur arcs** — ✅ **Implemented in M3.** `src/renderer/slur-renderer.tsx` (Pass 8): same-row Bézier arcs above `slurBandTop`; row-split arcs clamped to content edges. Layout reserves `slurBandTop` per row. Archived in `openspec/changes/archive/2026-06-20-m3-slur-input-renderer/`.

4. **Measure stretching / justification** is not implemented. Measures are left-aligned without stretching to fill row width. Notes in dense measures may look cramped on wide canvases.

5. **Voice 2+ rendering**: The layout only creates TickSlots from voice-1 notes (per spec §M1). Voice 2+ notes piggyback on voice-1 slots. There is no visual separation of voices within a part row.

6. **Selected-note highlight** — ✅ **Implemented in M3.** `renderCursor` (Pass 7) now renders light selection highlight rects over each note in `editorState.selection`, with the cursor note rendered on top in its distinct style.

7. **`onNoteClick` is a no-op** in M1 per spec. Click events on the SVG do nothing meaningful.

8. **Collapse groups** (`Measure.collapsed`, `Measure.collapseGroupSize`) are stored in the model but not rendered. Always treated as uncollapsed.

9. **Time signature change** mid-score (`Measure.timeSignatureChange`) is stored in the model but the layout engine uses the score-level `timeSignature` for all beat boundary calculations.

10. **Visual renderer refinements** — the five items identified in the post-M1 spot-check (dot slot width, overline endpoints, measure padding, repeat barline spacing, natural accidental position) are **implemented and archived** in `openspec/changes/archive/2026-06-01-renderer-visual-refinements/`.

11. **Articulation render order** — ✅ **Fixed.** Articulations are now rendered in a dedicated Pass 4 (`articulation-renderer.tsx`), after overlines in SVG DOM order. `NoteLayout.topY` (exported from `layout.ts`) accounts for octave dots. Anchors flow from `renderOverlines()` via `articulationAnchors: Map<string, number>`. Archived in `openspec/changes/archive/2026-06-01-articulation-render-pass/`.

### Past mistakes (for future sessions to avoid)

1. **`tsconfig.json` Write tool failure** — The `Write` tool requires an explicit prior `Read` call in the same session. If a file was only loaded via system-reminder (pre-loaded context), the Write tool still fails with "File has not been read yet." Workaround: use `Bash` with a heredoc, or call `Read` explicitly first.

2. **`@tailwindcss/postcss` vs `@tailwindcss/vite`** — Tailwind CSS v4 uses the Vite plugin, not PostCSS. The project had a stale `postcss.config.mjs` that referenced `@tailwindcss/postcss` (not installed). This caused `pnpm build` to fail with a PostCSS loading error. Fix: delete `postcss.config.mjs`. The `@tailwindcss/vite` plugin in `vite.config.ts` handles CSS.

3. **`import.meta.env` requires `"types": ["vite/client"]`** — Without this in `tsconfig.json`, TypeScript reports "Property 'env' does not exist on type 'ImportMeta'". Added `"types": ["vite/client"]` to fix it.

4. **`React.ReactElement.props` is typed as `unknown`** — Tried to access `.props.x` on a `React.ReactElement` for the selection highlight. TypeScript (strict mode) rejects this. Solution: don't access props of opaque ReactElements — instead pass data alongside the element, or use a wrapper component.

5. **Dynamic `await import(...)` inside a sync function** — An early draft of `renderKeyChangeLabels` in `header-renderer.tsx` accidentally used `await import(...)` inside a non-async function. Fix: use static import at the top of the file.

6. **Context limit mid-implementation** — The previous session ran out of context while designing `demo-score.ts`. The entire structural plan (15 measures, note IDs, tick calculations, tuplet cases) was worked out but not yet written when context was lost. The plan was preserved in the session summary and successfully recovered. Lesson: for large files with pre-planned content, write the file early in the session before spending time on planning.

7. **Known spec/code gaps in renderer interfaces (do not silently propagate)** — The archived `openspec/specs/overline-algorithm/spec.md` describes a `NoteLayout` interface that diverges from the actual code type `OverlineNoteInfo` in `src/renderer/note-renderer.tsx` in several ways:
   - Spec field `width` → code field `slotWidth`
   - Spec field `y` (top of elements) → code field `topY`
   - Spec has `partId` and `measureIndex` on `NoteLayout` — in code these live on the parent structs (`PartOverlineData` and `MeasureOverlineData` respectively), not on `OverlineNoteInfo`
   - Code has `slotX` (slot left edge) — absent from spec
   - `MeasureOverlineData.parts` in spec is `Record<string, NoteLayout[]>` but in code it is `PartOverlineData[]` (an array with `partId` on each element)
   - Code `MeasureOverlineData` has extra fields not in spec: `rowIndex`, `timeSignature`, `partTops`, `voiceRowHeight`
   When writing new delta specs that touch these interfaces, match the **code** field names. Do not rename them back to the archived spec names.

8. **`nl.x`/`nl.y`/`fs` abbreviations in main archived spec** — `openspec/specs/score-renderer/spec.md` still uses `nl.x`, `nl.y` (in the accidental description). These are stale abbreviations; per the naming convention, they should be `noteLayout.x`, `noteLayout.y`. Do not copy these abbreviated names into new delta specs. A future housekeeping pass can clean up the main spec.

## Data Model Key Invariants

These invariants exist in the TypeScript model and must be respected:

- `Duration = "whole" | "half" | "quarter" | "eighth" | "sixteenth" | "thirtysecond"` — **all 6 values**. But `"whole"` and `"half"` are **only valid when `Note.tuplet !== null`**. The `assertNonTupletDurationValid()` function enforces this.
- `Note.type = "note" | "rest" | "dot"` — a "dot" is an **independent Note object** with its own `duration`. There is **no `Note.dotted` boolean** anywhere.
- `Note.tuplet` has only `{ position, ratio: { actual, normal } }` — **no `type` enum field** on the tuplet object.
- `Score.parts: Part[]` — **not `voices`**. The word "voice" in M1 code means `Note.voice: number` (1-based, for polyphony within a part row), not a `Part`.
- `DEFAULT_DIVISION = 120` (= 2³×3×5). Tick duration per note: `4 × division / denominator(duration)`. LCM of division and all tuplet `ratio.actual` values gives the per-measure division.

## Out of Scope for v1

Audio playback, Mode B (two voices per row), hairpin graphics, cloud sync, mobile/touch, MIDI import. See spec §6.

## Spec Writing Guidelines

When editing or creating specification documents (`*-spec-*.md`, algorithm specs, etc.):

- **Never remove existing scenarios** unless the scenario is clearly obsolete or you have strong, documented reasoning. If a requirement changes, update the scenario to reflect the new behaviour rather than deleting it.
- **Preserve verbosity level.** The existing level of detail in a spec is intentional. Do not compress multi-sentence explanations into single lines, and do not expand terse bullet points into paragraphs. Match the surrounding prose style exactly.
- **Use bullet points** for multi-part conditions or outcomes. Do not concatenate separate conditions or actions onto a single line with semicolons.
- **Specs are human-readable documents.** Write for a reviewer who has not seen the code. Terms must be defined or referenced before use. Avoid unexplained jargon.
- **Read the full existing spec before making any changes.** Partial rewrites that silently contradict or remove established decisions are worse than no changes at all.

## Spec Refinement Phase Workflow

The user signals "spec refinement phase" when they are iterating on specifications (typically working under `openspec/` and on the active product spec file like `not-angka-editor-spec-v*.md`). The phrase covers spec creation, revision, and review — anything where the deliverable is updated spec text rather than implementation code.

When and only when the user is in spec refinement phase, both rules below apply for every change in that turn:

1. **Default to editing existing spec files. Create new files only when the change genuinely warrants it.** Most refinement turns are iteration on a spec/feature that has already been proposed and is not yet implemented — in that case, the user's feedback is an edit to the existing artifacts (`openspec/changes/<change>/proposal.md`, `design.md`, `tasks.md`, the capability specs under `specs/`, and the active product spec). Do **not** spawn new `.md` files for what is plainly a refinement of an existing one. Exceptions where creating new files IS appropriate:
   - The user introduces a **distinct new feature/capability** that does not fit any existing change folder. A new OpenSpec change folder is the right home.
   - A modification is so large in scope that splitting it from the original change makes the work tractable. Use judgment, and surface this judgment in the response so the user can confirm.
   - The OpenSpec skill (e.g. `openspec-propose`, `opsx:propose`) is being invoked; those skills already encode the change-vs-refinement decision and may legitimately scaffold new structure.

   Auxiliary touch-ups to non-spec files (`CLAUDE.md`, `openspec/config.yaml`) are allowed when they would otherwise drift out of sync with the spec edits.

2. **Bump the product spec version on every refinement turn.** Rename the active product spec file (e.g. `not-angka-editor-spec-vN.md` → `vN+1.md`) using `git mv`, increment the `Version:` header (e.g. `0.N` → `0.(N+1)`), update `Last updated:` to today, and refresh the closing footer (`— End of Specification vX.Y —`). Update any references that pointed at the old filename (`openspec/config.yaml`, this `CLAUDE.md`, etc.). Do this even for small refinements — the version bump is the audit trail.

These rules **only apply during spec refinement phase**. Outside that phase (implementation, debugging, exploration), creating new files is fine and the spec version should not move.
