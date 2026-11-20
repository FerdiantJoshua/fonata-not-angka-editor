# Spec Delta

## ADDED Requirements

### Requirement: MusicXML export settings in `exportPrefs`

`exportPrefs.musicxml` SHALL hold the MusicXML export settings: `baseOctave` (integer 1–7) and `parts`, a map from part id to `{ octaveShift, clef }`, with `octaveShift` an integer from −2 to +2 and `clef` one of `"treble"`, `"treble-8vb"` or `"bass"`. Save SHALL write it and Open SHALL restore it unchanged. Other `exportPrefs` keys SHALL be kept as they were. A missing or malformed `musicxml` entry SHALL fall back to the defaults without failing the open. The settings SHALL also survive a page reload through autosave. They SHALL travel with a score kept under File → Recent and come back when it is restored.

#### Scenario: Settings survive save and open

- **WHEN** the user exports with Base octave 4 and Bass shift −1, saves, and re-opens the file
- **THEN** `exportPrefs.musicxml` holds Base octave 4 and the Bass part's shift −1, and the export dialog shows them

#### Scenario: Settings survive a reload

- **WHEN** the user exports with Bass shift −1 and reloads the page without saving
- **THEN** the export dialog still shows Bass shift −1

#### Scenario: Recent restore brings its settings back

- **WHEN** a score exported with Bass shift −1 is replaced by New Score and later restored from File → Recent
- **THEN** the export dialog shows Bass shift −1

#### Scenario: Unknown keys are kept

- **WHEN** a file whose `exportPrefs` holds `{ "foo": "bar" }` is opened, exported to MusicXML and saved
- **THEN** the saved `exportPrefs` still holds `"foo": "bar"` alongside `musicxml`

#### Scenario: Malformed entry falls back

- **WHEN** a file's `exportPrefs.musicxml.baseOctave` is `"high"`
- **THEN** the file opens without a schema warning and the export dialog shows Base octave 4

#### Scenario: No format version change

- **WHEN** a score is saved after a MusicXML export
- **THEN** the envelope `version` is the current format version (`3.9`), unchanged by this feature
