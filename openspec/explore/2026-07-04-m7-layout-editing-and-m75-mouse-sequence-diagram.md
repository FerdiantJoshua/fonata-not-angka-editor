# Sequence Diagrams: M7 / M7.5 flows (as currently understood)

Client-only app — no HTTP. "Client" is the user's mouse/keyboard; the final response is the re-rendered SVG.

## Flow 1 — Click-to-select a note (M7.5, core hit-testing flow)

```mermaid
sequenceDiagram
    autonumber
    actor Client as User (mouse)
    participant Canvas as ScoreCanvas<br/>[src/components/editor]
    participant HitTest as hitTest(x, y, plan)<br/>[src/renderer/layout — NEW]
    participant Store as useEditorStore<br/>[src/store]
    participant Cursor as renderCursor (Pass 7)<br/>[src/renderer]

    Client->>Canvas: onClick(svgX, svgY)
    Canvas->>HitTest: resolve(svgX, svgY) against LayoutPlan
    alt hit on a note slot
        HitTest-->>Canvas: { partId, measureIndex, noteIndex, noteId }
        Canvas->>Store: setEditorState({ cursorPosition, mode: "select",<br/>activePart: partId, selection: null })
        Note over Canvas,Store: Shift+Click instead calls extendSelection<br/>(anchor = previous cursor)
    else hit on empty measure space (a part band, no note)
        HitTest-->>Canvas: { partId, measureIndex, nearest noteIndex }
        Canvas->>Store: setEditorState({ cursorPosition, mode: "input", activePart })
    else double click on note
        Canvas->>Store: setEditorState({ cursorPosition, mode: "input", activePart })
    end
    Store-->>Cursor: state change triggers re-render
    Cursor-->>Client: cursor rect + active-part bar updated in SVG
```

## Flow 2 — Copy / paste (M7, semantics pending decision)

```mermaid
sequenceDiagram
    autonumber
    actor Client as User (keyboard)
    participant Keys as useKeyboardHandler<br/>[src/hooks]
    participant Mutations as copyNotes / pasteNotes<br/>[src/model/mutations — NEW]
    participant Clipboard as clipboard slice<br/>[storage TBD: editorState vs navigator.clipboard]
    participant Store as useEditorStore<br/>[src/store]

    Client->>Keys: Ctrl+C (selection active)
    Keys->>Mutations: serialize selection (auto-expanded to whole<br/>tuplet groups + note+dot runs, payload includes<br/>fully-inside slurs, anchored annotations, lyric syllables)
    Mutations->>Clipboard: store payload internally + mirror JSON to<br/>navigator.clipboard (best-effort, log/toast on failure)
    Client->>Keys: Ctrl+V (cursor at target)
    Keys->>Clipboard: read payload (internal first, system mirror fallback)
    Keys->>Mutations: pasteNotes(score, cursor, payload)
    Note over Mutations: DECIDED: overwrite from cursor — greedy tick<br/>consume reusing entry-engine rules,<br/>crosses measures, auto-appends at score end
    Mutations-->>Keys: { score, newCursor }
    Keys->>Store: setScore + setEditorState (one undo step)
    Store-->>Client: re-rendered score
```

## Flow 3 — Right-click context menu → collapse multi-rest (context menu ships in M7.5; M7 gets a keyboard/toolbar path — proposed, pending)

```mermaid
sequenceDiagram
    autonumber
    actor Client as User (mouse)
    participant Canvas as ScoreCanvas<br/>[src/components/editor]
    participant Menu as ContextMenu (Radix)<br/>[components/ui]
    participant Mutations as collapseMeasures / expandMeasures<br/>[src/model/mutations — NEW]
    participant Layout as computeLayout<br/>[src/renderer/layout]
    participant Store as useEditorStore<br/>[src/store]

    Client->>Canvas: right-click on measure (selection covers rest-only range)
    Canvas->>Menu: open at pointer (items: insert/delete measure,<br/>collapse rests, force/remove line break)
    Client->>Menu: choose "Collapse to multi-rest"
    Menu->>Mutations: collapseMeasures(score, measureRange)
    Note over Mutations: PENDING: column-wide (all parts must be<br/>all-rest) vs per-part, sets Measure.collapsed +<br/>collapseGroupSize on first measure of group
    Mutations-->>Store: setScore (undoable)
    Store->>Layout: recompute — collapsed group renders as one<br/>thick-bar block with count, bar numbers skip through
    Layout-->>Client: re-rendered score with multi-rest block
```
