# Spec Delta: musicxml-export

Terms used below:

- **Compressed file** (`.mxl`): a ZIP archive holding the MusicXML score plus `META-INF/container.xml`, which lists the score.
- **Format**: the export setting that picks compressed (`.mxl`) or uncompressed (`.musicxml`) output.

## MODIFIED Requirements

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

## ADDED Requirements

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
