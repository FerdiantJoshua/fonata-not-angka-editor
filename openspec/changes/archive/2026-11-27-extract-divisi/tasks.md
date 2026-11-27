# Tasks

## 0. Rules for every task

- **Writing style.** Shape all non-code text with the `i-have-adhd` rules: specs, `decision-history.md`, `CLAUDE.md`, and code comments. Code itself keeps the normal style.
  - The skill can't be invoked with the Skill tool. Read `~/.claude/plugins/marketplaces/i-have-adhd/skills/i-have-adhd/SKILL.md` once before the first prose edit and apply it by hand.
- **Browser checks.** The dev server is already running at `http://localhost:5173`. Don't start another one. Reload the page after a source edit before checking the live store (CLAUDE.md past mistake 7).
- **Test files.** `sample/**` is gitignored, so the files below are for manual browser checks only. Automated tests use `DEMO_SCORE` (task 2.5).
  - Freshly imported: `sample/I Give You Praise (raw import result).fonata`. Parts `Soprano voice 1/2`, `Bass voice 1/2`. Splits start at bar 14.
  - Hand-split bars 1–74: `sample/I Give You Praise - Cindy Berry.fonata`. Parts S, A, T, B.
  - Source MusicXML for the import flow: `sample/musicxml/I Give You Praise - Cindy Berry.mxl`.

## 1. Extraction planning (pure, model layer)

- [x] 1.1 In `src/model/mutations/divisi.ts`, add unit discovery. For each split host note in the source part (optionally limited to a bar range), collect the host plus its following sustain dots across barlines. Express them as per-measure tick spans at `lcm(source, target)` division (design D2). Verify with `divisi.test.ts` cases: single bar, dot run crossing a barline, triplet member.
- [x] 1.2 Add the rest-like check and the fit rule from design D3:
  - rest, or a dot whose run head is a rest (run heads computed once per part)
  - all overlapping target notes rest-like
  - no span edge inside a target tuplet group
  - a source tuplet group decided as a whole

  Verify with tests: blocked by a note, fits inside a longer rest (bar 90 shape), partly blocked across a barline, edge inside a target tuplet.
- [x] 1.3 Add unison units (design D6b): cut the source into rest-to-rest phrases, and mark unsplit notes in a phrase that has a split note as `kind: "unison"`, behind a `copyUnisons` option. Verify with tests on raw-import bar 32 (`2[5_] 1[5_] 0 5_ 1[5_]` → the lone `5_` is a unison unit) and bar 13 of `Bass voice 1` (no split, so no unison unit).
- [x] 1.4 Export `planDivisiExtraction(score, { sourcePartId, target, measureRange?, copyUnisons })` returning units, the split count, the unison count, `skippedCount` and the first 5 `skippedBars`. Re-export it through `@/src/model/mutations`. Verify with tests:
  - the last line is picked on 2-line and 3-line notes
  - one-line notes are ignored when `copyUnisons` is off
  - raw import `Soprano voice 1` → `Soprano voice 2` gives 205 split units and 0 skipped

## 2. Applying the extraction (pure, model layer)

- [x] 2.1 Add `applyDivisiExtraction(score, plan)`.
  - Target rewrite per design D4: rest fill before and after via the beat-aware helpers, copied notes with fresh `makeId()` ids, articulations copied, no divisi.
  - Source rewrite per design D5: drop the last divisi entry, delete the field when empty. Skip unison units.
  - Return the same score object when nothing fits.

  Verify with tests: bar-75 shape (four quarter rests vs quarter + eighth dot → note, dot, eighth rest, rests), target notes outside the span keep their ids, every touched bar still sums to its expected length.
- [x] 2.2 Add tie handling per design D6 (`buildTieTargets`, same pitch and both units fit), for split and unison units alike. Verify with tests: a tied pair with the same pitch stays tied, a different pitch is untied, a blocked tie target is untied, and a unison tied into a split note with the same last-line pitch stays tied.
- [x] 2.3 Add `insertPartAt(score, index, template)` to `src/model/mutations/parts.ts` and make `addPart` call it at the end (design D7). Add the name helper: `S` → `S (lower)`, then `(lower 2)`, … The suffix word is a constant, and the source name is never parsed. Verify with `parts` tests:
  - `addPart` output is unchanged
  - an insert lands at `index`
  - `Soprano voice 1` → `Soprano voice 1 (lower)`
  - a taken `S (lower)` gives `S (lower 2)`
  - color and hide flags are copied
- [x] 2.4 Support target `{ kind: "new" }` in `planDivisiExtraction` and `applyDivisiExtraction`: insert after the source, then extract, all in one pure call (design D7). Verify with tests: T → new gives part order S, A, T, T (lower), B, zero skipped, and every bar of T (lower) has a valid length.
- [x] 2.5 Add fixture tests on both sample files.
  - **Raw import, voice 1 → voice 2 for Soprano and Bass, with `copyUnisons` on.**
    - 205 and 211 split units, 0 skipped
    - bar 32 of `Soprano voice 2` becomes `5_ 5_ 0 5_ 5_` (eighths at the end)
    - no bar in any part is flagged by `computeInvalidMeasures`
  - **Hand-split file, S → A and T → B.**
    - bars 1–74 of A and B are unchanged
    - Tenor bar 32 is skipped (Bass already has a note)
    - no flagged bars

  Verify with `pnpm test`.
  - **As built:** the sample files are private (`sample/**` is gitignored), so tests can't rely on them. `DEMO_SCORE` bars 29–32 now hold a short Tenor + Bass stacked passage covering the same shapes:
    - a dot-sustained split
    - a 3-line note
    - a unison
    - a split held over a barline
    - a solo phrase
    - one split blocked by Bass

    The fixture tests ("demo score" in `divisi-extraction.test.ts`) run on it. `sample/Demo Score.fonata` and `.musicxml` were re-saved from it. The raw-import numbers above (205/211, 0 skipped) were confirmed live in the browser instead.

## 3. Store action and Extract divisi dialog

- [x] 3.1 Add `suggestDivisiTarget(score, sourcePartId)` in `src/model/accessors` with the named free-ratio constant (design D8). Re-export it through the barrel. Verify with tests:
  - raw import `Soprano voice 1` → `Soprano voice 2`
  - hand-split S → A
  - a busy part below → new
  - the last part → new
- [x] 3.2 Add a store action `extractDivisi(sourcePartId, target, { measureRange?, copyUnisons })` in `src/store/useEditorStore.ts`. It replans on the current score (design D1), applies in one `set()`, marks dirty, and returns the counts. Verify with store tests: one undo restores both parts exactly, and with target new, one undo also removes the created part.
  - **As built:** no store action. App calls `planDivisiExtraction` and then `setScore`, the same pattern as `addPart` (design D1). One undo per extraction, and one undo removing a new part, were checked live at `localhost:5173` instead of in store tests.
- [x] 3.3 Create `components/editor/extract-divisi-dialog.tsx` with:
  - target picker: New part (labelled with the name it will get, e.g. "New part — T (lower)"), then every other part, defaulting to `suggestDivisiTarget`
  - scope radio ("Selected bars only" disabled without a range selection)
  - "Copy unison notes" checkbox, checked by default
  - live preview: split pitches to move, unisons to copy, skipped units, first 5 skipped bars
  - confirm disabled when nothing moves, with the reason shown

  On confirm, call the store action and show a toast with the counts. Verify at `localhost:5173` on the raw-import file: the preview shows 205 to move and 0 skipped for the Soprano pair.
- [x] 3.4 Add "Extract divisi…" to the part ⋯ menu in `components/editor/voice-panel.tsx`, between the hide toggles and Remove, behind its own separator. Wire it to App-level dialog state (design D9). Verify at `localhost:5173`:
  - it opens with the right source and default target
  - Cancel leaves the score unchanged, creates no part and adds no undo step
- [x] 3.5 Update `fonata-spec-v41.md`:
  - §3.14 (Multi-voice editing): new "Extract divisi" subsection with the last-line rule, unit + dots, free-slot rule, default target, New part (position, naming, copied settings), copy rules, Copy unison notes (phrase rule), scope, preview, one undo
  - §2.6: one line pointing to it
  - §5: the voice-panel menu entry

  Also update the Quick Guide (`quick-guide-dialog.tsx`) if it has a divisi entry. Apply the writing-style rule. Verify by reading the updated sections.

## 4. Post-import hint

- [x] 4.1 Add `detectDivisiSplitCandidates(score)` in `src/model/accessors` with the named threshold constants, using `suggestDivisiTarget` for each candidate's target (design D8). Re-export it through `@/src/model/accessors`. Verify with tests:
  - the raw import gives `Soprano voice 1` → `Soprano voice 2` and `Bass voice 1` → `Bass voice 2`, and not `Soprano voice 2` (1 split out of 19)
  - a score with 3 split notes gives nothing
  - a split-heavy part over a busy part below gives → new
  - a split-heavy last part gives → new
- [x] 4.2 Create `components/editor/divisi-split-hint-dialog.tsx` listing each candidate with its target (a new part shown by its future name, e.g. "new part S (lower)"), the explanation, the menu path (voice panel ⋯ → Extract divisi…), and the Extract now / Not now buttons. Verify the copy against `specs/musicxml-import/spec.md`.
- [x] 4.3 In `src/App.tsx`, run the detector on the import path only and hold `pendingDivisiHint`. Show it after `ConversionReportDialog` closes, or at once when there is no report. Extract now fills the dialog queue (design D9), and each dialog close opens the next candidate. Verify at `localhost:5173`:
  - importing `sample/musicxml/I Give You Praise - Cindy Berry.mxl` shows the report (if any), then the hint with both voice-1 → voice-2 pairs
  - opening `sample/I Give You Praise (raw import result).fonata` as a file never shows it
- [x] 4.4 Update `fonata-spec-v41.md` §3.19 Import with the hint: trigger, thresholds, target rule, sequencing after the report, actions. Apply the writing-style rule. Verify by reading the section.

## 5. Docs and integration check

- [x] 5.1 Add a `decision-history.md` entry (why last line only, why phrase-rule unisons at about 75%, why `(lower)`, why a hint instead of an import option), and update the `CLAUDE.md` file map for the new mutation, accessor and dialog files. Follow the where-it-goes split rule, and apply the writing-style rule. Verify by reading both diffs.
- [x] 5.2 Run the full flow at `localhost:5173`.
  - **Import the `.mxl`, then click Extract now.** Confirm both pairs. Bars 14–106 render as four separate lines, lyrics stay on voice 1, and no bar shows a length error.
  - **Spot-check unisons.** Bar 32 of `Soprano voice 2` is `5_ 5_ 0 5_ 5_`.
  - **Extract `Bass voice 1` into New part instead.** `Bass voice 1 (lower)` appears right under it in the voice panel and the print layout.
  - **Undo.** One undo per confirmed extraction returns to the stacked state.
  - **Checks.** `pnpm test` and `pnpm build` pass.
