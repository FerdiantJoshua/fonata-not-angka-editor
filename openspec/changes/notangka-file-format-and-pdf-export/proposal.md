## Why

There is no way to get a score out of the browser. The File menu's Open / Save / Export items are no-op stubs (`src/App.tsx:667-672`), scores live only in one browser's localStorage, and the documented workaround is a DevTools console copy/paste (`export-import-data-manually.md`). A user who clears site data, switches machines, or wants to hand a score to someone else loses the work.

This is M8 change 1 of 2. It delivers the `.notangka` file format (spec §3.18) and PDF export (§3.20). MusicXML round-trip (§3.19, §4.4) follows as a separate change, deliberately sequenced second so its design can build on the real envelope shape rather than a guess.

## What Changes

- **`.notangka` file format** — an envelope `{ format, version, score, exportPrefs, savedAt }`, written via anchor download and read via `<input type="file">`. Save is therefore always "Save As"; there is no silent overwrite.
- **Tolerant open** — three accepted input shapes: the envelope, a bare `Score` (what localStorage holds today), and the `{"not-angka-score-v1": "…"}` dump shape produced by the manual workaround.
- **Two-tier failure model** — unparseable JSON or an unrecognised shape is a hard reject; a file that parses but fails Zod validation warns, lists the offending fields, and offers to load anyway.
- **Version gate + migration machinery** — chain resolution and a "created with a newer version of the editor" error path, wired to `CURRENT_VERSION`. The registry ships **empty**: `1.0` → `1.1` is additive (§3.18 MINOR rule), so no `Migration` object is needed.
- **Single hydration path** — localStorage load runs the same parse/validate/migrate pipeline as file open, so the two cannot drift.
- **Filename and dirty tracking** — a real `currentFilename` and `isDirty` replace the faked `score.title` in the top bar; New Score and Open prompt before discarding unsaved work. **Recent files deferred.**
- **PDF export** — a print stylesheet (hide chrome, honour page breaks) plus the §3.20 settings dialog: page size, margins, font size, measures-per-row, bar numbers on/off. Settings persist into the score.
- **`ScoreDisplaySettings` gains `pageSize` and `showBarNumbers`**; `CURRENT_VERSION` moves to `"1.1"`. Additive, so old files load unchanged.
- **`exportPrefs`** is reserved in the envelope now (defaulted, unused) so change 2 can persist the MusicXML register anchor without a second format revision.
- `sample/*.json` are converted to real `.notangka` files. `export-import-data-manually.md` is **kept** as a fallback reference.

## Non-Goals

- MusicXML import or export of any kind — change 2.
- `.mxl` (zipped MusicXML) — deferred to a later milestone.
- Recent-files list (§3.18). Browser security still forces a picker on re-open, so the list would be a reminder, not a shortcut.
- File System Access API (silent overwrite, retained file handles) — Chromium-only.
- A PDF library (jsPDF/PDFKit) or server-side rendering. v1 is the browser Print API, per §3.20.
- Cloud sync, autosave to disk.

## Capabilities

### New Capabilities

- `file-io`: `.notangka` envelope format, the three accepted input shapes, the two-tier failure model, version gating and migration machinery, filename and dirty-state tracking, and the save/open user flows.
- `print-export`: print stylesheet behaviour and the print-settings dialog, including WYSIWYG parity between screen and print.

### Modified Capabilities

- `score-persistence`: localStorage hydration and autosave now run through the `file-io` pipeline instead of a bare `JSON.parse`; `normalizeKeyChange` moves behind it as a legacy pre-pass.
- `score-data-model`: `ScoreDisplaySettings` gains `pageSize` and `showBarNumbers`; `CURRENT_VERSION` becomes `"1.1"` and the MINOR-bump rule gets an executable consequence.
- `score-renderer`: bar numbers become conditional on `showBarNumbers` — the barline pass currently always draws them.

## Impact

**New:** `src/io/` — envelope serializer/parser, Zod score schema, migration registry.

**Modified:** `src/store/useEditorStore.ts` (hydration path, `UiState` gains filename/dirty/dialog flags), `src/App.tsx` (five stub handlers), `components/editor/top-bar.tsx` (filename display, modified marker), `src/renderer/barline-renderer.tsx` (`showBarNumbers`), `src/model/types.ts` + `constants.ts`, `src/index.css` (print stylesheet), `src/hooks/useKeyboardHandler.ts` (`Ctrl+S`, `Ctrl+O`).

**New UI:** print-settings dialog, unsaved-changes prompt, validation-warning dialog.

**Dependencies:** none added — `zod` is already present.

**Spec:** §3.18, §3.20, §4.3 and §7.5 change, so `not-angka-editor-spec-v25.md` → `v26` per the CLAUDE.md spec-refinement workflow, with `openspec/config.yaml` and `CLAUDE.md` references updated alongside. Resolves open questions A1/A2/A4/A5/A6 and E1/E3 from `openspec/explore/2026-08-23-m8-import-export.md`; introduces none.
