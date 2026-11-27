# musicxml-import Specification

## Purpose
Turns a MusicXML file made by another notation app (or by Fonata's own export) into a Fonata score. Absolute pitch becomes scale degrees relative to the key. Every model feature that has a MusicXML form comes in, and anything lost or guessed is reported.

Terms used below:

- **Candidate**: one (part, staff, voice) combination found in the file. Each included candidate becomes one Fonata part.
- **Base octave**: the octave number of an undotted `1` for a candidate with shift 0 (same meaning as in the export dialog).
- **Octave shift**: a per-candidate offset (−2…+2) added to the base octave.
- **Report**: the conversion report shown after an import.

## Requirements

### Requirement: Import is reachable from the File menu

File → Import MusicXML… SHALL be enabled. It SHALL first run the same unsaved-changes prompt as Open. It SHALL then open a file picker filtered to `.mxl`, `.musicxml` and `.xml`. `Ctrl+O` and File → Open SHALL NOT accept MusicXML, compressed or not. Cancelling the picker or the import dialog SHALL leave the current score unchanged.

#### Scenario: Unsaved changes are asked about first

- **WHEN** the score has unsaved changes and the user picks File → Import MusicXML…
- **THEN** the unsaved-changes prompt appears before any file picker opens

#### Scenario: Cancel leaves the score alone

- **WHEN** the user picks a file and then presses Cancel in the import dialog
- **THEN** the score, the export settings and File → Recent are unchanged

#### Scenario: Open still rejects MusicXML

- **WHEN** the user opens a `.musicxml` file through `Ctrl+O`
- **THEN** it fails the way any non-Fonata file fails, and no import dialog appears

#### Scenario: Open still rejects compressed MusicXML

- **WHEN** the user opens a `.mxl` file through `Ctrl+O`
- **THEN** it fails the way any non-Fonata file fails, and no import dialog appears

#### Scenario: Picker offers compressed files

- **WHEN** the import file picker opens
- **THEN** `.mxl` files can be picked, alongside `.musicxml` and `.xml` files

### Requirement: Unreadable files fail without touching the score

A file that can't be read SHALL show an error toast naming the reason, and nothing else SHALL change. This covers:

- a file that isn't well-formed XML
- a root other than `<score-partwise>` (including `score-timewise`)
- a file with no `<part>` holding a note or rest
- a compressed file whose archive can't be opened, or that has no usable score entry. Its message SHALL say the compressed file couldn't be read.
- a compressed file whose score entry is larger than 50 MB uncompressed. Its message SHALL say the file is too large to import.

The XML checks (well-formed, partwise, has music) SHALL apply to a compressed file's score entry exactly as to an uncompressed file.

#### Scenario: Compressed file

Updated in place: a compressed file is no longer rejected for being compressed. This scenario now covers one that can't be unpacked. A readable one is covered by "A compressed file imports like its uncompressed score".

- **WHEN** the user picks a `.mxl` file whose contents can't be unpacked
- **THEN** a toast says the compressed file couldn't be read, and the current score is unchanged

#### Scenario: Broken XML

- **WHEN** the picked file is not well-formed XML
- **THEN** a toast says the file couldn't be read, and no dialog opens

#### Scenario: Timewise file

- **WHEN** the file's root element is `<score-timewise>`
- **THEN** a toast says only partwise MusicXML can be imported

#### Scenario: Archive without a score

- **WHEN** a `.mxl` file has no usable rootfile and no `.musicxml` or `.xml` entry outside `META-INF/`
- **THEN** a toast says the compressed file couldn't be read, and no dialog opens

#### Scenario: Oversized score entry

- **WHEN** a `.mxl` file's score entry is larger than 50 MB uncompressed
- **THEN** a toast says the file is too large to import
- **AND** the entry is not unpacked, and the current score is unchanged

#### Scenario: Timewise score inside an archive

- **WHEN** a `.mxl` file's score entry has a `<score-timewise>` root
- **THEN** a toast says only partwise MusicXML can be imported

### Requirement: Part candidates

The dialog SHALL list one candidate per (part, staff, voice) that holds at least one note or rest, in file order (part, then staff, then voice). A part with one staff and one voice SHALL give one candidate named after `<part-name>`. A split part SHALL name each candidate `<part-name>` plus its staff and voice. All candidates SHALL start included, up to 10.

#### Scenario: Piano reduction of a hymn

- **WHEN** the file has one part "Piano" with voices 1 and 2 on staff 1 and voices 5 and 6 on staff 2
- **THEN** the dialog lists four candidates in that order, all included

#### Scenario: One part per voice

- **WHEN** the file has four parts S, A, T, B, each with one staff and one voice
- **THEN** the dialog lists four candidates named S, A, T and B

#### Scenario: More than ten candidates

- **WHEN** the file yields 12 candidates
- **THEN** the first 10 start included, the last 2 start excluded, and no 11th candidate can be included while 10 are

### Requirement: Imported part properties

Each included candidate SHALL become one visible Fonata part, in dialog order, named as edited in the dialog. A part named S, A, T or B SHALL get that voice's standard colour. Other parts SHALL get the fallback colour. `hideWhenEmpty` SHALL be false. Every imported note SHALL have voice 1.

#### Scenario: Colour from the name

- **WHEN** a candidate is renamed "T" in the dialog and imported
- **THEN** the new part has the tenor colour

#### Scenario: Voices become parts, not voices

- **WHEN** voices 1 and 2 of one staff are imported
- **THEN** they become two parts, and every note in both has voice 1

### Requirement: Import dialog settings

The dialog SHALL show:

- **Key** and **Tonic mode**
- **Base octave** (1–7, default 4)
- per candidate: Include, Name and **Octave shift** (−2…+2, default 0)

Import SHALL be disabled when no candidate is included. The octave shift SHALL never be guessed from clef or range.

#### Scenario: Defaults for a bass-clef staff

- **WHEN** a file whose second staff uses a bass clef is opened in the dialog
- **THEN** that staff's candidates still start with octave shift 0

#### Scenario: Nothing included

- **WHEN** the user unticks every candidate
- **THEN** the Import button is disabled

### Requirement: Key and tonic mode prefill

The key SHALL be prefilled from the first `<key>` of the first included candidate, else C. The tonic mode SHALL be prefilled as La when that key's `<mode>` is `minor`, or when it is absent and the last note of the lowest included candidate is the relative minor's tonic. Otherwise it SHALL be Do. The user can change both.

#### Scenario: Minor mode element

- **WHEN** the file starts with `<fifths>0</fifths><mode>minor</mode>`
- **THEN** the dialog prefills Key C and tonic mode La

#### Scenario: No key in the file

- **WHEN** the file has no `<key>` element
- **THEN** the dialog prefills Key C and tonic mode Do

### Requirement: Live dot-range hint

Each candidate row SHALL show the range of octave dots its notes will get at the current base octave and shift, e.g. "−2 … +1 dots". It SHALL update as either setting changes. A row whose range passes ±4 dots SHALL be marked and SHALL show how many notes are beyond the limit.

#### Scenario: Bass imported an octave low

- **WHEN** a bass candidate's lowest note is E2, the key is C and the shift is 0
- **THEN** its row shows a range reaching −2 dots, and setting the shift to −1 changes it to −1 dots

#### Scenario: Beyond the limit

- **WHEN** a candidate holds a note that would need 5 dots above
- **THEN** its row is marked and says one note is beyond ±4 dots

### Requirement: Pitch becomes a scale degree

For each note, the degree SHALL be the number of letter steps from the tonic letter of the key in force, plus 1. The octave SHALL be the written octave minus the base octave minus the candidate's shift, minus 1 when the letters wrapped past B. Tonic mode SHALL NOT change the result.

#### Scenario: Tonic in the base octave

- **WHEN** the key is Eb, the base octave is 4, the shift is 0 and the note is E♭4
- **THEN** it imports as an undotted `1`

#### Scenario: Below the tonic

- **WHEN** the key is G, the base octave is 4, the shift is 0 and the note is C5
- **THEN** it imports as an undotted `4`, and C4 imports as `4` with one lower dot

#### Scenario: Shift applied

- **WHEN** the key is C, the base octave is 4, the bass shift is −1 and the note is C3
- **THEN** it imports as an undotted `1`

#### Scenario: Out of range kept

- **WHEN** a note would need 5 dots above
- **THEN** it imports with octave 5, unchanged, and the report lists it

### Requirement: Accidentals are set per note

A note's accidental SHALL come from its `<alter>` compared with the key signature's alteration of its step. One above is sharp, one below is flat, equal is no accidental. Printed `<accidental>` marks SHALL be ignored, so a courtesy natural on a scale note gives no accidental. The file's step spelling SHALL be kept.

#### Scenario: Raised fourth in C

- **WHEN** the key is C and the note is F♯4
- **THEN** it imports as `4` with a sharp

#### Scenario: Same sound, other spelling

- **WHEN** the key is C and the note is G♭4
- **THEN** it imports as `5` with a flat

#### Scenario: Carry resolved by the file

- **WHEN** the key is C and a bar holds F♯4 followed by an F4 whose `<alter>` is absent
- **THEN** the second note imports as a plain `4`

#### Scenario: Courtesy natural

- **WHEN** the key is F and a B♭4 carries a printed natural-flat courtesy mark
- **THEN** it imports as `4` with no accidental

### Requirement: Alterations two steps from the key are respelled

A note whose `<alter>` differs from the key's alteration of its step by two SHALL be respelled to the neighbouring letter of the same pitch. The respelled note SHALL be given the matching degree and accidental, and the report SHALL list it.

#### Scenario: Double flat in D

- **WHEN** the key is D and the note is B𝄫4
- **THEN** it imports as `5` with no accidental, and the report lists the respelling

### Requirement: Keys outside Fonata's key list

A key of seven sharps SHALL import as Db and a key of seven flats as B. The numerals SHALL NOT change, because the degrees are the same. The report SHALL list each such key. A `<fifths>` outside −7…7 SHALL be read as C and reported.

#### Scenario: C sharp major

- **WHEN** the file's key is `<fifths>7</fifths>`
- **THEN** the dialog prefills Key Db, every note gets the degree it has in C♯ major, and the report says C♯ was written as Db

### Requirement: Durations come from note types

A note's length SHALL come from `<type>`, `<dot/>` and `<time-modification>`, expanded by the §4.4.1 import table, never from `<duration>`. `<duration>` and `<divisions>` SHALL be used only to place notes in time, to place directions and harmonies, and to fill gaps. A note with no `<type>` SHALL take its type from `<duration>` when that matches one, else it is reported and dropped.

#### Scenario: Half note

- **WHEN** a note is `<type>half</type>` with no dot and no tuplet
- **THEN** it imports as a quarter note followed by one quarter sustain dot

#### Scenario: Dotted eighth

- **WHEN** a note is `<type>eighth</type>` with one `<dot/>`
- **THEN** it imports as an eighth note followed by a sixteenth sustain dot

#### Scenario: Half rest

- **WHEN** a rest is `<type>half</type>`
- **THEN** it imports as two quarter rests

#### Scenario: Sixty-fourth rounded

- **WHEN** a note is `<type>64th</type>`
- **THEN** it imports as a 32nd, and the report counts it

### Requirement: Notes are split at beats

Outside tuplets, a note or a note's sustain that runs across a beat SHALL be split there. The part up to the beat SHALL be the note (with its own sustain dots), and the rest SHALL be sustain dots. This is the same result as typing the note. In a pickup bar, beats SHALL count from the bar's end.

#### Scenario: Syncopated quarter

- **WHEN** a 2/4 bar holds an eighth, a quarter and an eighth, all `5`
- **THEN** the quarter imports as an eighth `5` and an eighth sustain dot on the next beat

#### Scenario: Whole note in 4/4

- **WHEN** a 4/4 bar holds one whole note
- **THEN** it imports as a quarter note and three quarter sustain dots, one per beat

### Requirement: Ties between equal pitches become sustain dots

A tie from a note to the next note of the same candidate with the same pitch SHALL be merged, the second note becoming sustain dots, also across a barline. It SHALL stay a tie (`tied` on the first note) when:

- either note is in a tuplet
- the pitches or divisi pitches differ
- the second note has a lyric or an articulation

#### Scenario: Tie inside a bar

- **WHEN** a quarter `5` is tied to an eighth `5` in the same bar
- **THEN** it imports as a quarter `5` followed by an eighth sustain dot, and no tie

#### Scenario: Tie across a barline

- **WHEN** the last quarter of bar 2 is tied to the first quarter of bar 3, both C
- **THEN** bar 3 starts with a quarter sustain dot, and no tie is stored

#### Scenario: Round-trip of a run Fonata had to tie

- **WHEN** a Fonata export of `[5 quarter, dot sixteenth]` is imported with the same octave settings
- **THEN** it comes back as `[5 quarter, dot sixteenth]`

#### Scenario: Tie into a triplet stays a tie

- **WHEN** a quarter is tied to the first note of a following triplet
- **THEN** the quarter keeps `tied`, and the triplet note stays a note

### Requirement: Bars are filled to their length

A gap in a candidate's bar (from `<forward>`, a missing voice, or a voice that ends early) SHALL become rests in the §4.4.1 rest form. A whole bar where a candidate is absent SHALL become a rest bar. A bar whose notes run past its length SHALL be kept as written and reported. Fonata already marks it as invalid.

#### Scenario: Voice present in some bars only

- **WHEN** voice 2 has notes in bars 3–4 only
- **THEN** its part has rest bars everywhere else, and every part has the same number of bars

#### Scenario: Overfull bar

- **WHEN** a 3/4 bar in the file holds four quarter notes
- **THEN** all four import, the bar shows as invalid, and the report lists the bar

### Requirement: Tuplets

A note with `<time-modification>` SHALL import as a tuplet member with ratio `actual`:`normal` and its `<type>` kept as written, half and whole included. The group's position (start, middle, end) SHALL follow the `<tuplet>` brackets, or the note count when brackets are absent. A ratio whose `actual` is outside 2–11, or a nested tuplet, SHALL import as plain notes of the same types and be reported.

#### Scenario: Triplet eighths

- **WHEN** three eighth notes carry `<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes>`
- **THEN** they import as one triplet group of eighths

#### Scenario: Half-note triplet

- **WHEN** three half notes form a 3:2 tuplet
- **THEN** each imports as a half-note tuplet member, not expanded into dots

### Requirement: Chords become divisi

A `<chord/>` note SHALL become a split pitch on the note before it. In a file made by Fonata, the file order SHALL be kept. In any other file, the pitches SHALL be sorted from high to low, the highest becoming the host. More than 3 pitches SHALL keep the top 3 and be reported.

#### Scenario: Foreign three-note chord

- **WHEN** a foreign file has a chord written E4, C4, G4 in that order
- **THEN** the host is G4, voice line 2 is E4 and voice line 3 is C4

#### Scenario: Four-note chord

- **WHEN** a chord holds four pitches
- **THEN** the lowest is dropped and the report counts it

### Requirement: Slurs and articulations

Slurs SHALL be paired by `number` within a candidate and stored from the start note to the stop note. A slur with `placement="below"` SHALL face below, others above. `<accent>`, `<staccato>` and `<fermata>` SHALL become articulations. Other articulations and ornaments SHALL be dropped and counted in the report. A slur with no matching end SHALL be dropped and reported.

#### Scenario: Below slur

- **WHEN** a slur start has `placement="below"`
- **THEN** the imported slur's direction is below

#### Scenario: Unmatched slur

- **WHEN** a slur start has no stop with the same number in that candidate
- **THEN** no slur is stored and the report lists its bar

### Requirement: Lyrics

Each distinct `<lyric number>` in a candidate SHALL become one verse, in number order. A syllable SHALL attach to its note. `<syllabic>` `begin` or `middle` SHALL give a hyphen connector. `<extend/>` SHALL give an extend connector. A syllable on a chord member SHALL go to the host note.

#### Scenario: Two verses

- **WHEN** notes carry `<lyric number="1">` and `<lyric number="2">`
- **THEN** the part has two verses holding those syllables

#### Scenario: Hyphenated word

- **WHEN** "Glo" has `<syllabic>begin</syllabic>` and "ry" has `<syllabic>end</syllabic>`
- **THEN** "Glo" has a hyphen connector and "ry" has none

### Requirement: Measure attributes

The first `<time>` SHALL become the score's time signature, and a later different `<time>` a time change on that bar. A later different `<key>` SHALL become a key change, keeping the tonic mode in force and reported once. A first bar marked `implicit="yes"`, or shorter than its time signature, SHALL become a pickup bar. The measure count SHALL be the longest part's.

#### Scenario: Pickup bar

- **WHEN** the first measure is `implicit="yes"` and holds one quarter note in 3/4
- **THEN** bar 0 has a partial length of one beat, and the next bar is numbered 1

#### Scenario: Key change

- **WHEN** bar 9 has `<key><fifths>2</fifths></key>` in a score starting in C with tonic mode La
- **THEN** bar 9 gets a key change to D with tonic mode La, and later notes get degrees relative to D

### Requirement: Barlines, repeats and voltas

A right barline SHALL map back from its `<bar-style>`: `light-light` to double, `light-heavy` to final, `heavy` to heavy, `heavy-heavy` to double-heavy. `<repeat>` SHALL set repeat start or end, with `times` as the count. An `<ending>` from start to `stop` or `discontinue` SHALL become one volta, its text from the ending's text, else its number plus ".". An overlapping ending SHALL be dropped and reported.

#### Scenario: Final barline

- **WHEN** the last bar's right barline has `<bar-style>light-heavy</bar-style>`
- **THEN** that bar's barline is final

#### Scenario: First and second endings

- **WHEN** bar 7 has `<ending number="1" type="start">` and `type="stop"`, and bar 8 has `<ending number="2" type="start">` and `type="discontinue"`
- **THEN** the score has volta "1." over bar 7 and volta "2." over bar 8

#### Scenario: Repeat played three times

- **WHEN** a backward repeat has `times="3"`
- **THEN** that bar has a repeat end with repetition count 3

### Requirement: Annotations go to the right band

A direction SHALL anchor to the candidate's note sounding at its position. The candidate is the one matching its staff and voice, else the first included candidate on its staff. Tempo, navigation and rehearsal marks SHALL be score-wide, anchored to the first included part. A direction whose staff has no included candidate SHALL be dropped and reported.

#### Scenario: Dynamic on the alto voice

- **WHEN** a `<dynamics><p/></dynamics>` direction has `<voice>2</voice>` on staff 1 of a piano reduction
- **THEN** the dynamic is placed in the band of the staff 1 voice 2 part

#### Scenario: Excluded staff

- **WHEN** a direction sits on a staff whose candidates are all excluded
- **THEN** it is not imported and the report counts it

### Requirement: Dynamics, hairpins and tempo

A dynamic Fonata offers (pp, p, mp, mf, f, ff, sfz) SHALL become a `dynamic`. Any other dynamic SHALL become `text` and be reported. A `<wedge>` SHALL become a hairpin from the note at its start to the last note starting before its stop. The first tempo SHALL become the score tempo, and each later one a tempo change. Tempo comes from `<metronome>`, else `<sound tempo>`.

#### Scenario: Crescendo

- **WHEN** a crescendo wedge starts at bar 2's first note and stops after bar 3's last note
- **THEN** a crescendo hairpin spans those two notes

#### Scenario: Later tempo

- **WHEN** bar 1 has quarter = 72 and bar 17 has quarter = 96
- **THEN** the score tempo is 72 and bar 17 has a tempo change of 96

### Requirement: Navigation marks

`<segno/>` and `<coda/>` SHALL become segno and coda marks. Words matching To Coda, D.S. al Coda, D.S. al Fine, D.C. al Coda, D.C. al Fine or Fine SHALL become that navigation mark, ignoring case and spacing. Other `<words>` SHALL become text.

#### Scenario: D.C. al Fine words

- **WHEN** a direction holds `<words>D.C. al fine</words>`
- **THEN** that bar gets the D.C. al Fine navigation mark

### Requirement: Text and rehearsal marks

Any other `<words>` SHALL become a `text` annotation with its italic and bold style. A `<rehearsal>` SHALL become a rehearsal mark on its bar, keeping its first 4 characters. A second rehearsal mark in one bar SHALL be dropped and reported. Modulation cues aren't told apart from text.

#### Scenario: Italic text

- **WHEN** a direction holds `<words font-style="italic">rit.</words>`
- **THEN** an italic `text` annotation "rit." is placed at that note

#### Scenario: Exported modulation cue comes back as text

- **WHEN** a Fonata export holding the modulation cue `5/` is imported
- **THEN** it becomes a `text` annotation with value `5/`

### Requirement: Chord symbols

Each `<harmony>` SHALL become a score chord at its beat (`<offset>` included). The text SHALL be rebuilt as root, then `<kind text>` when present, else the standard suffix for its kind, then `/` and the bass. A `none` kind SHALL use its text. Two chords on one beat SHALL keep the first one in part order.

#### Scenario: Fonata chord round-trip

- **WHEN** a Fonata export of the chord `F#m7b5/A` is imported
- **THEN** the score has the chord `F#m7b5/A` at the same beat

#### Scenario: Foreign chord without text

- **WHEN** a harmony has root G, kind `dominant` and no `text`
- **THEN** the chord text is `G7`

### Requirement: Title and credits

The title SHALL come from `<work-title>`, else `<movement-title>`, else a `<credit>` of type title, else the file name without extension. `<creator>` entries SHALL fill composer, lyricist and arranger by type. A subtitle credit SHALL fill the subtitle. Line breaks inside a field SHALL be kept.

#### Scenario: Multi-line composer

- **WHEN** `<creator type="composer">` holds two lines
- **THEN** the composer field holds both lines

#### Scenario: No title anywhere

- **WHEN** the file `hymn-12.musicxml` has no title in any form
- **THEN** the score title is `hymn-12`

### Requirement: Layout and display are not imported

System and page breaks, page size, margins, staff layout and part colours from the file SHALL be ignored. Fonata SHALL lay out with the New Score defaults. The report SHALL state once how many breaks were ignored.

#### Scenario: MuseScore system breaks

- **WHEN** the file has 5 `<print new-system="yes"/>` elements
- **THEN** the score has no line breaks and the report says 5 breaks were ignored

### Requirement: The import replaces the current score

On Import, the current score SHALL be kept in File → Recent, as Open does. It SHALL then be replaced, with the cursor and selection cleared. The new score SHALL have no file name and SHALL be marked unsaved. Its `exportPrefs.musicxml` SHALL hold the chosen settings, each part's clef being Bass for an F clef, Treble 8vb for an octave-down G clef, else Treble.

#### Scenario: Unsaved after import

- **WHEN** an import finishes
- **THEN** the title bar shows the unsaved marker and Save suggests the score title as the file name

#### Scenario: Export reuses the import settings

- **WHEN** a file is imported with base octave 4 and Bass shift −1 from a bass-clef staff, then File → Export MusicXML is opened
- **THEN** the export dialog shows base octave 4, Bass shift −1 and clef Bass

### Requirement: Conversion report

After an import that dropped, rounded, respelled or guessed anything, a modal report SHALL list each kind of issue once, with a count and up to 5 bar numbers. With nothing to report, a short toast SHALL confirm how many parts and bars were imported.

#### Scenario: Grace notes dropped

- **WHEN** the file holds 3 grace notes in bars 2, 2 and 9
- **THEN** the report has one line saying 3 grace notes were dropped, in bars 2 and 9

#### Scenario: Clean import

- **WHEN** a Fonata export of the demo score is imported
- **THEN** no report opens, and a toast says how many parts and bars were imported

### Requirement: Fonata exports round-trip

Exporting a score and importing the file with the same base octave and shifts SHALL give back the same music. The same music means the same notes, rests, dots, tuplets, divisi, ties, slurs, articulations, lyrics, measure properties, voltas, annotations and chords. Exceptions:

- ids
- modulation cues, which come back as text
- a Fonata tie between two equal pitches, which comes back as sustain dots
- the fields that export doesn't write

#### Scenario: Demo score

- **WHEN** the demo score is exported with its saved settings and imported with the same settings
- **THEN** every part's notes match the original, apart from ids

### Requirement: A compressed file is recognised by its bytes

A file SHALL be treated as compressed when its bytes start with the ZIP signature, whatever its file name.

#### Scenario: Renamed compressed file

- **WHEN** a `.mxl` file is renamed to `.xml` and imported
- **THEN** it is recognised as compressed, and imports the same as under its original name

### Requirement: Choosing the score entry

The score entry SHALL be the first rootfile in `META-INF/container.xml` that meets both of these:

- its `media-type` is absent or a MusicXML type
- its `full-path` exists in the archive

Without such a rootfile, the score entry SHALL be the first entry ending in `.musicxml` or `.xml` outside `META-INF/`. Every other entry SHALL be ignored.

#### Scenario: MuseScore file without a mimetype entry

- **WHEN** the user imports a MuseScore `.mxl` that has no `mimetype` entry
- **AND** its container lists `score.xml` with no `media-type`
- **THEN** `score.xml` is read, and the import dialog opens with that score's candidates

#### Scenario: Extra rootfiles are ignored

- **WHEN** the container lists a PDF rootfile first and a MusicXML rootfile second
- **THEN** the MusicXML rootfile is read, and the PDF is ignored

#### Scenario: Missing container falls back to the first score-like entry

- **WHEN** the archive has no `META-INF/container.xml` but holds `song.musicxml`
- **THEN** `song.musicxml` is read

### Requirement: A compressed file imports like its uncompressed score

Once the score entry is chosen, import SHALL behave exactly as for an uncompressed file holding that entry's text. This covers the dialog, the conversion rules and the report.

#### Scenario: Same result as the uncompressed file

- **WHEN** the same score is imported once as `.mxl` and once as the uncompressed XML inside it, with the same dialog settings
- **THEN** both imports give the same score, apart from ids, and the same report

### Requirement: Post-import hint for stacked parts

After File → Import MusicXML, Fonata SHALL check each imported part. A part SHALL be a **candidate** when it has at least 8 split notes and they are at least 20% of its notes. The part below plays no role in this check.

Each candidate SHALL get a suggested target:

- the part directly below it, when that part is all rests under at least half of the candidate's split notes
- otherwise, a new part

When there is at least one candidate, a hint dialog SHALL appear. The hint SHALL NOT appear after Open, File → Recent or New Score.

#### Scenario: Two shared staves, each with a voice 2

- **WHEN** the user imports the MuseScore file behind `sample/I Give You Praise (raw import result).fonata`, which gives parts `Soprano voice 1`, `Soprano voice 2`, `Bass voice 1`, `Bass voice 2`
  - `Soprano voice 1` has 205 of 263 notes split (78%), and `Soprano voice 2` is rests under all of them
  - `Bass voice 1` has 211 of 263 notes split (80%), and `Bass voice 2` is rests under all of them
- **THEN** the hint lists `Soprano voice 1` → `Soprano voice 2` and `Bass voice 1` → `Bass voice 2`

#### Scenario: Voice 2 parts are not candidates

- **WHEN** in the same import `Soprano voice 2` has 1 split note out of 19
- **THEN** it is not listed

#### Scenario: No free part below

- **WHEN** an imported score has one part `Men` with 30% of its notes split, and no part below it
- **THEN** the hint lists Men → new part `Men (lower)`

#### Scenario: Busy part below

- **WHEN** Soprano has 30% split notes but Alto has its own notes under nearly all of them
- **THEN** the hint lists S → new part `S (lower)`

#### Scenario: Occasional real divisi

- **WHEN** an imported score has 3 split notes in Soprano
- **THEN** no hint appears

#### Scenario: Not on open

- **WHEN** the user opens a `.fonata` file with the same stacked pattern
- **THEN** no hint appears

### Requirement: Hint content and actions

The hint SHALL:

- name each candidate with its suggested target
- explain that the lowest pitch of each split note can be moved to another part
- give the menu path: voice panel ⋯ → Extract divisi…

It SHALL offer **Extract now** and **Not now**.

- **Extract now** SHALL close the hint and open the Extract divisi dialog for the first candidate, with source and target pre-filled. When that dialog closes, confirmed or cancelled, the dialog SHALL open for the next candidate, until none are left.
- **Not now** SHALL close the hint with no change.

When the conversion report also appears, the hint SHALL appear after the report closes, never at the same time.

#### Scenario: Extract now walks the candidates

- **WHEN** the hint lists `Soprano voice 1` → `Soprano voice 2` and `Bass voice 1` → `Bass voice 2`, and the user clicks Extract now
- **THEN** the dialog opens for the Soprano pair, and once it closes it opens for the Bass pair

#### Scenario: Nothing changes before confirming

- **WHEN** the user clicks Extract now and then cancels each dialog
- **THEN** the score is unchanged

#### Scenario: Not now

- **WHEN** the user clicks Not now
- **THEN** the hint closes and the score is unchanged

#### Scenario: After the conversion report

- **WHEN** an import produces both a conversion report and a candidate
- **THEN** the report shows first and the hint shows once the report is closed
