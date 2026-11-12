# Tasks

Run `pnpm test` and `pnpm exec tsc -b` after every task. "Type-check" below means the latter. Groups 3, 7 and 8 don't depend on the lyric groups and can be done in any order after group 1.

**Browser checks.** Assume the dev server is already running at `http://localhost:5173` and use it. If it isn't reachable, start the `vite-dev` config from `.claude/launch.json`, which serves on port **5180**. After every source edit, reload the page before checking anything (CLAUDE.md past mistake 7). Scope DOM queries to the score SVG via `#notes` (past mistake 8).

**Product spec (`fonata-spec-v33.md`).** Every group below updates the sections its own work changes. Group 9 cross-checks them all. No version bump: this is implementation, not a spec-refinement turn (CLAUDE.md, Spec Refinement Phase Workflow). Sections touched in total:

- §3.8 Navigation & Editing: range delete, lyric clipboard, `B`
- §3.9 Toolbar: mode buttons
- §3.10 Lyrics Input: range selection, range clear, copy/paste, lyric size
- §3.12 Bar Numbers: box placement
- §3.18 Save & File Management: v3.3 note
- §4.3 Data Model: `ScoreDisplaySettings.lyricFontSize`
- §4.5 Rendering Architecture: lyric band scaling, band-stack order, box placement, lyric highlight
- §5.1 Application Shell: toolbar mode buttons
- §5.3 Keyboard Shortcut Reference: `B`, lyrics-mode `Shift+←/→`, `Delete`, `Ctrl+C/X/V`
- §8 Build Milestones: a row for this change

## 1. Lyric font size: data model and format (v3.3)

- [x] 1.1 Add `lyricFontSize: number | null` to `ScoreDisplaySettings` in `src/model/types.ts`. Add `lyricFontSize: z.number().nullable().default(null)` to `displaySettingsSchema` in `src/io/score-schema.ts`. Bump `CURRENT_VERSION` to `"3.3"`. Set `null` in `createNewScore`, `src/model/demo-score.ts` and `sample/demo-score-sample.json` (keep both in sync). Verify: a schema test loads a 3.2 file and gets `lyricFontSize: null`, a round-trip test preserves `lyricFontSize: 14`, and the samples/round-trip tests in `src/io/` pass.
- [x] 1.2 Move `LYRIC_FONT_SCALE` (0.82) from `lyric-renderer.tsx` to `src/model/constants.ts`. Add `resolveLyricFontSize(displaySettings)` (D1) to the model barrel. Verify with a unit test: `null` at `fontSize` 16 → 13.12, `null` at 20 → 16.4, `14` at 20 → 14.
- [x] 1.3 Update `fonata-spec-v33.md`: §4.3 `ScoreDisplaySettings` gains `lyricFontSize` with its `null` meaning, and §3.18 gets a v3.3 versioning note. Verify by reading the §4.3 block against `types.ts`.

## 2. Lyric font size: layout, rendering and the panel control

- [x] 2.1 §4.5 Pass 1 (`layout.ts`): add named constants `LYRIC_LINE_H_RATIO` / `LYRIC_FIRST_BASELINE_GAP_RATIO`, derived from today's px values at the 13.12px reference size. Compute verse line height and first-baseline gap as `max(today's px, round(lyricSize × ratio))`, and use them everywhere `LYRIC_LINE_H` / `LYRIC_FIRST_BASELINE_GAP` are read for geometry. Verify: a `layout.test.ts` case shows identical `partLyricTops` for `fontSize` 16 + `null`, and wider verse spacing for `lyricFontSize` 20.
- [x] 2.2 §4.5 Pass 1: make `getSyllableWidth` measure at `resolveLyricFontSize`, applying `CANVAS_MEASURE_FONT_SCALE` once (remove the double scale). Verify: a layout test with an injected `measureText` asserts the font size it receives equals the resolved lyric size. Update any width assertions that move, and say in the commit that lyric slots widen slightly.
- [x] 2.3 §4.5 Pass 10 (`lyric-renderer.tsx`): render syllables, hyphens, extend lines, the draft, the caret and the syllable hit rects at `resolveLyricFontSize`, and use the Pass 1 line height for the draft fallback baseline. Verify in the browser: set `lyricFontSize` to 20 on the demo score. Syllables grow, verses don't overlap, and print preview matches.
- [x] 2.4 Properties panel (score settings, next to the font-size slider): add a "Lyric size" control with a "Follow score font" toggle (on = `null`) and a px slider. Verify in the browser: toggling and sliding update the canvas live, one undo step reverts each change, and a save/reload keeps the value.

## 3. Delete multiple notes

- [x] 3.1 Extract `clearRangeToRests(score, partId, noteIds)` from `cutSelection` in `clipboard-ops.ts` (rest conversion + `detachNotes`, returning first and last cursor). `cutSelection` uses it with its current cursor. Verify: the existing `clipboard-ops.test.ts` cut tests pass unchanged.
- [x] 3.2 Add `deleteSelection(score, partId, ids)`, which puts the cursor on the first rest. Reimplement `deleteAtCursor` as `deleteSelection` over the cursor note. Verify: new `entry.test.ts` cases show a deleted note's verse syllables, slur and anchored annotation are removed, and the existing delete tests still pass.
- [x] 3.3 Key handler: in select/input mode, `Delete`/`Backspace` with a range selection runs `normalizeSelectionForClipboard` → `deleteSelection`, then collapses the selection. Without a range it keeps the single-note path. A selected slur still takes priority. Verify: `useKeyboardHandler.test.ts` covers a 4-note two-measure range (one `setScore` call, selection cleared, cursor on the first rest) and a partial-triplet expansion.
- [x] 3.4 Update the spec docs: §3.8 in `fonata-spec-v33.md` (range delete and attachment cleanup) and the shortcuts modal's Delete description. Verify by reading.

## 4. Lyrics-mode range selection and range clear

- [x] 4.1 Lyrics-mode keys: `Shift+←/→` commits the draft, then applies `extendSelection`. Plain `←/→`, `↑/↓`, `Tab`, `Enter` and `Escape` also call `collapseSelection`. Verify: `useKeyboardHandler.test.ts` checks that two `Shift+→` presses select three slots and commit the draft, and that a plain `→` clears the selection.
- [x] 4.2 Add `clearSyllables(score, partId, verseIndex, noteIds)` to `lyrics.ts`, and wire `Delete`/`Backspace` to it when a range exists (no range → today's behaviour). Verify with unit tests: only the active verse is cleared, connector-only markers are removed, notes are untouched, and a single score write means one undo.
- [x] 4.3 §4.5 Pass 10: draw the lyric range highlight (one `<rect>` per selected slot on the active verse, with class `screen-only`). Verify in the browser: the highlight is visible on screen, missing from print preview, and row geometry is unchanged.
- [x] 4.4 Update the spec docs: §3.10 in `fonata-spec-v33.md`, the lyrics section of the shortcuts modal, and the lyrics part of §5.3. Verify by reading.

## 5. Lyric clipboard (copy / cut / paste)

- [x] 5.1 Add the `LyricClipboard` type (D5) to `types.ts`, plus `setLyricClipboard` / `getLyricClipboard` in `src/model/clipboard.ts` (in-memory, no system mirror). Verify: a unit test shows setting the lyric slot leaves `getClipboard()` unchanged, and the reverse.
- [x] 5.2 Add `copySyllables` and `pasteSyllables` to `lyrics.ts`. Paste is 1:1 over `cursorSlotStep` slots; a `null` entry deletes the target key; it stops at the part end. Verify with unit tests: an empty hyphen marker is copied, a gap clears its target, a cross-part paste leaves notes unchanged, and a paste past the end writes only the slots that fit.
- [x] 5.3 Lyrics-mode keys: `Ctrl+C` (selection or cursor slot), `Ctrl+X` (copy + `clearSyllables`), `Ctrl+V`, each committing the draft first and calling `preventDefault`. The note-clipboard `Ctrl+C/X/V` stay unreachable in lyrics mode. Verify: `useKeyboardHandler.test.ts` checks that a lyrics-mode `Ctrl+V` writes syllables, not notes, and that a select-mode paste afterwards still pastes the earlier note copy.
- [x] 5.4 Update the spec docs: §3.8 copy/cut/paste and §3.10 in `fonata-spec-v33.md`, plus the shortcuts modal. Verify by reading.

## 6. Bar-number box shares height with the top bands

- [x] 6.1 §4.5 Pass 1 (`computePartHeightBudgets`): change the first part's floor to `max(BAR_NUMBER_BOX_H, bandsH)` (D2), with the box height as a named constant. Verify: a `layout.test.ts` case shows a row with no annotations is exactly `max − sum` shorter than before, and a row whose bands are taller than the box keeps its height.
- [x] 6.2 §4.5 Pass 1 (`computeRowPositions`): expose `bandStackTop` (= notes top − bands height) and `barNumberBoxTop` (= notes top − reserved height). Delete `RowLayout.barNumberBoxBottom`. Move the volta band and system annotation tops onto `bandStackTop`. Verify: type-check fails only at the five render consumers, and layout tests assert the band order (label → volta → system → part) is unchanged.
- [x] 6.3 Point the five consumers at `bandStackTop`: §4.5 Pass 5 `barline-renderer.tsx` repetition count, Pass 6 `header-renderer.tsx` key/meter label, Pass 9 `volta-renderer.tsx`, and Pass 11 `annotation-renderer.tsx`. Draw the box at `barNumberBoxTop`. Verify: type-check passes, `barline-renderer.test.ts` / `volta-renderer.test.ts` pass, and `grep barNumberBoxBottom src` returns nothing.
- [x] 6.4 Browser check on the demo score: in rows with a volta + `rit.`, a lone `mf`, a key change, and no annotations, the box never overlaps notes or labels, its top is level with the highest band when the bands are at least box height, and annotation-to-note distances are unchanged. Repeat in print preview. Update row-height or pagination assertions that moved, naming them in the commit.
- [x] 6.5 Update the spec docs: §3.12 and §4.5 (band-stack order, box placement) in `fonata-spec-v33.md`. That includes the §4.5 "Conditional key/meter-change label band" paragraph, which today says the label band sits "between the bar-number box and the first part's note content" and anchors on `RowLayout.barNumberBoxBottom`. Also update the `measure-validation` note about `partContentTops` if its wording names the box row. Verify by reading.

## 7. Toolbar mode buttons

- [x] 7.1 Add `src/model/mutations/modes.ts` with `commitLyricDraft` (moved verbatim from the `handleLyricsModeKey` `commit` closure) and `enterMode` (D6). Export them from the mutations barrel. Rewire `Enter`/`I`, `Escape`, `Ctrl+Alt+K`, `Ctrl+Alt+L` and lyrics `Enter`/`Escape` to call them. Verify: the existing `useKeyboardHandler.test.ts` mode and lyrics tests pass unchanged, and new `modes` unit tests show that a pure mode switch returns the same score object.
- [x] 7.2 `toolbar.tsx`: replace the mode indicator with four `ToolbarButton`s (`aria-pressed`, `onMouseDown` preventDefault, keeping the colour dots), wired through `App.tsx` to `enterMode`. Verify in the browser: a typed lyric draft survives clicking Select, Lyrics on an empty part creates verse 1, and after clicking Input, `→` moves the score cursor.
- [x] 7.3 Update the spec docs: §3.9 and §5.1 in `fonata-spec-v33.md`. Verify by reading.

## 8. `B` opens measure properties

- [x] 8.1 `handleNoteEntryModeKey`: add the `B` branch (D8), after the `Ctrl+Shift+B` volta branch. Verify: `useKeyboardHandler.test.ts` checks that `B` sets `selectedMeasureIndex` and `panelMode: "measure"`, that Caps Lock (`key: "B"`, `code: "KeyB"`, no shift) behaves the same, that `Shift+B` does nothing, and that lyrics-mode `b` goes to the draft.
- [x] 8.2 Add `B` to the shortcuts modal and to §3.8 / §5.3 of `fonata-spec-v33.md`. Verify in the browser: `B` opens the measure panel, `→` closes it, `B` again re-targets.

## 9. Integration check

- [x] 9.1 Full pass on the demo score in the browser (localhost:5173, else the `vite-dev` config on 5180): change the lyric size, delete a range, clear a lyric range, copy lyrics from Soprano to Alto, use the mode buttons and `B`, and check print preview. Then confirm `pnpm test` and the type-check pass. Record anything you couldn't verify in the browser in `decision-history.md`, per the project's QA note.
- [x] 9.2 Cross-check `fonata-spec-v33.md` against the shipped code for every section in the list at the top of this file. Fill any gaps a group missed, including the stale `Ctrl+Shift+L` lyrics-entry wording if §3.10 / §5.3 still has it (code uses `Ctrl+Alt+L`). Add the §8 Build Milestones row for `editing-ergonomics-batch` and update the `Last updated:` header. Verify: `grep -n "barNumberBoxBottom\|Ctrl+Shift+L" fonata-spec-v33.md` returns nothing stale, and each listed section mentions its new behaviour.
