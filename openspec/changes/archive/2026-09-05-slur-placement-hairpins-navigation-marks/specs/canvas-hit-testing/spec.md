## ADDED Requirements

### Requirement: Barlines are hit targets with a widened corridor

Barlines SHALL be resolvable by the hit-testing layer, identified by the measure whose boundary they
represent — that is, the measure immediately to the barline's **left**, which is the measure that
owns it.

Because a barline is drawn as a hairline, it SHALL carry an invisible widened corridor alongside its
painted ink so a near-miss click resolves to the barline. The corridor SHALL be comparable in width
to the one already used for slur arcs.

A barline hit SHALL be resolved through the same declarative overlay-attribute path used by the
other thin or text-shaped elements the geometric plan does not describe precisely enough, and SHALL
be checked before the geometric fallback.

Where a barline closes a **collapsed multi-rest block**, it SHALL resolve to the **last** measure the
block stands in for, not the block's first — that is the measure whose boundary is actually being
drawn.

#### Scenario: Barline resolves to the measure on its left

- **WHEN** the user clicks the barline drawn between bar 8 and bar 9
- **THEN** the hit resolves to bar 8

#### Scenario: Near-miss click resolves to the barline

- **WHEN** the user clicks a few pixels to one side of a barline's painted ink but within its corridor
- **THEN** the hit still resolves to that barline

#### Scenario: Collapsed block resolves to its last measure

- **WHEN** the user clicks the closing barline of a collapsed block standing in for bars 10 through 17
- **THEN** the hit resolves to bar 17

#### Scenario: Barline hit is checked before the geometric fallback

- **WHEN** a click lands within a barline's corridor and also within a region the geometric hit test would claim
- **THEN** the barline wins, because the declarative overlay path is consulted first

#### Scenario: Click outside the corridor does not resolve to a barline

- **WHEN** the user clicks well clear of any barline corridor
- **THEN** no barline hit is reported and the ordinary hit resolution applies
