# Sequence Diagram: Note-Entry Keystroke Flow (current architecture)

The central flow tying all four audited files together — a pitch-key press in input mode.
Annotated with the smells it exercises (A/B/C/E refer to the findings tables in
`2026-07-04-code-smells-refactor.md`).

```mermaid
sequenceDiagram
    autonumber
    actor Client as User<br/>(keyboard)
    participant Handler as useKeyboardHandler<br/>[src/hooks]
    participant Mutations as mutations.ts<br/>[src/model]
    participant Store as useEditorStore<br/>[src/store · zustand+zundo]
    participant App as NotAngkaEditor<br/>[src/App.tsx]
    participant Layout as computeLayout<br/>[src/renderer/layout.ts]
    participant Canvas as ScoreCanvas<br/>[src/components/editor]

    Client->>Handler: keydown "3" (input mode)
    Note over Handler: handleKeyDown closure rebuilt every render (C2)<br/>mode handlers re-declared per event (C1)
    Handler->>Handler: handleGlobalKey() → not consumed
    Handler->>Handler: handleNoteEntryModeKey()<br/>DEGREE_KEYS["3"] matched
    Handler->>Mutations: scoreForEdit() — expand collapsed block if needed
    alt cursor on collapsed block
        Mutations-->>Handler: expandMeasures(score) → expanded score
        Handler->>Store: setScore(expanded) — undo step 1
    end
    Handler->>Mutations: insertNoteAtCursor(score, cursor, opts)
    Mutations->>Mutations: handleBeatCrossing() — greedy dot fill (B5)
    Mutations->>Mutations: placeSequence(score, cursor, insertSeq)
    Note over Mutations: deep-clones ALL parts/measures/notes up front (B3)<br/>consume-chain scan → trim → distribute →<br/>dot-split + tuplet-split validation → reindex (B2)
    Mutations-->>Handler: { score', newCursor, warning? }
    Handler->>Store: setScore(score') — undo step 2 (zundo snapshot)
    Handler->>Store: setEditorState({ cursorPosition: newCursor })
    Store-->>App: subscribed state change → re-render
    Note over App: isSlurActive useMemo — O(slurs × notes) (E2)<br/>noteProperties useCallback()() (E1)
    App->>Canvas: <ScoreCanvas score editorState … />
    Canvas->>Layout: computeLayout(score, 794)
    Note over Layout: buildPrelimMeasures — 4 passes over notes (D2)<br/>duplicate tick math vs mutations (A1)
    Layout-->>Canvas: LayoutPlan (rows, invalidMeasures)
    Canvas->>Canvas: passes 2–10 (notes, overlines, articulations,<br/>barlines, header, cursor, slurs, lyrics, annotations)
    Canvas-->>Client: updated SVG score (rendered frame)
```

## Secondary flow: Ctrl+Shift+M collapse (duplication A4)

```mermaid
sequenceDiagram
    autonumber
    actor Client as User
    participant Handler as useKeyboardHandler<br/>[src/hooks]
    participant App as Toolbar handler<br/>[src/App.tsx]
    participant Mutations as collapseMeasures<br/>[src/model/mutations.ts]
    participant Store as useEditorStore<br/>[src/store]

    alt Ctrl+Shift+M pressed
        Client->>Handler: keydown Ctrl+Shift+M
        Handler->>Handler: selection → measure range<br/>(min/max of measures containing selected ids)
        Handler->>Mutations: collapseMeasures(score, start, count)
    else Toolbar collapse button clicked
        Client->>App: onCollapseToggle()
        App->>App: identical selection → range logic (duplicated ~25 lines)
        App->>Mutations: collapseMeasures(score, start, count)
    end
    Mutations-->>Handler: { score' } or { rejected: reason }
    alt rejected
        Handler-->>Client: destructive toast (COLLAPSE_REJECT_MESSAGE)
    else accepted
        Handler->>Store: setScore(score') + clear selection
        Store-->>Client: re-render with collapsed block
    end
```
