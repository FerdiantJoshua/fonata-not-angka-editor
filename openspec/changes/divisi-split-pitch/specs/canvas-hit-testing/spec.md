# Spec Delta

## ADDED Requirements

### Requirement: A note hit reports the voice line

When hit testing resolves a click to a note, the result SHALL also name a voice line of that note: the existing line whose numeral is vertically nearest to the click. For a note with one line the result SHALL be line 1. Hit testing SHALL NOT report an empty line.

#### Scenario: Lower numeral

- **WHEN** the user clicks on the lower numeral of a two-line note
- **THEN** the hit resolves to that note with voice line 2

#### Scenario: Between two numerals

- **WHEN** the user clicks between line 1 and line 2 of a note, slightly nearer to line 1
- **THEN** the hit resolves to voice line 1

#### Scenario: Unsplit note

- **WHEN** the user clicks an unsplit note, or the empty space of its slot
- **THEN** the hit resolves to voice line 1

#### Scenario: Stack is inside the part's band

- **WHEN** the user clicks the top numeral of a three-line soprano note
- **THEN** the hit resolves to the soprano part, not to the annotation band or the part above
