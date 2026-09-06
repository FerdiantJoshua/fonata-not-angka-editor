# Exploration: Extract Measure properties into Score.measureProperties

**Status:** Complete — all 14 decisions settled, findings validated, migration strategy
agreed. Handing off to `openspec-propose` as a single change with a Zod 4 phase 0.
**Last updated:** 2026-09-06

**Doc convention for this change:** prose artifacts (`decision-history.md`, the product
spec, `CLAUDE.md`, and code comments) follow the `i-have-adhd` skill's output shape —
lead with the action, number multi-step work, no buried wins, no tangents. Does **not**
apply to code itself. See decision 10.

## What We're Exploring

Refactor `Measure` down to `{ index, notes }` and lift the other five fields
(`barlineEnd`, `timeSignatureChange`, `keyChange`, `collapsed`, `collapseGroupSize`)
into a new score-level collection keyed by measure index.

User's stated motivation: these properties are semantically score-wide — a single
measure can never legitimately differ part to part — yet they are physically stored
once per part, so consistency must be maintained by hand at every write site.

## Context Gathered

### The codebase has already converged on this model informally

Every **reader** of these fields reads `score.parts[0]` and treats it as authoritative.
Two accessors say so in their own comments:

- `src/model/accessors/access.ts:33-34` — "walks Measure.keyChange marks (score.parts[0],
  **the score-wide SSOT copy**)"
- `src/model/accessors/access.ts:52` — "score.parts[0], **the score-wide SSOT copy** of
  Measure.timeSignatureChange marks"

Read sites, all going through `parts[0]`:

| Site | Field read |
|---|---|
| `accessors/access.ts:39` `effectiveTonicMode` | `keyChange` |
| `accessors/access.ts:57` `effectiveTimeSignatures` | `timeSignatureChange` |
| `renderer/layout.ts:346` `buildPrelimMeasures` | `collapsed`, `collapseGroupSize` (via `visibleParts[0]`) |
| `renderer/layout.ts:669` `groupHasChangeLabel` | `keyChange`, `timeSignatureChange` |
| `renderer/header-renderer.tsx:314` `renderKeyChangeLabels` | `keyChange`, `timeSignatureChange` |
| `renderer/barline-renderer.tsx:266` | `barlineEnd` |
| `App.tsx:773, 792` dialog seeding | `keyChange`, `timeSignatureChange` |
| `mutations/measure-ops.ts:302, 401` collapse/expand | `collapsed`, `collapseGroupSize` |

Note `layout.ts:346` reads `visibleParts[0]`, not `parts[0]` — a *different* part when
part 0 is hidden. Today that is safe only because the values are duplicated identically.
Under a single source it becomes trivially correct instead of accidentally correct.

Every **writer** fans out across all parts to keep the copies identical:

| Site | What it does |
|---|---|
| `mutations/annotations.ts:173` `setMeasureKeyChange` | `parts.map` then `measures.map` to set `keyChange` |
| `mutations/annotations.ts:190` `setMeasureTimeSignatureChange` | same shape for `timeSignatureChange` |
| `mutations/measure-ops.ts:391` `collapseMeasures` | sets `collapsed`/`collapseGroupSize` across all parts |
| `mutations/measure-ops.ts:415` `expandMeasures` | clears them across all parts |
| `mutations/measure-ops.ts:33-40` `insertMeasureAfterCursor` | recomputes `barlineEnd` inside a `parts.map` |
| `mutations/measure-ops.ts:126` `deleteMeasureAtCursor` | re-fixes final barline inside a `parts.map` |
| `mutations/measure-ops.ts:202-206` `duplicateMeasure` | explicitly resets the 5 fields per part |
| `mutations/entry.ts:391` | pokes `firstPart.measures[...].barlineEnd` — **only part 0**, an existing asymmetry |
| `mutations/parts.ts:32-38` `addPart` | copies all 5 fields off `parts[0]` into the new part — **exists only to maintain the duplication** |
| `io/migrations.ts` `normalizeKeyChange` | walks every part times every measure to normalize one field |

`addPart` and `normalizeKeyChange` are pure duplication tax — they disappear entirely
under a single source.

### Score already has precedent for measure-index-keyed score-level data

`Score.lineBreaks: number[]`, `Score.pageBreaks: number[]`, and
`Annotation.measureIndex` are all score-level and keyed by measure index.
`measure-ops.ts` already carries `shiftMeasureIndicesForInsert` /
`shiftMeasureIndicesForDelete` to rekey them on structural edits. Any new
index-keyed collection joins that same rekeying discipline.

### File format

`CURRENT_VERSION = "1.4"` (`src/model/constants.ts:3`). The migration registry
(`src/io/migrations.ts`) ships **empty** with a comment saying it exists "ahead of the
first MAJOR bump that will need it". `resolveMigrationChain` returns `{ok:true, chain:[]}`
for same-MAJOR reads and walks the registry across MAJOR boundaries. This refactor is a
shape change, not additive — it is the intended first MAJOR bump (1.4 → 2.0) and would
register migration #1. Nine `.notangka`/`.json` fixtures under `sample/` plus
`src/io/samples.test.ts` and `round-trip.test.ts` exercise the wire format.

## Open Questions

None — all resolved, see Decisions Made.

## Decisions Made

| # | Question | Decision | Rationale |
|---|---|---|---|
| 1 | Is the premise correct — are these fields genuinely score-wide? | **Yes, confirmed by code** | Every reader already reads `parts[0]`; two accessors call it "the score-wide SSOT copy" in their own comments. The refactor formalizes an existing de facto convention rather than introducing a new one. |
| 2 | Which five fields move? | `barlineEnd`, `timeSignatureChange`, `keyChange`, `collapsed`, `collapseGroupSize` | Exactly the non-`index`, non-`notes` fields of `Measure` (`src/model/types.ts:76-82`). |
| 3 | `Record<string, MeasureProperty>` or `MeasureProperty[]`? | **`MeasureProperty[]`** (user decision) | Measure index is positional, not a stable id — a Record keyed by it needs full rekeying on every insert/delete. The array holds "one entry per measure index" structurally instead of by convention, and its `.length` becomes the authoritative measure count, retiring the `score.parts[0]?.measures.length ?? 0` idiom (`measure-ops.ts:29, 111, 182, 300`; `layout.ts:920`). Sparseness — the Record's one real advantage, since most measures carry no key/meter change and a default barline — is recoverable at serialization time by omitting all-default entries, without giving up the dense in-memory array. |
| 4 | Keep `Measure.index`? | **Drop it** (user decision) | It is a denormalization of array position, and keeping the two in sync is already a maintenance burden with a dedicated repair pass. Removal is net-negative code — see "Cost of dropping `Measure.index`" below. |
| 5 | Keep a `measures` collection on `Part`, or flatten to `Note[][][]`? | **Keep `Part.measures`** (user decision) | Flattening makes the bar concept implicit — `score.parts[i][j][n]` reads worse than `score.parts[i].measures[m]...`. The measure is a real domain object (a bar) and deserves a name at the access site. |
| 6 | `interface Measure { notes: Note[] }` or `type Measure = Note[]`? | **`interface Measure { notes: Note[] }`** (user decision) — access stays `score.parts[i].measures[m].notes[n]` | Two reasons. (1) Cost: the bare-alias form would touch **200 `.notes` sites** (100 non-test, 100 test) plus ~25 `notes:` construction sites; the wrapper touches **zero**. (2) Type safety: a bare `Note[]` alias is structurally identical to every other `Note[]` in the codebase — `ClipboardPayload.notes`, `allNotes` in `layout.ts:365`, `greedyFill` output, `remapNoteIds` output — so TypeScript would accept any of them where a measure is expected. The one-field object is a weak nominal guard keeping those distinct. |
| 7 | What enforces `measureProperties.length === parts[i].measures.length`? | **`.superRefine` on the score schema** in `src/io/score-schema.ts` (user decision) | The array makes a length mismatch representable even though it is impossible in the domain. Validating at the IO boundary means a malformed file fails on load with a clear error, instead of surfacing as a render glitch several layers in. |
| 8 | Do `collapsed`/`collapseGroupSize` move too, or split into a separate view-state lane? | **Move them into `MeasureProperty`** with the rest (user decision) | They are view state rather than musical structure, but they are already uniform across parts (`measure-ops.ts:338` states this explicitly) and already persisted (`round-trip.test.ts:46` covers them). Moving all five fields together is the consistent choice; carving out a separate view-state collection is a larger conversation not opened here. |
| 11 | Migration P1 — parts disagree on a property value | **`parts[0]` wins, with a note emitted into the `soft-failure` issues channel** (user decision) | `parts[0]` is what every current reader already trusts, so it is the least surprising resolution. Reporting rather than silently correcting means a user whose file was written by a buggy build finds out. The soft-failure channel already exists — no new plumbing. |
| 12 | Migration P2 — parts have different measure counts | **Pad shorter parts up to the maximum** with rest-filled measures (user decision) | Truncating would lose notes; hard-failing would refuse a recoverable file. Padding uses the existing `createMeasure` rest pre-fill (§3.1) and satisfies the new length invariant. |
| 14 | Where does the Zod 4 upgrade live? | **Phase 0 of the same OpenSpec change**, not a separate change (user decision) | A one-line dependency bump plus one file does not warrant its own change folder. Keeping it as a distinct phase with its own acceptance bar (suite green, zero data-shape change) preserves the isolation that mattered. |
| 13 | Adopt `.superRefine` on Zod 3, or upgrade to Zod 4 first? | **Upgrade to Zod 4 first** (user decision) | Verified from installed types: Zod 3's `superRefine` returns `ZodEffects<this, Output, Input>` (`zod/v3/types.d.ts:76-78`); Zod 4's returns `this` (`zod/v4/classic/schemas.d.ts:29`), keeping a `ZodObject` a `ZodObject`. Adopting decision 7 on v3 would create a `ZodEffects` dependency that v4 removes. Zod 4 already ships on disk at the `zod/v4` subpath of the installed 3.25.76, and only one file (`src/io/score-schema.ts`) imports zod at all. |
| 10 | How should the prose docs for this change be written? | **Apply the `i-have-adhd` skill's output shape** to `decision-history.md`, the product spec, `CLAUDE.md`, and code comments — **not** to code (user decision) | Lead with the action, number multi-step work, restate state, suppress tangents, make wins visible. The skill is installed as a plugin (`~/.claude/plugins/marketplaces/i-have-adhd/skills/i-have-adhd/SKILL.md`) but carries `disable-model-invocation: true`, so it must be read and applied manually rather than invoked. |
| 9 | Scope of the refactor | **Pure data-shape move — no behaviour change** (user decision: *"the concept stays intact, no change, only moving properties"*) | Every rendered output, keyboard interaction and mutation result must be identical before and after. This makes the existing test suite the primary correctness oracle, and makes any behavioural diff a bug rather than an intended improvement. See the note below on the two latent inconsistencies this surfaces. |

### Cost of dropping `Measure.index`

Measured, not estimated. Removal **deletes more code than it changes**:

**Deleted outright**

- `entry.ts:590-594` — the whole "repair `Measure.index` where it diverges" block,
  including its structural-sharing optimization. This block exists *solely* because
  `index` can drift out of sync with array position; the field's removal removes the
  entire class of bug it guards against.
- Three re-index passes: `measure-ops.ts:46`, `:130`, `:225` —
  `.map((m, i) => ({ ...m, index: i }))`.
- `measure-ops.ts:200` — the explicit `index: insertAt` in `duplicateMeasure`.

**Rewritten (2 sites, same idiom both times)**

- `App.tsx:512` and `measure-ops.ts:361` — both run the identical
  `part.measures.filter(m => m.notes.some(...)).map(m => m.index)` to find the measure
  range covering a selection. Both become a position-based `flatMap`/`map` over the
  index. *Bonus finding:* this logic is duplicated verbatim across the two files and is
  a candidate for extraction into `accessors/` while the refactor is open.

**Dies with `addPart`'s copy block**

- `parts.ts:31-32` reads `m.index` only to look up the meter and seed `createMeasure` —
  and that whole block exists only to maintain the per-part duplication this refactor
  removes.

**Test impact: zero.** No test reads `Measure.index`. A handful construct measure
literals with `index: 0` (`clipboard-ops.test.ts:28-29`, `selection.test.ts:29`) — those
lines are already being rewritten for the property extraction.

**Signature change to note:** `createMeasure(index, timeSignature, barlineEnd)`
(`accessors/factory.ts:18`) loses two of its three parameters — it becomes a
notes-only factory, with a separate `createMeasureProperty(barlineEnd)` alongside it.

## Risks & Unknowns

| Risk | Severity | Status |
|---|---|---|
| File-format break — every existing `.notangka` and the 9 `sample/` fixtures must migrate | **High** | Mitigated by design: migration registry exists and is empty, awaiting exactly this MAJOR bump. Needs a real migration + fixture regeneration + `samples.test.ts` update. |
| `Record` keyed by a shifting positional index needs full rekeying on every insert/delete | ~~High~~ | **Closed** by decision 3 — array form chosen, risk does not apply. |
| `measureProperties.length` can drift from `parts[i].measures.length` — the array makes a mismatch representable | Medium | Open — Q6. Needs an explicit invariant check; strongest placement is the zod schema so bad files fail at the IO boundary. |
| `DEMO_SCORE` is 31 measures times 4 parts and duplicates all 5 fields per part (`demo-score.ts:49-57`, ~16 call sites pass `opts`); must be restructured and kept in sync with `sample/demo-score-sample.json` | Medium | Known — CLAUDE.md flags the sync requirement. |
| `layout.ts:346` reads `visibleParts[0]` while everything else reads `parts[0]` — behaviour differs when part 0 is hidden | Low | Refactor **fixes** this rather than risking it. Worth a regression test: hide part 0, confirm collapsed blocks still render. |
| `entry.ts:391` writes `barlineEnd` on `firstPart` only — an existing single-part write into a supposedly-mirrored field | Low | Latent inconsistency the refactor removes. Confirm no test depends on the asymmetry. |
| Test fixtures construct `Measure` literals with all 5 fields inline (`clipboard-ops.test.ts:28-29`, `selection.test.ts:31-35`, `round-trip.test.ts:47-48`, `hit-testing.test.ts:100-101`, `useKeyboardHandler.test.ts:745-746`, `access.test.ts:118-128`) | Medium | Mechanical but broad. A shared test factory would soften future churn. |
| localStorage autosave holds the old shape | ~~Medium~~ Low | **Closed by validation.** `loadScore()` already routes through `parseNotangka`, so the migration applies automatically. No extra work. |
| Copy/paste `ClipboardPayload` carries a measure-level property | ~~Low~~ | **Closed by validation.** Payload is note/slur/annotation/lyric only (`types.ts:154-163`). Unaffected. |
| `measureProperties` mutated in place inside `entry.ts`, writing through to the previous score and corrupting zundo undo history | **High** | Open — F3. `entry.ts` uses mutable arrays with a `partForWrite` copy-on-write helper; `measureProperties` needs the same discipline. Silent corruption, no compile-time catch. Needs an explicit undo-history test. |
| `measureProperties.length` drifts at the `entry.ts:387-396` auto-append loop | **High** | Open — F1. Loop-driven growth rather than a single splice; the likeliest break point for the invariant. |
| `normalizeKeyChange` left as dead code or naively ported, duplicating the migration | Medium | Open — F2. Resolution: fold into the 1.4 → 2.0 migration, delete the standalone function. |
| `.superRefine` changes `scoreSchema` from `ZodObject` to `ZodEffects` | ~~Low~~ | **Closed by decision 13** — does not occur on Zod 4, where `superRefine` returns `this`. Superseded by the risk below. |
| Zod 4 upgrade surprises the one schema file, or a clean install resolves to 3.24.x without the `zod/v4` subpath | Low | Open — isolated to `src/io/score-schema.ts` (the only zod importer) and handled by landing the upgrade as its own change first. `package.json`'s `^3.24.1` range must be bumped either way. |
| A second serialization surface (MusicXML) also needs migrating | ~~Medium~~ | **Closed by validation.** `onImportMusicXml`/`onExportMusicXml` are `() => {}` no-op stubs (`App.tsx:884-885`). Nothing serializes. |

## Target Shape (as decided so far)

```ts
interface Score {
  // ...
  parts: Part[]
  measureProperties: MeasureProperty[]   // one entry per measure index; length is the measure count
}

interface MeasureProperty {
  barlineEnd: BarlineType
  timeSignatureChange: { numerator: number; denominator: number } | null
  keyChange: KeyChange | null
  collapsed: boolean
  collapseGroupSize: number | null
}

interface Measure {
  notes: Note[]        // the only surviving field — wrapper kept deliberately, see decision 6
}
```

Access path stays `score.parts[i].measures[m].notes[n]`.

Everything score-wide is now read from one place:

```
  BEFORE                                AFTER

  Score                                 Score
   └ parts[]                             ├ parts[]
      └ measures[]                       │  └ measures[] ── { notes }
         ├ index         (derived)       │
         ├ notes                         └ measureProperties[]
         ├ barlineEnd     ┐                 └ { barlineEnd,
         ├ timeSigChange  │ duplicated          timeSignatureChange,
         ├ keyChange      │ across every        keyChange,
         ├ collapsed      │ part                collapsed,
         └ collapseGrpSz  ┘                     collapseGroupSize }
```

## Validation Pass (2026-09-06)

A second sweep specifically to catch expensive surprises before implementation.

### Corrections to earlier findings

| Earlier claim | Corrected |
|---|---|
| "localStorage autosave rehydration must run the migration or be version-gated, else a stale entry crashes on load" | **Already handled.** `loadScore()` (`store/useEditorStore.ts:34`) calls `parseNotangka(raw)`, and `parseRawInput` accepts the bare-score shape via its `Array.isArray(raw.parts)` branch (`notangka-file.ts`). The autosave path runs the *same* gate → migrate → normalize → validate pipeline as file open, by deliberate design ("Single bytes-to-Score pipeline shared by file open and localStorage hydration (decision 1)"). Risk drops Medium → Low; no extra work needed. |
| "Regenerate the 9 `sample/` fixtures" | **Partly wrong as a plan.** Keeping at least one fixture at v1.4 permanently is *more* valuable than regenerating it — it becomes the migration's regression test in `samples.test.ts`. Regenerate the rest. |

### New findings

**F1 — `entry.ts:387-396` is a measure *growth* site, inside `while (true)`.**
Not in the original catalogue. When note entry runs past the last measure it auto-appends
a measure **to every part**, and can do so repeatedly in one operation:

```ts
if (mIdx >= firstPart.measures.length) {
  const prevLast = firstPart.measures.length - 1
  if (prevLast >= 0) {
    const prevBarline = firstPart.measures[prevLast].barlineEnd
    firstPart.measures[prevLast] = { ...firstPart.measures[prevLast], barlineEnd: ... }   // firstPart ONLY
  }
  for (let pi = 0; pi < newParts.length; pi++) {
    part.measures.push(createMeasure(part.measures.length, timeSignature, "final"))       // all parts
  }
}
```

This is the single most likely place for `measureProperties.length` to fall out of sync,
because the growth is loop-driven rather than a single splice. It also pins down the
`entry.ts` asymmetry precisely: the **append** touches all parts, the **barline fix on the
previous last measure** touches `firstPart` only.

**F2 — `normalizeKeyChange` has an ordering problem, and belongs inside the migration.**
`resolveScore` (`notangka-file.ts`) runs, in order:

```
resolveMigrationChain → applyMigrationChain → normalizeKeyChange → scoreSchema.safeParse → normalizeHideEmptyVerses
```

`normalizeKeyChange` walks `part.measures[].keyChange` — the **old** shape. After the
refactor that path no longer exists, so left alone it becomes silent dead code, and ported
naively it duplicates work the migration already did. Correct answer: **fold the legacy
bare-string keyChange normalization into the 1.4 → 2.0 migration step** (where the old shape
is still in hand) and delete the standalone function. `normalizeHideEmptyVerses` is
Part-level and unaffected — it stays exactly as it is.

**F3 — `entry.ts` uses mutable arrays with a copy-on-write helper (`partForWrite`).**
`measureProperties` must follow the same discipline: clone once before the first mutation
within an operation. Mutating the array in place would write through to the *previous*
score object and corrupt zundo's undo history. This is a silent-corruption hazard, not a
type error — nothing will catch it at compile time.

**F4 — `.superRefine` wraps `scoreSchema` in `ZodEffects` — but only on Zod 3.**
Corrected after review. Read from the installed `.d.ts` files, not from memory:

| Version | Signature | Source |
|---|---|---|
| Zod 3 | `superRefine(...): ZodEffects<this, Output, Input>` | `node_modules/zod/v3/types.d.ts:76-78` |
| Zod 4 | `superRefine(...): this` | `node_modules/zod/v4/classic/schemas.d.ts:29` |

On Zod 4 the refinement is stored **inside** the schema, so a `ZodObject` stays a
`ZodObject` and `.extend()` / `.shape` keep working. `ZodEffects` is gone as a concept.
The whole F4 caveat evaporates on v4. See "Zod 4 prerequisite" below.

### Re-confirmed as correct

- `parts[0]` is the de facto SSOT; all readers use it, all writers fan out. Unchanged.
- Dropping `Measure.index` is net-negative code; **zero** test reads. Unchanged.
- `ClipboardPayload` carries no measure-level property — copy/paste is unaffected.
- The migration registry is empty and explicitly awaiting the first MAJOR bump.
- `validation.ts` validates **notes only** — it has no measure-level surface, which
  confirms the schema `.superRefine` (decision 7) as the right home for the length invariant.
- **MusicXML import/export are no-op stubs** (`App.tsx:884-885` — `() => {}`); the menu
  items exist but nothing serializes. No second serialization surface to migrate.

## "No behaviour change" — two edge cases where that is not strictly true

Decision 9 scopes this as a pure data move. Two pre-existing inconsistencies mean the
refactor cannot be *exactly* behaviour-preserving in every edge case, because the old
behaviour was inconsistent with itself. Both are corrections, not regressions, but they
should be named in the proposal rather than discovered later:

1. **`layout.ts:346` reads `visibleParts[0]`** for `collapsed`/`collapseGroupSize`, while
   every other reader reads `parts[0]`. When part 0 is hidden these are different objects.
   Today they hold identical values so nothing breaks; afterwards there is one source and
   the distinction disappears. Behaviour changes only if some code path ever managed to
   desync them — which is the bug this refactor exists to prevent.
2. **`entry.ts:391` writes `barlineEnd` on `firstPart` only**, into a field that is
   supposed to be mirrored across all parts. Afterwards the write lands on the single
   shared entry, so parts 1..N now observe a change they previously missed.

Both should get a regression test: hide part 0 and confirm collapsed blocks still render;
exercise the `entry.ts:391` path with multiple parts and confirm the barline is uniform.

## Zod 4 Prerequisite

Raised by the user, verified correct. Decision 7 (`.superRefine` for the length invariant)
would introduce a `ZodEffects` dependency on Zod 3 that does not exist on Zod 4. Better to
upgrade first than to adopt and later unwind it.

**Findings**

1. **Zod 4 is already on disk.** Installed version is **3.25.76** — the transition release
   that ships Zod 4 under the `zod/v4` subpath (confirmed: `node_modules/zod/v4/` exists,
   and the package `exports` map lists `./v3`, `./v4`, `./v4-mini`, `./v4/mini`). No new
   dependency download is required to try it.
2. **Blast radius is one file.** `src/io/score-schema.ts` is the *only* file in the project
   that imports zod (`import { z } from "zod"`, line 3) and the only one using `z.object` /
   `z.array`.
3. **`package.json` declares `^3.24.1`** — a latent hazard. A clean install could resolve to
   3.24.x, which has no `zod/v4` subpath. The range must be bumped regardless of which
   import style is chosen.
4. **v4 changes default error-message text**, which flows into the soft-failure
   `issues` strings built in `notangka-file.ts` (`issue.path.join(".")`: `issue.message`).
   Checked: **no test asserts on those strings**, and `loadScore` uses only
   `result.issues.length`. Low risk.
5. Existing schema code already looks v4-compatible — notably
   `z.record(z.string(), syllableSchema)` uses the two-argument form that v4 requires.

**Recommendation:** move to `zod@^4` proper and keep importing from `"zod"`, rather than
pinning `^3.25` and importing from `"zod/v4"`. The subpath form works but leaves the
codebase permanently reading as "v3 package, v4 code". Confirm the exact 4.x version at
install time.

**Sequencing:** folded into **the same OpenSpec change as phase 0** (user decision,
superseding the earlier suggestion of a separate change). It stays a distinct, separately
committable phase with its own acceptance bar — full test suite green, zero data-shape
change — so the isolation benefit is kept without the overhead of a second change folder
for what is a one-line dependency bump.

## Migration Strategy (high level)

**Version:** 1.4 → **2.0**. Per spec §3.18 a MINOR bump is additive-only; this is a shape
change, so it is the first MAJOR — exactly the case the empty registry was built for.

### The pipeline stays as it is

```
parseNotangka
  └─ parseRawInput          envelope | bare score | storage dump  (unchanged)
     └─ resolveScore
        ├─ resolveMigrationChain("1.4")   → [ m1_4_to_2_0 ]        (registry gains 1 entry)
        ├─ applyMigrationChain            → shape move + legacy keyChange normalize
        ├─ ~~normalizeKeyChange~~         → DELETED, folded into the migration (F2)
        ├─ scoreSchema.safeParse          → + .superRefine length invariant (decision 7)
        └─ normalizeHideEmptyVerses       → unchanged, Part-level
```

Only two edits to the pipeline: register one migration, delete one normalizer.
No new stages, no reordering.

### What the migrate function does

Given a raw 1.4 score:

1. Read `raw.parts[0].measures` — the de facto SSOT every reader already trusts.
2. For each measure index, emit `measureProperties[i]` from that measure's five fields.
3. **Fold in the legacy bare-string `keyChange` fix here** (was `normalizeKeyChange`) —
   this is the last point where the old shape is in hand.
4. Strip the five fields **and** `index` from every part's measures, leaving `{ notes }`.
5. Stamp `version: "2.0"`.

### Two policy decisions the migration needs — both settled

**P1 — parts disagree on a property.** `parts[0]` wins, **and the divergence is reported
through the existing `soft-failure` issues channel** so the user is told rather than
silently corrected. `parts[0]` matches every current reader, so this is the least
surprising resolution; the soft-failure path already exists and needs no new plumbing.

**P2 — parts have different measure counts.** **Pad shorter parts up to the maximum**
with rest-filled measures (existing `createMeasure` rest pre-fill, §3.1). Never truncate
— that loses notes. Never hard-fail — a recoverable file should open.

Neither case should occur in a file this editor wrote. Both need a defined answer anyway,
because the migration cannot throw on real user data.

Note the interaction with the Zod 4 prerequisite: P1's soft-failure reporting adds entries
to the same `issues` array whose message text v4 changes. Both touch that channel, which is
another reason to land the v4 upgrade first and separately.

### Test strategy

- **Keep one `sample/` fixture at v1.4 permanently** as the migration regression case in
  `samples.test.ts`. Regenerate the other eight to 2.0.
- Round-trip test: 2.0 score → serialize → parse → deep-equal.
- Migration unit tests for P1 (disagreeing parts) and P2 (ragged counts) — hand-built raw
  objects, not fixtures.
- Version-gate test: a 2.1 file still hard-fails as `newer-version`; a 1.4 file migrates.

### Not in scope for the migration

No downgrade path (2.0 → 1.4). The gate already hard-fails on newer files with a clear
message, which is the established behaviour.

## Next Steps

One OpenSpec change, `extract-measure-properties`, in two phases.

**Phase 0 — Zod 4 upgrade**

1. Bump `package.json` from `zod: ^3.24.1` to `^4`; confirm the resolved version at install.
2. `src/io/score-schema.ts` is the only file to touch — verify its schema code under v4.
3. Full test suite must pass with **no** data-shape change. That is phase 0's whole
   acceptance bar, and it should be separately committable.

**Phase 1 — the extraction**

4. Scaffold: `openspec new change "extract-measure-properties"`.
5. Write the proposal — reference spec §3 (data model) and §3.18 (versioning/migration).
   Non-goals must state that no rendering or interaction behaviour changes.
6. Write the design — the 1.4 → 2.0 migration is its centrepiece: registry entry,
   `normalizeKeyChange` folded in (F2), P1/P2 policies, `sample/` fixture handling
   (**keep one at v1.4**), `DEMO_SCORE` restructuring kept in sync with
   `sample/demo-score-sample.json`.
7. Call out the two high-severity implementation hazards explicitly in `tasks.md`:
   the `entry.ts:387-396` append loop (F1) and `measureProperties` copy-on-write (F3).
8. Update `not-angka-editor-spec-v29.md` data-model section and bump the spec version per
   the CLAUDE.md spec-refinement workflow.
9. Update `decision-history.md` — applying decision 10's ADHD prose shape.
