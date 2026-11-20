# Design: MusicXML import

## Context

- **Export already exists** (`musicxml-export`, change 2a) in `src/io/musicxml/`. Import reuses:
  - `pitch.ts`: `STEPS`, `keyNameToFifths`, `tonicStep`, `keySignatureAlter`. Import runs `computePitch` in reverse.
  - `prefs.ts`: `readMusicXmlPrefs` / `withMusicXmlPrefs`, and the base-octave and shift bounds.
  - `chord-text.ts`: its suffix → kind table, read the other way.
  - The export encodes Fonata as `<encoding><software>Fonata</software>`. Import uses that to spot its own files.
- **`fast-xml-parser` 5.x is installed** but used only in tests. vitest runs in node, so there's no `DOMParser`.
- **Model facts that shape the work:**
  - Non-tuplet notes are quarter or shorter, and longer notes are sustain dots.
  - Ticks per quarter are per measure: `computeDivision` = lcm(120, tuplet sizes).
  - `Note.voice` stays 1.
  - A tie targets the next non-dot note (`buildTieTargets`).
  - `key-mapping.ts` knows 13 keys, with no C♯ or C♭.
  - Score-wide annotations have `partId: null` and anchor to the first part's note.
- **Octave edits:** `shiftOctaveOnNote` (`entry.ts:763`) and `updateDivisiPitch` (`divisi.ts:65`) clamp to ±`MAX_OCTAVE`. The clamp pulls a 6-dot note down to 4.
- **Beat-crossing:** entry splits a note at beats with `handleBeatCrossing` / `greedyFill` (`entry.ts:46`). That helper is private and reads a cursor.
- **App flows:** Open, Recent and New go through `requestReplace` → `runReplaceAction`, and `archiveCurrentScore` stores the outgoing score in Recent (`App.tsx:164–200`). The Import menu item is disabled (`top-bar.tsx:187`), and its handler is `() => {}` (`App.tsx:1174`).
- **Reference fixture:** `great-is-thy-faithfulness.xml`, written by MuseScore 3.6.2 as MusicXML 3.1. It has one Piano part, 2 staves and voices 1/2/5/6, with `<backup>`, wedges, tuplets, ties and multi-line creators.

## Goals / Non-Goals

**Goals:**

- Turn a pure `string → ImportPlan → Score` pipeline into tested modules with no React and no store.
- Use the same pitch and rhythm rules as export, run in reverse, so Fonata's own files round-trip.
- Run in two phases. A **scan** feeds the dialog: candidates, key, ranges. A **build** runs with the dialog's choices.
- Make every loss visible in the report.

**Non-Goals:**

- Everything in the proposal's non-goals: `.mxl`, timewise files, layout, octave guessing, voices above 1.
- A streaming parser or a Web Worker. Hymn-size files parse in milliseconds. This can be revisited if a large file stalls the UI.
- Changing how export works.

## Decisions

### 1. Module layout: `src/io/musicxml/import/`

| File | Job |
|---|---|
| `read.ts` | XML string → ordered element tree. Rejects broken, timewise, `.mxl`. |
| `scan.ts` | Tree → `ImportScan`: candidates, first key and mode, per-candidate pitch extremes, the Fonata-made flag, break count. |
| `pitch.ts` | `{ step, alter, octave }` + key + base + shift → `{ degree, octave, accidental }`, or a respell flag. |
| `rhythm.ts` | One candidate's timed events → Fonata notes per bar: §4.4.1 expansion, gap fill, beat split, tie merge, tuplets. |
| `directions.ts` | Directions and harmonies → annotations, chords, tempo, navigation, rehearsal, hairpins. |
| `build.ts` | `buildScore(tree, scan, choices)` → `{ score, exportPrefs, report }`. |
| `report.ts` | `ReportCollector`: one line per issue kind, with a count and the first 5 bars. |

`src/io/musicxml/index.ts` gains `readMusicXml`, `scanMusicXml` and `buildScoreFromMusicXml`.

*Alternative:* one `import.ts` like `export.ts`. Rejected because export's 500-line serializer is already hard to review, and import has more rules.

### 2. Parsing: `fast-xml-parser` with `preserveOrder: true`

- MusicXML meaning depends on sibling order: `<note>`, `<backup>`, `<forward>`, `<direction>` and `<harmony>` interleave inside `<measure>`. `preserveOrder` keeps that order. The default object mode groups same-named siblings and loses it.
- Options: `ignoreAttributes: false`, `parseTagValue: false`, `processEntities: true`, no DOCTYPE fetching. The parser never loads external entities.
- `read.ts` wraps the raw output in a small `XmlElement { name, attrs, children, text }` tree with `child(name)` / `children(name)` helpers. Later modules never see the parser's shape.
- **Rejections:**
  - a parse error
  - a root that isn't `score-partwise`
  - a ZIP signature (`PK\x03\x04`) at the start of the bytes, which means `.mxl`
  - no `<part>` with a `<note>`

  The `.mxl` check runs on the bytes, so a renamed file is still caught.

### 3. Timing: a per-candidate event list in quarter fractions

- Each `<measure>` is walked with a time cursor in that part's `<divisions>`, which can change mid-file:
  - `<backup>` subtracts from the cursor and `<forward>` adds to it.
  - A note advances the cursor by its `<duration>` unless it is a `<chord/>` member.
- Every event records `{ staff, voice, startDiv, measureIndex }` plus its payload. It goes to the candidate keyed by (part, staff, voice), with defaults staff 1 and voice 1.
- `<divisions>` and `<duration>` are used **only** for start times and gaps (decision 12 of the exploration). A note's length comes from `<type>` + dots + `<time-modification>`. The gap check compares type-derived lengths with the start times. A mismatch, meaning a file whose `<duration>` disagrees with `<type>`, keeps the type and is reported once.
- Start times convert to exact fractions of a quarter (`startDiv / divisions`). Directions and harmonies map to Fonata ticks and to `CHORD_TICKS_PER_QUARTER` from those fractions, with no rounding until the last step.

### 4. Pitch: the export formula run backward

```
letterIndex  = STEPS.indexOf(step) − STEPS.indexOf(tonicStep(key))   (+7 if negative → wraps = −1)
degree       = (letterIndex mod 7) + 1
octave       = writtenOctave − baseOctave − shift − wraps
delta        = alter − keySignatureAlter(fifths, step)
accidental   = delta +1 → sharp, −1 → flat, 0 → none, ±2 → respell
```

- **Respell** (±2): move to the neighbouring letter with the same pitch (B𝄫 → A), recompute, and report. Three steps or more can't happen with `alter` ±2.
- **Key** comes from the `<key>` in force for that candidate's staff at that bar. Different keys on different staves are rare. The first staff's key wins, and the report says so.
- **Keys beyond the 13-name table** (`fifths` ±7):
  - The degree math uses the **file's** tonic letter (C♯ or C♭) and its own key signature, so every note gets its true degree.
  - Only the stored key name changes: Db for C♯, B for C♭. Not angka is relative, so the numerals are identical. A later export writes the Db / B spelling.
  - This revises exploration item A22. `key-mapping.ts` is not extended, which avoids a model and dialog change for keys almost no hymn uses.
- Tonic mode is never read.

### 5. Rhythm: build bars, then merge ties, then split at beats

Each step works on one candidate's notes.

1. **Event → Fonata run.** Use the §4.4.1 import table: a non-tuplet half or whole becomes quarter + dots, a dotted type becomes head + halving dots, and a rest becomes quarter or shorter rests (never rest + dot). A tuplet member is kept verbatim. A 64th or shorter rounds to a 32nd and is reported.
2. **Gap fill.** A gap before an event, or at a bar's end, becomes rests via `greedyFill`. A candidate with no events in a bar gets that bar's rests, as `createMeasure` makes them. A pickup bar's gap is filled at its **start**.
3. **Tie merge** (user decision, 2026-11-20). Walk the candidate's runs in order. A note with tie start whose next non-dot event is a note with the same `{ step, alter, octave }` and the same chord pitches has the second note's run turned into sustain dots of the same durations. This holds even in the next bar, where it becomes a leading dot. The merge does **not** happen when:
   - either note is a tuplet member
   - the second note carries a lyric, an articulation, or a slur start/stop

   In those cases the first note gets `tied: true`. A tie start with nothing matching is dropped.
4. **Beat split.** Re-chunk each non-tuplet note-plus-dots run at beat boundaries. The beat is `4 × division / denominator`, with pickup beats counted from the bar's end. This is the same rule as `handleBeatCrossing`.
   - The cursor-free core of that function is extracted as `splitRunAtBeats(run, offsetTicks, beatTicks, barTicks)` into `accessors/note-factory.ts`. Entry and import then share it, and entry behaviour stays the same. A unit test pins entry's existing outputs before the refactor.
   - Rests are re-chunked the same way. Tuplet groups are never split.
5. **Overfull bar:** kept as is. `computeInvalidMeasures` flags it, and the report lists it.

*Why merge before the split:* a merged tie can cross a beat, and the split then puts the dots on beat boundaries, the same as typing the long note would.

### 6. Tuplets

- `<time-modification>` gives `{ actual, normal }`. The position is `start` at a `<tuplet type="start">`, `end` at `type="stop"`, and `middle` otherwise. When brackets are missing, the group is counted from `actual` and the note types.
- `actual` outside `MIN_TUPLET_ACTUAL`…`MAX_TUPLET_ACTUAL` (2–11), or nested `<tuplet>` numbers, imports as plain notes and is reported. Bar lengths then drift, so the overfull rule shows it.

### 7. Chords and divisi

- A `<chord/>` member attaches to the previous non-chord note of the same candidate. The pitches are converted with decision 4.
- When `scan.isFonataFile`, the file order is kept: host = first, line 2, line 3. Otherwise they are sorted high to low by (octave, letter, alter), and the top 3 are kept.
- Ties, slurs, lyrics and articulations come from the host. A chord member's own lyric moves to the host if the host has none.

### 8. Directions, harmonies and anchoring

- **Anchor note:** the last note or rest event in the target candidate that starts at or before the direction's time, in the same bar. A sustain dot counts as part of its run's head. With nothing before it, the bar's first note is used.
- **Target candidate:** the one matching (part, `<staff>`, `<voice>`), else the first included candidate on that `<staff>`, else dropped and reported.
- **Score-wide types:** tempo, navigation and rehearsal get `partId: null`. They anchor to the **first included candidate's** note at that time, matching how export writes score-wide items to its first part.
- **Wedge:** the start anchor at the `crescendo`/`diminuendo` direction. The end is the last note starting strictly before the `stop` time. Equal → same note.
- **Navigation words:** compare lower-cased text with all spaces removed against `NAVIGATION_TEMPLATES[].renderedText`. `<sound dacapo/dalsegno/fine/tocoda>` alone, with no words, also maps.
- **Harmony:** placed at the time cursor + `<offset>`, converted to `tickOffset` in chord units. Text = root (step + `#`/`b`) + (`kind@text` if present, else the reverse suffix table: `major` → "", `minor` → "m", `dominant` → "7"…, `other` → "") + `/bass`. With `kind none`, the text alone is used, else "N.C.". The first chord per (measure, tickOffset) wins.

### 9. Measure properties and score fields

- **First bar:** `implicit="yes"`, or a first bar whose longest candidate is shorter than the meter, sets `partialLength`. It uses the same beat count form the pickup control uses.
- **Repeats:** `repeatStart` comes from a `forward` repeat on a left barline, and `repeatEnd` + `repetitionCount` from a `backward` one (`times`, default 2).
- **Barline styles:** `<bar-style>` on the right barline maps back through the inverse of export's table. `regular` is dropped, and `dotted`, `dashed` and the like are reported.
- **Voltas:** an `<ending>` opens on `start` and closes on `stop` / `discontinue`. The text is the ending's text content, else `number` + "." (`"1, 2"` → `"1., 2."`). A range that overlaps an earlier one is skipped and reported.
- **Key and time changes** are set from the first included candidate's part. Other parts' differing values are reported, not applied.
- **Title and credits:** decision order as in the spec. The `<credit>` types used are `title`, `subtitle`, `composer`, `lyricist` and `arranger`. Credit text lines are joined with `\n`.
- **Everything else** comes from `createNewScore(previousScore, DEFAULT_NEW_SCORE_SETTINGS)`: display settings, `measuresPerRow`, layout mode and ids. Import only overwrites music fields.
- **Validation:** the built score runs through `scoreSchema`. A failure is a bug, shown as an error toast. It never loads a half-built score.

### 10. Dialog flow and state

```
Import menu → requestReplace({ kind: "importMusicXml" }) → picker
  → FileReader (ArrayBuffer, so the ZIP check sees bytes) → read → scan
  → <MusicXmlImportDialog scan> → choices
  → build → archiveCurrentScore → setScore / setExportPrefs / setUiState
  → report dialog (if lines) or toast
```

- `ReplaceAction` gains `{ kind: "importMusicXml" }`, so the unsaved-changes prompt and Recent archiving come for free.
- The dialog holds only local state. The scan result is kept in `App` state until Import or Cancel.
- **Dot-range hint:** `scan` stores each candidate's lowest and highest written pitch, as diatonic number = octave × 7 + letter. The dialog converts both through decision 4 on every change. That's cheap, with no rebuild. The count of notes beyond ±4 needs every pitch, so the scan keeps a per-candidate sorted array of diatonic numbers, and the count is two binary searches.
- **`uiState`:** after import, `currentFilename: ""` and `isDirty: true`. The title is used by Save's suggested name.
- **`exportPrefs`:** `withMusicXmlPrefs({}, { baseOctave, parts: { [newPartId]: { octaveShift, clef } } })`. The clef comes from the candidate staff's first `<clef>`: `F` → bass, `G` with `clef-octave-change -1` → treble-8vb, else treble.

### 11. Range octave shift

- `shiftOctaveOnRange(score, partId, noteIds, delta)` → `{ score } | { error }` goes in `mutations/entry.ts` next to `shiftOctaveOnNote`.
- **Block rule:** for each `type: "note"` and each divisi pitch, if `|octave| ≤ MAX_OCTAVE` and `|octave + delta| > MAX_OCTAVE`, it is rejected.
- **Single-note rule:** a new `shiftOctaveValue(octave, delta)` clamps only when `|octave| ≤ MAX_OCTAVE`. Used by `shiftOctaveOnNote` and `updateDivisiPitch`.
- The keyboard handler and App's toolbar `octaveShift` case check `selection.length ≥ 2` first. A rejection shows a toast with the returned message.

### 12. Report

- `ReportCollector.add(kind, measureIndex)` keeps one line per kind. The kinds are a closed union, so tests can assert exact lines.
- Lines show bar numbers as the user sees them, so a pickup bar is bar 0.
- `conversion-report-dialog.tsx` is a plain Radix Dialog with a list and a Close button. It has no actions, because the score is already in place, and Undo reverts nothing beyond what Open would.

## Risks / Trade-offs

- **Tie merge changes foreign intent.** A tie written to show phrasing becomes dots. → It is the usual not angka writing, and the user chose it. Exceptions keep lyric or articulation-bearing notes as ties.
- **Extracting the beat-split helper touches entry.** → A characterization test of `handleBeatCrossing` outputs goes in before the refactor (task 3.1).
- **`<duration>` and `<type>` disagree in sloppy files.** → The type wins, placement still uses durations, and the report says so once. The overfull-bar check catches what drifts.
- **C♯/C♭ shown as Db/B.** → Same numerals. A user who wants the C♯ label can't get it, which is rare and reported.
- **Annotations on an excluded staff are lost.** → They are reported. The user can re-import with the staff included.
- **Fonata-made detection relies on `<software>Fonata</software>`.** A file re-saved by MuseScore loses it, and divisi are then sorted high to low. → Acceptable, since the pitches are the same and only the line order can change.
- **Large files parse on the main thread.** → Hymn files are small. A spinner state covers the scan if one takes more than about 100 ms. Not built now.
- **Round-trip test may expose export gaps.** → Mismatches found by task 8.2 are fixed in export, or listed as known limitations in decision-history.md.
