# Spec Delta

## Purpose

Lets a score start on a pickup (anacrusis): a short bar 0, numbered 0, balanced by a short closing bar, without either being flagged as incomplete.

## ADDED Requirements

### Requirement: The pickup is bar 0's partial length

A score SHALL have a pickup exactly when `Score.measureProperties[0].partialLength` is non-null. That value is the pickup's length. There is no separate score-level flag, so the setting can never disagree with the data.

#### Scenario: Pickup state reads bar 0

- **WHEN** bar 0 has `partialLength: {2,4}`
- **THEN** the pickup setting shows on with a length of 2 beats

#### Scenario: No pickup when bar 0 is full

- **WHEN** bar 0 has `partialLength: null`, even if the last bar has a non-null `partialLength`
- **THEN** the pickup setting shows off and numbering starts at 1

### Requirement: Setting the pickup resizes the end bars in place

Turning the pickup on, or changing its length `L`, SHALL resize the bars rather than add or remove any. For every part, bar 0 is resized to `L` by adding or dropping rests at its **start**, and the last bar to `full − L` by adding or dropping rests at its **end**. Here `full` is each bar's effective time signature. Both bars' `partialLength` are set to match. It is one undo step, and the measure count never changes.

#### Scenario: Turning the pickup on in a new 4/4 score

- **WHEN** a new 4/4 score of rests gets a 2-beat pickup
- **THEN** in every part bar 0 holds 2 beats of rests and the last bar holds 2 beats of rests, both bars have `partialLength: {2,4}`, the measure count is unchanged, and nothing is flagged

#### Scenario: Pickup notes stay at the end of bar 0

- **WHEN** a 4/4 bar 0 holds rests on beats 1–2 and notes on beats 3–4, and a 2-beat pickup is turned on
- **THEN** bar 0 holds exactly those two notes

#### Scenario: Changing the length resizes from the current state

- **WHEN** a 2-beat pickup is changed to 1 beat
- **THEN** bar 0 drops one beat of rest at its start (rests only) and the last bar gains one beat of rest at its end, giving bar 0 `{1,4}` and the last bar `{3,4}`

#### Scenario: Re-enabling after bar 0 was deleted does not trim twice

- **WHEN** the last bar already has `partialLength: {2,4}` and 2 beats of content, bar 0 is full, and a 2-beat pickup is turned on
- **THEN** the last bar is left at 2 beats (already at its target), and only bar 0 is resized

### Requirement: Setting the pickup never drops a note

Resizing SHALL only drop rests. A rest straddling the cut point MAY be split into shorter rests. If the region to drop in any part contains a note or a dot, or a tuplet crosses the cut, the whole change SHALL be rejected: the score is unchanged and a toast names the bar and beats to clear. The pickup SHALL also be rejected when the score has fewer than 2 bars, when `L` is not strictly between 0 and the full bar, or when bar 0 or the last bar is inside a collapsed multi-rest block. A dropped rest's lyric syllables and anchored annotations SHALL be removed with it.

#### Scenario: Notes in the trimmed region reject the change

- **WHEN** Alto's bar 0 has a note on beat 1 of a 4/4 bar and the user turns on a 2-beat pickup
- **THEN** the score is unchanged and a toast says beats 1–2 of the first bar must be cleared first

#### Scenario: Collapsed end bar rejects the pickup

- **WHEN** the last four bars are a collapsed multi-rest block and the user turns on a pickup
- **THEN** the score is unchanged and a toast asks the user to expand the block first

#### Scenario: A dropped rest takes its attachments with it

- **WHEN** a rest on beat 1 of bar 0 anchors a `p` dynamic and a 2-beat pickup is turned on
- **THEN** the rest is dropped and the `p` dynamic is removed with it

#### Scenario: Single-bar score rejects the pickup

- **WHEN** the score has one bar and the user turns on a pickup
- **THEN** the score is unchanged and a toast explains a pickup needs at least two bars

### Requirement: Turning the pickup off restores full bars

Turning the pickup off SHALL prepend rests to every part's bar 0 until it is full, and SHALL clear bar 0's `partialLength`. If the last bar has a non-null `partialLength`, it gets rests appended until full, and its `partialLength` is cleared too. A last bar that is already full is left untouched. It is one undo step.

#### Scenario: Pickup notes land on the last beats

- **WHEN** a 2-beat pickup in 4/4 holds two notes and the pickup is turned off
- **THEN** bar 0 holds two quarter rests followed by those two notes, and both bars are full with `partialLength: null`

### Requirement: Bar numbers start at 0 with a pickup

Every place that shows a bar number SHALL use one display rule: bar index `i` is shown as `i` when the score has a pickup, else `i + 1`. That covers the bar-number box, the measure properties panel, and the key-change and time-signature dialogs. Stored indices (line breaks, voltas, annotations) are unaffected.

#### Scenario: Measure panel shows the shifted number

- **WHEN** the score has a pickup and the user opens the measure panel for bar index 3
- **THEN** the panel shows bar 3

#### Scenario: Turning the pickup off restores 1-based numbering

- **WHEN** a score with a pickup has it turned off
- **THEN** bar index 3 is shown as bar 4 again everywhere

### Requirement: Deleting an end bar needs no repair

Each bar SHALL be judged only by its own stored `partialLength`. The editor SHALL NOT re-sync the pickup and closing bar after measures are inserted or deleted.

#### Scenario: Deleting the closing bar first

- **WHEN** a score with a 2-beat pickup has its last bar deleted
- **THEN** the new last bar is a full bar, bar 0 is still the pickup, and no bar is flagged

#### Scenario: Deleting the pickup bar first

- **WHEN** a score with a 2-beat pickup has bar 0 deleted
- **THEN** the pickup turns off, numbering returns to 1-based, and the closing bar stays a 2-beat bar that is not flagged

### Requirement: Pickup controls in the score panel and New Score dialog

The score properties panel (next to the time signature) and the New Score dialog SHALL each offer a pickup on/off control and a length picker. Length is chosen as a beat count in the time signature's beat unit, in half-beat steps, strictly between 0 and the full bar, e.g. 0.5 to 3.5 in 4/4. The stored `partialLength` is the equivalent fraction. In the New Score dialog the pickup is applied after the score's bars are created, so it always succeeds.

#### Scenario: New Score with a pickup

- **WHEN** the user creates a 3/4 score with a 1-beat pickup in the New Score dialog
- **THEN** the new score's bar 0 holds one quarter rest, its last bar two quarter rests, and numbering starts at 0

#### Scenario: Length picker bounds

- **WHEN** the time signature is 4/4
- **THEN** the length picker offers 0.5 through 3.5 beats in steps of 0.5, and no other values

## Revision (2026-11-13): per-bar setting

This section wins wherever it conflicts with the requirements above.

- The global score-panel toggle is gone.
- These now describe only the **New Score dialog's** convenience (`setAnacrusis`):
  - "Setting the pickup resizes the end bars in place"
  - "Setting the pickup never drops a note"
  - "Turning the pickup off restores full bars"
  - the score-panel half of "Pickup controls"
- Everything else above stands.

### Requirement: Partial length is a per-bar setting

Any bar's `partialLength` SHALL be editable from the measure properties panel ("Partial bar" switch plus a beat count).

- Writing it SHALL resize that bar's voice-1 rests in every part to the new expected length (a full bar when cleared).
- Rests SHALL be added or dropped at the bar's end, except bar 0, which works from its start.
- Only rests SHALL be dropped. A note, dot or tuplet in the way rejects the change and leaves the score unchanged.
- Matching the first and last bar is the user's responsibility.

#### Scenario: Setting a length leaves the notes alone

- **WHEN** the user sets a rest-only 4/4 bar's partial length to 1 beat
- **THEN** three beats of rests are dropped from its end (from its start for bar 0) and the bar is not flagged

### Requirement: A pickup bar 0 does not count toward bars-per-row

When bar 0 has a non-null `partialLength`, the first row SHALL hold `measuresPerRow + 1` bars. A non-null `partialLength` on any other bar SHALL NOT affect row packing.

#### Scenario: Four bars per row with a pickup

- **WHEN** `measuresPerRow` is 4 and bar 0 is a pickup
- **THEN** row 0 holds bars 0–4 and the next row starts at bar 5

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

### Requirement: Emergency force delete / insert

- `Ctrl+Alt+Shift+Delete` SHALL remove the cursor's note from its bar without leaving a rest. A bar's last note is kept.
- `Ctrl+Alt+Shift+Insert` SHALL insert a rest of the active duration before the cursor.
- Both SHALL touch only the cursor's part and detach the removed note's lyric, slurs and annotations.

#### Scenario: Fixing a bar that is a beat short

- **WHEN** a bar holds one beat too few and the user presses `Ctrl+Alt+Shift+Insert` on a quarter duration
- **THEN** a quarter rest is inserted before the cursor and the bar is no longer flagged
