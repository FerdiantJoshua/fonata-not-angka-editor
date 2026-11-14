# anacrusis Specification

## Purpose
Lets a score start on a pickup (anacrusis): a short bar 0, numbered 0, balanced by a short closing bar, without either being flagged as incomplete.

## Requirements

### Requirement: The pickup is bar 0's partial length

A score SHALL have a pickup exactly when `Score.measureProperties[0].partialLength` is non-null. That value is the pickup's length. There is no separate score-level flag, so the setting can never disagree with the data.

#### Scenario: Pickup state reads bar 0

- **WHEN** bar 0 has `partialLength: {2,4}`
- **THEN** the pickup setting shows on with a length of 2 beats

#### Scenario: No pickup when bar 0 is full

- **WHEN** bar 0 has `partialLength: null`, even if the last bar has a non-null `partialLength`
- **THEN** the pickup setting shows off and numbering starts at 1

### Requirement: Partial length is a per-bar setting

Any bar's `partialLength` SHALL be editable from the measure properties panel ("Partial bar" switch plus a beat count).

- Writing it SHALL resize that bar's voice-1 rests in every part to the new expected length (a full bar when cleared).
- Rests SHALL be added or dropped at the bar's end, except bar 0, which works from its start.
- It SHALL be one undo step, and the measure count SHALL NOT change.
- Matching the first and last bar is the user's responsibility. The editor SHALL NOT re-sync them after measures are inserted or deleted.

#### Scenario: Setting a length on a rest-only bar

- **WHEN** the user sets a rest-only 4/4 bar's partial length to 1 beat
- **THEN** three beats of rests are dropped from its end (from its start for bar 0) and the bar is not flagged

#### Scenario: Pickup notes stay at the end of bar 0

- **WHEN** a 4/4 bar 0 holds rests on beats 1–2 and notes on beats 3–4, and its partial length is set to 2 beats
- **THEN** bar 0 holds exactly those two notes

#### Scenario: Clearing the length restores a full bar

- **WHEN** a 2-beat bar 0 holds two notes and its partial length is cleared
- **THEN** bar 0 holds two quarter rests followed by those two notes, and `partialLength` is null

#### Scenario: Clearing a closing bar

- **WHEN** a 2-beat closing bar of rests has its partial length cleared
- **THEN** two beats of rests are appended at its end, and `partialLength` is null

### Requirement: Resizing a bar never drops a note

Resizing SHALL only drop rests.

- A rest straddling the cut point MAY be split into shorter rests.
- If the region to drop in any part contains a note or a dot, or a tuplet crosses the cut, the whole change SHALL be rejected. The score is unchanged and a toast names the part, bar and beats to clear.
- A length not strictly between 0 and the full bar SHALL be rejected.
- A bar inside a collapsed multi-rest block SHALL be rejected.
- A dropped rest's lyric syllables and anchored annotations SHALL be removed with it.

#### Scenario: Notes in the trimmed region reject the change

- **WHEN** Alto's bar 0 has a note on beat 1 of a 4/4 bar and the user sets its partial length to 2 beats
- **THEN** the score is unchanged and a toast says beats 1–2 of that bar must be cleared first

#### Scenario: Collapsed bar rejects the change

- **WHEN** the last four bars are a collapsed multi-rest block and the user sets the last bar's partial length
- **THEN** the score is unchanged and a toast asks the user to expand the block first

#### Scenario: A dropped rest takes its attachments with it

- **WHEN** a rest on beat 1 of bar 0 anchors a `p` dynamic and bar 0's partial length is set to 2 beats
- **THEN** the rest is dropped and the `p` dynamic is removed with it

### Requirement: Bar numbers start at 0 with a pickup

Every place that shows a bar number SHALL use one display rule: bar index `i` is shown as `i` when the score has a pickup, else `i + 1`. That covers the bar-number box, the measure properties panel, the volta range inputs, and the key-change and time-signature dialogs. Stored indices (line breaks, voltas, annotations) are unaffected.

#### Scenario: Measure panel shows the shifted number

- **WHEN** the score has a pickup and the user opens the measure panel for bar index 3
- **THEN** the panel shows bar 3

#### Scenario: Clearing bar 0's partial length restores 1-based numbering

- **WHEN** a score with a pickup has bar 0's partial length cleared
- **THEN** bar index 3 is shown as bar 4 again everywhere

### Requirement: A pickup bar 0 does not count toward bars-per-row

When bar 0 has a non-null `partialLength`, the first row SHALL hold `measuresPerRow + 1` bars. A non-null `partialLength` on any other bar SHALL NOT affect row packing.

#### Scenario: Four bars per row with a pickup

- **WHEN** `measuresPerRow` is 4 and bar 0 is a pickup
- **THEN** row 0 holds bars 0–4 and the next row starts at bar 5

### Requirement: Each bar is judged by its own length

Each bar SHALL be validated against its own expected length: its `partialLength`, else the effective time signature. Deleting an end bar therefore needs no repair.

#### Scenario: Deleting the closing bar first

- **WHEN** a score with a 2-beat pickup has its last bar deleted
- **THEN** the new last bar is a full bar, bar 0 is still the pickup, and no bar is flagged

#### Scenario: Deleting the pickup bar first

- **WHEN** a score with a 2-beat pickup has bar 0 deleted
- **THEN** the pickup turns off, numbering returns to 1-based, and the closing bar stays a 2-beat bar that is not flagged

### Requirement: Entry never runs a note past its own bar

Note entry SHALL:

- measure beats from the pickup bar's end
- treat a bar's expected length as a boundary

A note that would cross it is split like any other barline crossing, and rejected when its tail would land in another bar.

#### Scenario: Lengthening the last note of a pickup bar

- **WHEN** the last eighth of a 2.5-beat pickup in 3/4 is replaced by a quarter
- **THEN** the edit is rejected and both bars are unchanged

### Requirement: A lone beam member keeps its overline

A beat group of one note SHALL still draw its overline.

#### Scenario: Lone eighth at a pickup's edge

- **WHEN** a pickup's first eighth is the only note in its beat group
- **THEN** it still draws its overline

### Requirement: Emergency force delete / insert

- `Ctrl+Alt+Shift+Delete` SHALL remove the cursor's note from its bar without leaving a rest. A bar's last note is kept.
- `Ctrl+Alt+Shift+Insert` SHALL insert a rest of the active duration before the cursor.
- Both SHALL touch only the cursor's part and detach the removed note's lyric, slurs and annotations.

#### Scenario: Fixing a bar that is a beat short

- **WHEN** a bar holds one beat too few and the user presses `Ctrl+Alt+Shift+Insert` on a quarter duration
- **THEN** a quarter rest is inserted before the cursor and the bar is no longer flagged

### Requirement: New Score can start with a pickup

The New Score dialog SHALL offer a pickup on/off control and a length picker.

- Length is a beat count in the time signature's beat unit, in half-beat steps, strictly between 0 and the full bar (0.5 to 3.5 in 4/4). The stored `partialLength` is the equivalent fraction.
- The pickup SHALL be applied after the score's bars are created: bar 0 gets the pickup length and the last bar the remainder, both as `partialLength`.
- It SHALL always succeed, since a new score holds only rests.
- A score of fewer than 2 bars cannot take a pickup.

#### Scenario: New Score with a pickup

- **WHEN** the user creates a 3/4 score with a 1-beat pickup in the New Score dialog
- **THEN** the new score's bar 0 holds one quarter rest, its last bar two quarter rests, and numbering starts at 0

#### Scenario: Length picker bounds

- **WHEN** the time signature is 4/4
- **THEN** the length picker offers 0.5 through 3.5 beats in steps of 0.5, and no other values
