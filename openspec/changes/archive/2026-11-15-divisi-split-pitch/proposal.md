# Proposal

## Why

A part sometimes splits for a beat or two (Soprano → S1 + S2) while rhythm and words stay the same. Today that needs extra parts hidden row by row, as in `sample/How Can I Keep from Singing.fonata`. This change lets one note carry stacked split pitches ("divisi"). Exploration: `openspec/explore/2026-11-14-notation-polish-and-divisi.md`.

## What Changes

1. **Split pitches on a note.** A pitched note can carry up to **2 extra pitches**, giving up to 3 **voice lines** (line 1 = the note's own pitch). Each extra pitch has its own numeral, octave and accidental. Duration, tuplet, tie, slurs, articulations and lyrics come from the note. (§4.3)
2. **Stacked rendering.** Split pitches stack around the part's baseline (§2.6, §4.5 Passes 1, 2, 3, 7, 8):
   - 2 lines: half a line above and half a line below.
   - 3 lines: one line above, on the baseline, one line below.
   - Unsplit notes stay on the baseline.
   - Overlines are drawn once, above the top numeral.
   - The part band grows only in rows that contain a split.
3. **Editing.** The cursor gains a voice line. (§3.4, §3.8, §3.9)
   - `Alt+↓` / `Alt+↑` move along the stack.
   - A new toolbar control between Natural and Accent picks the line. Note Properties shows the same.
   - Clicking a stacked numeral selects that line.
   - On line 2 or 3, `1`–`7` set that pitch in place, octave and accidental keys act on it, and `Delete` removes it.
4. **File format 3.6 → 3.7**, additive: optional `Note.divisi`. (§3.18, §4.3)
5. **MusicXML mapping recorded.** A divisi note is a chord. The mapping is written into §4.4 so future export / import round-trips. No MusicXML code is added.

No **BREAKING** changes. `Note.voice` is untouched and stays reserved for independent voices.

## Capabilities

### New Capabilities

- `divisi`: split pitches on a note. Covers voice lines and their limits, the cursor's voice line, entry and removal, the toolbar and panel controls, and mouse selection.

### Modified Capabilities

- `score-data-model`: optional `Note.divisi`; format version `3.7`.
- `file-io`: files before 3.7 load with no split pitches; divisi is validated on load.
- `score-renderer`: stacked layout and drawing of split pitches; per-row band growth.
- `canvas-hit-testing`: a note hit reports which voice line was clicked.
- `keyboard-input`: `Alt+↑/↓` voice-line keys and line-aware pitch keys.

## Non-goals

- Independent rhythms per voice. `Note.voice` stays dormant.
- A rest, a dot or a different duration on a split line.
- Separate lyrics, slurs, ties or articulations per line.
- More than 3 lines.
- Mode B (two parts per row, §2.6).
- MusicXML export or import code.
- Batch edits over a range of split lines.
- Converting the sample's `S & A` / `S` / `A` parts automatically.

## Spec impact

- Updates `fonata-spec-v34.md` §2.6, §3.4, §3.8, §3.9, §3.18, §4.3, §4.4, §4.5, §5.3.
- §4.3's terminology note gains: "divisi is not `Note.voice`".
- Resolves the implicit open question "how does a part split briefly without new parts". Introduces none.
- **Order:** `notation-polish-batch` must be implemented and archived first. This change builds on format `3.6`.

## Impact

- **Model / IO:** `types.ts`, new `mutations/divisi.ts`, entry / delete paths that turn a note into a rest, `score-schema.ts`, `constants.ts`.
- **Renderer:** `layout.ts` (`NoteLayout`, band budgets), `note-renderer.tsx`, `cursor-renderer.tsx`, `slur-renderer.tsx`, `hit-testing.ts`.
- **State / input:** `useEditorStore.ts` (`cursorVoiceLine`), `useKeyboardHandler.ts`, `src/App.tsx`.
- **UI:** `toolbar.tsx`, `properties-panel.tsx`, `keyboard-shortcuts-modal.tsx`.
- **Fixtures / docs:** `demo-score.ts` + `sample/demo-score-sample.json`, `fonata-spec-v34.md`, `CLAUDE.md`, `decision-history.md`.
- No new dependencies.
