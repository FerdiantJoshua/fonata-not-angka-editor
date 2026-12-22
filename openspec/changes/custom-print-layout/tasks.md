# Tasks

## 0. Rules for every task

- **Start only after `mid-bar-break` is done.**
- **Writing style.** Shape all non-code text (code comments, spec, `decision-history.md`, `CLAUDE.md`) with the `i-have-adhd` rules. The Skill tool can't invoke it: read `~/.claude/plugins/marketplaces/i-have-adhd/skills/i-have-adhd/SKILL.md` once and apply it by hand.
- **Browser checks.** Check `http://localhost:5173` first and reuse that server. Start one only if nothing runs there. Reload after a source edit.

## 1. Settings

- [x] 1.1 Add the six fields to `ScoreDisplaySettings`, the defaults and the file schema (D5). Remove `pdf-prefs.ts`. Verified by the schema and round-trip tests.

## 2. Layout step (after Pass 1)

- [x] 2.1 Stretch, shared columns, freed label column, header shift and Fill page height in `applyPrintFinishing` (D1 to D3, D8). Verified in `print-finishing.test.ts`.
- [x] 2.2 Run it for the canvas and print alike in `useLayoutPlan`. Fill page height does nothing in pageless view. Verified in `print-finishing.test.ts`.

## 3. Drawing

- [x] 3.1 Passes 6, 10 and 11 read the settings from the score (D4). Verified in `print-finishing-drawing.test.ts`.

## 4. Interface

- [x] 4.1 Remove the print dialog. Both entry points print directly.
- [x] 4.2 Regroup the Score settings panel (D7). Verified in the browser.
- [x] 4.3 Update the Quick Guide: "Polish before printing" and "Print or PDF".

- [x] 4.4 Make an off switch visible on the dark panels (`components/ui/switch.tsx`). Verified in the browser.

## 5. Finish

- [x] 5.1 Browser check with all six on: click a note, right-click menu, page and pageless view, and every text element in print at the same place as on the canvas.
- [x] 5.2 Update `fonata-spec-v45.md`, `CLAUDE.md` (principle #4), `README.md`, `openspec/config.yaml` and `decision-history.md`.
- [x] 5.3 `pnpm test` and `pnpm build` pass. `pnpm lint` can't run: ESLint isn't installed in this repo.
