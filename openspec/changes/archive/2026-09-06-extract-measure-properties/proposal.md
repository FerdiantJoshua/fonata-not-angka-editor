## Why

Five `Measure` fields — `barlineEnd`, `timeSignatureChange`, `keyChange`, `collapsed`, `collapseGroupSize` — are semantically score-wide: a bar's meter or barline can never legitimately differ between Soprano and Bass. Yet they are stored once **per part**, so consistency is maintained by hand at ten write sites that must each fan out across every part.

The codebase has already conceded the point. Every *reader* reads `score.parts[0]`, and two accessors say so in their own comments — `access.ts:33` and `:52` both call it "the score-wide SSOT copy". `addPart` exists partly to copy those five fields into a new part; `normalizeKeyChange` walks every part × every measure to fix one field. That is pure duplication tax.

This change makes the single source real, so desync becomes unrepresentable rather than merely avoided.

Full exploration and rationale — 14 decisions, a validation pass, and the migration strategy: `openspec/explore/2026-09-05-measure-properties-extraction.md` and its companion sequence diagram.

## What Changes

- **Phase 0 — Zod 4.** `package.json` moves `zod` from `^3.24.1` to `^4`. Zod 3's `.superRefine()` returns `ZodEffects<this, …>`; Zod 4's returns `this`, so a `ZodObject` stays a `ZodObject`. Adopting the new invariant check on v3 would create a `ZodEffects` dependency v4 removes. Only `src/io/score-schema.ts` imports zod. Separately committable: full suite green, zero data-shape change.
- **`Score.measureProperties: MeasureProperty[]`** — one entry per measure index; `.length` becomes the authoritative measure count. **BREAKING.**
- **`Measure` reduces to `{ notes: Note[] }`.** The five fields move out and `index` is dropped as a denormalization of array position. **BREAKING.** Access stays `score.parts[i].measures[m].notes[n]`.
- **A zod `.superRefine`** enforces `measureProperties.length === parts[i].measures.length` at the IO boundary.
- **`CURRENT_VERSION` `1.4` → `2.0`** — the first MAJOR bump, registering migration #1 in the registry that has shipped empty awaiting exactly this (§3.18).
- **Legacy bare-string `keyChange` normalization folds into that migration** and the standalone `normalizeKeyChange` is deleted. It currently runs *after* migration against the old shape, so left alone it becomes silent dead code.
- **Migration conflict policies:** parts disagreeing on a value → `parts[0]` wins, reported through the existing soft-failure channel; ragged measure counts → shorter parts padded with rest-filled measures (§3.1).
- **`addPart` stops mirroring structural attributes** — there is nothing left to mirror.

## Non-Goals

- **No behaviour change.** Every rendered output, keyboard interaction and mutation result must be identical. Two pre-existing inconsistencies are corrected as a side effect and get regression tests: `layout.ts:346` reads `visibleParts[0]` while every other reader reads `parts[0]`; `entry.ts:391` writes `barlineEnd` on `firstPart` only.
- **No downgrade path** (2.0 → 1.4). The gate already hard-fails newer files with a clear message.
- **No splitting `collapsed`/`collapseGroupSize` into a separate view-state lane.** They are view state, but they are uniform across parts and persisted today; moving all five together is the consistent choice. A separate lane is its own conversation.
- **No change to `Part.measures` as a concept.** Flattening to `Note[][][]` would make the bar implicit at every access site.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `score-data-model`: `Measure` loses five fields and `index`; `Score.measureProperties` added; `CURRENT_VERSION` → `2.0`; the legacy-keyChange hydration scenario moves to migration.
- `file-io`: migration registry gains the 1.4 → 2.0 step; legacy keyChange normalization folds in; new conflict and ragged-count policies; length invariant enforced in the schema.
- `multi-rest-collapse`: collapse/expand write one `measureProperties` entry instead of setting flags "in every part".
- `score-mutations`: `setMeasureKeyChange` / `setMeasureTimeSignatureChange` stop fanning out across parts; `duplicateMeasure` index bookkeeping loses the `Measure.index` term.
- `part-management`: `addPart` no longer copies structural attributes from `parts[0]`.

## Impact

**Code:** `src/model/types.ts`, `accessors/{access,factory}.ts`, `mutations/{annotations,measure-ops,parts,entry,tuplets}.ts`, `io/{score-schema,migrations,notangka-file}.ts`, `renderer/{layout,header-renderer,barline-renderer}.tsx`, `src/App.tsx`, `store/useEditorStore.ts`, `model/demo-score.ts`.

**Dependencies:** `zod` → `^4`.

**Data:** every existing `.notangka` file and localStorage autosave migrates on load (both already route through `parseNotangka`). Eight `sample/` fixtures regenerate to 2.0; **one stays at v1.4 permanently** as the migration regression case.

**Two implementation hazards** carried into `tasks.md`: the `entry.ts:387-396` auto-append loop (loop-driven growth, likeliest place for the length invariant to break) and `measureProperties` copy-on-write (in-place mutation would corrupt zundo undo history — no compile-time catch).

**Docs:** spec §4 data model, §3.15, §3.18; `CLAUDE.md`; `decision-history.md`.
