# Sequence diagrams: Editing ergonomics batch (items 1–7)

Companion to [2026-11-11-editing-ergonomics-batch.md](2026-11-11-editing-ergonomics-batch.md). Flows reflect the decisions made in the exploration — not built yet. "Client" = the user at the keyboard/mouse. The final response is the re-rendered SVG.

## A. Range delete (item 3) and range lyric delete (item 4)

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant Keys as dispatchKeyDown<br/>[src/hooks/useKeyboardHandler]
    participant Clip as normalizeSelectionForClipboard<br/>[src/model/mutations/clipboard-ops]
    participant Clear as clearRangeToRests (new, shared with cutSelection)<br/>[src/model/mutations/clipboard-ops]
    participant Lyr as clearSyllablesInRange (new)<br/>[src/model/mutations/lyrics]
    participant Store as useEditorStore<br/>[src/store]
    participant Canvas as ScoreCanvas + layout<br/>[src/renderer]

    alt select or input mode with a range selection
        Client->>Keys: Delete or Backspace
        Keys->>Clip: expand selection to whole tuplet groups
        Clip-->>Keys: expanded note ids
        Keys->>Clear: notes to rests + detachNotes (slurs, annotations, lyrics)
        Clear-->>Keys: score + cursor at first note of range
        Keys->>Store: setScore + collapse selection (one undo step)
    else select or input mode, no selection
        Client->>Keys: Delete or Backspace
        Keys->>Clear: same path, range of one note (fixes orphan bug)
        Clear-->>Keys: score
        Keys->>Store: setScore
    else lyrics mode with a range selection
        Client->>Keys: Shift+Arrow to build the range (commits draft first)
        Keys->>Store: extendSelection patch
        Client->>Keys: Delete or Backspace
        Keys->>Lyr: clear active-verse syllables for selected note ids
        Lyr-->>Keys: score (notes untouched)
        Keys->>Store: setScore (one undo step)
    end
    Store-->>Canvas: new score
    Canvas-->>Client: re-rendered SVG
```

## B. Lyrics-only copy and paste (item 2)

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant Keys as handleLyricsModeKey<br/>[src/hooks/useKeyboardHandler]
    participant LClip as lyric clipboard (new, separate slot)<br/>[src/model/clipboard]
    participant Lyr as pasteSyllablesAtCursor (new)<br/>[src/model/mutations/lyrics]
    participant Store as useEditorStore<br/>[src/store]
    participant Canvas as ScoreCanvas<br/>[src/renderer]

    Client->>Keys: Shift+Arrow range in verse N
    Keys->>Store: commit draft + extendSelection
    Client->>Keys: Ctrl+C
    Keys->>LClip: active verse, one entry per selected slot (rests and dots too, gaps and empty hyphen or extend kept)
    Client->>Keys: move to another verse or part, then Ctrl+V
    Keys->>LClip: read payload
    LClip-->>Keys: syllable list
    Keys->>Lyr: write 1:1 onto active verse from cursor, every slot, a gap clears the target, stop at part end
    Lyr-->>Keys: score + cursor after last written slot
    Keys->>Store: setScore (one undo step) + reload draft
    Store-->>Canvas: new score
    Canvas-->>Client: re-rendered SVG with pasted lyrics
```

## C. Mode buttons (item 6) and B (item 7)

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant Toolbar as Toolbar mode buttons<br/>[components/editor/toolbar]
    participant Keys as dispatchKeyDown<br/>[src/hooks/useKeyboardHandler]
    participant Modes as enterMode / commitLyricDraft (new, extracted)<br/>[src/model/mutations]
    participant Store as useEditorStore<br/>[src/store]
    participant Panel as PropertiesPanel<br/>[components/editor/properties-panel]

    alt click a mode button
        Client->>Toolbar: click Lyrics (mousedown keeps canvas focus)
        Toolbar->>Modes: enterMode(score, editorState, target)
        Modes->>Modes: if leaving lyrics then commit draft
        Modes->>Modes: target side work (cursor fallback, ensureFirstVerse, annotation band)
        Modes-->>Toolbar: score patch + editorState patch + uiState patch
        Toolbar->>Store: apply patches
    else Ctrl+Alt+K or Ctrl+Alt+L or Enter
        Client->>Keys: key
        Keys->>Modes: same enterMode helper
        Modes-->>Keys: patches
        Keys->>Store: apply patches
    else B in select or input mode
        Client->>Keys: B (e.code KeyB, no modifiers)
        Keys->>Store: selectedMeasureIndex = cursor measure, panelMode measure
    else B in annotation or lyrics mode
        Client->>Keys: B
        Keys-->>Client: not read here (lyrics mode types B)
    end
    Store-->>Panel: panelMode + selection
    Panel-->>Client: mode buttons and panel reflect new state
```

## D. Bar-number box placement (item 5)

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant Layout as computeLayout Phase 3b and 3c<br/>[src/renderer/layout]
    participant Bar as barline-renderer<br/>[src/renderer]
    participant Others as header, volta, annotation renderers<br/>[src/renderer]

    Client->>Layout: any score change
    Layout->>Layout: bandsH = labelBand + voltaBand + sysBand + firstPartBand
    Layout->>Layout: reserve max(boxH, bandsH) above first part notes (was sum)
    Layout->>Layout: bandStackTop = row.y + top margin (replaces barNumberBoxBottom anchor)
    Layout->>Layout: barNumberBoxY = top of highest band, or just above notes if no band
    Layout-->>Bar: RowLayout with barNumberBoxY
    Layout-->>Others: RowLayout with bandStackTop
    Bar-->>Client: box in gutter level with top-most annotation
    Others-->>Client: labels, voltas, annotations unchanged relative to each other
```
