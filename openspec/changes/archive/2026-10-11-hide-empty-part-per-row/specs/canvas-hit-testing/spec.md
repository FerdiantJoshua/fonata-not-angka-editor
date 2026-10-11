# Spec Delta

## ADDED Requirements

### Requirement: Hit testing follows each row's shown parts

Hit testing SHALL resolve part bands only among the parts shown in that row (the row's part set, see score-renderer). A part hidden in a row has no band there.

- A click at that height resolves to the neighbouring shown part's band, or to empty space, using the existing band rules.
- A click in a row's system annotation band SHALL resolve to that row's first shown part, not to the score's first visible part.

#### Scenario: Hidden part cannot be clicked

- **WHEN** Alto is hidden in row 3 and the user clicks in row 3 between the Soprano and Tenor bands
- **THEN** the click resolves to Soprano or Tenor (whichever band contains the point), never to Alto

#### Scenario: System band follows the row's first shown part

- **WHEN** Soprano is hidden in row 3 and the user clicks row 3's system annotation band
- **THEN** the click resolves against Alto, the row's first shown part

#### Scenario: Shown parts are unaffected

- **WHEN** no part is hidden in a row
- **THEN** hit testing in that row behaves exactly as before
