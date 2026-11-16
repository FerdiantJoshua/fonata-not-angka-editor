# Tasks

## 1. Arranger credit cleanup (Pass 1 credits + Pass 6 header)

- [x] 1.1 Remove `ARRANGER_PREFIX` from `creditColumns()` in `src/renderer/layout.ts` (Pass 1 header estimate) and update the `creditColumns` tests in `layout.test.ts` so the arranger line equals the typed text; verify `pnpm test layout` passes.
- [x] 1.2 Remove `ARRANGER_FONT_SCALE` from `src/renderer/header-renderer.tsx` (Pass 6) and draw arranger lines at `ATTR_FONT_SCALE`; verify by a renderer test or snapshot that composer and arranger `<text>` share one `fontSize`.
- [x] 1.3 Update `fonata-spec-v34.md` §3.1 (Arranger row and the "Multi-line credits (v34)" note: no `Arr. ` prefix, one font size) and §4.5 Pass 6 text; verify by grep that no spec line still says the `Arr. ` prefix is added.

## 2. Data model and format 3.8

- [x] 2.1 Add `MIN_TUPLET_ACTUAL = 2` and `MAX_TUPLET_ACTUAL = 11` to `src/model/constants.ts`; move `gcd` / `lcm` from `layout.ts` into `src/model/accessors/ticks.ts` (exported, `computeDivision` imports them, no copy left); add `CHORD_TICKS_PER_QUARTER` there, derived as `lcm(DEFAULT_DIVISION, MIN..MAX)` (no literal); verify a unit test pins it at 27720, that `grep -n "function lcm\|function gcd" -r src` finds exactly one of each, and that layout tests still pass.
- [x] 2.2 Add `ChordSymbol` and `Score.chords`, `ScoreDisplaySettings.showChords` and `"rehearsal"` in `AnnotationType` in `src/model/types.ts`; bump `CURRENT_VERSION` to `"3.8"`; verify `pnpm tsc --noEmit` passes after fixing every score factory (`createNewScore`, test helpers) to set `chords: []` and `showChords: true`.
- [x] 2.3 Extend `src/io/score-schema.ts`: tuplet `ratio.actual` as an integer between `MIN_TUPLET_ACTUAL` and `MAX_TUPLET_ACTUAL` (imported, no literal bounds), optional `chords` (default `[]`), optional `showChords` (default `true`), `"rehearsal"` in the annotation enum, and `.superRefine` checks (chord bounds, integer tick, non-empty text, unique position; rehearsal null anchors, 1–4 chars, one per measure); verify new `notangka-file.test.ts` cases for every file-io scenario (3.7 file loads, round trip at 3.8, each rejection, including `actual: 11` loads and `actual: 12` / `2.5` fail) pass.
- [x] 2.4 Add chords and two rehearsal marks to `DEMO_SCORE` (`src/model/demo-score.ts`) and mirror them into `sample/demo-score-sample.json`; verify the demo-score test and the sample-sync check (if any) pass and the JSON parses through `parseNotangka`.
- [x] 2.5 Update `fonata-spec-v34.md` §4.3 (ChordSymbol, the derived chord tick unit, `Score.chords`, `showChords`, `"rehearsal"`, the 2-11 tuplet limit), §3.5 (files accept tuplets 2-11, entry keys stay 2-7), §3.18 (format 3.8), §4.4 (MusicXML mapping rows `<harmony>` and `<direction><rehearsal>`, marked not yet implemented) and the CLAUDE.md "Data Model Invariants" list; verify by reading the diff that every new field is described once.

## 3. Chord slots and chord mutations (model)

- [x] 3.1 Add `chordSlotTicks(score, measureIndex)` and `soundingNoteAt(score, partId, measureIndex, tick)` in `src/model/accessors/` (`CHORD_TICKS_PER_QUARTER` unit, visible parts, chord ticks before content end, sorted and de-duplicated); verify unit tests cover a lower-part-only tick, rests/dots, an orphaned chord tick, a chord past content end, a septuplet measure and an 11-tuplet measure (every position a whole number).
- [x] 3.2 Add `src/model/mutations/chords.ts` with `setChord` (create / replace / remove on empty, same score when unchanged) and `clearChordsInRange`, exported from the mutations barrel; verify unit tests for create, replace, empty-removes and no-op identity.
- [x] 3.3 Make measure insert / delete / duplicate (`measure-ops.ts`) and the meter / partial-length setters shift, delete, copy or drop chords per the "Chords follow measure edits" spec; verify one unit test per scenario (insert shifts, delete removes, duplicate copies with new ids, shortened measure drops chords past its end).

## 4. Chord layout (Pass 1)

- [x] 4.1 Add `formatChordText()` in `src/renderer/` (flat after a root letter or before a digit, sharp for `#`) with unit tests for `Bbm7b5`, `Csus4/Eb`, `F#m7` and plain text; verify the tests pass.
- [x] 4.2 In `computeLayout` (Pass 1), when `showChords` is on, merge `chordSlotTicks` (converted to the measure's division) into the measure's ticks and widen each tick's slot by the measured chord width plus `2 × CHORD_SLOT_GAP`; verify layout tests: an orphaned chord gets its own slot, a long chord widens its slot, hidden chords change nothing.
- [x] 4.3 Reserve the chord band in the first shown part's band stack, between the system annotation band and that part's annotation band, only in rows with a shown chord, and expose `RowLayout.chordBandTop`; verify layout tests for the full stack order, the top part changing per row under hide-when-empty, and unchanged geometry for rows without chords.

## 5. Chord render pass (new Pass 12) and hit-testing

- [x] 5.1 Add `src/renderer/chord-renderer.tsx` (Pass 12) drawing formatted chord text upright at each slot's numeral left edge on `chordBandTop`, and compose it in `ScoreCanvas.tsx` after the annotation pass; update §4.5's pass list in `fonata-spec-v34.md` and CLAUDE.md's renderer file map; verify a render test shows chord `<text>` in page 0's SVG and none when `showChords` is off.
- [x] 5.2 Draw the Chord Mode cursor, draft (replacing the stored chord), caret and range highlight as non-printing overlays in the chord pass, including the empty-row overlay case; verify a render test with a draft in a row with no chords produces the overlay and leaves row geometry unchanged.
- [x] 5.3 Add a `chord` hit kind to `hit-testing.ts` and route a click on a chord to Chord Mode entry at that slot; verify a hit-testing unit test and the "Clicking a chord enters Chord Mode" scenario.

## 6. Chord Mode state, entry and keys

- [x] 6.1 Add `"chord"` to the mode union and `chordTickOffset`, `chordDraft`, `chordSelectionAnchor` to `EditorState` in `useEditorStore.ts`, cleared on leaving the mode; verify store tests that typing changes no score and leaving clears all three.
- [x] 6.2 Extend `enterMode` in `src/model/mutations/modes.ts` for `"chord"` (start tick from the note under the cursor, refusal when `showChords` is off) and add `commitChordDraft`; make leaving Chord Mode by any path save the draft; verify `modes.test.ts` cases for entry tick, refusal, and save-on-leave.
- [x] 6.3 Add `chordSlotStep` in `navigation.ts` (across measures, skipping collapsed blocks) and keep `cursorPosition` on the active part's sounding note after each step; verify unit tests for crossing a measure, skipping a collapsed block, stopping at the last slot, and the soprano-holds-while-alto-moves case.
- [x] 6.4 Add `handleChordModeKey` in `useKeyboardHandler.ts` per the Chord Mode keymap (`Ctrl+Alt+C` entry in `handleGlobalKey`, draft typing including `-`/`_`, `Backspace`, `Space`, `←`/`→`, consumed `↑`/`↓`/`Tab`, `Enter`/`Escape`) and show the refusal toast; verify keyboard-handler tests for digits and `-` going to the draft, `Space` save-and-advance, and the refused entry.
- [x] 6.5 Add the Chord mode button to `components/editor/toolbar.tsx` (label, colour, `Ctrl+Alt+C` tooltip) through the shared mode logic; verify in the browser that button and keyboard entry give the same state and that the button keeps focus on the score.

## 7. Chord ranges and clipboard

- [x] 7.1 Implement `Shift+←/→` chord-slot ranges over `chordSelectionAnchor` and `Delete` clearing the range (or the cursor slot) in one undo step, with the range highlight from 5.2; verify keyboard-handler tests for extend, collapse on plain arrow, and range delete.
- [x] 7.2 Add the `ChordClipboard` kind to `ClipboardContent` and chord copy / cut / paste in `clipboard-ops.ts`, wired to `Ctrl+C/X/V` in Chord Mode; verify unit tests: empty entries clear, paste stops at the last slot, one undo step, and the note clipboard is untouched.

## 8. Show chords setting

- [x] 8.1 Add a "Show Chords" switch next to "Show Bar Numbers" in `components/editor/properties-panel.tsx` writing `displaySettings.showChords`; verify in the browser that turning it off removes chords and their band on screen and in print preview, and that `Ctrl+Alt+C` then shows the refusal toast.

## 9. Rehearsal marks

- [x] 9.1 Add `addRehearsalMark(score, measureIndex)` (select existing or create) and `suggestRehearsalText(score, measureIndex)` in `src/model/mutations/annotations.ts`; verify unit tests for next letter, `Z` → `AA`, number + 1, other text → `A`, insert-between, and the one-per-measure rule.
- [x] 9.2 Reserve the rehearsal band at the top of the band stack in Pass 1 (`layout.ts`), above the label band, only in rows with a mark, and exclude `"rehearsal"` from `packSpanLevels` and the system-band depth; verify layout tests: the mark sits above a key change, rows without marks are unchanged, and a mark alone reserves no system band.
- [x] 9.3 Draw the bold, boxed mark in `annotation-renderer.tsx` (Pass 11) at the measure's left barline plus the segno offset, claiming no horizontal space; make click select it, `Delete` remove it, and drag leave it in place; verify render tests for the box and the segno alignment, and that the bar-number box is unchanged.
- [x] 9.4 Add the Rehearsal mark toolbar button to the annotation group in `toolbar.tsx` and the panel form (max 4 characters, empty keeps the previous text, no presets, no italic/bold) in `properties-panel.tsx`; update `fonata-spec-v34.md` §3.11; verify in the browser: add from the alto band lands at the measure with all parts, a second press selects, a fifth character is refused.

## 10. Multi-rest collapse precondition

- [x] 10.1 Add the `"rehearsal"` (value + bar number) and `"chords"` reject reasons to `collapseMeasures`, allowing a mark on the first measure, and turn `COLLAPSE_REJECT_MESSAGE` in `App.tsx` into a function producing `Can't collapse across rehearsal mark "B" (bar 12). Collapse each side separately.`; update `fonata-spec-v34.md` §3.15; verify `measure-ops` tests for each new scenario.

## 11. Shortcuts reference (help dialog)

- [x] 11.1 In `components/editor/keyboard-shortcuts-modal.tsx`, add Chord to `MODE_LABELS`, the mode colours, the Modes section row (`Ctrl+Alt+C` enter, `Enter`/`Escape` leave, purpose, link to Chords), `ALL_MODES`, and a new Chords section labelled for Chord mode with every Chord Mode binding plus the `-`/`_` and `b`/`#` notes; update `fonata-spec-v34.md` §3.8 Mode buttons and §5.3; verify the shortcuts-reference test (if present) and in the browser that the Chord row scrolls to the Chords section.

## 12. Integration check

- [x] 12.1 In the browser on `DEMO_SCORE`: type a progression in Chord Mode across a measure boundary, add a septuplet under an existing chord, collapse a range with a mark inside, hide and show chords, and print preview; verify the chord stays on its beat, the toast text matches, and screen and print match (screenshot as proof).
- [x] 12.2 Run `pnpm test` and `pnpm tsc --noEmit` and `openspec validate chords-rehearsal-credits --strict`; verify all pass.
