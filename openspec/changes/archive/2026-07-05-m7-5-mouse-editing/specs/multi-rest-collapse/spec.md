# Delta Spec: multi-rest-collapse

## ADDED Requirements

### Requirement: Mouse interaction with a collapsed block
On a collapsed multi-rest block, the system SHALL handle single and double clicks as follows:
- A single click SHALL select the block — cursor on the group head, `mode: "select"`, `activePart` set to the clicked part — the mouse twin of the keyboard's single navigation stop.
- A double click SHALL expand the block (one undo step), the mouse twin of `Ctrl+Shift+M` on the block. Double click SHALL NOT enter input mode directly; after the expand, editing proceeds on the restored measures.
- The right-click context menu on a block SHALL offer "Expand".

#### Scenario: Single click selects the block
- **WHEN** the user clicks a collapsed 8-measure block in the Tenor band
- **THEN** the cursor sits on the block's group head in select mode with Tenor active, shown by the block-spanning cursor rect

#### Scenario: Double click expands
- **WHEN** the user double-clicks a collapsed block
- **THEN** the block expands into its individual rest measures in exactly one undo step and no input mode is entered
