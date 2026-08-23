## Context

See `proposal.md — Why` for motivation, and `specs/` for the behaviour contract. The exploration that produced these decisions, with rationale for the ones that were live options, is `openspec/explore/2026-08-23-m8-import-export.md` (decisions 1–22) plus its sequence diagrams.

Three facts about the current code shape the approach:

- **The format already exists de facto.** `useEditorStore.ts` writes `JSON.stringify(score)` to localStorage and reads it back with `JSON.parse`. The bytes a `.notangka` file will contain are, minus the envelope, the bytes already in the browser. This is why the bare-score shape must be an accepted input: it is not a legacy concession, it is what every existing user's data looks like right now.
- **`normalizeKeyChange()` is a migration that predates the migration system.** It shape-sniffs `Measure.keyChange` on every load and upgrades a bare string to the object form. It is not version-gated, and no file ever carried a version that would identify it.
- **The renderer is pure.** `ScoreCanvas` takes props and emits SVG with no internal score state, so `showBarNumbers` and page geometry can be driven entirely from `Score` without a screen/print divergence. This is what makes WYSIWYG cheap here rather than a separate print renderer.

## Goals / Non-Goals

**Goals:**

- One code path from bytes to `Score`, shared by file open and localStorage hydration, so the two cannot drift.
- Version gating that is real infrastructure, not a stub — the "newer version" refusal must work on day one, even though the registry is empty.
- Leave change 2 (MusicXML) no format work to do: `exportPrefs` is reserved now so the register anchor has somewhere to live later.
- Keep the pure-renderer property intact. No print-only rendering path.

**Non-Goals:**

- Optimising the parse path. Scores are small; clarity wins over speed.
- A general-purpose migration framework. Two migration *kinds* exist (MINOR-additive needing nothing, MAJOR needing a step); build for those, not for hypotheticals.
- Making `zod` the source of truth for types. `types.ts` stays canonical; the schema validates against it.

## Decisions

### 1. A single `parseNotangka(text) → Result` pipeline, with the caller resolving policy

The pipeline runs: JSON parse → shape disambiguation → version gate + migrate → schema validate. It returns a discriminated result — hard failure, soft failure with the score and its issues, or success — and **does not decide what to do about it**. The two callers apply different policy to the same outcomes:

| Outcome | File open | localStorage hydration |
|---|---|---|
| Hard failure | Error, keep current score | Fall back to `DEMO_SCORE` |
| Soft failure | Prompt, user chooses | Load anyway, warn non-blockingly |
| Success | Load | Load |

*Alternative considered:* a single `loadScore()` that handles policy internally, with a flag for "is this from a file". Rejected — the flag would gate four separate behaviours, which is a policy table wearing a boolean's clothing. Separating the pure pipeline from the policy makes the table above explicit and testable without mocking a file picker.

The asymmetry on soft failure is deliberate and worth stating plainly: on file open, discarding an invalid file costs the user nothing, because they still have the file. On hydration, refusing to load means discarding the user's only copy of their work. So hydration loads a schema-invalid score and complains; open asks first.

### 2. Shape disambiguation happens before validation, by discriminator not by shape-guessing

Three accepted inputs, checked in this order:

1. `typeof raw["not-angka-score-v1"] === "string"` → storage dump; parse the inner string, recurse once (bounded — the inner value is always a bare score).
2. `raw.format === "notangka"` → envelope.
3. `Array.isArray(raw.parts)` → bare score.
4. Otherwise → hard failure, "not a recognised score file".

Each test is a positive discriminator on a field the other shapes do not have, so ordering is for readability, not correctness. The storage-dump check is first only because it is the one shape whose payload must be unwrapped before anything else can look at it.

Doing this before validation is what lets the error message be *"this isn't a score file"* rather than a wall of missing-field complaints — the difference between a user learning they picked the wrong file and a user thinking their score is corrupt.

*Alternative considered:* try the Zod schema against each candidate shape and take the first that validates. Rejected — it makes the failure message for a genuinely corrupt score indistinguishable from that of a wrong-file-type, which is the exact confusion the two-tier model exists to prevent.

### 3. The migration registry ships empty, and that is the point

`1.0 → 1.1` adds `pageSize` and `showBarNumbers` as optional fields. Under the §3.18 MINOR rule this needs no migration function — defaults are applied by the schema's `.default()`, and the version gate simply accepts any MINOR at the same MAJOR.

What gets built is: the ordered-step registry, the chain resolver, the version comparison, and the "newer version of the editor" refusal. All exercised by tests with fixture versions; none exercised by a real migration yet.

This is worth building now rather than when first needed, because the failure mode it prevents — a future file silently loading as if it were current, and being written back with fields lost — is unrecoverable and silent. The machinery is cheap; the bug is not.

**`normalizeKeyChange` becomes a pre-pass, not a registered migration.** It runs before the version gate, unconditionally, and stays shape-sniffing. Registering it as `Migration { from: "0.9" }` would be fiction: no file was ever stamped `0.9`, so the chain resolver could never select it. Naming it what it is — a legacy tolerance pass — keeps the registry honest as a *version*-keyed structure.

### 4. `exportPrefs` is reserved in the envelope now, defaulted and unread

Change 2 needs to persist the MusicXML register anchor (exploration decisions 1 and 6). Writing the field now, defaulted to `{}` and touched by nothing, means change 2 adds no format revision at all. A file saved today will carry an empty `exportPrefs`; a file saved after change 2 will carry a populated one; neither needs a version bump, because the field is already in the schema as optional.

*Trade-off accepted:* a field in the format that does nothing until the next change. The alternative — adding it in change 2 — is a `1.1 → 1.2` bump and a second round of round-trip tests, to avoid one empty object.

### 5. Save is always "Save As"; the filename is tracked anyway

Without the File System Access API there is no retained file handle, so every save is a fresh download and the browser decides the final location. The editor still tracks `currentFilename` — set on open, set on save — because it drives the top bar display, the modified indicator, and the suggested filename on the next save. Tracking it is useful even though it cannot be authoritative.

Known consequence, accepted rather than mitigated: a user who opens `hymn.notangka`, edits, and saves may end up with `hymn (1).notangka` in their downloads folder. The dirty flag will read clean, correctly — the work *is* saved — but the user's disk has two files. This is inherent to download-based save and is why the File System Access API is the obvious later upgrade. The pipeline is designed so that upgrade touches only the save/open call sites, not the format or the parse path.

### 6. Print geometry via `@page` and a print stylesheet, not a second renderer

`@page { size: <pageSize>; margin: <margins> }` is emitted from the score's settings; a `@media print` block hides chrome via a class on the app shell; `break-inside: avoid` on system rows prevents mid-row splits. The score SVG is untouched between screen and print — that is the WYSIWYG guarantee, and it holds only because the renderer is already pure.

`showBarNumbers` is a layout-engine input, not a CSS toggle. Hiding the boxes must reclaim `BAR_NUMBER_BOX_WIDTH` from the row's left offset, so the flag has to reach `computeLayout`, not just the barline pass. This is the one place where a print setting genuinely changes layout rather than styling — worth calling out, because treating it as CSS would leave an empty gutter and violate the spec scenario.

### 7. Zod schema mirrors `types.ts` by hand

`types.ts` stays canonical; the schema is a parallel structure kept in sync manually, with `.default()` on newly-optional fields doing double duty as the MINOR-bump defaulting mechanism.

*Alternative considered:* infer types from the schema (`z.infer`), making the schema canonical. Rejected — it would invert the project's existing model layer, where `types.ts` is the documented source of truth referenced throughout `CLAUDE.md` and the product spec, and it would put a runtime library in the type path of every model file.

*Risk this creates:* the schema can drift from `types.ts` silently. Mitigated by a type-level assertion that the schema's inferred output is assignable to `Score`, so drift becomes a compile error rather than a runtime surprise.

## Risks / Trade-offs

- **Schema drifts from `types.ts`** → a compile-time assertion that `z.infer<typeof scoreSchema>` is assignable to `Score`. Catches added and retyped fields; will not catch a field the schema forgot to mark required, so the round-trip test on `DEMO_SCORE` backstops it.
- **Soft-failure load leaves the editor in a broken state** → the spec requires New Score to always work. Concretely, New Score must not read anything from the current score, and the top-level error boundary must offer it as the recovery action.
- **Three input shapes make the parse path the most branch-heavy code in the app, on the one path that must never be fragile** → each branch is a positive discriminator with its own test, including a fixture per shape and one that matches none. The recursion on the storage-dump shape is bounded to one level.
- **The `1.0 → 1.1` bump is invisible in testing** because both versions load identically → deliberately test the *gate*, not the outcome: a fixture at `2.0` must be refused, and a fixture at `1.0` must come back with `pageSize: "A4"` present, proving defaulting ran rather than the field merely being absent.
- **`showBarNumbers` touches the layout engine** → highest-regression-risk item in the change. Every existing layout test runs with the flag defaulting to true, so the default path is covered by existing tests; the false path needs its own.
- **Download-based save can produce duplicate files on disk** (decision 5) → accepted, not mitigated. Documented as the motivation for a later File System Access upgrade.

## Migration Plan

No data migration runs. The version moves `1.0 → 1.1` additively, so:

- Existing localStorage scores load unchanged and gain the two new fields at their defaults on first hydration.
- The next autosave rewrites them stamped `1.1`. This is one-way — a score touched by this build will report `1.1` to an older build, which has no version gate and will simply load it, ignoring the new fields. Acceptable: the fields are display-only and the older build's behaviour is its current behaviour.
- `sample/*.json` are converted to real `.notangka` envelopes as part of the change. `export-import-data-manually.md` is kept, with a note that it is now a fallback rather than the primary route.

Rollback is reverting the build. No stored data is destroyed or restructured; a `1.1` score loaded by the reverted build works, minus the two new settings.

## Open Questions

None. Design-level decisions that were genuinely open were resolved during exploration; the remaining unknowns are implementation details that do not affect the specs, the approach, or the task breakdown.
