## Context

See `proposal.md` — Why. Requirements live in `specs/`. Full exploration, all 14 decisions and the validation pass: `openspec/explore/2026-09-05-measure-properties-extraction.md`.

Three facts about the current code shape the approach:

1. **The single source already exists informally.** Every reader of the five fields reads `score.parts[0]`; `accessors/access.ts:33` and `:52` both call it "the score-wide SSOT copy". Ten writers fan out across parts to keep the copies equal. This change makes that real rather than introducing a new idea.
2. **The IO pipeline is already correct for this.** `parseNotangka` is the single bytes-to-Score path for both file open and localStorage hydration, with a version gate and an empty migration registry that its own comment says exists "ahead of the first MAJOR bump". Nothing about the pipeline's shape needs to change.
3. **`entry.ts` is the one module that mutates score data in place**, behind a `partForWrite` copy-on-write helper, for performance during note entry. Everything else is purely functional.

## Goals / Non-Goals

**Goals:**

- Make cross-part divergence of measure attributes unrepresentable, not merely avoided.
- Keep the IO pipeline's structure unchanged — add one migration, remove one normalizer.
- Preserve `zundo` undo/redo integrity through a change that touches nearly every mutation.
- Land the Zod 4 upgrade as an independently verifiable step.

**Non-Goals:**

- Optimizing the renderer or mutation layer while passing through. Sites are rewritten to read the new location, not restructured.
- Extracting the duplicated selection-range logic in `App.tsx:512` / `measure-ops.ts:361`. Noticed during exploration; a separate cleanup.
- Introducing a stable measure identity (id-keyed rather than position-keyed). Position keying matches `lineBreaks`, `pageBreaks`, and `Annotation.measureIndex`, and changing that is a much larger change.

## Decisions

### D1 — `MeasureProperty[]`, not `Record<string, MeasureProperty>`

The original sketch was a Record keyed by measure index. Rejected: a measure index is a **positional** integer that shifts on every insert and delete, not a stable identity. A Record keyed by it must be fully rekeyed on every structural edit, with keys parsed back from strings, and permits sparse gaps and orphaned entries above the measure count.

The array expresses "one entry per measure index" structurally instead of by convention, turns every rekeying pass into a `splice`, and makes `.length` the authoritative measure count — retiring `score.parts[0]?.measures.length ?? 0` at five sites.

*Alternative considered:* a sparse Record, whose one genuine advantage is that most measures carry no key change, no meter change, a default barline and no collapse. That advantage is a serialization concern; it can be recovered by omitting all-default entries on write without giving up the dense in-memory array. Not doing that now — the size win does not justify an asymmetric read/write shape.

### D2 — Drop `Measure.index`; keep the `Measure` wrapper

`index` is a denormalization of array position. `entry.ts:590-594` exists solely to repair it when it drifts, and three more sites re-run `.map((m, i) => ({ ...m, index: i }))`. Removing the field deletes all of that and the entire bug class it guards. Zero tests read it.

`Measure` keeps its object wrapper rather than becoming `type Measure = Note[]`, for two reasons. Cost: the bare alias would touch 200 `.notes` sites against zero for the wrapper. Type safety: a bare `Note[]` is structurally identical to `ClipboardPayload.notes`, `greedyFill` output, and `remapNoteIds` output, so TypeScript would accept any of them where a measure is expected. The one-field object is a weak nominal guard.

`Part.measures` is also kept rather than flattening to `Note[][][]` — `score.parts[i][j][n]` makes the bar implicit at every access site.

### D3 — Zod 4 first, as phase 0 of this change

Zod 3's `.superRefine()` returns `ZodEffects<this, Output, Input>` (`zod/v3/types.d.ts:76-78`); Zod 4's returns `this` (`zod/v4/classic/schemas.d.ts:29`), so a `ZodObject` stays a `ZodObject` and `.extend()` / `.shape` keep working. Adopting the length invariant on v3 would create a `ZodEffects` dependency that v4 removes.

The installed version is already **3.25.76**, the transition release that ships Zod 4 at the `zod/v4` subpath, and `src/io/score-schema.ts` is the only file importing zod.

*Alternative considered:* pin `^3.25` and import from `"zod/v4"`. Works, but leaves the codebase permanently reading as "v3 package, v4 code". Going to `zod@^4` and importing from `"zod"` is the clean end state. Note `package.json` currently declares `^3.24.1`, which must be bumped either way — a clean install could resolve to 3.24.x, which has no `zod/v4` subpath.

*Alternative considered:* a separate OpenSpec change. Rejected as ceremony for a one-line dependency bump; it stays a distinct phase with its own acceptance bar instead.

### D4 — The length invariant is enforced in the schema, not in `validation.ts`

`src/model/validation.ts` validates notes only and has no measure-level surface. The invariant matters most where untrusted content enters, so a `.superRefine` on `scoreSchema` catches a malformed file at the IO boundary with a field-level message, feeding the existing soft-failure channel. In-application drift is a bug to be caught by tests, not by a runtime guard on every mutation.

### D5 — Legacy `keyChange` normalization moves inside the migration

`resolveScore` currently runs `applyMigrationChain` → `normalizeKeyChange` → `safeParse`. `normalizeKeyChange` walks `part.measures[].keyChange` — the pre-2.0 shape. After the migration that path no longer exists, so left in place it is silent dead code, and ported forward it duplicates work the migration already did.

Folding it into the 1.4 → 2.0 step puts it at the last moment the old shape is in hand, and lets the standalone function be deleted. `normalizeHideEmptyVerses` is Part-level, unaffected, and stays exactly where it is.

### D6 — Conflict policies favour opening the file

`parts[0]` wins on disagreement because that is what every pre-2.0 reader already trusted; the divergence is reported through the soft-failure channel rather than silently corrected. Ragged measure counts pad rather than truncate (never lose notes) or refuse (a recoverable file should open). Neither case can arise from a file this editor wrote, but the migration must not throw on real user data.

## Risks / Trade-offs

**`measureProperties` mutated in place inside `entry.ts` → corrupts zundo undo history.** The highest-severity risk in the change, and it has no compile-time catch: `entry.ts` mutates arrays behind `partForWrite`, and an in-place write to `measureProperties` would write through to the previous score object. → Give `measureProperties` the same copy-on-write treatment as parts, and add an explicit test that undo after a note-entry operation restores the prior properties.

**Length invariant drifts at the `entry.ts:387-396` auto-append loop.** Growth there is loop-driven inside `while (true)`, not a single splice, so it is the likeliest break point. → Push one `MeasureProperty` per appended measure in the same loop iteration, and assert the invariant in a test that appends several measures in one operation.

**"No behaviour change" is not exactly true in two edge cases**, because the old behaviour was inconsistent with itself: `layout.ts:346` reads `visibleParts[0]` where everything else reads `parts[0]`, and `entry.ts:391` writes `barlineEnd` on `firstPart` only. → Both are corrections rather than regressions. Regression tests: hide part 0 and confirm collapsed blocks still render; exercise the `entry.ts` append path with multiple parts and confirm a uniform barline.

**New Score silently inherits `measureProperties` from the previous score.** `handleNewScore` (`src/App.tsx`) builds the replacement as `{ ...score, <explicit overrides> }`, so a field not named in the override list is carried over. `lineBreaks`, `pageBreaks`, `slurs` and `annotations` are each reset explicitly; a new field is inherited by default. Left unhandled, a new 16-measure score would keep the previous score's key changes, meter changes, barlines and collapsed blocks, at the previous length — and then fail the D4 length check on the next save. → Reset it explicitly (task 11.2) and audit the rest of the override list (task 11.3).

This is a structural trap rather than a one-off: *any* future `Score` field added without touching `handleNewScore` inherits silently. Worth converting that spread into an explicit constructor later, which is out of scope here but noted for a follow-up.

**Broad mechanical churn in tests.** Six test files construct `Measure` literals with all five fields inline. → Introduce a shared test factory while converting, so the next model change is cheaper.

**`DEMO_SCORE` restructuring drifts from its JSON twin.** 31 measures × 4 parts, ~16 `opts` call sites, and it must stay in sync with `sample/demo-score-sample.json`. → Regenerate the JSON from `DEMO_SCORE` rather than hand-editing, and keep the existing round-trip test as the check.

**Zod 4 changes default error-message text**, which flows into soft-failure `issues` strings. → Verified low: no test asserts on those strings and `loadScore` reads only `issues.length`.

## Migration Plan

**Format version 1.4 → 2.0** — the first MAJOR bump, per spec §3.18 (MINOR is additive-only; a shape change requires a registered step).

The pipeline keeps its current structure. Only two edits:

```
parseNotangka
  └─ parseRawInput            envelope | bare score | storage dump   unchanged
     └─ resolveScore
        ├─ resolveMigrationChain("1.4")  → [ m1_4_to_2_0 ]           registry gains 1 entry
        ├─ applyMigrationChain           → shape move + legacy keyChange fix
        ├─ normalizeKeyChange            → DELETED (D5)
        ├─ scoreSchema.safeParse         → + length .superRefine (D4)
        └─ normalizeHideEmptyVerses      → unchanged
```

The migrate step, given a raw 1.4 score:

1. Read `raw.parts[0].measures` as the property source.
2. Emit `measureProperties[i]` from each measure's five fields, resolving conflicts per D6.
3. Normalize legacy bare-string `keyChange` to `{ key, tonicMode }` (D5).
4. Pad ragged parts to the longest measure count with rest-filled measures (D6).
5. Strip the five fields and `index` from every part's measure, leaving `{ notes }`.
6. Stamp `version: "2.0"`.

**Both persistence paths are covered automatically.** File open and localStorage hydration share `parseNotangka`, so the autosave needs no separate handling — verified, not assumed.

**Fixtures.** Keep one `sample/` fixture at v1.4 **permanently** as the migration regression case in `samples.test.ts`; regenerate the other eight to 2.0.

**Rollback.** No downgrade path (2.0 → 1.4) is provided. A 2.0 file opened by an older build hard-fails as `newer-version` with a clear message, which is the established behaviour. Rollback before release means reverting the commits; after a user has saved at 2.0, their file requires a build at 2.0 or later.
