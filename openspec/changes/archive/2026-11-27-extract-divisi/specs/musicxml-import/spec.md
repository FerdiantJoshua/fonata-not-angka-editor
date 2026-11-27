# Spec Delta

## ADDED Requirements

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
