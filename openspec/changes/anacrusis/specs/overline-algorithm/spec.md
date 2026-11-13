# Spec Delta

## MODIFIED Requirements

### Requirement: Beat-group formation

Notes in a measure SHALL be partitioned into **beam groups** based on two rules. `tickOffset` and `division` values arrive pre-computed from the layout pass (Pass 1) via `NoteLayout`. The overline renderer does NOT compute tick offsets itself.

**Rule 1 — Normal notes (tuplet === null):** Group by beat boundary. Beat boundaries are at `k × beat_ticks` for k=0,1,2,... where:
- Simple meters (2/4, 3/4, 4/4): `beat_ticks = division`
- Compound meters (6/8, 9/8): `beat_ticks = 3 × division / 2`

Notes with `tickOffset` in `[k × beat_ticks, (k+1) × beat_ticks)` belong to the same group.

A pickup is the *end* of a bar, so in bar 0 when it has a non-null `partialLength`, beat boundaries SHALL be counted from the bar's end: each note's `tickOffset` is shifted by `fullBarTicks − partialTicks` before bucketing. Every other bar, including a closing partial bar (which is the *start* of a bar), counts from its start as before.

**Rule 2 — Tuplet notes (tuplet !== null):** All notes whose tuplet sequence (start→middle→end) spans the same contiguous range form one beam group, regardless of beat boundaries. A septuplet spanning 3 beats has one group.

**Priority:** Rule 2 takes precedence over Rule 1. Notes with `tuplet !== null` always use Rule 2.

Only notes with `overlineCount > 0` are included in any group. Notes without overlines are excluded.

**Algorithm complexity:**
- **Time:** O(N) per (partId, measureIndex), where N = notes in the group.
- **Fast when:** Always fast — a single linear pass.
- **Slow when:** Not applicable. Even at N=64 notes/measure: negligible.
- **Bottleneck:** None.
- **Improvement (future):** Memoize beat boundary positions per (division, timeSignature) pair across measures — trivial cache.

#### Scenario: Eighth-note pickup in 6/8 groups with the bar end
- **WHEN** a 6/8 score has bar 0 with `partialLength: {1,8}` holding one eighth note
- **THEN** that eighth is its own beam group, aligned as the last eighth of a compound beat

#### Scenario: Whole-beat pickup groups unchanged
- **WHEN** a 4/4 score has bar 0 with `partialLength: {2,4}` holding four eighth notes
- **THEN** they form two beam groups of two, the same as in beats 3 and 4 of a full bar

#### Scenario: Tuplet overline ignores beat boundary
- **WHEN** a triplet spans across a beat boundary
- **THEN** all three triplet notes are in one beam group

#### Scenario: Non-tuplet notes group by beat
- **WHEN** a 4/4 measure has four eighth notes (no tuplet) with division=120
- **THEN** notes at tickOffsets 0 and 60 are in group 1; notes at 120 and 180 are in group 2

#### Scenario: Dot note participates in beam group when its overline count is > 0
- **WHEN** a measure contains [eighth, dot(duration=sixteenth), sixteenth] in the same beat
- **THEN** all three notes are in the same beam group
- **THEN** the eighth has overlineCount=1, the dot has overlineCount=2, the sixteenth has overlineCount=2

#### Scenario: Rest within a group is included
- **WHEN** a beat group contains: eighth note, eighth rest, eighth note
- **THEN** all three are in the same group and receive the primary overline
