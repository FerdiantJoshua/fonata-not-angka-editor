# Exploration: MusicXML Import / Export (M8 change 2)

**Status:** Import shipped 2026-11-20 as `musicxml-import` (see `decision-history.md`). All questions resolved. Change 2a `musicxml-export` proposed (2026-11-18) at `openspec/changes/musicxml-export/` and refreshed against commits up to `4e02641` (2026-11-20). Export shipped and archived (`2026-11-20-musicxml-export`). Change 2b `musicxml-import` proposed (2026-11-20) at `openspec/changes/musicxml-import/`.
**Last updated:** 2026-11-20

## What We're Exploring

The second half of M8 (`fonata-spec-v37.md` §8; was v34 when this exploration started): MusicXML export (standard 4.0) and MusicXML import (absolute pitch → scale degree). Change 1 (`.notangka` file format + PDF) shipped in Aug 2026.

Predecessor exploration: [2026-08-23-m8-import-export.md](2026-08-23-m8-import-export.md). Its change-2 decisions are carried forward below unless revised.

Since Aug the model grew (measureProperties, repeats, voltas, anacrusis, divisi, chords, rehearsal, hairpins, navigation, page breaks, hide-empty parts). The user wants **every existing feature in scope** (Q4), so this exploration re-scopes change 2 against today's model.

## Context Gathered

### Spec surface

| § | What it says | State |
|---|---|---|
| 3.18 (v37 line 766) | `Ctrl+O` Open loads `.fonata`/`.notangka`/`.json` **or MusicXML (`.xml`/`.mxl`)** | **Wrong now** — decision 1: MusicXML goes through the Import menu only. Fix in the spec bump. |
| 3.19 | Export: Bézier slur values, custom extension namespace | **Stale** — this text predates the Aug decisions (it was never updated after them). Per user rule "use the latest", Aug decision A5 wins: no Bézier, no custom namespace. |
| 3.19 | Import "up to 5 voices (parts)" | Superseded — decision 3: cap 10. |
| 4.4 | Mapping table; chords + rehearsal "not in v1"; divisi → `<chord/>` | Chords + rehearsal now in scope (decision 7). |
| 4.4.1 | Full dot / tuplet / rest-expansion rule tables | Current. |
| 4.1 | `musicxml-interfaces` + `fast-xml-parser` + hand-written serializer | Neither dep installed. |
| 6 | `<wedge>`, `<segno>`/`<coda>`/`<words>`, slur `placement` export "not implemented" | In scope (decision 7) — remove from §6. |

### Code state

- `src/io/` has `notangka-file.ts`, `score-schema.ts`, `migrations.ts` + tests. No MusicXML code.
- `ExportPrefs = Record<string, unknown>` (`src/io/notangka-file.ts:7`), in the store, round-trips through save/open.
- `components/editor/top-bar.tsx` — "Import MusicXML..." / "Export MusicXML" menu items exist, **disabled** (File menu now also has a Recent submenu, v37).
- `src/App.tsx` — both MusicXML handlers are still `() => {}`.
- `src/App.tsx` — Open picker `accept=".fonata,.notangka,.json"` (stays that way, decision 1).
- `vitest.config.ts` — `environment: "node"` → no `DOMParser` in tests. Supports `fast-xml-parser`.

### Code facts checked this round

| Fact | Where | Consequence |
|---|---|---|
| **No part cap in code.** `scoreSchema.parts` is an unbounded array; `addPart` has no limit. "5" exists only in spec text and `PART_NAME_DEFAULTS` (5 default names). | `src/io/score-schema.ts:182`, `src/model/mutations/parts.ts:24`, `constants.ts:76` | Cap 10 on import is safe. Parts 6–10 get the fallback colour (`PART_COLOR_FALLBACK`) and the imported name. |
| A row taller than the page already overflows by design | `openspec/specs/print-pagination/spec.md:31` | 10 parts × lyrics won't break pagination, just overflow a page. |
| **Octave is unbounded in the file**, clamped to ±`MAX_OCTAVE` (4) only by edits | `score-schema.ts:30`, `constants.ts:92`, `entry.ts:737` | Out-of-range imports are legal data. **But** `shiftOctaveOnNote` does `clamp(octave + delta, -4, 4)` — pressing ↑ on an octave-6 note sets it to **4** (moves it *down*). Must be fixed for the range shift (Q-B). |
| **Ticks per quarter is per measure:** `computeDivision(notes) = lcm(120, every tuplet actual in the measure)`. 120 already divides by 2,3,4,5,6,8,10; only 7, 9, 11 widen it. | `src/model/accessors/ticks.ts:39` | One 11-tuplet → 120 × 11 = **1320** per quarter (user's number is right for a single tuplet). Several sizes in one measure stack: lcm(120,7,9,11) = **27720** = `CHORD_TICKS_PER_QUARTER`, the true maximum. Note it's per **quarter**, not per bar. |
| `tonicMode` is **label-only** — it changes the header prefix (`Do = C` / `La = A`) and nothing else; degree → pitch never reads it | `header-renderer.tsx:77`, `relativeMinorName` only used there | La is la-based minor (6 = A in C). Export pitch math ignores tonic mode. sol/mi/re/fa/ti are equally safe. |
| Accidentals are drawn **per note**, no measure carry in the renderer. Spec §2 line 83 says natural "cancels a previous accidental within a measure" | `note-renderer.tsx:94`, spec line 83 | Resolved by decisions 15 + 21 (no carry, natural = courtesy). Was: ambiguous whether a plain `4` after `4♯` in the same bar means 4 or 4♯ → Q-C. |
| `Annotation` type `text` exists; `modulationCue` value is plain text with mark syntax (`5/`, `5\`, `5.`) | `types.ts:10`, `src/renderer/cue-syntax.ts` | Export cue as `<words>` with the raw value. Import reads `<words>` back as `text`. One-way. |

### Updates since the proposal (commits `a9fb6a8`..`4e02641`, 2026-11-19/20)

| Change | Where | Effect on MusicXML |
|---|---|---|
| **Tie target rule (v35):** a tied note ties to the **next non-dot note of the same voice**, skipping its own sustain dots, across barlines. A rest first = no tie. Only `type: "note"` can be tied. | `src/model/accessors/ties.ts` (`buildTieTargets`), spec v37 §2 | **Resolves the export design's tie assumption:** `tied` sits on the head note, never on a dot. Export uses `buildTieTargets` — tie start on the run's last exported note, tie stop on the target. A dangling `tied` (rest next) writes no tie. Decision 23. |
| **Volta hooks on true ends only (v35):** every volta draws a right-hand hook at its last measure, whether or not a repeat mark is there. | spec v37 §3 (line 939) | Export writes `<ending type="stop">` at every volta's end — never `discontinue` (which draws no hook). Decision 24. |
| **Heavy first barline (`2e6beb8`):** the score's very first boundary renders heavy + thin (mirrored final bar) when no repeat opens there. | `barline-glyphs.ts` (`isScoreStart`) | Render-only house style, not stored data. **Not exported** (staff notation has no opening barline). Default call D10. |
| **Repeat glyph shape (v36):** `‖:` / `:‖` standard shape. | `barline-glyphs.ts` | No effect — still `<repeat forward/backward>`. |
| **Recent scores (IndexedDB, v37):** the current envelope, `exportPrefs` included, is stored before New/Open/restore; a restore loads its `exportPrefs`. | `src/io/recent-scores.ts`, `App.tsx` | Export settings travel with Recent entries for free. The planned export-settings autosave key must also be overwritten on a Recent restore. |
| **`titleCreditGap` (format v3.9):** display setting, `CURRENT_VERSION` = 3.9. | `types.ts`, `score-schema.ts` | Not exported (display setting). The "no format version change" scenario now means: stays 3.9. |
| **Footer watermark** "Created with Fonata (url)" on every printed page. | `header-renderer.tsx`, spec v37 §3 | Not a `<credit>`; Fonata is named in `<encoding><software>` instead. Default call D11. |
| **Chord band now below annotation bands (v37).** | layout | No effect on export (`<harmony>` has no band order). |
| **Annotation clipboard, Guide dialog, mobile soft keyboard, Mac key names.** | various | No effect. |
| **Spec renamed v34 → v37.** Drift items (§2 natural, §3.18 Open `.mxl`, §3.19 Bézier/namespace, §6 row) are all still present. | `fonata-spec-v37.md` | Export change's spec task now targets v37. |

### Reference fixture: `great-is-thy-faithfulness.xml`

MuseScore 3.6.2, **MusicXML 3.1 partwise**, 11 measures, 3/4, `<fifths>-3` (Eb). One `<part>` (Piano), `<staves>2</staves>`, voices 1/2 on staff 1, 5/6 on staff 2 (SATB as a piano reduction). 20 `<backup>`, 4 `<wedge>`, 2 `<dynamics>`, 1 `<metronome>`, 12 slurs, ties, 2 tuplets, multi-line `<creator>`.

With decision 3 (option B), its import candidates are:

```
 MusicXML (part, staff, voice)             Fonata part
 P1 Piano, staff 1, voice 1  ------------> S
 P1 Piano, staff 1, voice 2  ------------> A
 P1 Piano, staff 2, voice 5  ------------> T
 P1 Piano, staff 2, voice 6  ------------> B
```

### Model features vs MusicXML (all in scope, decision 7)

| Fonata | MusicXML export | Import back |
|---|---|---|
| `repeatStart` / `repeatEnd` / `repetitionCount` | `<barline><repeat direction="forward/backward" times=N>` | Yes |
| `Score.voltas` | `<barline><ending number=... type="start/stop">` + text (always `stop`, decision 24) | Yes (`number` → `text`; `discontinue` read as an end too) |
| `partialLength` on bar 0 (anacrusis) | `<measure number="0" implicit="yes">` | Yes |
| `barlineEnd` double / final / heavy / double-heavy | `<bar-style>` light-light / light-heavy / heavy / heavy-heavy | Yes |
| `Score.lineBreaks` / `pageBreaks` | `<print new-system/new-page="yes"/>` | Yes (opt-in? see risks) |
| `timeSignatureChange` / `keyChange` | `<time>` / `<key>` in `<attributes>` | Yes |
| `Note.divisi` | `<chord/>` notes (spec §4.4) | Yes |
| Ties, slurs (+ `placement`), articulations, tuplets | standard | Yes |
| Lyrics, all verses | `<lyric number=N>` + `<syllabic>`/`<extend>` | Yes |
| `dynamic` | `<dynamics>` | Yes |
| `hairpin` | `<wedge type="crescendo/diminuendo/stop">` | Yes |
| `navigation` segno / coda | `<segno>` / `<coda>` | Yes |
| `navigation` D.C. / D.S. / Fine / To Coda | `<words>` (+ optional `<sound>`) | As `text` unless the words match a known navigation value |
| `tempoChange`, `Score.tempo` | `<metronome>` + `<words>` + `<sound tempo>` | Yes |
| `text` | `<words>` | Yes |
| `modulationCue` | `<words>` with raw value | **No — comes back as `text`** (decision 8) |
| `rehearsal` | `<rehearsal>` at measure start | Yes |
| `Score.chords` | `<harmony>` (decision 18) | Yes |
| Credits (title, subtitle, composer, lyricist, arranger, footer; multi-line) | `<work>`, `<identification><creator>`, `<credit>` (A16) | Yes, best-effort |
| `collapsed` multi-rest | individual rest measures (spec §7.7) | No (display pref) |
| `hideWhenEmpty`, display settings, part colour, `Note.voice` | none | Dropped — own-format only |

## Open Questions

None. All rounds answered.

## Decisions Made

| # | Question | Decision | Rationale |
|---|---|---|---|
| 0 | Contradicting specs | Use the latest decision. | User rule. Spec §3.19 Bézier / custom-namespace text predates the Aug decisions → Aug A5 wins. §3.18 line 742 gets rewritten. |
| 1 | Entry point (Q1) | **Import MusicXML menu item only.** Not `Ctrl+O`, not sniffed by Open. | User. Open stays own-format only. |
| 2 | `Note.voice` | **Not used.** Export writes `<voice>1</voice>` everywhere; import never fills `Note.voice` > 1. | User: "we're not using voices for now". |
| 3 | Import part mapping (Q2) | **Option B:** each (part, staff, voice) is a candidate Fonata part; the import dialog lists them with checkbox + name. | User. Handles piano-reduction hymns (the fixture) and one-part-per-voice files alike. |
| 4 | Part cap | **10.** | User. No code cap exists (schema and `addPart` are unbounded); oversized rows already overflow by design. |
| 5 | Octave anchor (Q3) | **Octave 0 starts at C4 by default** (exact rule: decision 13). Both dialogs have a per-part setting that shifts that definition (names: decision 17). **No automatic guess** — T & B must be marked by the user on export *and* import (else they import an octave low). | User. Keeps the model free of absolute pitch; register is an output concern. Exact rule → Q-A. |
| 6 | Out-of-range octaves on import | **Imported as-is** (model allows any int). The import dialog flags parts/notes beyond ±4 at the chosen offset. | User. Data is correct even if the editor can't enter it; fixed by the range shift (Q-B). |
| 7 | Feature scope (Q4) | **Every feature in the model today** — see mapping table. Only display prefs (`collapsed`, `hideWhenEmpty`, colours, settings) are dropped. | User. |
| 8 | `modulationCue` | **Export as `<words>` with the raw value; import back as a `text` annotation.** One-way. | User. No MusicXML equivalent; `text` is a lossless *display* fallback. |
| 9 | Change split (Q5) | **Export first, import second** — two changes. | User. Export is smaller and gives import a round-trip fixture. |
| 10 | Accidental spelling on import (Q6) | **Keep the file's step spelling** (F♯ in C → `4♯`, G♭ in C → `5♭`). | User. Carry semantics → decisions 15, 21. |
| 11 | Range octave shift | **New command: raise/lower octave for a selected note range.** | User — safety net for a missed offset on import. Behaviour → decision 14. |
| 13 | Octave anchor (Q-A) | Undotted `1` = the **tonic letter in octave 4** (Do = C → `1` = C4; Do = B → `1` = B4; Do = G → C4 is a lower-dotted `4`). **Two offsets:** one global, one per part. Names → Q-G. | User. |
| 14 | Range octave shift behaviour (Q-B) | Rigid shift of the selection. Blocked with a message if any in-range note would pass ±4; notes already beyond ±4 move freely. **Ships with the import change.** Fixes the `shiftOctaveOnNote` clamp trap for this path. | User agreed. |
| 15 | Accidental carry (Q-C) | **Not angka accidentals don't carry** — each note's accidental applies to that note only. Export: compute `<alter>` per note, no lookback. Import: MusicXML `<alter>` is already the absolute pitch of each note (Western carry is resolved in the file), so compare each note's `<alter>` with the key's scale and set the accidental per note. `<accidental>` display marks are ignored on import. | User + the fact that `<alter>` is per-note in MusicXML, which covers the user's "carry until a natural" rule automatically. |
| 17 | Offset names (Q-G) | Score-wide **"Base octave"** (absolute, default 4) + per-part **"Octave shift"** (relative, −2…+2). Effective octave = base + shift. Both live in `exportPrefs` and appear in both dialogs. | User agreed. |
| 18 | Chord export (Q-H) | **Chords stay free text.** Export parses only root + optional `/bass`; the rest goes to `kind@text`, with the closest `<kind>` value from a suffix table (unknown → `other`). No root (e.g. `N.C.`) → `kind="none"`, `text` = the raw text. Import rebuilds root + (`kind@text` or table suffix) + `/bass`. | User agreed. Own files round-trip exactly; only root/bass need a strict parser. Spike: does MuseScore show `kind@text` verbatim? |
| 19 | `<divisions>` (Q-F) | **One value per part** = lcm(120, every tuplet size in that part), max 27720, written once in the first measure's `<attributes>`. | User agreed. Simplest valid option. |
| 20 | Printed accidentals on export (Q-I) | Exporter emits `<accidental>` by **Western bar rules** — tracks step + octave per bar and prints ♮ where a plain note follows an altered one. Display bookkeeping for the receiving app's staff only; `<alter>` stays per-note. | User agreed. |
| 21 | Fonata `natural` meaning | **Courtesy mark only — never changes pitch.** Export: `natural` adds nothing to `<alter>`. Import: a note matching the key's scale gets `accidental: null`, even if the file prints a courtesy ♮. Spec §2 line 83 ("cancels a previous accidental within a measure") is **wrong** — still in v37; rewritten by the export change. | User retracted the carry statement. |
| 22 | Imported layout breaks (Q-J) | **Ignored.** `<print new-system/new-page>` are not imported; Fonata reflows with `measuresPerRow`. One report line ("N system/page breaks ignored"). Export still writes Fonata's own `lineBreaks` / `pageBreaks`. | User agreed. Foreign breaks reflect the source app's auto-layout. |
| 23 | Tie export rule | Follow `buildTieTargets`: `tied` lives on the head note; the tie runs to the next non-dot note of the same voice, skipping the head's sustain dots, across barlines. A rest first → no tie written. | Code since v35 (`ties.ts`); export must match what the editor draws. |
| 24 | Volta end type | Always `<ending type="stop">` (hook), never `discontinue`. | Fonata draws the closing hook on every volta's true end (v35). |
| 25 | Same-pitch ties on import | **Merged into sustain dots**, also across a barline (leading dot). Stays a tie when a note is in a tuplet, the pitches differ, or the second note has a lyric or articulation. Revises spec §4.4.1 "tied chains import as-is". | User, 2026-11-20. Usual not angka writing; Fonata's own tied-chain exports round-trip. |
| 26 | Off-beat notes on import | **Split at beats** into note + sustain dots, the same as typing them (pickup beats from the bar end). | User, 2026-11-20. Overlines group by beat. |
| 16 | File types (Q-E) | `.musicxml` and `.xml` accepted. `.mxl` deferred. | User (typo fixed). |
| 12 | Import timing (revises Aug A21) | Note durations come from `<type>` + `<dot/>` + `<time-modification>`, **not** from `<duration>`. `<divisions>` / `<duration>` are only used to place things (`<backup>`, `<forward>`, `<harmony><offset>`, direction positions) and to check measure sums. | Aug A21 said "normalise to 120", which can't represent 7/9/11-tuplets. Reading `<type>` avoids rounding entirely. |

Decided by default (obvious calls, flagged rather than asked — object if any is wrong):

| # | Question | Call | Rationale |
|---|---|---|---|
| D1 | Clef prefill on export | Octave shift ≥ 0 → treble; shift < 0 → bass. User can change it (A17), e.g. tenor `treble-8`. | A prefill, not a guess on pitch — doesn't touch decision 5. |
| D2 | Import: part candidate defaults | All (part, staff, voice) candidates checked, in file order, up to 10; name = `<part-name>` + staff/voice suffix when a part splits. Colour from `PART_COLOR_MAP` if the name is S/A/T/B, else fallback. `hideWhenEmpty` false. A candidate missing from some bars gets rest-filled bars there. | Option B (decision 3). |
| D3 | Import: later key changes | Tonic mode from the dialog applies to the first key; later `<key>` changes inherit the mode in effect, one report line each. | Avoids a dialog per key change; user can edit after. |
| D4 | Import: tempo | First `<metronome>` / `<sound tempo>` → `Score.tempo`; later ones → `tempoChange` annotations. | Mirrors export. |
| D5 | Import: pickup | `<measure implicit="yes">` or a short first bar → `partialLength` on bar 0. | Anacrusis model. |
| D6 | Import: unsupported elements | Grace notes dropped, 64th+ rounded to 32nd, `<chord/>` beyond 3 pitches keeps top 3 — each reported (A13). | Aug policy. |
| D7 | Export: D.C. / D.S. / Fine / To Coda | `<words>` plus `<sound dacapo/dalsegno/fine/tocoda>` where it maps. | Lets other apps play the form. |
| D8 | Export: octave shift range | −2…+2; base octave 1…7. | Covers soprano-to-bass registers with margin. |
| D10 | Heavy first barline | Not exported. | Render-only style from `2e6beb8`; staff notation has no opening barline. |
| D11 | "Created with Fonata" watermark | Not exported as a credit; `<encoding><software>Fonata</software>` names the app. | Page furniture, not score text. |
| D12 | Import: keys of ±7 fifths | C♯ is stored as Db and C♭ as B; degrees use the file's true tonic, so numerals are identical. Reported. **Revises A22**: `key-mapping.ts` stays at 13 keys. | Avoids a model and dialog change for keys almost no hymn uses. |
| D13 | Import: settings carry to export | The import's base octave, shifts and each staff's clef are saved to `exportPrefs.musicxml`. | A later export reproduces the source register. |
| D9 | Spike for import octave UX | Import dialog shows each part's resulting dot range (e.g. "−2 … +1 dots") live as the shift changes, and flags notes beyond ±4. | Makes the manual T/B shift (decision 5) easy to get right. |

Carried forward from Aug (unchanged):

| # | Decision |
|---|---|
| A6 | Offsets persist in the envelope `exportPrefs` (exact shape now: per-part octave offset + clef). |
| A5 | Emit `version="4.0"`, only 3.1-safe elements. No `bezier-x/y`, no custom namespace. |
| A13 | Import: best-effort + full conversion report; only unparseable XML hard-fails. |
| A14 | Key / tonic dialog always shown, pre-filled from `<fifths>` + final-bass-note heuristic. |
| A16 | Emit `<credit>` blocks. |
| A17 | Clef: own control in the export dialog. |
| A19 | Conversion report = modal. |
| A20 | Import replaces the score behind the unsaved-changes prompt. |
| A22 | Extend `key-mapping.ts` to all 15 keys. **Moved to the import change** — export computes step alterations from `<fifths>` directly, so it doesn't need the table. |

## Risks & Unknowns

| Risk | Severity | Status |
|---|---|---|
| Users forget to set T/B offset → whole part one octave low | Medium | Mitigated — decision 11 (range shift) + import dialog shows each part's resulting dot range |
| `shiftOctaveOnNote` clamps: ↑ on an octave-6 note sets it to 4 (moves down) | Medium | Resolved — decision 14 (range shift never clamps notes already beyond ±4). Single-note ↑/↓ gets the same rule in the import change. |
| Mid-score key change moves the anchor (C → B: `1` jumps from C4 to B4) | Low | Inherent to not angka; the octave dots follow the tonic. Note it in the spec. |
| Relative accidentals can need double sharps/flats on export (`7♯` in F♯ = E♯♯ → `<alter>2`) | Low | Fine — MusicXML supports `alter` ±2. |
| Import pitch needing ±2 from the scale (e.g. B𝄫 in D) has no `Accidental` value | Low | Respell enharmonically (B𝄫 → A = `5`) + report entry. |
| Accidental carry within a bar | ~~Medium~~ | Resolved — decisions 15, 20, 21 |
| Chord text is free text; `<harmony>` needs root + kind | Medium | Decided (18). Spike in the export change: does MuseScore show `kind@text` verbatim? Fallback if not: `<kind>` table only, our suffix lost on foreign round-trip |
| Navigation D.C./D.S./Fine as `<words>` — other apps may not "play" them without `<sound>` | Low | Emit `<sound dacapo/dalsegno/fine>` where it maps |
| Imported `<print new-system>` from MuseScore reflects *their* layout, not the user's intent | ~~Low~~ | Resolved — decision 22 |
| `tonicMode` sol/mi/re/fa/ti have no MusicXML equivalent | Low | Resolved — tonic mode is label-only; export ignores it; import dialog picks it |
| Many tuplet sizes in one part → `<divisions>` 27720 | Low | Valid MusicXML; MuseScore reads it. Q-F. |
| Spec drift §2 / §3.18 / §3.19 / §4.4 / §6 | Medium | Still present in v37. Fixed by the export change's spec task (edits `fonata-spec-v37.md`) |

## Next Steps

1. ~~Propose `musicxml-export`~~ — done 2026-11-18, refreshed 2026-11-20. Next: `/opsx:apply` (task 1.1 is the `kind@text` MuseScore spike).
2. ~~Scaffold change 2a~~ — done.
3. Product spec (now `fonata-spec-v37.md`): rewrite §2 line 83 (natural = courtesy), §3.18 Open row (line 766), §3.19, §4.4 (add repeats, voltas, anacrusis, barlines, page breaks, chords, rehearsal, hairpin, navigation, modulationCue), remove the §6 MusicXML row.
4. ~~Change 2b `musicxml-import`~~ — proposed 2026-11-20, with the range octave shift. Next: `/opsx:apply`.
