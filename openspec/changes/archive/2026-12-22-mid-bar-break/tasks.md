# Tasks

## 0. Rules for every task

- **Writing style.** Shape all non-code text (code comments, spec, `decision-history.md`, `CLAUDE.md`) with the `i-have-adhd` rules. The Skill tool can't invoke it: read `~/.claude/plugins/marketplaces/i-have-adhd/skills/i-have-adhd/SKILL.md` once and apply it by hand.
- **Browser checks.** Check `http://localhost:5173` first and reuse that server. Start one only if nothing runs there. Reload after a source edit.
- **Docs land with their group.** Each group updates its own sections of `fonata-spec-v43.md`: group 2 and 3 → §2.4, §3.12, §3.15, §3.20, §4.5; group 4 → §3.8, §5; group 5 → §3.19.
- **Baseline.** Before task 2.1, save a snapshot of `computeLayout(DEMO_SCORE)` as a test. It must not change in this whole change.

## 1. Model and file format

- [x] 1.1 Add `MidBarBreak`, `MidBarBreakBarline` and `Score.midBarBreaks` (D1). Set `CURRENT_VERSION` to `3.11`. Add the schema field with `.default([])` and the load checks. Fill `[]` in New Score, MusicXML import and `DEMO_SCORE`. Update `fonata-spec-v42.md` → `v43` §3.18 and §4.3, with the version-bump steps from `CLAUDE.md`. Verify with `score-schema` tests: 3.10 file, round trip, two breaks in one bar, bar out of range.
- [x] 1.2 Add `resolveMidBarBreak` and `activeMidBarBreaks` in `accessors/mid-bar-breaks.ts` (D2). Verify with tests for each reason, 4/4, 3/8 and 6/8, a hidden part that crosses, a pickup bar.
- [x] 1.3 Add `mutations/mid-bar-breaks.ts`: add, remove, switch kind, set barline. Return a reason when rejected. Verify with tests, including "second break in the bar" and "kind switch keeps the barline".
- [x] 1.4 Keep breaks in step with bar edits in `measure-ops.ts`: insert, delete, duplicate, and reject on collapse. Verify in `measure-ops.test.ts`.
- [x] 1.5 Split a new part's rests at existing breaks in `insertPartAt` (D6). Verify in `parts.test.ts`.

## 2. Layout (Pass 1)

- [x] 2.1 Add `piece` and `splitAtMidBarBreaks` (D3). Tail starts a row and doesn't count toward `measuresPerRow`. Page kind starts a page. Verify in a new `layout-mid-bar-break.test.ts`: note ids per row, bars-per-row count, page kind, pageless view, baseline snapshot unchanged.
- [x] 2.2 Limit row height, arc room and shown verses to the piece's notes (D4). Verify with: verses only in the tail, a high octave note only in the tail, a below slur only in the head.
- [x] 2.3 Decide hide-when-empty and annotation bands from (bar, tick) ranges, and update `buildPartShownLookup` (D4). Verify in `layout-hide-part.test.ts` and `hidden-part-navigation.test.ts`.

## 3. Drawing

- [x] 3.1 Pass 5: the break's barline at the head's right edge, the bar's own barline and repeat end only on the tail, repeat start only on the head, `(8)` number box. Verify in `barline-renderer.test.ts`.
- [x] 3.2 Pass 5: `¦↵` and `¦⤓` markers, warning colour for an ignored break, `midbarbreak:` hit value. Verify in `barline-renderer.test.ts` and `hit-testing.test.ts`.
- [x] 3.3 Pass 2: find tie ends by note id. Pass 8 and Pass 10: confirm slurs, hyphens and melisma lines split at the break. Verify with one test each.
- [x] 3.4 Pass 3: confirm overlines split when the break falls inside a beat. Verify in `overline-renderer.test.ts`.
- [x] 3.5 Pass 6, 9, 11 and 12: key / meter labels, voltas, annotations and chords each drawn once, on the right piece (D4). Verify with one test per pass.

## 4. Interaction

- [x] 4.1 Add `noteId` to the context-menu target. Add the four menu items and the "Barline at this break" submenu (D5). Hide them on the bar's last note. Toast each rejection reason.
- [x] 4.2 Marker click removes the break, one undo step, cursor unmoved.
- [x] 4.3 Add "Start a new line inside a bar" to the Quick Guide next to "Start a new line" (`quick-guide-dialog.tsx:66`), mouse column only. Verify it shows in the dialog.
- [x] 4.4 Browser check of 4.1 and 4.2: add, switch kind, change barline, remove from the menu, remove from the marker, undo each, and every rejection toast.

## 5. MusicXML export

- [x] 5.1 Write `<barline location="middle">` at the break. Write no `<print>` for it. Verify in the exporter tests: double, none, two parts, an ignored break.

## 6. Finish

- [x] 6.1 Update `CLAUDE.md` (file map, data model invariants, spec file name), `openspec/config.yaml` (spec file name) and `decision-history.md` (why the bar stays whole, why eighths). Verify that a search for `fonata-spec-v42` finds only history and archived changes.
- [x] 6.2 Rebuild Mazmur 90 with real mid-bar breaks in the browser. Check: 16 bars, the same rows as the workaround version, a double barline between Refrein and Bait, a correct print preview.
- [x] 6.3 Run `pnpm test`, `pnpm lint` and `pnpm build`. All pass. (Test and build pass. Lint cannot run: ESLint is not installed in this repo.)

## 7. After the first review

- [x] 7.1 Split rests in the way, and offer "Split and break" for held notes (D7). Rewrite every rejection message. Verified in `mid-bar-breaks.test.ts` and in the browser: button, undo, cursor stays on its note.
- [x] 7.2 Add both kinds of break to `DEMO_SCORE` and regenerate `sample/Demo Score.fonata` and `sample/musicxml/Demo Score.musicxml`. Verified in `layout-mid-bar-break.test.ts`, and by comparing the old and new sample files.
- [x] 7.3 Check breaks on purpose in both `round-trip.test.ts` files: every barline and kind through `.fonata`, and one whole bar with a middle barline through MusicXML.
