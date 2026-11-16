# Proposal: Chord symbols, rehearsal marks, arranger credit cleanup

## Why

Arrangers write chord names above the not angka line and mark sections (A, B, C) for rehearsal. Fonata has neither today. Separately, the header forces an `Arr. ` prefix on the arranger and draws it smaller than the composer, which blocks credits like `SATB by ...` (§3.1). Explored in `openspec/explore/2026-11-15-chords-rehearsal-credits.md`.

## What Changes

- **Chord symbols (new):**
  - One score-wide chord line, `Score.chords`. Each chord is anchored by measure plus a fixed-unit tick, never by a note.
  - A slot is any tick where a visible part starts a note, dot or rest, or that already holds a chord.
  - New **Chord Mode** (`Ctrl+Alt+C`): only `Space` saves and advances. `-` and `_` are typed as text.
  - Ranges, delete and copy / cut / paste work like lyrics mode.
  - Drawn above each row's top part, between the system annotations and the top part's own annotations.
  - `b` / `#` are shown as flat / sharp signs.
  - New score-wide `showChords` switch (default on).
- **Rehearsal marks (new):**
  - Annotation type `"rehearsal"`, measure-anchored, 1–4 characters, bold, boxed.
  - Sits in the row's topmost band, right of the measure's left barline.
  - Added from the annotation toolbar. Its text is suggested from the previous mark.
- **Collapse:** refused when a rehearsal mark is inside the range (after its first measure) or when the range holds chords. The message tells the user to collapse each side separately.
- **Arranger:**
  - No automatic `Arr. ` prefix.
  - Same font size as the composer.
  - **BREAKING (accepted):** old files lose the prefix, with no migration.
- **Help and toolbar:** five mode buttons. The shortcuts reference gets a Chord row and a Chords section.
- Format `3.7` → `3.8` (MINOR).

## Capabilities

### New Capabilities

- `chord-symbols`: chord data, slots, Chord Mode input, clipboard, show/hide, rendering.
- `rehearsal-marks`: the rehearsal annotation, toolbar creation, text rules and suggestion, top band, boxed drawing.

### Modified Capabilities

- `score-data-model`: `"rehearsal"` type, `Score.chords` with a chord tick unit derived from the shared constants, `showChords`, tuplet size limit 2–11, version `3.8`.
- `file-io`: pre-3.8 defaults; chord, rehearsal and tuplet-size (2–11) validation.
- `score-renderer`: band stack order; credits without prefix, one font size.
- `editor-state-management`: `"chord"` mode, chord cursor tick, draft, range anchor; five toolbar mode buttons.
- `keyboard-input`: `Ctrl+Alt+C`, Chord Mode keymap, shortcuts reference.
- `multi-rest-collapse`: precondition rejects rehearsal marks inside the range and chords.

Spec sections touched: §3.1, §3.8, §3.11, §3.15, §3.18, §4.3, §4.4 (MusicXML mapping, documentation only), §4.5, §5.3. No §7 open questions are resolved or introduced.

## Non-goals

- MusicXML import/export of chords or rehearsal marks.
- Chord grammar parsing, transposition or validation.
- Per-part chord lines.
- Dragging chords or rehearsal marks.
- Auto-renumbering rehearsal marks.
- A rehearsal-mark shortcut.
- Restoring `Arr. ` in old files.

## Impact

- Model: `types.ts`, `constants.ts`, new `mutations/chords.ts`, `annotations.ts`, `measure-ops.ts`, `modes.ts`, `navigation.ts`, `clipboard-ops.ts`, the demo score and its sample.
- IO: `score-schema.ts`.
- Renderer: `layout.ts`, `header-renderer.tsx`, `annotation-renderer.tsx`, new `chord-renderer.tsx`, `hit-testing.ts`, `ScoreCanvas.tsx`.
- Editor: `useEditorStore.ts`, `useKeyboardHandler.ts`, `App.tsx`, `toolbar.tsx`, `properties-panel.tsx`, `keyboard-shortcuts-modal.tsx`.
- Docs: `fonata-spec-v34.md`, `CLAUDE.md`.
