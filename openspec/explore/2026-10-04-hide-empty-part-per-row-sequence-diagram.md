# Sequence: Hide empty part per row

Proposed flow (not implemented). Exploration complete, decision 14 = option A (layout computed in `App` via `useLayoutPlan`). Companion to `2026-10-04-hide-empty-part-per-row.md`.

## Toggle and render

Layout depends on the score only. It never reads the cursor (decision 9).

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Panel as VoicePanel<br/>[components/editor]
    participant App as App<br/>[src]
    participant Mut as toggleHideWhenEmpty<br/>[src/model/mutations]
    participant Store as useEditorStore<br/>[src/store]
    participant Canvas as ScoreCanvas<br/>[src/components/editor]
    participant Layout as computeLayout<br/>[src/renderer]
    participant Passes as Render passes<br/>[src/renderer]

    User->>Panel: open three-dot menu on a part
    Note over User,Panel: Checkbox is always available. No guard, same as the eye icon
        User->>Panel: check Hide part when empty in row
        Panel->>App: onToggleHideWhenEmpty(partId)
        App->>Mut: toggleHideWhenEmpty(score, partId)
        Mut-->>App: score with Part.hideWhenEmpty flipped
        App->>Store: setScore(score) as one undo step
        Store-->>App: new score
        App->>Layout: useLayoutPlan(score) calls computeLayout
        Layout->>Layout: widths and row packing from all visible parts (unchanged)
        loop each row
            alt row 0 and displaySettings.showAllPartsOnFirstSystem
                Layout->>Layout: rowPartOrder = all visible parts
            else any other row (and row 0 when the setting is off)
                Layout->>Layout: drop flagged parts that are empty in this row<br/>(only rests or dots in all voices, no annotation, no slur or span overlapping the row)
                Layout->>Layout: if none left, keep the first visible part
            end
            Layout->>Layout: first-part logic uses rowPartOrder[0]<br/>(bar-number box, system band, volta, barlineTop)
            Layout->>Layout: computeRowPositions over rowPartOrder only
        end
        Layout-->>App: LayoutPlan with RowLayout.partOrder per row
        App->>Canvas: plan and isPrinting as props
        Canvas->>Passes: barlines, labels, notes, cursor, lyrics read row.partOrder
        Passes-->>User: rows render without empty parts
```

## Edit that empties the cursor's part (decision 9)

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Keys as useKeyboardHandler<br/>[src/hooks]
    participant Store as useEditorStore<br/>[src/store]
    participant App as App useLayoutPlan<br/>[src/hooks]
    participant Canvas as ScoreCanvas<br/>[src/components/editor]
    participant Layout as computeLayout<br/>[src/renderer]
    participant Cursor as cursor-renderer<br/>[src/renderer]

    User->>Keys: delete the last note of Alto in row 5 (flag on)
    Keys->>Store: setScore(score with that note turned into a rest)
    Note over Store: cursorPosition is left unchanged
    Store-->>App: new score
    App->>Layout: useLayoutPlan(score) calls computeLayout
    Layout-->>App: row 5 partOrder no longer contains Alto
    App->>Canvas: plan prop
    Canvas->>Cursor: render cursor for Alto in row 5
    Cursor-->>User: nothing drawn, since Alto has no geometry in row 5
    alt user types a note, pastes, or undoes
        User->>Keys: input at the same cursor position
        Keys->>Store: setScore(score with a note in Alto row 5)
        Store-->>App: new score
        App->>Layout: useLayoutPlan(score) calls computeLayout
        Layout-->>App: Alto is back in row 5
        App->>Canvas: plan prop
        Canvas-->>User: Alto row and cursor visible again
    else user navigates away
        User->>Keys: arrow key
        Keys-->>User: cursor moves to a shown part or row
        Note over User,Cursor: Alto row 5 is now unreachable until the flag is unchecked
    end
```

## Cursor navigation (decisions 2 and 10)

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Keys as useKeyboardHandler<br/>[src/hooks]
    participant Nav as moveCursor<br/>[src/model/mutations]
    participant Plan as isPartShownAt<br/>[built in App from LayoutPlan]

    alt Up or Down
        User->>Keys: move to the part above or below
        Keys->>Nav: moveCursor(score, cursor, dir, isPartShownAt)
        Nav->>Plan: isPartShownAt(candidate, measureIndex)
        Plan-->>Nav: shown or hidden in the cursor row
        alt candidate shown
            Nav-->>Keys: cursor moves to it
        else candidate hidden
            Nav-->>Keys: skip to the next shown part, or stay if none
        end
    else Left or Right across a row break
        User->>Keys: move past the last note of the row
        Keys->>Nav: moveCursor(score, cursor, dir, isPartShownAt)
        Nav->>Plan: isPartShownAt(same part, first measure of next row)
        alt shown
            Nav-->>Keys: cursor moves into the next row
        else hidden
            Nav->>Plan: keep checking later rows
            Plan-->>Nav: first row where the part is shown, or none
            Nav-->>Keys: jump there, or stay put if none
        end
    end
    Keys-->>User: cursor redrawn
    Note over User,Plan: To type into a hidden part, uncheck the toggle in the left panel first
```

`moveCursor` stays pure model. The plan stays the only source of truth for row membership. Navigation reads the plan, but the plan never reads the cursor, so there is no cycle.
