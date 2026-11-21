# keyboard-input Specification

## Purpose
Specifies all keyboard shortcuts and the global keydown handler for the not angka editor: input mode, pitch/rest/duration entry, navigation, measure ops, undo/redo, range selection, slur toggle, and deferred M7 keys. Added in M2b; extended with range selection and slur shortcut in M3.

## Requirements

### Requirement: Global keyboard handler

A `useKeyboardHandler` hook SHALL attach a single global `keydown` listener that dispatches M2 shortcuts to the appropriate mutation and store action. It SHALL ignore keystrokes when focus is in a text input (e.g. a dialog field), and it SHALL `preventDefault()` for keys it handles so the browser does not scroll or navigate.

#### Scenario: Handler ignores typing in dialog inputs

- **WHEN** a text input (such as the New Score dialog) has focus and the user types
- **THEN** the keyboard handler does not interpret the keystroke as a score shortcut

#### Scenario: Handled keys do not scroll the page

- **WHEN** the user presses a handled key such as Space or an arrow key while the canvas has focus
- **THEN** default browser behavior (page scroll/navigation) is prevented

### Requirement: Input mode vs select mode

The editor SHALL track `editorState.mode` as `"select" | "input" | "lyrics"`. In `input` mode, pitch/rest/duration keys enter notes; in `select` mode they do not; in `lyrics` mode, printable keystrokes build syllable text (see the lyrics-mode key bindings requirement). `Enter` or `I` SHALL switch from select to input mode; `Ctrl+Shift+L` SHALL switch into lyrics mode (see lyric-input); `Escape` SHALL switch from input or lyrics mode back to select mode. The active mode SHALL be reflected in the cursor's appearance (see score-renderer cursor pass; in lyrics mode the lyric pass renders the editing caret).

#### Scenario: Enter switches to input mode

- **WHEN** the editor is in select mode and the user presses Enter (or `I`)
- **THEN** the mode becomes `input` and subsequent pitch keys enter notes

#### Scenario: Escape returns to select mode

- **WHEN** the editor is in input or lyrics mode and the user presses Escape
- **THEN** the mode becomes `select`

#### Scenario: Ctrl+Shift+L switches to lyrics mode

- **WHEN** the editor is in select or input mode and the user presses `Ctrl+Shift+L`
- **THEN** the mode becomes `lyrics` and printable keys build syllable text

### Requirement: Pitch and rest entry keys

In input mode, keys `1`–`7` SHALL enter a note of the corresponding scale degree at the cursor (via `insertNoteAtCursor`), and `0` SHALL enter a rest (via `insertRestAtCursor`), both honoring the active duration mode and the active octave shift. The cursor advances per the entry model (score-mutations). Accidentals and articulations are never pre-armed for the next entry — notes are entered plain and modified afterwards (see the select-mode-editing capability and the removal of `activeAccidental` / `activeArticulations` in editor-state-management).

In select mode, keys `1`–`7` and `0` SHALL instead replace the note under the cursor in place per the select-mode-editing capability (slot duration/tuplet/voice preserved, cursor does not move).

#### Scenario: Number key enters a note

- **WHEN** the editor is in input mode with quarter active and the user presses `5`
- **THEN** a quarter note of degree 5 is entered at the cursor and the cursor advances

#### Scenario: Zero enters a rest

- **WHEN** the editor is in input mode and the user presses `0`
- **THEN** a rest of the active duration is entered at the cursor

#### Scenario: Entered notes are plain

- **WHEN** the user enters a note in input mode
- **THEN** it is created with `accidental: null` and `articulations: []`; accidentals and articulations are applied afterwards via the per-note toggles

#### Scenario: Number key replaces in select mode

- **WHEN** the editor is in select mode with the cursor on an eighth note and the user presses `5`
- **THEN** the slot's pitch becomes degree 5 with the eighth duration preserved and the cursor stays on the same slot

### Requirement: Duration mode shortcuts

`Shift+1` through `Shift+6` SHALL map to Whole, Half, Quarter, Eighth, Sixteenth, and 32nd respectively (spec §3.4), with mode-dependent effect:

- In input mode: set the sticky active duration (Whole/Half are UI affordances that expand on insertion — score-mutations). The active duration SHALL persist until changed and be reflected in the toolbar highlight. No existing note changes.
- In select mode: re-place the note under the cursor at the pressed duration per the select-mode-editing capability (identity preserved, insert-identical tick resolution, cursor stays put). The sticky `activeDuration` is also updated so a subsequent switch to input mode starts from the last chosen duration.

#### Scenario: Shift+4 selects eighth in input mode

- **WHEN** the editor is in input mode and the user presses `Shift+4`
- **THEN** the active duration becomes eighth and stays eighth for subsequent entries until changed

#### Scenario: Duration is sticky across entries

- **WHEN** the user has eighth active and enters several pitches in input mode
- **THEN** every entered note is an eighth until a different duration shortcut is pressed

#### Scenario: Shift+4 re-places the cursor note in select mode

- **WHEN** the editor is in select mode with the cursor on a quarter note and the user presses `Shift+4`
- **THEN** that note becomes an eighth (same pitch), the freed remainder is rest-filled, and the cursor does not move

### Requirement: Modifier keys — octave, accidental, articulation, dot, tie

The handler SHALL support, per spec §3.3, §3.4, §3.6:

- `Ctrl+↑` / `Ctrl+↓` — in input mode: raise / lower the active octave shift (applied to the next entered note); in both modes they also shift the cursor note's octave per the existing per-note toggle. When a range selection of two or more notes exists, they SHALL instead shift every note in the range by one octave (the range octave shift in score-mutations), on every voice line, and show the rejection message as a toast when the shift is blocked. `Shift+↑` / `Shift+↓` were reassigned in M3 for range selection collapse + part navigation.
- `Shift+S` / `Shift+F` — toggle sharp / flat on the selected note; `N` — toggle natural (remove accidental). `/` and `\` are quick aliases for sharp and flat respectively (no-op on rest/dot). These operate on the note under the cursor in every note-entry mode; there is no pre-armed sticky accidental.
- `Shift+A` / `Shift+D` / `Shift+E` — toggle accent / staccato / fermata on the selected note. There is no pre-armed sticky articulation.
- `.` — insert a one-shot `type: "dot"` note after the cursor note (`insertDotAtCursor`).
- `-` — toggle `Note.tied` on the selected note.

#### Scenario: Shift+S toggles sharp on the selected note

- **WHEN** a note is selected and the user presses `Shift+S`
- **THEN** that note's `accidental` toggles to/from sharp

#### Scenario: Minus toggles tie on the selected note

- **WHEN** a note is selected and the user presses `-`
- **THEN** that note's `tied` property toggles, and pressing `-` again on the same note turns it off

#### Scenario: Period inserts a dot

- **WHEN** the cursor is on a non-rest note and the user presses `.`
- **THEN** a `type: "dot"` note with the active (normalized) duration is inserted after it

#### Scenario: Ctrl+Up raises a range by an octave

- **WHEN** a range of eight Bass notes is selected and the user presses `Ctrl+↑`
- **THEN** every note in the range gains one octave, its split pitches included, and the range stays selected

#### Scenario: Blocked range shift shows why

- **WHEN** a selected range holds an undotted note with 4 dots above and the user presses `Ctrl+↑`
- **THEN** no note changes and a toast says the range would pass the 4-dot limit

### Requirement: Cursor navigation keys

`←` / `→` SHALL move the cursor one note left / right (across measure boundaries). `↑` / `↓` SHALL move to the part row above / below. `Tab` / `Shift+Tab` SHALL move to the first note of the next / previous measure. All moves clamp to valid positions.

Every navigation move SHALL also set `editorState.activePart` to the part of the resulting cursor position, so the active-voice highlight always follows the cursor (it is not limited to voice-panel selection or lyrics-mode part switches).

#### Scenario: Arrow moves the cursor

- **WHEN** the user presses `→`
- **THEN** the cursor moves to the next note, or to the first note of the next measure if at a measure end

#### Scenario: Tab jumps measures

- **WHEN** the user presses `Tab`
- **THEN** the cursor moves to the first note of the next measure

#### Scenario: Part navigation updates the active part

- **WHEN** the cursor sits on Soprano and the user presses `↓` (or `Shift+↓`)
- **THEN** the cursor moves to the Alto row and `editorState.activePart` becomes Alto, moving the active-voice highlight with it

### Requirement: Measure insert and delete keys

`Ctrl+Enter` SHALL insert a new pre-populated measure after the cursor's measure. `Ctrl+Backspace` SHALL delete the cursor's measure, prompting for confirmation when the measure is non-empty.

#### Scenario: Ctrl+Enter inserts a measure

- **WHEN** the user presses `Ctrl+Enter`
- **THEN** a new pre-populated measure is inserted after the current one and the cursor moves into it

#### Scenario: Ctrl+Backspace deletes a measure

- **WHEN** the user presses `Ctrl+Backspace` on an empty measure
- **THEN** the measure is deleted without a confirmation prompt

### Requirement: Undo and redo keys

`Ctrl+Z` SHALL undo and `Ctrl+Shift+Z` / `Ctrl+Y` SHALL redo, traversing the zundo score history. The `TopBar` undo/redo buttons SHALL invoke the same store actions and reflect `canUndo` / `canRedo`.

#### Scenario: Ctrl+Z reverts the last score change

- **WHEN** the user enters a note and then presses `Ctrl+Z`
- **THEN** the score returns to its state before the note entry

#### Scenario: Redo reapplies an undone change

- **WHEN** the user presses `Ctrl+Z` then `Ctrl+Shift+Z`
- **THEN** the undone change is reapplied

### Requirement: Deferred and inert keys

The handler SHALL reserve but not implement the M7 shortcuts (`Ctrl+C`/`V`/`X`, `Ctrl+A`, `Ctrl+D`, `Ctrl+Shift+Enter`). `Space` SHALL be consumed (preventing page scroll) but perform no action in v1 (audio is v2). `?` SHALL open the keyboard shortcut reference overlay. `Shift+←` and `Shift+→` are **no longer** M7 no-ops — they are active in M3 for range selection (see Range selection keys requirement above).

#### Scenario: Space is inert but consumed

- **WHEN** the user presses `Space`
- **THEN** the page does not scroll and no score change occurs

#### Scenario: Question mark opens the shortcut overlay

- **WHEN** the user presses `?`
- **THEN** the keyboard shortcut reference modal opens

### Requirement: Range selection keys

`Shift+→` and `Shift+←` SHALL extend or contract the active selection range. On the first `Shift+arrow` press, the selection anchor is set to the current cursor position. Subsequent `Shift+arrow` presses move the cursor (extending or contracting the range) while the anchor stays fixed. `Shift+↑` and `Shift+↓` SHALL collapse the selection and move the cursor to the adjacent part (they do not extend the selection across parts). See slur-input for the full selection mechanics.

#### Scenario: Shift+→ begins a selection

- **WHEN** no selection is active and the user presses `Shift+→`
- **THEN** a selection is started from the current note; the cursor advances and `selection` contains both the anchor note and the new cursor note

#### Scenario: Shift+↑ collapses selection

- **WHEN** a selection is active and the user presses `Shift+↑`
- **THEN** the selection is collapsed and the cursor moves to the part row above

### Requirement: Slur toggle shortcut

`Ctrl+Shift+S` SHALL toggle a slur on or off over the current selection. See slur-input for the full toggle procedure (trim endpoints, remove-if-all-covered, else create). When no selection (or only a single-note cursor) is active, the shortcut is a no-op. This shortcut is active in both `"select"` and `"input"` mode.

#### Scenario: Ctrl+Shift+S applies a slur

- **WHEN** a multi-note selection is active and no existing slur covers all selected notes
- **THEN** a new slur is created from the first note to the last note in the trimmed selection

#### Scenario: Ctrl+Shift+S removes an existing slur

- **WHEN** a multi-note selection is active and every selected note is covered by an existing slur
- **THEN** that slur is removed from the score

### Requirement: Lyrics mode key bindings

In `lyrics` mode the global keyboard handler SHALL branch on the mode **before** any note-entry handling, so that the lyrics bindings below take precedence and note-entry keys (`-` tie, `.` dot, digits, duration shortcuts) do not fire:

| Key | Binding |
|---|---|
| printable character | append to `editorState.lyricDraft` |
| `Backspace` | delete the last character of `lyricDraft`; with a range selection, clear the range's syllables instead |
| `Delete` | with a range selection, clear the range's syllables |
| `Shift+←` / `Shift+→` | commit draft, extend / shrink a slot-range selection |
| `Ctrl+C` / `Ctrl+X` / `Ctrl+V` | copy / cut / paste the active verse's syllables (lyric clipboard) |
| `Space` | commit draft (`connector: "none"`), advance to next slot |
| `-` | commit draft (`connector: "hyphen"`), advance |
| `_` | commit draft (`connector: "extend"`), advance |
| `←` / `→` | commit draft, move to previous / next slot |
| `↑` / `↓` | commit draft, switch active verse on the same part |
| `Tab` / `Shift+Tab` | commit draft, move to next / previous part's lyrics |
| `Enter` / `Escape` | commit draft, return to `select` mode |

The behavior of each binding (commit semantics, advance over rests, clamp on part switch, lazy verse creation, range selection and range clear) is specified by the lyric-input capability; the lyric clipboard keys by the clipboard-editing capability.

#### Scenario: Printable keys build the draft, not notes

- **WHEN** the editor is in lyrics mode and the user presses `1`
- **THEN** `"1"` is appended to `lyricDraft` and no note is entered

#### Scenario: Mode branch precedes note-entry handling

- **WHEN** the editor is in lyrics mode and the user presses `.`
- **THEN** the keypress is handled by the lyrics bindings (appended to the draft) and does NOT insert a dot note

#### Scenario: Shift+Arrow selects slots in lyrics mode

- **WHEN** the editor is in lyrics mode and the user presses `Shift+→` twice
- **THEN** the draft is committed and a three-slot range selection exists in the active part, without any note being entered

### Requirement: Enter annotation mode shortcut

The global keyboard handler SHALL bind `Ctrl+Alt+K` to enter `annotation` mode from `select` or
`input` mode. Entry SHALL place the annotation cursor at the slot under the current note cursor in
the active part's band. This establishes a `Ctrl+Alt+<letter>` convention for mode entry (the
lyrics-mode entry is planned to migrate to `Ctrl+Alt+L` in a later milestone, out of scope here).

#### Scenario: Ctrl+Alt+K enters annotation mode

- **WHEN** the editor is in `select` mode and the user presses `Ctrl+Alt+K`
- **THEN** `editorState.mode` becomes `"annotation"` and the annotation cursor is at the current note's slot

### Requirement: Annotation-mode keymap

When `editorState.mode === "annotation"`, the handler SHALL branch on the annotation mode BEFORE
the note-entry and lyrics branches, so annotation keys do not collide with note-entry keys. The
keymap SHALL be:

- `←` / `→` — move the annotation cursor to the previous / next slot in the current band.
- `↑` / `↓` — move the cursor between bands (system band ↔ each part's band).
- `Delete` / `Backspace` — remove the selected annotation.
- `Enter` / `Escape` — commit any in-progress edit and exit to `select` mode.

Placement of a `dynamic` is performed via the toolbar palette and editing of `text` /
`modulationCue` / `tempoChange` values via the right panel (see the annotation-input capability);
those are not raw key bindings.

#### Scenario: Arrow keys navigate annotation slots, not notes

- **WHEN** the editor is in `annotation` mode and the user presses `→`
- **THEN** the annotation cursor advances to the next slot and the note cursor is unaffected

#### Scenario: Delete removes the selected annotation

- **WHEN** the editor is in `annotation` mode with an annotation selected and the user presses `Delete`
- **THEN** that annotation is removed from `score.annotations`

#### Scenario: Escape exits to select mode

- **WHEN** the editor is in `annotation` mode and the user presses `Escape`
- **THEN** `editorState.mode` becomes `"select"`

### Requirement: Key change shortcut

The handler SHALL bind `Ctrl+K` to open the key-change dialog at the measure under the cursor,
writing the result to `Measure.keyChange`. The binding SHALL call `preventDefault()` to override
the browser's default `Ctrl+K` behavior. The binding is provisional and may be rebound after
testing.

#### Scenario: Ctrl+K opens the key-change dialog

- **WHEN** the cursor is at a measure and the user presses `Ctrl+K`
- **THEN** the key-change dialog opens and the browser's default `Ctrl+K` action does not fire

#### Scenario: Confirming the dialog writes the measure field

- **WHEN** the user confirms a key of `Db` in the dialog at measure index 9
- **THEN** `Measure.keyChange` at index 9 becomes `"Db"` and no annotation is created

### Requirement: Clipboard shortcuts
In select and input modes, the global keyboard handler SHALL bind:
- `Ctrl+C` — copy the current selection (or the cursor note when no range selection exists) to the clipboard,
- `Ctrl+X` — cut likewise,
- `Ctrl+V` — paste the clipboard at the cursor.

All three SHALL call `preventDefault`. These note-clipboard bindings SHALL NOT fire in lyrics or annotation mode. In lyrics mode the same three keys act on the separate lyric clipboard instead (see clipboard-editing); in annotation mode they stay inert. Copy/cut with no cursor and no selection SHALL be a no-op.

#### Scenario: Copy uses cursor note when no selection
- **WHEN** the user presses `Ctrl+C` with a cursor but no range selection
- **THEN** the clipboard holds a payload of that single note (auto-expanded if it is a tuplet member or dotted head)

#### Scenario: Clipboard keys inert in lyrics mode
- **WHEN** the user presses `Ctrl+V` while in lyrics mode
- **THEN** no notes are pasted; only lyric-clipboard syllables (if any) are written to the active verse

### Requirement: Select-all shortcut
`Ctrl+A` in select or input mode SHALL select all notes of the cursor's part (per the clipboard-editing capability) and SHALL call `preventDefault` to suppress the browser's select-all. It SHALL NOT fire in lyrics or annotation mode.

#### Scenario: Select-all binds in select mode
- **WHEN** the user presses `Ctrl+A` in select mode
- **THEN** the whole part's note sequence is selected and the page text is not browser-selected

### Requirement: Duplicate-measure shortcut
`Ctrl+D` in select or input mode SHALL duplicate the cursor's measure column (per the clipboard-editing capability) and SHALL call `preventDefault` to suppress the browser's bookmark dialog.

#### Scenario: Duplicate binds
- **WHEN** the user presses `Ctrl+D` with the cursor in measure 3
- **THEN** a duplicated measure column appears as measure 4 and no browser bookmark dialog opens

### Requirement: Line-break shortcut
`Ctrl+Shift+Enter` in select or input mode SHALL toggle a forced line break before the cursor's measure (per the layout-control capability). Plain `Ctrl+Enter` (insert measure) is unchanged.

#### Scenario: Shortcut toggles the break
- **WHEN** the user presses `Ctrl+Shift+Enter`
- **THEN** `toggleLineBreak` runs for the cursor measure and `insertMeasure` does not

### Requirement: Collapse/expand shortcut
`Ctrl+Shift+M` in select or input mode SHALL collapse the selection's rest-only measure columns, or expand when the cursor is on a collapsed block (per the multi-rest-collapse capability).

#### Scenario: Shortcut routes to collapse or expand
- **WHEN** the user presses `Ctrl+Shift+M` with the cursor on a collapsed block
- **THEN** the block expands; with a rest-only column selection instead, the range collapses

### Requirement: Selected-slur key handling
When `EditorState.selectedSlurId` is set, the system SHALL handle `Delete`/`Backspace`/`Escape` as follows:
- `Delete`/`Backspace` SHALL remove that slur from `Score.slurs` (one undo step) and clear the selection. This branch SHALL run **before** the existing note delete-to-rest path, which is unchanged when no slur is selected.
- `Escape` SHALL clear `selectedSlurId` without any score change.
- Any cursor-moving key SHALL clear `selectedSlurId` as a side effect of the cursor change (per the editor-state-management delta).

#### Scenario: Delete removes the selected slur, not the note
- **WHEN** a slur is selected via arc click and the cursor happens to sit on a note, and the user presses `Delete`
- **THEN** only the slur is removed; the cursor note is not converted to a rest

#### Scenario: Delete without a selected slur is unchanged
- **WHEN** `selectedSlurId` is null and the user presses `Delete` on a note
- **THEN** the existing delete-to-rest behavior applies exactly as before

### Requirement: Volta toggle shortcut

`Ctrl+Shift+B` SHALL add or remove a volta bracket, resolving its action through the same shared
resolver the toolbar control uses, so the two can never disagree.

The binding sits in the `Ctrl+Shift` family because that family is this editor's convention for
"act on the current selection or range, and toggle" — it already holds collapse/expand, slur, and
hairpin. `B` stands for bracket. `Ctrl+Shift+V` was rejected despite the better mnemonic: it reads
as a variant of paste, which the editor already binds.

The handler SHALL prevent the browser's default action for this combination.

#### Scenario: Shortcut creates a volta over the selection
- **WHEN** notes spanning measures 5 and 6 are selected and `Ctrl+Shift+B` is pressed
- **THEN** a volta covering measures 5-6 is created

#### Scenario: Shortcut toggles an existing volta off
- **WHEN** the cursor lies inside an existing volta and `Ctrl+Shift+B` is pressed
- **THEN** that volta is removed

#### Scenario: Shortcut is inert with nothing to act on
- **WHEN** there is neither a cursor nor a selection and `Ctrl+Shift+B` is pressed
- **THEN** the score is unchanged

#### Scenario: Browser default is suppressed
- **WHEN** `Ctrl+Shift+B` is pressed while the canvas has focus
- **THEN** the browser's own binding for that combination does not fire

### Requirement: The shortcuts reference matches the implemented bindings

The in-app keyboard shortcuts reference SHALL list every binding the global key handler implements,
and SHALL list none that it does not.

It SHALL be treated as part of the keyboard-input contract rather than as incidental documentation:
a binding added, changed, or removed without updating the reference is an incomplete change.

The reference SHALL be corrected for the following known divergences, each of which currently
misinforms the user:

- Duration keys are documented under a note-value scheme (`Shift+4` quarter, `Shift+8` eighth,
  `Shift+6` sixteenth). The implemented scheme is sequential — `Shift+1` through `Shift+6` map
  whole, half, quarter, eighth, sixteenth, thirtysecond. The reference was never updated when that
  decision landed.
- `Ctrl+N` is listed as New Score but is not handled at all.
- The sustain dot key is described as toggling a dotted note, which contradicts the data model —
  a dot is an independent note, and there is no dotted-note flag.

The reference SHALL additionally cover the bindings it currently omits: the remaining duration keys,
the accidental alternates, the key-change and time-signature-change shortcuts, collapse/expand, the
annotation-mode entry and its stack navigation, the hairpin shortcut, selected-slur direction flip
and removal, part-to-part selection movement, note-mode entry and escape, the redo alternate, the
lyrics-mode melisma and verse-navigation keys, and the volta toggle above.

#### Scenario: Duration keys are documented as implemented
- **WHEN** the user opens the shortcuts reference and reads the duration section
- **THEN** it lists `Shift+1` through `Shift+6` mapped to whole through thirtysecond, matching what the keys actually do

#### Scenario: No unimplemented binding is listed
- **WHEN** every binding in the reference is pressed
- **THEN** each one performs the action the reference describes

#### Scenario: No implemented binding is missing
- **WHEN** the global key handler's bindings are compared against the reference
- **THEN** every binding the handler implements appears in the reference

#### Scenario: Sustain dot is described per the data model
- **WHEN** the user reads the sustain dot entry
- **THEN** it describes inserting an independent dot note, not toggling a dotted-note flag

#### Scenario: Volta shortcut is listed
- **WHEN** the user opens the shortcuts reference
- **THEN** `Ctrl+Shift+B` is listed with its add/remove volta description

### Requirement: Vertical navigation skips parts hidden in the cursor's row

Moving to the part above or below SHALL skip any part that is not in the part set of the row containing the cursor's measure (see score-renderer). This applies to `↑`/`↓` in select and input modes, and to band navigation in annotation mode. If no shown part exists in that direction, the cursor stays put.

#### Scenario: Down skips a hidden part

- **WHEN** the cursor is on Soprano in row 3, Alto is hidden in row 3, and the user presses `↓`
- **THEN** the cursor moves to Tenor, and `activePart` becomes Tenor

#### Scenario: No shown part below

- **WHEN** the cursor is on Alto in row 3, the only part below is Bass, Bass is hidden in row 3, and the user presses `↓`
- **THEN** the cursor does not move

#### Scenario: Annotation band navigation skips the hidden part

- **WHEN** in annotation mode the cursor is in Soprano's band in row 3, Alto is hidden in row 3, and the user presses `↓`
- **THEN** the annotation cursor moves to Tenor's band

### Requirement: Horizontal navigation skips rows where the cursor's part is hidden

Any move along the cursor's own part SHALL jump past measures where that part is hidden. It lands at the nearest position in the direction of travel where the part is shown, or stays put if there is none. This covers:

- `←`/`→`
- `Tab`/`Shift+Tab`
- `Shift+←`/`Shift+→` selection extension
- annotation-mode and lyrics-mode slot stepping

#### Scenario: Right arrow jumps over a hidden row

- **WHEN** the cursor is on Alto's last note in row 2, Alto is hidden in row 3 and shown in row 4, and the user presses `→`
- **THEN** the cursor lands on Alto's first note in row 4

#### Scenario: Left arrow lands on the last shown note

- **WHEN** the cursor is on Alto's first note in row 4, Alto is hidden in row 3, and the user presses `←`
- **THEN** the cursor lands on Alto's last note in row 2

#### Scenario: Nothing shown ahead

- **WHEN** Alto is hidden in every row after row 2 and the user presses `→` on Alto's last note in row 2
- **THEN** the cursor does not move

#### Scenario: Selection extension skips the hidden row but still covers it

- **WHEN** the anchor is in Alto row 2, Alto is hidden in row 3, and the user presses `Shift+→` from Alto's last note in row 2
- **THEN** the cursor lands in row 4, and the selection includes the hidden row-3 notes in between

### Requirement: Auto-advance after entry skips hidden rows

When entering a note, rest or paste advances the cursor into a measure where the cursor's part is hidden, the cursor SHALL continue to the next position where the part is shown, using the same rule as horizontal navigation. If there is none, the cursor stays at the last position of the edit.

#### Scenario: Entering the last note of a row

- **WHEN** the user enters Alto's last note of row 2 and Alto is hidden in row 3
- **THEN** the cursor advances to Alto's first note in row 4

### Requirement: Cursor is kept when an edit hides its part

If an edit leaves the cursor's part empty in the cursor's row while that part has `hideWhenEmpty: true`, the part SHALL hide immediately and `cursorPosition` SHALL be left unchanged. The cursor is simply not drawn (see score-renderer). The same holds when the flag is turned on while the cursor sits in such a row.

Input at that position works as usual. Once the part has content there again, it reappears with the cursor.

#### Scenario: Delete then retype

- **WHEN** the cursor is on Alto's only note in row 3 (flag on), the user deletes it, then types `5`
- **THEN** after the delete Alto disappears from row 3 and no cursor is drawn. After typing, Alto reappears in row 3 with the new note and a visible cursor.

#### Scenario: Undo brings the part back

- **WHEN** an edit hid Alto in row 3 as above and the user presses `Ctrl+Z`
- **THEN** the note is restored, and Alto and the cursor are visible in row 3 again

#### Scenario: Moving away makes the spot unreachable

- **WHEN** Alto is hidden in row 3 with the cursor there, and the user presses `↑`
- **THEN** the cursor moves to a shown part. Alto's row-3 position can only be reached again by unchecking "Hide part when empty in row".

### Requirement: B opens the measure properties panel

In `select` and `input` mode, pressing `B` with no modifier (no Shift, Ctrl, Alt or Meta) SHALL select the cursor's measure and open the measure properties panel for it — the same result as clicking that measure's barline. It SHALL match the physical key, so Caps Lock does not change it. `annotation` and `lyrics` mode SHALL NOT read it (in lyrics mode `b` is typed text).

#### Scenario: B opens the panel for the cursor's measure

- **WHEN** the editor is in select mode with the cursor in measure 5 and the user presses `B`
- **THEN** measure 5 becomes the selected measure and the properties panel shows its measure properties

#### Scenario: Caps Lock does not change the binding

- **WHEN** Caps Lock is on and the user presses the B key with no modifier
- **THEN** the measure panel opens exactly as without Caps Lock

#### Scenario: Shift+B is not the shortcut

- **WHEN** the user presses `Shift+B` in select mode
- **THEN** the measure panel does not open

#### Scenario: Moving the cursor closes the panel

- **WHEN** the measure panel was opened with `B` and the user presses `→` into the next measure
- **THEN** the measure selection is cleared, as it is after a barline click; pressing `B` again opens the panel for the new measure

#### Scenario: B is typed text in lyrics mode

- **WHEN** the editor is in lyrics mode and the user presses the B key with no modifier
- **THEN** `b` is appended to the lyric draft and no panel opens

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

### Requirement: Shortcuts reference has a Modes section

The shortcuts reference SHALL show one **Modes** section before every other section. It SHALL have one row per editor mode: Select, Input, Lyrics, Annotation and Chord. Each row SHALL show:

- the keys that enter the mode
- the keys that leave it
- a short phrase saying what the mode is for
- which section of the reference to read for that mode's keys

Activating a row SHALL bring that section into view. Mode-entry and mode-exit bindings SHALL be listed in the Modes section and SHALL NOT be repeated in other groups, except in the Essentials group.

#### Scenario: All four modes in one place

- **WHEN** the user opens the shortcuts reference
- **THEN** the first section is "Modes" with rows for Select, Input, Lyrics and Annotation
- **AND** each row shows its enter keys and its leave keys

#### Scenario: All five modes in one place

- **WHEN** the user opens the shortcuts reference
- **THEN** the first section is "Modes" with rows for Select, Input, Lyrics, Annotation and Chord
- **AND** each row shows its enter keys and its leave keys

#### Scenario: Mode keys are not scattered

- **WHEN** the user reads the Navigation, Lyrics, Annotations and Chords groups
- **THEN** none of them lists a binding whose only effect is entering or leaving a mode

#### Scenario: Row leads to the mode's keys

- **WHEN** the user activates the Lyrics row
- **THEN** the Lyrics section scrolls into view

#### Scenario: Chord row

- **WHEN** the user reads the Chord row
- **THEN** it shows `Ctrl+Alt+C` to enter, `Enter` / `Escape` to leave, a phrase about typing chord names above the notes, and leads to the Chords section

### Requirement: Shortcut sections show the modes they apply to

Each section of the shortcuts reference below Modes SHALL show a label for every mode its bindings work in. The labels SHALL use the same mode names as the Modes section.

#### Scenario: Lyrics section is labelled

- **WHEN** the user looks at the Lyrics section heading
- **THEN** it carries a "Lyrics" mode label and no other mode label

#### Scenario: Shared section shows several modes

- **WHEN** a section's bindings work in both Select and Input mode
- **THEN** its heading carries both labels

### Requirement: Shortcuts reference lists annotation-mode keys and cue syntax

The shortcuts reference SHALL list the annotation-mode keys: moving the annotation cursor between slots and between bands, removing the selected annotation, and the stack-cycling keys. It SHALL also list the modulation cue syntax (`5/`, `5\`, `5.`, `.5`) with what each draws, marked as text typed into a modulation cue and not as a key binding.

#### Scenario: Annotation-mode keys are present

- **WHEN** the user reads the section labelled for Annotation mode
- **THEN** it lists the arrow keys for slots and bands, and `Delete` for removing the selected annotation

#### Scenario: Cue syntax is documented

- **WHEN** the user reads the annotation section
- **THEN** it shows that `5/` draws a sharp stroke, `5\` a flat stroke, `5.` a dot above and `.5` a dot below, inside a modulation cue

### Requirement: Voice-line keys

In `select` and `input` mode, `Alt+↓` and `Alt+↑` (with no other modifier) SHALL move the cursor's voice line down and up within the cursor's note, as the `divisi` capability defines. The handler SHALL call `preventDefault()` for them. In `annotation` mode the same keys SHALL keep cycling stacked annotations. In `lyrics` mode they SHALL do nothing.

#### Scenario: Select mode

- **WHEN** the editor is in select mode with the cursor on a pitched note and the user presses `Alt+↓`
- **THEN** the cursor's voice line becomes 2 and the note cursor position is unchanged

#### Scenario: Annotation mode is unchanged

- **WHEN** the editor is in annotation mode and the user presses `Alt+↓`
- **THEN** the stacked-annotation selection cycles as before and no voice line changes

#### Scenario: Plain arrows are unchanged

- **WHEN** the user presses `↓` without `Alt`
- **THEN** the cursor moves to the part below, on line 1

### Requirement: Pitch, octave, accidental and delete keys are line-aware

When the cursor's voice line is 2 or 3, the handler SHALL route `1`–`7`, the octave keys, the accidental keys, `Delete` and `Backspace` to that line's split pitch as the `divisi` capability defines, and SHALL ignore `0`. All other bindings SHALL be unaffected by the voice line. When the voice line is 1, every binding SHALL behave exactly as before.

#### Scenario: Digit on line 2

- **WHEN** the cursor is on line 2 and the user presses `3`
- **THEN** the split pitch on line 2 is set to `3` and no note is inserted or advanced

#### Scenario: Duration key on line 2

- **WHEN** the cursor is on line 2 and the user presses `Shift+4`
- **THEN** the note's duration changes as it would on line 1

#### Scenario: Line 1 regression

- **WHEN** the cursor is on line 1 of any note
- **THEN** every key behaves as it did before this capability existed

### Requirement: Enter Chord Mode shortcut

The global keyboard handler SHALL bind `Ctrl+Alt+C` to enter Chord Mode from any mode, following the `Ctrl+Alt+<letter>` mode-entry convention. Leaving lyrics mode this way SHALL commit the lyric draft first, as other mode switches do.

#### Scenario: Ctrl+Alt+C enters Chord Mode

- **WHEN** the editor is in `select` mode and the user presses `Ctrl+Alt+C`
- **THEN** `editorState.mode` becomes `"chord"` and the chord cursor is at the tick where the current note starts

#### Scenario: From lyrics mode

- **WHEN** the user has typed `"la"` in lyrics mode and presses `Ctrl+Alt+C`
- **THEN** `"la"` is committed to the verse and the editor is in Chord Mode

### Requirement: Chord Mode key bindings

In Chord Mode the global keyboard handler SHALL branch on the mode before any note-entry handling, so note-entry keys do not fire:

| Key | Binding |
|---|---|
| printable character, including `-` and `_` | append to the chord draft |
| `Backspace` | delete the draft's last character |
| `Delete` | clear the chords in the range, or at the cursor |
| `Space` | save the draft, advance to the next chord slot |
| `←` / `→` | save the draft, move to the previous / next chord slot |
| `Shift+←` / `Shift+→` | save the draft, extend / shrink a chord-slot range |
| `Ctrl+C` / `Ctrl+X` / `Ctrl+V` | copy / cut / paste chords (chord clipboard) |
| `↑` / `↓` / `Tab` / `Shift+Tab` | consumed, no effect |
| `Enter` / `Escape` | save the draft, return to `select` mode |

Undo and redo keep their global bindings. Each binding's behavior is specified by the chord-symbols capability.

#### Scenario: Digits build the draft, not notes

- **WHEN** the editor is in Chord Mode and the user presses `7`
- **THEN** `"7"` is appended to the chord draft and no note is entered

#### Scenario: Hyphen is text, not a tie

- **WHEN** the editor is in Chord Mode and the user presses `-`
- **THEN** `"-"` is appended to the chord draft, no tie is toggled and the cursor does not move

### Requirement: Shortcuts reference lists Chord Mode keys

The shortcuts reference SHALL have a Chords section, labelled for Chord mode only, listing every Chord Mode binding above except entry and exit. It SHALL note that `-` and `_` are typed as text, and that `b` / `#` after a root are drawn as flat / sharp signs.

#### Scenario: Chords section is present

- **WHEN** the user opens the shortcuts reference
- **THEN** a Chords section carries a "Chord" mode label and lists `Space`, the arrow keys, `Shift+←/→`, `Delete`, and `Ctrl+C` / `Ctrl+X` / `Ctrl+V`

### Requirement: Toolbar octave buttons act on a range selection

The toolbar's octave raise and lower buttons SHALL behave like `Ctrl+↑` and `Ctrl+↓`. With a range selection of two or more notes, they SHALL apply the range octave shift. Otherwise they SHALL act on the cursor note or its current voice line as before.

#### Scenario: Toolbar lowers a range

- **WHEN** a range of Tenor notes is selected and the user clicks the toolbar's lower-octave button
- **THEN** every note in the range loses one octave
