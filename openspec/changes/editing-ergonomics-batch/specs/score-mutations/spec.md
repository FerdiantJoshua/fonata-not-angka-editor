# Spec Delta

## MODIFIED Requirements

### Requirement: Delete replaces with a rest

`deleteAtCursor` SHALL replace the note at the cursor with a `type: "rest"` of the **same duration**. If the element is a `type: "dot"`, it is replaced with a `type: "rest"` of the same duration. No adjacent-rest merging is performed. The cursor SHALL stay on the newly placed rest (it does not advance).

Deleting SHALL also remove everything attached to the deleted note: its lyric syllables in every verse, any slur that starts or ends on it, and any annotation anchored to it or ending on it — the same cleanup cut performs. Nothing may be left pointing at a note that no longer exists.

Delete SHALL also act on a **range**. When a range selection exists, every selected element becomes a same-duration rest, with the same cleanup, in one undo step. A selection that covers only part of a tuplet group or a note+dot run is first expanded to the whole group, exactly as copy expands it. Afterwards the selection is cleared and the cursor sits on the first rest of the range.

#### Scenario: Delete a note leaves a same-duration rest

- **WHEN** the cursor is on an eighth note and the user presses Delete
- **THEN** that element becomes an eighth rest and the cursor stays on it

#### Scenario: Delete a dot leaves a same-duration rest

- **WHEN** the cursor is on a `type: "dot"` of duration quarter and the user presses Backspace
- **THEN** that element becomes a quarter rest and the cursor stays on it

#### Scenario: Delete removes the note's attachments

- **WHEN** the cursor is on a note that carries a verse-1 syllable, starts a slur, and anchors a `mf` dynamic, and the user presses Delete
- **THEN** the note becomes a rest, and the syllable, the slur and the dynamic are all removed from the score

#### Scenario: Delete a range in one step

- **WHEN** four notes spanning two measures are selected and the user presses Delete
- **THEN** all four become same-duration rests, their attachments are removed, the selection is cleared, the cursor sits on the first of them, and a single undo restores all four

#### Scenario: Range delete expands a partial tuplet

- **WHEN** the selection covers two notes of a three-note triplet and the user presses Backspace
- **THEN** the whole triplet group is replaced with rests, not just the two selected notes
