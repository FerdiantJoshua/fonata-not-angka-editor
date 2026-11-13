# Spec Delta

## MODIFIED Requirements

### Requirement: Duplicate measure column
`Ctrl+D` SHALL insert, immediately after the cursor's measure, a duplicate of that measure column across all parts: notes with fresh IDs, `barlineEnd`, lyric syllables, slurs fully inside the measure, and annotations anchored in the measure (all references remapped to the fresh note IDs). `keyChange`, `timeSignatureChange` and `partialLength` SHALL NOT be copied. A duplicate of a partial bar is therefore an ordinary bar holding the partial bar's notes, flagged as incomplete until the user fills it. All subsequent measure indices, `Score.lineBreaks` entries, and annotation measure anchors SHALL shift by one. The browser's default bookmark shortcut SHALL be prevented.

#### Scenario: Duplicate copies content but not point events
- **WHEN** the user presses `Ctrl+D` on a measure carrying notes, lyrics, an internal slur, a part-anchored dynamic, and a `keyChange`
- **THEN** the inserted measure has all of these except the `keyChange`, and no duplicated element shares a note ID with the original

#### Scenario: Later line breaks shift
- **WHEN** a forced line break exists before measure 8 and the user duplicates measure 3
- **THEN** the line break entry now points at measure 9

#### Scenario: Duplicating the pickup gives an ordinary bar
- **WHEN** bar 0 has `partialLength: {2,4}` holding two quarter notes and the user presses `Ctrl+D` on it
- **THEN** the new bar 1 has the two notes, `partialLength: null`, and the incomplete-measure flag; bar 0 is unchanged
