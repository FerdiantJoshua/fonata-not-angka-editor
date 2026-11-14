# Spec Delta

## ADDED Requirements

### Requirement: Shortcuts reference groups emergency bindings last

The in-app keyboard shortcuts reference SHALL list the emergency bindings — the bindings that change a bar's length, such as removing the cursor's note from its bar or inserting a rest before the cursor — in their own **Emergency** group, not inside any other group. The Emergency group SHALL be the last group, SHALL span the full width of the reference, and SHALL be visually marked as a warning.

The reference SHALL use a width that fits three groups side by side on wide screens, and SHALL fall back to fewer columns on narrower screens.

#### Scenario: Emergency group is separate and last

- **WHEN** the user opens the keyboard shortcuts reference
- **THEN** the emergency bindings appear only in a group titled "Emergency"
- **AND** that group comes after every other group and spans the full width

#### Scenario: Wide screens show three columns

- **WHEN** the shortcuts reference opens on a wide desktop screen
- **THEN** the groups above the Emergency group are laid out in three columns

#### Scenario: Narrow screens fall back

- **WHEN** the shortcuts reference opens on a narrow screen
- **THEN** the groups stack into fewer columns without horizontal scrolling
