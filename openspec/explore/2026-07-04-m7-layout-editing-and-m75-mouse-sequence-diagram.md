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

## Flow 2 — Copy / paste (M7 — ✅ SHIPPED as diagrammed: `src/model/clipboard.ts` + `pasteAtCursor` in `src/model/mutations/clipboard-ops.ts`)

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

## Flow 3 — Right-click context menu → collapse multi-rest (M7 keyboard/toolbar path ✅ SHIPPED — `resolveCollapseAction`/`collapseMeasures` in `src/model/mutations/measure-ops.ts`, column-wide all-rest precondition, toast on reject; the context-menu entry path below is the remaining M7.5 piece)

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

## Flow 4 — Click a slur arc → Delete (M7.5 — DECIDED 2026-07-05: dedicated `selectedSlurId` state, Decision 16)

```mermaid
sequenceDiagram
    autonumber
    actor Client as User (mouse)
    participant Canvas as ScoreCanvas<br/>[src/components/editor]
    participant HitTest as slur arc hit test<br/>[src/renderer — NEW]
    participant Store as useEditorStore<br/>[src/store]
    participant Keys as useKeyboardHandler<br/>[src/hooks]
    participant Mutations as slur removal<br/>[src/model/mutations/selection.ts]

    Client->>Canvas: onClick near a Bézier arc (Pass 8 path)
    Canvas->>HitTest: resolve click → Slur.id
    HitTest-->>Store: setEditorState({ selectedSlurId })<br/>(new EditorState field, mirrors selectedAnnotationId)
    Client->>Keys: Delete
    Keys->>Mutations: remove slur by id (score.slurs filter)
    Note over Keys,Mutations: Delete branches on selectedSlurId<br/>BEFORE the note delete-to-rest path,<br/>so note-Delete semantics stay untouched
    Mutations-->>Store: setScore (undoable) + clear selectedSlurId
    Store-->>Client: re-rendered score without the slur
```

## Flow 5 — Click behaviors decided 2026-07-05 (Decisions 17–23, no separate diagrams needed)

- **Annotation glyph click** → select + enter annotation mode; **no click-to-create** (unpopulated bands reserve no space, so there is nothing to click); creation stays keyboard-first.
- **Annotation drag** → snap to slot horizontally AND re-band vertically (system ↔ part), full mouse twin of the arrow keys.
- **Collapsed block**: single click = select (cursor on group head), double click = expand (one undo step).
- **Cross-part Shift+Click** → ignored + toast "not supported yet".
- **Empty measure space click** → cursor to the slot whose x-range contains the click (clamp to last note), input mode.
- **`↵` marker click** → immediate line-break toggle-off (undoable).
- **Rest double click** → same as note (input mode).
- **Score header click** (Pass 6 region above the first row) → `panelMode: "score"` (re-select score settings in the right panel); replaces today's stub where ANY canvas click fires `onNoteClick("", -1, "")` → `panelMode: "note"` with a broken empty cursor state (Decision 24).
