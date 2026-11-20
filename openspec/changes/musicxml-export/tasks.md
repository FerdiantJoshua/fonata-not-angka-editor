# Tasks

## 1. Spike and setup

- [ ] 1.1 Hand-write a 2-bar MusicXML 4.0 file with `<harmony>` entries using `kind@text` on standard kinds (`<kind text="m7b5">half-diminished</kind>`, `<kind text="">major</kind>`, `<kind text="maj7">major-seventh</kind>`) and on `none` ("N.C."). Open it in MuseScore 4 and record in design.md decision 9 whether the text is shown as written. Verify: the decision 9 paragraph states the result and which fallback, if any, applies.
- [x] 1.2 Add `fast-xml-parser` with `pnpm add fast-xml-parser` and create the empty `src/io/musicxml/` folder with `index.ts` re-exporting nothing yet. Verify: `pnpm install` succeeds and `pnpm test` still passes.

## 2. XML writer and export settings

- [x] 2.1 Implement `src/io/musicxml/xml-writer.ts` (element builder, text/attribute escaping, fixed 2-space indent, XML declaration + partwise DOCTYPE). Verify: `xml-writer.test.ts` covers escaping of `& < > " '`, empty elements, nested indentation, and parses back with `fast-xml-parser`.
- [x] 2.2 Implement `src/io/musicxml/prefs.ts` with `readMusicXmlPrefs` / `withMusicXmlPrefs` (zod per-field fallback, defaults: base octave 4, shift 0, clef by shift sign) per design decision 10. Verify: `prefs.test.ts` covers missing entry, malformed `baseOctave`, out-of-range shift, unknown clef, stale part ids, and that other `exportPrefs` keys are kept.
- [x] 2.3 Autosave `exportPrefs` under `not-angka-export-prefs-v1` in `src/store/useEditorStore.ts` (write in `setExportPrefs`, read on hydration, cleared by New Score, replaced by Open and by a File → Recent restore; try/catch around every access) per design decision 11. Verify: `useEditorStore.test.ts` covers reload restoring prefs, New Score clearing them, and a throwing `localStorage` not breaking hydration. In the browser, a score restored from File → Recent shows its own export settings.
- [x] 2.4 Add the file-io delta behaviour to the notangka round-trip tests: `exportPrefs.musicxml` survives save → open, `{ foo: "bar" }` is kept, and a malformed entry opens without a schema warning. Verify: `notangka-file.test.ts` / `round-trip.test.ts` pass with the new cases.

## 3. Pitch and accidentals

- [x] 3.1 Implement `src/io/musicxml/pitch.ts`: key name → tonic letter, `<fifths>` → per-step alteration (sharp/flat order, all 15 signatures), and degree + octave + accidental + base octave + shift → `{ step, alter, octave }` per design decision 5. Verify: `pitch.test.ts` covers every spec scenario under "Pitch from scale degree" and "Accidentals change only their own note's pitch" (Do = B undotted 1 → B4, Do = G undotted 4 → C5, lower-dotted 4 → C4, Bass shift −1 → C3, 4♯ in F → B alter 0, 7♯ in F# → E alter 2, natural = plain, la mode identical to do).
- [x] 3.2 Implement the per-bar staff accidental tracker in `pitch.ts` per design decision 6 (seeded from key, keyed by step + octave, tie-stop notes print nothing but update, reset at barline). Verify: tests for "sharp then plain prints natural", "scale note needs no mark", "marks reset at the barline", and a tie across the barline printing no mark.

## 4. Rhythm, divisions and beams

- [x] 4.1 Implement divisions in `src/io/musicxml/rhythm.ts`: per part lcm(120, tuplet `actual`s), plus the carrier-part factors from chord `tickOffset`s and tuplet-anchored score-wide annotations (design decision 4), with a whole-number assertion. Verify: tests for a plain part (120), a septuplet part (840), a chord on another part's triplet raising the carrier's value, and every `sample/` score staying at or below 27720.
- [x] 4.2 Implement part-measure → note events in `rhythm.ts`: single-dot-max run collapse and tied chains (spec §4.4.1), leading-dot continuation across the barline, whole-bar `<rest measure="yes"/>`, single rests otherwise, tuplet members verbatim with start/stop, and ties from `buildTieTargets` (design decision 7). Verify: `rhythm.test.ts` covers every row of the §4.4.1 export example table plus the "Sustain dot across the barline", "Whole-bar rest", "Half-note triplet", "Tie skips the tied note's own dots" and "Tie followed by a rest writes nothing" scenarios, and a demo-score check that every `buildTieTargets` entry produces exactly one start/stop pair.
- [x] 4.3 Implement beam assignment on exported events per design decision 8 (quarter / dotted-quarter beats, tuplet = one group, pickup aligned to bar end, levels 1–3 with hooks). Verify: tests for "two eighths on one beat", "no beam across the beat", a 6/8 bar of six eighths, a sixteenth-eighth-sixteenth beat with hooks, and a triplet group.

## 5. Chord text

- [x] 5.1 Implement `src/io/musicxml/chord-text.ts`: root / bass / suffix parse (`#`, `b`, `♯`, `♭`), the suffix → kind table, and the `none` fallback, applying the spike result from 1.1. Verify: `chord-text.test.ts` covers `C`, `Am`, `G7`, `Cmaj7`, `F#m7b5/A`, `Bbsus4`, `D/F#`, `N.C.`, an unknown suffix → `other`, and the existing demo-score chord texts all parsing without throwing.

## 6. Serializer

- [x] 6.1 Implement `serializeMusicXml(score, prefs)` in `src/io/musicxml/export.ts`: header, `<work>`, `<identification>` (creators, Fonata as software), `<defaults>` from page size and margins, `<part-list>` for included parts, and per part/measure `<attributes>` (divisions, key with `<mode>` rule, time, clef incl. Treble 8vb), key/time changes, pickup `number="0" implicit="yes"`, and the note events with pitch, `<accidental>`, ties, tuplets, beams and `<voice>1`. Verify: `export.test.ts` fixture scores assert the "Exported file shape", "Measure attributes" and "Fonata-only settings are not written" scenarios by parsing the output with `fast-xml-parser`.
- [x] 6.2 Add slurs (number allocation per part, placement), articulations and divisi chord notes to `export.ts`. Verify: tests for "Overlapping slurs get different numbers", "Below slur", "Accented staccato note" and "Two-line divisi" (chord member copies type, duration and time-modification; no lyric or tie on it).
- [x] 6.3 Add barlines, repeats, voltas and line/page breaks to `export.ts` (bar-style table, `repeatEnd` overriding `barlineEnd`, `times`, `<ending>` number from text digits or run position, always `type="stop"` at the end, no left barline for Fonata's heavy opening bar, design decision 13). Verify: tests for "Final barline", "Repeat played three times", "First and second endings", "No opening barline" and "Forced line break" (present in every included part).
- [x] 6.4 Add directions to `export.ts`: dynamics, wedges (start at start note, stop after end note), score tempo and tempo changes (`<metronome>` + `<sound tempo>` + label words), navigation (segno/coda at measure start, words at measure end, `<sound>` attributes), text with italic/bold, modulation cue as raw words, rehearsal at measure start, and part vs score-wide placement with `<offset>` (design decision 3). Verify: tests for every scenario under "Dynamics, hairpins and tempo", "Navigation marks" and "Text, modulation cues and rehearsal marks".
- [x] 6.5 Add `<harmony>` (carrier part, beat position, `<offset>` when the slot falls inside a carrier note, exported even when `showChords` is off) and lyrics (all verses, `<syllabic>` from hyphen connectors, `<extend/>`) to `export.ts`. Verify: tests for every scenario under "Chord symbols" and "Lyrics".
- [x] 6.6 Add `<credit>` blocks to `export.ts` (title, subtitle, composer, lyricist, arranger, footer; one `<credit-words>` per line; empty fields skipped) per design decision 14. Verify: tests for "Multi-line composer" and "Empty fields are skipped".
- [x] 6.7 Add a whole-score test exporting `DEMO_SCORE` and every `sample/*.fonata` / `*.notangka` file: output parses, root is `<score-partwise version="4.0">`, each part has the score's measure count, and every measure's note durations (excluding `<chord/>` members) sum to its expected length. Verify: the test passes in `pnpm test`.

## 7. Dialog and wiring

- [x] 7.1 Build `components/editor/musicxml-export-dialog.tsx` (Radix Dialog): Base octave, per-part Include / Octave shift / Clef rows, live "undotted 1 = Eb3" hint from the score's opening key, Export disabled when nothing is included, clef only defaulted from the shift on first fill, never auto-changed later. Verify: in the browser, the dialog matches the "Export dialog settings" scenarios on the demo score.
- [x] 7.2 Wire it in `src/App.tsx` and `components/editor/top-bar.tsx`: enable "Export MusicXML" (Import stays disabled); on Export, store changed prefs and set `isDirty`, serialize, download `<title>.musicxml` (fallback `Untitled Score.musicxml`) via `downloadTextFile`; error toast if the serializer throws. Verify: in the browser, exporting the demo score downloads a `.musicxml` file, reopening the dialog shows the last settings, the title bar shows the unsaved marker after a settings change, and Cancel downloads nothing.

## 8. Docs and product spec

- [x] 8.1 Update `fonata-spec-v37.md`: §2 line 83 (natural is a reminder only, never changes pitch), §3.18 Open row, line 766 (own formats only; MusicXML via File → Import), §3.19 Export (no Bézier, no custom namespace, base octave + octave shift + clef dialog, printed accidentals, `.musicxml` name), §4.4 table (repeats, voltas, pickup, barline styles, page breaks, hairpin, navigation, modulation cue, rehearsal and chords now implemented for export), §6 (remove the MusicXML export row), §7.4. Verify: grep finds no remaining "computed Bézier values", "custom extension namespace" claim for export, or ".mxl" in the Open row.
- [x] 8.2 Update `CLAUDE.md` File Map with the `src/io/musicxml/` modules and the export dialog, and add the `exportPrefs.musicxml` shape and `not-angka-export-prefs-v1` key to the relevant notes; add a dated entry to `decision-history.md` summarising decisions 1–14 of design.md. Verify: reading the diff shows each new module listed once.

## 9. Integration check

- [x] 9.1 Export the demo score with Tenor shift −1 / clef Treble 8vb and Bass shift −1 / clef Bass, open it in MuseScore 4, and check pitches, ties, tuplets, repeats and voltas, lyrics, dynamics, hairpins, chords and credits against the Fonata view. Verify: a screenshot of the MuseScore result is saved beside the change, and any mismatch is either fixed or listed in decision-history.md as a known limitation.
