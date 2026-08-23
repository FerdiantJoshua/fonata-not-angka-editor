# Exploration: M8 — Import / Export (`.notangka` first, then MusicXML round-trip)

**Status:** Scope settled — all questions answered. Ready to scaffold change 1.
**Last updated:** 2026-08-24 (decision 14 revised)

## What We're Exploring

Milestone M8 from `not-angka-editor-spec-v25.md` §8:

> **M8 — Import / Export** | MusicXML export (full, standard 4.0), MusicXML import (pitch → scale degree conversion), `.notangka` file format with versioning, PDF export via browser print.

User-imposed ordering for this exploration:

1. **First:** get `.notangka` output working (save / open / versioning / migrations).
2. **Then:** MusicXML round-trip import/export compatibility.

PDF export is nominally in M8 but is already partially satisfied (`window.print()`); scope TBD.

## Context Gathered

### Relevant spec sections

| § | Topic |
|---|---|
| 3.18 | Save & file management, `.notangka` versioning convention, migration module interface |
| 3.19 | MusicXML import / export behaviour, conversion report |
| 3.20 | PDF export (browser Print API + print CSS; print settings) |
| 4.4 | MusicXML round-trip fidelity table (what maps to what) |
| 4.4.1 | Note ↔ MusicXML conversion — single-dot-max collapse, tuplet verbatim, rest expansion. Full rule + example tables. |
| 7.4 / 7.5 / 7.7 / 7.17 | Resolved decisions: round-trip scope, `.notangka` versioning, collapsed multi-rest export, dots/tuplets round-trip |

The spec is unusually complete on the **note-level** MusicXML rules (§4.4.1 has full mapping tables in both directions). The gaps are at the **score/part level** — see Open Questions.

### Current code state

**`.notangka` — ~80% already exists in effect, 0% as a feature.**

- `src/store/useEditorStore.ts`
  - `LOCALSTORAGE_KEY = "not-angka-score-v1"`; `loadScore()` = `JSON.parse` + `normalizeKeyChange`; `debouncedSaveScore()` = `JSON.stringify`, 2s debounce.
  - The on-disk `.notangka` payload is therefore already, in practice, `JSON.stringify(score)`.
  - `normalizeKeyChange()` is a **precedent for a migration**: it tolerantly upgrades legacy `Measure.keyChange: string` to `{ key, tonicMode }`. It is *not* version-gated — it runs unconditionally and shape-sniffs.
  - `loadScore()` does **no validation** — corrupt or foreign JSON silently becomes the score.
- `src/model/constants.ts` already exports `CURRENT_VERSION = "1.0"`, currently referenced nowhere except being baked into fixtures' `Score.version`.
- No migration module exists. No `src/io/` or `src/serialization/` directory exists.
- `sample/demo-score-sample.json` and `sample/bagimu-negri-sample.json` are **localStorage dumps**, shaped `{"not-angka-score-v1": "<stringified score>"}` — not `.notangka` files. Paired with the root-level `export-import-data-manually.md`, which documents a DevTools-console copy/paste workaround. **M8 exists to kill that workaround.**

**UI is stubbed and waiting.**

- `components/editor/top-bar.tsx` already has the full File menu: New Score / Open… / Save / Import MusicXML… / Export MusicXML, plus an "Export PDF" button. Props: `onNewFile`, `onOpenFile`, `onSaveFile`, `onExportPdf`, `onExportMusicXml`, `onImportMusicXml`.
- `src/App.tsx:667-672` — every handler is a no-op stub except `onNewFile` (opens the dialog) and `onExportPdf` (`window.print()`). The comment at line 668 literally reads `/* M8: file open/save + MusicXML import/export */`.
- `filename` is faked: `filename={score.title || "Untitled Score"}` (`src/App.tsx:666`). There is **no real filename state, no dirty flag, no recent-files list**.
- `UiState` has no slot for a conversion-report dialog or an unsaved-changes prompt.

**MusicXML — nothing exists.**

- No XML dependency installed. `package.json` has no `fast-xml-parser`, no `musicxml-interfaces`, no zip library.
- Spec §4.1 prescribes: `musicxml-interfaces` (types) + `fast-xml-parser` (reading) + **hand-written serializer** for writing.
- A real-world reference file sits at repo root: `great-is-thy-faithfulness.xml` — MuseScore 3.6.2 export, **MusicXML 3.1 partwise** (not 4.0), with `<defaults>`, `<page-layout>`, `<credit>`, per-part `<clef>`. Good import fixture; also a reminder that real inputs are 3.x, not 4.0.

### Data model facts that matter for conversion

| Fact | Source | Consequence |
|---|---|---|
| `Note.octave` is **relative**: `0 = reference, +1 = one dot above` | `types.ts`, spec §4.3 line 796 | There is **no absolute pitch anchor anywhere in the model**. MusicXML needs `<octave>` as an absolute number. |
| `Part` has `id, name, color, visible, measures, lyricLines` only | `types.ts` | No clef, no instrument, no MIDI program, no register anchor. |
| `Score.keySignature` is `{type: "fifths" \| "fourths" \| null, value}` | `types.ts` | Maps cleanly to `<fifths>` (fourths becomes negative). |
| `Measure.keyChange` is `{ key: string, tonicMode }` where `key` is a **name** ("E") | `types.ts` | Asymmetric with `Score.keySignature`. `nameToKeySignature()` in `key-mapping.ts` bridges it — but only for the 13 keys in its table; it **throws** on anything else. |
| `Score.tonicMode` / `effectiveTonicMode()` — `"do"` or `"la"` (others reserved) | `access.ts:38` | Under `la`, degree 1 is the *relative minor* tonic, not the major tonic. Degree-to-pitch must route through `relativeMinorName()`. |
| `Note.tied: boolean` means "tied to the next note" (tie **start**) | spec §2.2.2 | Export emits start on the flagged note, stop on its successor. Import must set the flag on the predecessor. |
| `Note.duration` `whole`/`half` are legal **only** when `tuplet !== null` | `types.ts`, spec §2.2 | Exactly why §4.4.1 exists. |
| `Slur` is score-level with `partId`, `startNoteId`, `endNoteId`, `direction` | `types.ts` | Maps to `<slur>` `number` + `placement`. Bézier is renderer-computed, not stored. |
| `Annotation.partId: null` = "above all parts" | `types.ts` | A MusicXML `<direction>` must live inside some `<part>`. Needs a carrier convention. |
| `Measure.collapsed` / `collapseGroupSize` | `types.ts` | Decision §7.7: export individual rest measures, not `<measure-rest/>`. |
| `Score.lineBreaks: number[]` | `types.ts` | Maps to `<print new-system="yes"/>`. |
| `DEFAULT_DIVISION = 120` | `constants.ts` | Maps to `<divisions>` (per quarter). |

### The central architectural problem

```
   .notangka (relative)                     MusicXML (absolute)
   --------------------                     -------------------
   S:  degree 1, octave 0    ---- ??? ---->  <pitch> ? </pitch>
   A:  degree 1, octave 0    ---- ??? ---->  <pitch> ? </pitch>
   T:  degree 1, octave 0    ---- ??? ---->  <pitch> ? </pitch>
   B:  degree 1, octave 0    ---- ??? ---->  <pitch> ? </pitch>

   All four are "the tonic, reference octave" in not angka.
   In real SATB they are four different absolute pitches
   spanning roughly two octaves.
```

The model deliberately stores *no* absolute pitch (spec §3.18: "all notes in not angka terms (scale degree + octave, not absolute pitch)"). MusicXML export cannot avoid choosing one. Import has the mirror problem: given `E3` in a Bass part, is that degree 3 octave 0, or degree 3 octave −1?

This is the single decision that gates the whole MusicXML half of M8.

## Open Questions

None. Rounds 1–3 plus the key-handling follow-up are all answered — see Decisions Made.

## Decisions Made

| # | Question | Decision | Rationale |
|---|---|---|---|
| 0 | Ordering within M8 | `.notangka` first, MusicXML second | User directive at exploration start. `.notangka` is the lower-risk, higher-daily-value half. |
| 1 | B1 — pitch anchoring | **Fixed global anchor plus an export-time dialog.** Everything anchors to one octave (tonic = a single configurable octave); the MusicXML export dialog lets the user override per part. **No `Part` schema change.** | Keeps the data model free of absolute pitch, exactly as spec §3.18 intends. The register question is a *rendering-target* concern, not a *score* concern, so it belongs at the export boundary rather than in `Score`. |
| 2 | B2 — new `Part` field? | **No.** `Part` is untouched, so `Score` is untouched, so `CURRENT_VERSION` stays `"1.0"` and phase 1 ships **zero** migrations (only the migration *machinery* plus the `normalizeKeyChange` precedent folded into it). | Follows from decision 1. Substantially shrinks phase 1. |
| 3 | E2 — change split | **Two changes.** Change 1 = `.notangka` file format **plus PDF export**. Change 2 = MusicXML round-trip (export then import). | User directive. PDF rides along in change 1 because it is also a File-menu output path and shares the same top-bar wiring. |
| 4 | A1 / A4 — file shape and I/O | **Envelope plus download/picker.** File is `{ format: "notangka", version, score, savedAt }`, written with `<a download>` and read with `<input type="file">`. No File System Access API. | Works in every browser. Consequence to accept: **"Save" is always "Save As"** — there is no silent overwrite of the opened file. |
| 5 | C1 / C2 / C3 — MusicXML target | **MusicXML 4.0, pragmatic fidelity.** Emit `version="4.0"` but restrict to elements common to 3.1+ so MuseScore, Sibelius and Finale all read it. **Skip** `bezier-x`/`bezier-y` on slurs and **skip** the custom extension namespace. | Spec §3.19 asks for 4.0. Bézier would couple the exporter to the layout engine (which needs a canvas width) for cosmetic gain; the custom extension only carries two display preferences. Both are deferrable without touching music data. |
| 6 | F2 — anchor persistence | **In the `.notangka` envelope.** `exportPrefs: { anchorOctave, perPartOverrides }` sits alongside `score` in the envelope. The export dialog pre-fills from it and writes back. | The envelope is not `Score`, so this costs no model change and no version bump. It travels with the file, which makes `score → MusicXML → score` octave-stable. |
| 7 | F1 — file management scope | **Save/open plus a real filename and dirty flag.** Track `currentFilename` and `isDirty` in `UiState`; the top bar shows the actual filename with a modified marker; New Score and Open prompt before discarding unsaved work. **Recent files deferred.** | Filename is currently faked from `score.title` (`src/App.tsx:666`). Recent files are the weakest item in §3.18 anyway — browser security means re-opening still needs the picker, so the list is a reminder, not a shortcut. |
| 8 | F3 — PDF scope | **Print CSS plus a settings dialog, persisted in the score.** Page size, margins, font size, measures-per-row override, bar numbers on/off. | Full §3.20. Margins and `fontSize` already live in `ScoreDisplaySettings`, and `measuresPerRow` already lives on `Score` — so this is largely wiring existing state to a dialog. **But `pageSize` and `showBarNumbers` are genuinely new** (see below). |
| 9 | A6 — open validation | **Zod schema, warn but load anyway.** Full validation against a Zod schema for `Score`; on failure, show what is wrong and let the user load regardless. | `zod` is already a dependency, and the schema doubles as executable documentation of the format. The permissive load is a deliberate recovery affordance for partly-corrupt files. |
| 10 | A5 — localStorage hydration | **Shares the pipeline.** `loadScore()` runs the same validate-and-migrate path as file open. | One entry point into the store; the two paths cannot drift. Costs a little startup time. |
| 11 | E3 — sample files | **Convert `sample/*.json` to real `.notangka` files.** `export-import-data-manually.md` is **kept**, not deleted. | The samples become first-class fixtures. The manual doc stays as a fallback/reference even once the feature lands. |
| 12 | Open tolerance | **The file picker also accepts the localStorage-dump shape** `{"not-angka-score-v1": "<stringified score>"}` and unwraps it. | Anything users already saved by hand keeps working with no conversion step. Third accepted input shape alongside envelope and bare score. |
| 13 | D1 — import loss policy | **Best-effort, report everything.** Chords collapse to the top note, grace notes are dropped, parts beyond 5 are dropped, 64th notes round up to 32nd. Every lossy decision is listed in the conversion report. Only unparseable XML hard-fails. | Most useful behaviour for a notation converter; refusing real MuseScore output would make import near-useless. |
| 14 | D3 — tonic detection | **Heuristic as autofill only; the key/tonic dialog is ALWAYS shown.** Every import opens a dialog pre-filled with the detected key (from `<key><fifths>`) and the detected tonic mode (guessed from the final bass note: ends on the major tonic → `do`, on the relative minor → `la`). The import does not proceed until the user confirms. | **Revised 2026-08-24.** Tonic mode silently changes how every pitch in the score reads, so it must never be chosen on the user's behalf. The heuristic saves typing; it does not grant consent. Supersedes the earlier "detect and surface in the report" form, and makes the §3.19 "prompt when `<key>` is absent" rule a special case (empty autofill) rather than a separate path. |
| 15 | C5 — `.mxl` | **Out of scope. Deferred to a future milestone.** Change 2 reads and writes plain `.musicxml` only. | User directive. Note the consequence: MuseScore's *default* save is `.mxl`, so users must explicitly choose uncompressed when handing a file to the app. |
| 16 | C6 — `<credit>` | **Emit them.** Title, composer, lyricist and footer are written as `<credit>` blocks in addition to `<work>` and `<identification>`. | Without `<credit>`, the text lives only in file properties and never appears on the page in MuseScore. |
| 22 | Key-table coverage | **Extend `key-mapping.ts` to all 15 standard keys** — add C#/A#m (7 sharps) and Cb/Abm (7 flats) to both `KEY_SIGNATURE_TO_NAME` and `NAME_TO_KEY_SIGNATURE`, plus the matching `RELATIVE_MINOR` entries. Belongs in change 2. | Covers every signature MusicXML's `<fifths>` can express (−7..+7), making the `nameToKeySignature()` throw genuinely unreachable rather than merely guarded. |
| 17 | C4 — clef | **Its own control in the export dialog**, not derived from the anchor octave. | Tenor parts conventionally use `treble-8`, which no anchor-octave rule would infer correctly. |

### Decided by default (obvious calls, flagged rather than asked)

| # | Question | Call | Rationale |
|---|---|---|---|
| 18 | A2 — other envelope state | **No.** The envelope carries `score` and `exportPrefs` only. Zoom, cursor and active part stay in localStorage. | Spec §4.3 already states `UserViewState` is localStorage-only. |
| 19 | D2 — conversion report UI | **Modal dialog**, matching the existing dialog conventions (`key-change-dialog`, `time-signature-dialog`, `new-score-dialog`). | Consistent with the codebase; the report needs enough room to list per-measure entries, which a toast cannot give. |
| 20 | D4 — import target | **Replaces the current score, behind the unsaved-changes prompt** from decision 7. | The dirty flag already exists for this purpose; a second target would need a whole second render surface. |
| 21 | D5 — `<divisions>` | **Normalize on read** to `DEFAULT_DIVISION = 120`. Mid-score divisions changes are honoured during parsing, then folded away. | The model has a single fixed division. MuseScore commonly emits 480; 480 → 120 is exact. Non-divisible values round and get a report entry. |


### Consequences to carry into the proposals

**Decision 8 reintroduces a schema change in change 1 — but a cheap one.**

`showBarNumbers` exists **only** in the orphaned prototype (`app/page.tsx:80`, `components/editor/score-canvas.tsx:73`) — not in `src/model/types.ts` and not in the live `src/renderer/`, which always draws bar numbers. `pageSize` does not exist anywhere. Both are new fields on `ScoreDisplaySettings`.

Per spec §3.18 this is an **additive** change, so it is a **MINOR** bump: `"1.0"` → `"1.1"`, and *old files load without a migration function*. Change 1 therefore still ships **zero `Migration` objects** — the fields are optional with fallbacks to `DEFAULT_DISPLAY_SETTINGS`. The migration registry stays empty; only the machinery (chain resolution, the "created with a newer version of the editor" error path) gets built.

**Decision 9 needs a two-tier failure model.** "Warn but load anyway" applies to *schema* failures. It cannot apply to a file that will not `JSON.parse`, or whose envelope `format` is not `"notangka"` — those are hard rejects. Tier 1 = unparseable or not-our-format → reject with an error. Tier 2 = parses and is our format but fails the Zod schema → warn, list the offending fields, offer to load.

**`normalizeKeyChange()` needs a home.** It is a pre-`1.0` legacy fixup that is not version-gated and shape-sniffs on every load. It should either move behind the new pipeline as a tolerant pre-pass, or become an explicit `Migration { from: "0.9", to: "1.0" }`. Leaning pre-pass, since no file ever actually carried `version: "0.9"`.

**Test harness exists.** `vitest` is wired (`pnpm test`), with `src/hooks/useKeyboardHandler.test.ts` and `src/renderer/hit-testing.test.ts` as precedent. Round-trip property tests (`score → xml → score`) are cheap to add — this de-risks the earlier "no test harness" concern.

## Risks & Unknowns

| Risk | Severity | Status |
|---|---|---|
| No absolute-pitch anchor in the model | ~~High~~ | **Resolved** — decision 1: fixed global anchor plus export dialog, persisted in the envelope (decision 6). Model untouched. |
| `Part` schema change forcing a second version bump | ~~Medium~~ | **Resolved** — decision 2: no `Part` change. |
| No test harness for round-trip property testing | ~~Medium~~ | **Resolved** — `vitest` is wired (`pnpm test`) with two existing test files as precedent. |
| Bézier / layout-engine coupling in the exporter | ~~Low~~ | **Resolved** — decision 5: Bézier attributes dropped. |
| Lossy import of rich real-world MusicXML | ~~Medium~~ | **Accepted** — decision 13: best-effort plus a full conversion report. |
| `nameToKeySignature()` throws on keys outside its table | ~~Medium~~ | **Resolved** — decision 22: table extended to all 15 standard keys, so the throw is unreachable for any valid `<fifths>` value. |
| "Warn but load anyway" (decision 9) can leave the editor in a state the user must escape. Needs the two-tier failure model, plus a guaranteed escape (New Score always works). | Medium | Open — design detail for change 1 |
| Three accepted input shapes on open (envelope, bare score, localStorage dump — decisions 4/12) means the parser must disambiguate before validating. Adds branching to the one path that must never be fragile. | Medium | Open — design detail for change 1 |
| Decision 4 means "Save" is always "Save As" — every save re-prompts for a location. Combined with the dirty flag (decision 7), this may feel noisy on a long session. | Low | Accepted consequence |
| `.mxl` deferred (decision 15) while MuseScore's *default* save is `.mxl`. Users must explicitly choose uncompressed to hand a file to the app; expect this to be reported as a bug. | Low | Accepted — future milestone |
| `showBarNumbers` needs new renderer support — the live `src/renderer/barline-renderer.tsx` always draws bar numbers; the only prior art is the orphaned prototype. | Low | Open — change 1 task |
| Decision 8 adds `pageSize` + `showBarNumbers` to `ScoreDisplaySettings` → MINOR bump `1.0` → `1.1`. Additive, so no `Migration` object needed, but `CURRENT_VERSION` and the spec must move together. | Low | Open — change 1 task |

## Next Steps

1. Scaffold **change 1** via `openspec new change "notangka-file-format-and-pdf-export"` — **not** by hand.
2. Write its proposal, then design, then delta specs, then tasks. Expected spec surface:
   - `score-persistence` — **modified**: hydration now runs the validate-and-migrate pipeline (decision 10).
   - `file-io` — **new capability**: envelope format, the three accepted input shapes, two-tier failure model, migration machinery, filename and dirty tracking.
   - `print-export` — **new capability**: print stylesheet plus the §3.20 settings dialog.
   - `score-data-model` — **modified**: `pageSize` and `showBarNumbers` on `ScoreDisplaySettings`; `CURRENT_VERSION` → `"1.1"`.
3. Bump the product spec (`not-angka-editor-spec-v25.md` → `v26`) per the CLAUDE.md spec-refinement workflow, since decisions 1, 6, 8 and 15 change what §3.18, §3.19, §3.20 and §4.4 say. Update `openspec/config.yaml` and `CLAUDE.md` references with it.
4. Leave **change 2** (`musicxml-round-trip`) unscaffolded until change 1 is implemented, so its design builds on the real envelope and `exportPrefs` shapes rather than a guess.
