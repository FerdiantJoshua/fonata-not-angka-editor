# musicxml-export Specification

## Purpose
Turns a Fonata score into a standard MusicXML 4.0 file that MuseScore, Sibelius, Finale and similar apps can open, so a score written in not angka can continue its life in staff notation.

## Requirements

### Requirement: Export is reachable from the File menu

The File menu's "Export MusicXML" item SHALL be enabled. Activating it SHALL open the MusicXML export dialog. MusicXML export SHALL NOT be bound to `Ctrl+O`, `Ctrl+S` or any other existing shortcut.

#### Scenario: Menu item opens the dialog

- **WHEN** the user opens the File menu and activates "Export MusicXML"
- **THEN** the MusicXML export dialog opens and no file is written yet

#### Scenario: Cancel writes nothing

- **WHEN** the user opens the export dialog and closes it with Cancel or `Escape`
- **THEN** no file is downloaded and the saved export settings are unchanged

---

### Requirement: Export dialog settings

The export dialog SHALL show:

- one score-wide **Base octave** control, an integer from 1 to 7, default 4
- one score-wide **Format** choice: Compressed (`.mxl`) or Uncompressed (`.musicxml`), default Compressed
- one row per part, showing the part name and three controls:
  - an **Include** checkbox
  - an **Octave shift** control, an integer from −2 to +2, default 0
  - a **Clef** choice: Treble, Treble 8vb or Bass

#### Scenario: Default values on first export

- **WHEN** a score that has never been exported opens the export dialog
- **THEN** Base octave is 4, Format is Compressed, and every Octave shift is 0
- **AND** each part's Include checkbox matches whether the part is visible
- **AND** each part's clef is Treble when its shift is 0 or more, and Bass when its shift is below 0

#### Scenario: Changing the shift does not change a clef the user picked

- **WHEN** the user picks Treble 8vb for the Tenor row and then sets its Octave shift to −1
- **THEN** the Tenor clef stays Treble 8vb

#### Scenario: Live register hint

- **WHEN** the score is in Do = Eb, Base octave is 4 and the Bass row's Octave shift is −1
- **THEN** the Bass row shows that an undotted `1` sounds as Eb3

#### Scenario: Export needs at least one part

- **WHEN** every Include checkbox is cleared
- **THEN** the Export button is disabled

---

### Requirement: Export settings are remembered

Confirming an export SHALL store the base octave, the format, and each part's octave shift and clef, keyed by part id, in `exportPrefs.musicxml`. The dialog SHALL fill itself from those stored values. A stored entry for a part id that no longer exists SHALL be ignored. A part without a stored entry SHALL use the defaults. A missing or unknown stored format SHALL read as Compressed.

#### Scenario: Second export reuses the settings

- **WHEN** the user exports with Bass shift −1 and clef Bass, then opens the export dialog again
- **THEN** the Bass row shows shift −1 and clef Bass

#### Scenario: New part gets the defaults

- **WHEN** a part is added after an export and the dialog is reopened
- **THEN** the new part's row shows shift 0 and clef Treble, and the other rows keep their stored values

#### Scenario: Settings change marks the score unsaved

- **WHEN** the user confirms an export with settings that differ from the stored ones
- **THEN** the score is marked as having unsaved changes

#### Scenario: Format is remembered

- **WHEN** the user exports with Format Uncompressed, then opens the export dialog again
- **THEN** Format shows Uncompressed

#### Scenario: Older saved settings get the default format

- **WHEN** a score saved before the Format setting existed opens the export dialog
- **THEN** Format is Compressed, and its other stored settings are shown unchanged

---

### Requirement: Exported file shape

Confirming the dialog SHALL produce one UTF-8 `score-partwise` document with `version="4.0"`. It SHALL contain one `<part>` per included part, in score order, each with every measure of the score. Only elements that also exist in MusicXML 3.1 SHALL be used. The file name SHALL be the score title (or `Untitled Score` when the title is empty) plus the chosen format's extension: `.musicxml` for Uncompressed, `.mxl` for Compressed.

#### Scenario: File name from the title

- **WHEN** the user exports a score titled "Great Is Thy Faithfulness" with Format Uncompressed
- **THEN** the downloaded file is named `Great Is Thy Faithfulness.musicxml`

#### Scenario: Compressed file name

- **WHEN** the user exports a score titled "Great Is Thy Faithfulness" with Format Compressed
- **THEN** the downloaded file is named `Great Is Thy Faithfulness.mxl`

#### Scenario: Excluded parts are not written

- **WHEN** a four-part score is exported with Alto's Include cleared
- **THEN** the file has three `<part>` elements, for Soprano, Tenor and Bass, in that order

#### Scenario: Collapsed multi-rest is written as measures

- **WHEN** bars 5–8 are collapsed into a multi-rest block
- **THEN** the file holds four separate rest-filled measures for bars 5–8

#### Scenario: Output is well-formed

- **WHEN** any score, including the demo score, is exported
- **THEN** the output parses as XML and its root element is `<score-partwise version="4.0">`

### Requirement: Pitch from scale degree

A note's written pitch SHALL be found like this:

- The tonic letter of the key in force at that measure (from the score key and any key changes) sits in octave = Base octave + the part's Octave shift.
- Degrees 1–7 count upward from the tonic letter.
- Each octave dot adds or removes one octave.

Tonic mode SHALL NOT affect pitch.

#### Scenario: Undotted 1 is the tonic in the base octave

- **WHEN** a part with shift 0 holds an undotted `1` in Do = B and Base octave is 4
- **THEN** it exports as step B, octave 4

#### Scenario: Degrees past B wrap into the next octave number

- **WHEN** a part with shift 0 holds an undotted `4` in Do = G and Base octave is 4
- **THEN** it exports as step C, octave 5

#### Scenario: Lower dot below the tonic

- **WHEN** a part with shift 0 holds a `4` with one lower dot in Do = G and Base octave is 4
- **THEN** it exports as step C, octave 4

#### Scenario: Part shift moves the register

- **WHEN** the Bass part has shift −1 and holds an undotted `1` in Do = C with Base octave 4
- **THEN** it exports as step C, octave 3

#### Scenario: La mode does not move pitch

- **WHEN** two scores that differ only by tonic mode (Do = C and La = A) are exported
- **THEN** their `<pitch>` elements are identical

#### Scenario: Key change moves the tonic

- **WHEN** the score is in Do = C and bar 9 changes key to E
- **THEN** an undotted `1` in bar 9 exports as step E, octave 4

---

### Requirement: Accidentals change only their own note's pitch

A note's `<alter>` SHALL be the key signature's alteration for its step, plus +1 for a sharp, −1 for a flat, and 0 for no accidental or a natural. Each note SHALL be computed on its own. An accidental on an earlier note in the bar SHALL NOT affect a later note.

#### Scenario: Sharp on a flattened degree

- **WHEN** a `4♯` appears in Do = F
- **THEN** it exports as step B with `<alter>` 0

#### Scenario: Sharp on a sharpened degree

- **WHEN** a `7♯` appears in Do = F#
- **THEN** it exports as step E with `<alter>` 2

#### Scenario: No carry within a bar

- **WHEN** a bar in Do = C holds `4♯` followed later by a plain `4`
- **THEN** the first exports with `<alter>` 1 and the second with no `<alter>` or `<alter>` 0

#### Scenario: Natural never changes pitch

- **WHEN** a `4` with a natural sign appears in Do = F
- **THEN** it exports as step B with `<alter>` −1, the same as a plain `4`

---

### Requirement: Printed accidental marks follow staff rules

Each exported note SHALL get an `<accidental>` element where a staff reader needs one, using staff rules. A mark is needed when the note's alteration differs from the alteration in force for that step and octave at that point in the bar. The alteration in force is the key signature's, or the last altered note of that step and octave earlier in the same bar. These marks SHALL NOT change any `<alter>` value.

#### Scenario: Sharp then plain note prints a natural

- **WHEN** a bar in Do = C holds `4♯` and later a plain `4` in the same octave
- **THEN** the first note carries `<accidental>sharp</accidental>` and the second carries `<accidental>natural</accidental>`

#### Scenario: Scale note needs no mark

- **WHEN** a plain `4` appears in Do = F with no earlier altered B in the bar
- **THEN** it carries no `<accidental>` element

#### Scenario: Marks reset at the barline

- **WHEN** bar 3 holds `4♯` and bar 4 starts with a plain `4` in Do = C
- **THEN** the note in bar 4 carries no `<accidental>` element

---

### Requirement: Durations and divisions

Each part SHALL declare one `<divisions>` value in its first measure. It SHALL equal the least common multiple of 120 and every tuplet size in that part. The first included part, which carries the score-wide items, SHALL also include every tuplet size whose position a chord or score-wide annotation uses. Every `<duration>` and `<offset>` SHALL be a whole number.

#### Scenario: Plain part uses 120

- **WHEN** a part has no tuplets and no score-wide items point into a tuplet
- **THEN** its `<divisions>` is 120 and a quarter note has `<duration>` 120

#### Scenario: Septuplet widens the part

- **WHEN** a part holds a septuplet of sixteenths
- **THEN** its `<divisions>` is 840 and each septuplet note has `<duration>` 120

---

### Requirement: Dot and rest runs follow the single-dot rule

Outside tuplets, a note followed by sustain dots SHALL export as one note of the run's total length when that length is a plain or single-dotted note value. Otherwise it SHALL export as a tied chain (spec §4.4.1). A sustain dot at the start of a bar SHALL export as a note tied from the previous bar's last note. A bar made only of rests SHALL export as one `<rest measure="yes"/>`. Other rests SHALL export one by one.

#### Scenario: Quarter plus three dots becomes a whole note

- **WHEN** a 4/4 bar holds `[note quarter, dot quarter, dot quarter, dot quarter]`
- **THEN** it exports as one note with `<type>whole</type>` and no `<dot/>`

#### Scenario: Western dotted quarter

- **WHEN** a run is `[note quarter, dot eighth]`
- **THEN** it exports as one `<type>quarter</type>` note with one `<dot/>`

#### Scenario: Double-dotted run becomes a tied chain

- **WHEN** a run is `[note quarter, dot eighth, dot sixteenth]`
- **THEN** it exports as three tied notes of type quarter, eighth and 16th with no `<dot/>`

#### Scenario: Sustain dot across the barline

- **WHEN** bar 2 ends with a `5` and bar 3 starts with a quarter sustain dot
- **THEN** the last note of bar 2 carries a tie start and bar 3 starts with a quarter `5` carrying a tie stop

#### Scenario: Whole-bar rest

- **WHEN** a 3/4 bar holds three quarter rests
- **THEN** it exports as a single `<rest measure="yes"/>` with a duration of three quarters

---

### Requirement: Beams follow beat grouping

Exported notes of eighth length or shorter SHALL be beamed by beat:

- In simple time a beat is a quarter; in compound time it is a dotted quarter.
- Every note of one tuplet group SHALL be one beamed group.
- Beam levels for sixteenths and shorter SHALL use `begin`, `continue`, `end`, and `forward hook` / `backward hook` where a level covers only one note.

#### Scenario: Two eighths on one beat

- **WHEN** a 4/4 bar starts with two eighth notes
- **THEN** the first carries `<beam number="1">begin</beam>` and the second `<beam number="1">end</beam>`

#### Scenario: No beam across the beat

- **WHEN** an eighth note ends beat 1 and another eighth starts beat 2
- **THEN** they are not in the same beam group

---

### Requirement: Tuplets

Each tuplet member SHALL keep its stored note value (half and whole included) and carry `<time-modification>` with the group's actual and normal counts. The first member SHALL carry `<tuplet type="start">` and the last `<tuplet type="stop">`.

#### Scenario: Half-note triplet stays half notes

- **WHEN** a triplet of three half notes in 3:2 is exported
- **THEN** each note has `<type>half</type>` and `<time-modification>` 3 over 2, with tuplet start on the first and stop on the third

---

### Requirement: Ties and slurs

A tie SHALL run from a tied note to the next note of the same part that is not a sustain dot, skipping the tied note's own dots, even in a later bar. This is the same target the editor draws. The last exported note of the tied note's run SHALL carry `<tie type="start"/>` and `<tied type="start"/>`, and the target the matching stop. If a rest comes first, no tie SHALL be written. Each slur SHALL export as `<slur type="start">` on its start note and `type="stop"` on its end note. The two share a `number` that is not used by another open slur in that part. A slur's `placement` SHALL be `above` or `below` from its direction.

#### Scenario: Tie across a barline

- **WHEN** the last note of bar 4 is tied and bar 5 starts with the same pitch
- **THEN** the bar 4 note has tie start and the bar 5 note has tie stop

#### Scenario: Tie skips the tied note's own dots

- **WHEN** a bar holds a tied `5`, two quarter sustain dots and then another `5`
- **THEN** the first `5` and its dots export as one dotted-half note carrying tie start, and the second `5` carries tie stop

#### Scenario: Tie followed by a rest writes nothing

- **WHEN** a tied note is followed by a rest
- **THEN** neither the note nor the rest carries a `<tie>` or `<tied>` element

#### Scenario: Overlapping slurs get different numbers

- **WHEN** two slurs in one part overlap in time
- **THEN** they use different `number` values

#### Scenario: Below slur

- **WHEN** a slur has direction "below"
- **THEN** its start and stop elements carry `placement="below"`

---

### Requirement: Divisi notes become chords

A note with split pitches SHALL export as the host note followed by one `<note>` with `<chord/>` for each split pitch. Each chord note SHALL copy the host's type, duration and time modification. Its own pitch SHALL come from the same degree, octave and accidental rules as the host. Ties, slurs, articulations and lyrics SHALL be written on the host only.

#### Scenario: Two-line divisi

- **WHEN** a quarter `5` has a split pitch `3`
- **THEN** the file holds a `5` note followed by a `3` note carrying `<chord/>`, both quarter notes

---

### Requirement: Articulations

Accent, staccato and fermata SHALL export as `<accent/>` and `<staccato/>` inside `<articulations>`, and as `<fermata/>`, all within the note's `<notations>`.

#### Scenario: Accented staccato note

- **WHEN** a note has accent and staccato
- **THEN** its `<notations><articulations>` holds both `<accent/>` and `<staccato/>`

---

### Requirement: Measure attributes

The first measure SHALL carry the score key (`<fifths>`, plus `<mode>` major for Do and minor for La, and no `<mode>` for other tonic modes), the time signature, the divisions and the part's clef. A measure with a key change or time change SHALL carry a new `<key>` or `<time>`. A pickup bar (bar 0 with a partial length) SHALL be `<measure number="0" implicit="yes">`, and later measures SHALL count from 1.

#### Scenario: Treble 8vb clef

- **WHEN** the Tenor part is exported with clef Treble 8vb
- **THEN** its first measure has a G clef on line 2 with `<clef-octave-change>-1</clef-octave-change>`

#### Scenario: Pickup bar numbering

- **WHEN** bar 0 has a partial length of one quarter in 3/4
- **THEN** the first measure is `number="0" implicit="yes"` and holds one quarter of music, and the next measure is number 1

#### Scenario: Mid-score time change

- **WHEN** bar 12 changes to 6/8
- **THEN** that measure carries `<time>` with 6 beats over 8

---

### Requirement: Barlines, repeats and voltas

Barlines, repeats and voltas SHALL export as follows:

- **Barlines:**
  - `double` → `light-light`
  - `final` → `light-heavy`
  - `heavy` → `heavy`
  - `double-heavy` → `heavy-heavy`
- **Repeats:**
  - `repeatStart` opens a forward repeat on the measure's left barline.
  - `repeatEnd` closes a backward repeat on its right barline and overrides `barlineEnd`.
  - A repetition count becomes `times`.
- **Voltas:** each volta becomes an `<ending>`. The start goes on its first measure's left barline. The end goes on its last measure's right barline as `type="stop"`, because Fonata draws a closing hook on every volta's last measure. `discontinue` SHALL NOT be used. The volta's text is the ending's text. The `number` lists the whole numbers in that text, or the volta's position in its run if the text has none.

#### Scenario: Final barline

- **WHEN** the last measure has `barlineEnd` "final"
- **THEN** its right barline has `<bar-style>light-heavy</bar-style>`

#### Scenario: Repeat played three times

- **WHEN** bar 8 has `repeatEnd` with repetition count 3
- **THEN** its right barline holds `<repeat direction="backward" times="3"/>`

#### Scenario: First and second endings

- **WHEN** volta "1." covers bar 7 (which ends a repeat) and volta "2." covers bar 8
- **THEN** bar 7 has `<ending number="1" type="start">` on the left and `type="stop"` on the right
- **AND** bar 8 has `<ending number="2" type="start">` on the left and `type="stop"` on the right

---

### Requirement: Line and page breaks

A measure index in `lineBreaks` SHALL start with `<print new-system="yes"/>`. A measure index in `pageBreaks` SHALL start with `<print new-page="yes"/>`. Every included part SHALL carry these marks. A mid-bar break SHALL NOT write a `<print>` mark: the bar exports as one whole `<measure>`, and the row or page break is dropped.

#### Scenario: Forced line break

- **WHEN** `lineBreaks` holds 8
- **THEN** measure index 8 of every part starts with `<print new-system="yes"/>`

#### Scenario: Mid-bar break

- **WHEN** bar 8 has a mid-bar page break
- **THEN** bar 8 exports as one `<measure>` with all its notes and no `<print>` mark for that break

### Requirement: Dynamics, hairpins and tempo

- **Dynamics:** a dynamic SHALL export as `<direction>` + `<dynamics>` holding the matching mark (`pp` to `ff`, `sfz`).
- **Hairpins:** a hairpin SHALL export as `<wedge type="crescendo">` or `type="diminuendo"` at its start note and `<wedge type="stop">` after its end note.
- **Tempo:** the score tempo, and each tempo change, SHALL export as `<metronome>` (quarter = bpm) with `<sound tempo>`. The tempo label, if any, SHALL export as `<words>`.

#### Scenario: Crescendo across notes

- **WHEN** a "cresc" hairpin spans notes 2–5 of bar 3
- **THEN** a crescendo wedge starts at note 2 and a stop wedge follows note 5

#### Scenario: Score tempo

- **WHEN** the score tempo is 90 bpm labelled "Andante"
- **THEN** the first measure of the first included part has `<metronome>` with quarter = 90, `<sound tempo="90"/>` and the words "Andante"

---

### Requirement: Navigation marks

Segno and coda SHALL export as `<segno/>` and `<coda/>` at the start of their measure, with matching `<sound segno>` / `<sound coda>`. D.C. al Fine, D.C. al Coda, D.S. al Fine, D.S. al Coda, To Coda and Fine SHALL export as `<words>` with their text at the end of their measure. Each SHALL have the matching `<sound>` attribute: `dacapo`, `dalsegno`, `tocoda` or `fine`.

#### Scenario: D.S. al Coda

- **WHEN** bar 16 has a "D.S. al Coda" navigation mark
- **THEN** bar 16 holds a direction with words "D.S. al Coda" and `<sound dalsegno="segno"/>`

---

### Requirement: Text, modulation cues and rehearsal marks

- **Text:** a text annotation SHALL export as `<words>`, with italic and bold as `font-style` and `font-weight`.
- **Modulation cues:** a modulation cue SHALL export as `<words>` holding its raw value.
- **Rehearsal marks:** a rehearsal mark SHALL export as `<rehearsal>` at the start of its measure.
- **Placement:** an annotation tied to a part SHALL go in that part. A score-wide annotation (no part) SHALL go in the first included part with `placement="above"`.

#### Scenario: Modulation cue as plain text

- **WHEN** a modulation cue with value `5/` is exported
- **THEN** the file holds `<words>5/</words>` at its position

#### Scenario: Score-wide text goes to the first part

- **WHEN** a text annotation has no part and Soprano is the first included part
- **THEN** the words appear in the Soprano part with `placement="above"`

#### Scenario: Rehearsal mark

- **WHEN** bar 9 has rehearsal mark "B"
- **THEN** bar 9 of the first included part starts with a direction holding `<rehearsal>B</rehearsal>`

---

### Requirement: Chord symbols

Each chord SHALL export as a `<harmony>` in the first included part, at its beat position. From its text:

- the leading note name SHALL become `<root>` (step plus alter)
- a trailing `/` note name SHALL become `<bass>`
- the rest of the text SHALL become `<kind>`'s `text` attribute, with the closest standard kind value, or `other` when none matches
- text with no leading note name SHALL export with kind `none` and the full text in `text`

When chord display is off, chords SHALL still be exported.

#### Scenario: Minor seventh flat five over a bass note

- **WHEN** a chord "F#m7b5/A" is exported
- **THEN** its `<harmony>` has root F alter 1, bass A, and `<kind text="m7b5">half-diminished</kind>`

#### Scenario: Chord with no root

- **WHEN** a chord "N.C." is exported
- **THEN** its `<harmony>` has `<kind text="N.C.">none</kind>`

#### Scenario: Chord on a later beat

- **WHEN** a chord sits on beat 3 of a 4/4 bar
- **THEN** its `<harmony>` is placed two quarters after the bar's start

---

### Requirement: Lyrics

Every verse of an included part SHALL export as `<lyric number="N">` on the note carrying the syllable, where N is the verse number. The `<syllabic>` value SHALL come from the hyphen connectors around the syllable (`single`, `begin`, `middle`, `end`). An `extend` connector SHALL add `<extend/>`.

#### Scenario: Two-syllable word

- **WHEN** verse 1 holds "Faith" with a hyphen connector followed by "ful"
- **THEN** "Faith" exports with `<syllabic>begin</syllabic>` and "ful" with `<syllabic>end</syllabic>`, both under `number="1"`

#### Scenario: Second verse

- **WHEN** a note has syllables in verses 1 and 2
- **THEN** it carries two `<lyric>` elements, numbered 1 and 2

---

### Requirement: Credits and metadata

The file SHALL carry:

- `<work-title>` from the title
- `<creator>` entries for composer, lyricist and arranger
- `<credit>` blocks on page 1 for title, subtitle, composer, lyricist, arranger and footer, so they show on the page in the receiving app

Line breaks in credit texts SHALL be kept. The file SHALL name Fonata as the encoding software.

#### Scenario: Multi-line composer

- **WHEN** the composer is "William M. Runyan\narr. Rafael Griffin"
- **THEN** the composer `<creator>` and `<credit>` hold both lines

#### Scenario: Empty fields are skipped

- **WHEN** the score has no lyricist
- **THEN** the file has no lyricist `<creator>` or `<credit>`

---

### Requirement: Fonata-only settings are not written

The export SHALL NOT write:

- part colours
- `hideWhenEmpty` or `hideEmptyVerses`
- display settings other than page size
- the heavy opening barline Fonata draws at the start of the score (a drawing style, not score data)
- the "Created with Fonata" page watermark as a credit
- multi-rest collapse state
- any custom XML namespace
- Bézier slur points

Every note SHALL be `<voice>1</voice>`.

#### Scenario: No opening barline

- **WHEN** a score whose first measure has no repeat start is exported
- **THEN** the first measure has no left `<barline>` element

#### Scenario: No custom namespace

- **WHEN** any score is exported
- **THEN** the file declares no XML namespace other than standard ones and no `bezier-x` or `bezier-y` attribute appears

### Requirement: Compressed export archive

A Compressed export SHALL be a ZIP archive with exactly three entries, in this order:

- `mimetype`, stored uncompressed, holding `application/vnd.recordare.musicxml`
- `META-INF/container.xml`, with one rootfile `score.musicxml` of media type `application/vnd.recordare.musicxml+xml`
- `score.musicxml`, holding exactly the bytes an Uncompressed export of the same score and settings would download

#### Scenario: Archive contents match the uncompressed export

- **WHEN** the demo score is exported once Compressed and once Uncompressed with the same settings
- **THEN** the archive's `score.musicxml` is byte-identical to the uncompressed file

#### Scenario: Compressed export round-trips

- **WHEN** the demo score is exported Compressed, and the file is imported with the same base octave and shifts
- **THEN** every part's notes match the original, apart from ids

### Requirement: Compressed export is deterministic

Exporting the same score with the same settings SHALL give byte-identical archives, whenever it is done.

#### Scenario: Two exports at different times

- **WHEN** the same score is exported Compressed twice, at different times
- **THEN** the two downloaded files are byte-identical

### Requirement: Barline at a mid-bar break

A mid-bar break in effect whose barline is not None SHALL export as `<barline location="middle">` at the break's position in every included part. Bar styles SHALL match those of ordinary barlines, with Normal as `regular`.

#### Scenario: Double barline inside a bar

- **WHEN** bar 8 has a mid-bar break after beat 3 with a double barline
- **THEN** each part's bar 8 has `<barline location="middle">` with `<bar-style>light-light</bar-style>` between its beat 3 and beat 4 notes

#### Scenario: Break without a barline

- **WHEN** the break's barline is None
- **THEN** no middle barline is written
