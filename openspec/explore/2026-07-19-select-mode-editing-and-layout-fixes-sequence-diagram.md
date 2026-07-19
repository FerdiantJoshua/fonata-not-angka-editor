# Sequence Diagram: Select-Mode Editing Flow

Target flow for the `select-mode-editing-and-layout-fixes` change: how an edit gesture (keyboard, toolbar, or properties panel) reaches the score model and comes back as a re-render. All three surfaces converge on the same mutation layer, and in select mode the cursor never moves.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Toolbar as Toolbar<br/>[components/editor]
    participant Panel as NotePropertiesForm<br/>[components/editor/properties-panel]
    participant App as applyNoteEdit dispatcher<br/>[src/App.tsx]
    participant Keys as handleNoteEntryModeKey<br/>[src/hooks/useKeyboardHandler]
    participant Entry as entry mutations<br/>[src/model/mutations/entry]
    participant Place as placeSequence engine<br/>[src/model/mutations/entry]
    participant Store as useEditorStore (zustand + zundo)<br/>[src/store]
    participant Canvas as ScoreCanvas (8-pass SVG)<br/>[src/components/editor]

    alt Keyboard gesture in select mode
        User->>Keys: keydown "5" (pitch) or Shift+4 (duration)
        alt Pitch key 1-7 or 0
            Keys->>Entry: replaceInPlaceAtCursor(score, cursor, build)
            Entry-->>Keys: { score', newCursor = cursor (unchanged) }
        else Duration key Shift+1-6
            Keys->>Entry: replaceDurationAtCursor(score, cursor, duration)
            Entry->>Place: placeSequence(score, cursor, identitySeededSeq)
            Note over Entry,Place: tuplet member routes via insertIntoTupletGroup instead<br/>dot slot is a no-op with toast
            Place-->>Entry: { score', consumedNoteIds, warning? }
            Entry-->>Keys: { score', newCursor = cursor (clamped) }
        end
        Keys->>Store: setScore(score') and setEditorState (cursor unchanged)
    else Toolbar click (select or input mode)
        User->>Toolbar: click accidental / articulation / octave / tie / duration
        Toolbar->>App: onX(property, value)
        App->>Entry: toggleAccidentalOnNote / toggleArticulationOnNote /<br/>shiftOctaveOnNote / toggleTiedOnNote / replaceDurationAtCursor
        Note over App,Entry: identical mutation to the keyboard shortcut<br/>input-mode duration click only sets activeDuration (deferred)
        Entry-->>App: score'
        App->>Store: setScore(score')
    else Properties panel edit
        User->>Panel: change degree / duration / accidental field
        Panel->>App: onNotePropertyChange(property, value)
        App->>Entry: same dispatch table as the toolbar
        Entry-->>App: score'
        App->>Store: setScore(score')
    end

    Store-->>Canvas: score prop change (zundo records one undo step)
    Canvas->>Canvas: computeLayout with conditional key/meter label band<br/>plus block-aware line-break packing
    Canvas-->>User: re-rendered SVG - cursor still on the edited slot<br/>toolbar highlights re-derive from the note's own state
```

## Notes

- **One dispatch vocabulary**: keyboard, toolbar, and panel are indistinguishable at the mutation layer (design D4). The toolbar/panel go through App's `applyNoteEdit`; the keyboard handler calls mutations directly but with identical semantics, including the collapsed-block expand-first guard.
- **No pre-armed accidental/articulation state**: steps that previously wrote `editorState.activeAccidental`/`activeArticulations` no longer exist — every accidental/articulation gesture mutates the note under the cursor (design D5).
- **Input mode is unchanged for entry**: `1`–`7`/`0` still consume ticks forward via `placeSequence` and advance the cursor; only `Shift+1`–`6` stays deferred (sets `activeDuration`).
- The layout-side fixes (items 5 and 7) have no interactive sequence of their own — they alter `computeLayout` (label band reservation) and `toggleLineBreakAfterMeasure` (group-head mapping), both visible in the final render step above.
