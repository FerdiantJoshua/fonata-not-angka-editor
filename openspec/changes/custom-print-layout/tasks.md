# Tasks

## 0. Rules for every task

- **Start only after `mid-bar-break` is done.**
- **Writing style.** Shape all non-code text (code comments, spec, `decision-history.md`, `CLAUDE.md`) with the `i-have-adhd` rules. The Skill tool can't invoke it: read `~/.claude/plugins/marketplaces/i-have-adhd/skills/i-have-adhd/SKILL.md` once and apply it by hand.
- **Browser checks.** Check `http://localhost:5173` first and reuse that server. Start one only if nothing runs there. Reload after a source edit.
- **Docs land with their group.** Bump the product spec to the next version in task 1.1. Each group then updates its own sections: group 1 → §3.18, group 2 and 3 → §3.10, §4.5, group 4 → §3.20, §5.

## 1. Settings

- [x] 1.1 Add `src/io/pdf-prefs.ts` (D5) and bump the product spec. Verify with tests: defaults, one bad field, other keys kept, same / not same.

## 2. Layout step (after Pass 1)

- [x] 2.1 Add `applyPrintLayout` with stretch only (D1, D2). Verify in `print-layout.test.ts`: rows end at the right margin, last row ragged, `assertTickAlignment` passes with four parts, row and page contents unchanged, input plan not mutated.
- [x] 2.2 Add groups and shared column widths (D3). Verify with: 4 rows of 2, tail + bar + head rows, a too-wide group falling back, each boundary rule, a last row inside a group.
- [x] 2.3 Add the freed label column. Verify the left edge with bar numbers on and off, and with Stretch rows off (left edge unchanged).
- [x] 2.4 Add `shiftRowY`, the header shift and Fill page height (D7). Verify with: every y field moves, nearly full page, three-row page, one-row page, last page of three.

## 3. Drawing

- [x] 3.1 Pass 6: hide part labels, one-line key and tempo. Verify in `header-renderer.test.ts`, with and without tempo text.
- [x] 3.2 Pass 10: `renderVerseNumbers`. Verify in `lyric-renderer.test.ts`: one verse, four verses, a verse with no text in the row, two parts with verses.
- [x] 3.3 Pass 11: keep text annotations inside the right margin when Custom layout is on. Verify in `annotation-renderer.test.ts`, and that positions are unchanged when it is off.

## 4. Dialog and print flow

- [x] 4.1 Add `print-dialog.tsx` and open it from both print entry points. Verify in the browser: defaults, disabled toggles, Cancel, keyboard use.
- [x] 4.2 Wire `useLayoutPlan` and `ScoreCanvas` to the settings while printing (D4, D6). Verify in the browser's print preview: dialog path, `Ctrl+P` path, a three-page score prints all pages, the canvas is normal afterwards.
- [x] 4.3 Update the Quick Guide's "Print or PDF" entry (`quick-guide-dialog.tsx:85`). Verify it mentions Custom layout.

## 5. Finish

- [x] 5.1 Print Mazmur 90 (rebuilt with mid-bar breaks) and compare with `other_projects/Mazmur-90-Empat-Bait.pdf`. Tune `PRINT_MAX_ROW_GAP_PX` and remove its `TODO`. Also print `DEMO_SCORE` with Custom layout on and look for overlaps.
- [x] 5.2 Update `CLAUDE.md` (principle #4, file map, `exportPrefs.pdf`), `openspec/config.yaml` (spec file name) and `decision-history.md` (why a separate step, why a main switch). Check the landing page's WYSIWYG wording. Verify that no doc still says print is always identical to the canvas.
- [x] 5.3 Run `pnpm test`, `pnpm lint` and `pnpm build`. All pass. (Test and build pass. Lint cannot run: ESLint is not installed in this repo.)
