# Proposal: m7-layout-editing-conveniences

## Why

M7 ("Layout control + editing conveniences", spec §8) is the last v1 editing milestone before mouse UX (M7.5) and export (M8). Exploration (`openspec/explore/2026-07-04-m7-layout-editing-and-m75-mouse.md`, 15 recorded decisions) found that several items listed in the §8 M7 row already shipped (bar numbers in M1, `Shift+←/→` selection in M3, measures-per-row setting, layout-side line breaks), while the genuinely missing pieces — clipboard editing, duplicate measure, select-all, the line-break command, and multi-rest collapse — have either zero behavioral spec or model fields that have never been rendered (`Measure.collapsed` since M1).

## What Changes

- **Clipboard editing (spec §3.8):** `Ctrl+C`/`Ctrl+X`/`Ctrl+V` on the note selection. Copy auto-expands the range to whole tuplet groups and note+dot runs; the payload is full-fidelity (notes with all properties, fully-inside slurs, anchored annotations, lyric syllables). Paste overwrites from the cursor via the existing greedy tick-consume entry rules (crosses measures, auto-appends), remapping payload note IDs and cleaning up target-side slurs/annotations/lyrics on consumed notes. Cut = copy + delete-to-rest, one undo step. Internal clipboard is the source of truth, mirrored best-effort to the system clipboard as JSON with logging/toast on deviation.
- **`Ctrl+A`** selects all notes in the cursor's part (extends the M3 contiguous-range selection model).
- **`Ctrl+D` duplicate measure:** duplicates the cursor's measure column across all parts, inserted after it — notes (fresh IDs), `barlineEnd`, lyrics, fully-inside slurs, and anchored annotations; never `keyChange`/`timeSignatureChange`.
- **Manual line break command (spec §3.13):** `Ctrl+Shift+Enter` toggles an entry in `Score.lineBreaks` before the cursor measure (layout already consumes it); a small marker icon renders on measures with a forced break.
- **Multi-rest collapse/expand (spec §3.15):** measure-column scope — allowed only when the selected range is all-rests in every part. Sets `Measure.collapsed`/`collapseGroupSize` (model fields exist, unrendered since M1). Renders as a thick horizontal bar with the measure count above; single navigation stop; content edits auto-expand. Command via toolbar button + keyboard shortcut (context-menu path is M7.5).
- **Spec refinement v19 → v20:** fixes the 6 inconsistencies documented in the exploration file (stale §8 M7 row, §3.11 "v2" → M7.5 annotation-mouse references, §2 per-voice → measure-column collapse wording, full copy/paste semantics in §3.8, §5.2 mouse-interaction clarifications, M7/M7.5 boundary for §3.15's right-click).

## Capabilities

### New Capabilities

- `clipboard-editing`: clipboard payload format, copy auto-expansion, overwrite-paste semantics, cut, select-all, duplicate-measure, internal + system-clipboard mirror behavior.
- `multi-rest-collapse`: collapse/expand commands, all-rest column precondition, collapsed-block rendering, cursor navigation and auto-expand-on-edit.
- `layout-control`: manual line-break toggle command and line-break marker rendering (layout-side consumption of `Score.lineBreaks` already exists and is unchanged).

### Modified Capabilities

- `keyboard-input`: new shortcuts `Ctrl+C`/`V`/`X`, `Ctrl+A`, `Ctrl+D`, `Ctrl+Shift+Enter`, collapse/expand shortcut.
- `score-mutations`: new pure mutations — `copySelection`, `pasteAtCursor`, `cutSelection`, `duplicateMeasure`, `toggleLineBreak`, `collapseMeasures`, `expandMeasures`.
- `score-renderer`: line-break marker pass addition; collapsed multi-rest block rendering replacing the hidden measures' slots.
- `editor-state-management`: select-all selection state; collapsed-block single-stop cursor navigation.

## Non-Goals

- All mouse-driven UX — hit testing, click-to-select, context menu, annotation drag, voice-panel drag reorder (M7.5).
- Marquee drag-select (post-v1) and free-pixel annotation `xOffset` (v2).
- MusicXML export of line breaks / multi-rests (M8; mappings already specced in §4.4).
- Robust cross-application system-clipboard interop — the mirror is best-effort by design.

## Impact

- `src/model/mutations.ts` (new mutations + ID-remap helper shared by paste and duplicate), `src/model/types.ts` (clipboard payload type; no `Score` schema change expected), `src/hooks/useKeyboardHandler.ts`, `src/renderer/layout.ts` (collapsed-group slot suppression), new render logic in `barline-renderer.tsx`/`ScoreCanvas.tsx`, `components/editor/toolbar.tsx` (collapse button), `src/store/useEditorStore.ts` (clipboard slice, excluded from zundo).
- Spec file rename `not-angka-editor-spec-v19.md` → `-v20.md` + reference updates (`openspec/config.yaml`, `CLAUDE.md`).
