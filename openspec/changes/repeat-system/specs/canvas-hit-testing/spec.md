## ADDED Requirements

### Requirement: Volta brackets are a hit target

A rendered volta bracket SHALL carry a declarative hit attribute resolving to that volta's id, in
the same form slurs and annotations already use, so a click on a bracket selects the volta directly
rather than requiring the user to find it through one of its measures.

Where a volta is split into segments across a row or page boundary, every segment SHALL carry the
hit attribute for the same volta, so clicking any segment selects the whole bracket.

The hit region SHALL be widened beyond the drawn stroke, matching how slur arcs are given a corridor,
because a bracket is a thin line and is otherwise hard to click.

#### Scenario: Clicking a bracket resolves to its volta
- **WHEN** the user clicks a volta bracket
- **THEN** the hit resolves to that volta's id

#### Scenario: Any segment selects the whole volta
- **WHEN** a volta is split across two rows and the user clicks the second segment
- **THEN** the hit resolves to the same volta as clicking the first segment would

#### Scenario: Bracket has a widened corridor
- **WHEN** the user clicks a few pixels above or below a bracket's stroke
- **THEN** the hit still resolves to that volta

### Requirement: A shared repeat boundary resolves to the measure on its left

A click on a measure boundary SHALL continue to resolve to the measure on the boundary's left,
including where that boundary renders a combined back-to-back repeat drawn from both neighbours'
properties.

Keeping one rule means the existing boundary-click contract is unchanged by the introduction of
marks that depend on two measures.

#### Scenario: Combined repeat boundary resolves left
- **WHEN** the user clicks the boundary between measure 6 and measure 7 where a combined back-to-back repeat renders
- **THEN** measure 6 is selected

#### Scenario: Plain boundary is unaffected
- **WHEN** the user clicks a boundary carrying only an ordinary barline
- **THEN** the measure on its left is selected, exactly as before this change
