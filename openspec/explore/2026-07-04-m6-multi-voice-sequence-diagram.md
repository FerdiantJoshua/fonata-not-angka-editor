# M6 Multi-voice — Sequence Diagrams

Current-state flows plus the M6 additions (marked). Updated as understanding deepens.

## Flow 1 — Add voice (current + M6 gaps)

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Panel as VoicePanel<br/>[components/editor]
    participant App as App.tsx handlers<br/>[src]
    participant Factory as createMeasure<br/>[src/model/factory]
    participant Store as useEditorStore (zundo)<br/>[src/store]
    participant Layout as computeLayout<br/>[src/renderer/layout]
    participant Canvas as ScoreCanvas<br/>[src/components/editor]

    User->>Panel: click "Add voice"
    Panel->>App: onVoiceAdd()
    Note over App: M6: no part cap<br/>M6: pick next unused name S/A/T/B/Dsc., then V6, V7, …
    App->>Factory: createEmptyMeasures(count, timeSignature)
    Factory-->>App: Measure[] (rest-filled per §3.1)
    Note over App: M6 gap: must also copy<br/>keyChange / barlineEnd / timeSignatureChange<br/>from an existing part's measures
    App->>Store: setScore({ parts: [...parts, newPart] })
    Store-->>Canvas: subscribed re-render (undo step recorded)
    Canvas->>Layout: computeLayout(score, visibleParts)
    Layout-->>Canvas: LayoutPlan (new row band for the part)
    Canvas-->>User: score re-renders with new voice row
```

## Flow 2 — Remove voice (M6: reference cleanup)

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Panel as VoicePanel<br/>[components/editor]
    participant App as App.tsx handlers<br/>[src]
    participant Mut as removePart mutation (NEW, M6)<br/>[src/model/mutations]
    participant Store as useEditorStore<br/>[src/store]

    User->>Panel: dropdown → Remove
    Panel->>App: onVoiceRemove(partId)
    App->>Mut: removePart(score, partId)
    Note over Mut: filter parts<br/>drop slurs with slur.partId === partId<br/>drop annotations with annotation.partId === partId<br/>(system annotations partId:null untouched)
    Mut-->>App: { score, newCursor }
    App->>Store: setScore + setEditorState<br/>(activePart, cursorPosition, selection cleared/moved)
    Store-->>User: re-render without the part row
```

## Flow 3 — Voice-aware cursor navigation (already implemented)

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant KB as useKeyboardHandler<br/>[src/hooks]
    participant Mut as moveCursor(up/down)<br/>[src/model/mutations]
    participant Store as useEditorStore<br/>[src/store]
    participant Cursor as renderCursor (Pass 7)<br/>[src/renderer]

    User->>KB: ArrowDown (note/select mode)
    KB->>Mut: moveCursor(score, cursor, "down")
    Note over Mut: visibleParts = parts.filter(visible)<br/>target = next visible part,<br/>same measureIndex, clamped noteIndex
    Mut-->>KB: new CursorPosition
    KB->>Store: setEditorState({ cursorPosition })
    Store-->>Cursor: re-render
    Cursor-->>User: cursor rect on the part below
```

## Flow 4 — Measure duration validation (NEW, M6)

```mermaid
sequenceDiagram
    autonumber
    participant Store as useEditorStore<br/>[src/store]
    participant Layout as computeLayout<br/>[src/renderer/layout]
    participant Val as measure tick-sum check (NEW)<br/>[src/model/validation]
    participant Pass as validation flag render (NEW pass or barline pass)<br/>[src/renderer]
    actor User

    Store->>Layout: score changed → recompute
    Layout->>Val: sum note ticks per (part, measure)
    Val-->>Layout: invalid (partId, measureIndex) set<br/>(expected = timeSignature, respect future timeSignatureChange)
    Layout-->>Pass: flagged measures
    Pass-->>User: orange border on incomplete measures
```
