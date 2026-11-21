# Spec Delta: musicxml-import

Terms used below:

- **Compressed file** (`.mxl`): a ZIP archive that holds a MusicXML score plus a `META-INF/container.xml` that lists it.
- **Rootfile**: one `<rootfile>` entry in `container.xml`. It has a `full-path`, which is the entry's path inside the archive, and an optional `media-type`.
- **Score entry**: the one archive entry that is read as the score.

## MODIFIED Requirements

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

## ADDED Requirements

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
