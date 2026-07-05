# Sequence Diagrams: Post-M7.5 Fixes & Adjustments

## 1. Annotation click — current (buggy) vs fixed hit-resolution path (issues 1, 3)

```mermaid
sequenceDiagram
    autonumber
    actor Client as User (mouse)
    participant SVG as ScoreCanvas svg<br/>[src/components/editor]
    participant Resolve as resolveEventRegion<br/>[ScoreCanvas]
    participant Hit as hitTest / parseDataHit<br/>[src/renderer/hit-testing]
    participant App as handleCanvasHit<br/>[src/App.tsx]
    participant Store as useEditorStore<br/>[src/store]

    Client->>SVG: click near annotation glyph
    SVG->>Resolve: onClick(e)
    Resolve->>Resolve: e.target.closest("[data-hit]")

    alt Click lands on painted glyph ink (rare — thin italic text)
        Resolve->>Hit: parseDataHit("annotation:<id>")
        Hit-->>Resolve: { kind: "annotation", annotationId }
        Resolve-->>App: onHit(annotation region)
        App->>Store: setEditorState(mode "annotation", selectedAnnotationId, cursor at anchor)
        Store-->>Client: annotation selected + annotation panel (CORRECT)
    else Click misses ink (common — CURRENT BUG)
        Resolve->>Hit: hitTest(x, y, plan, score) geometric fallback
        Note over Hit: part annotation band lies inside<br/>partContentTops..bottom → resolves to note slot
        Hit-->>Resolve: { kind: "note", ... }
        Resolve-->>App: onHit(note region)
        App->>Store: setEditorState(cursor on note, mode "select")
        Store-->>Client: NOTE selected (WRONG)
    else After fix: transparent bounding rect carries data-hit
        Note over SVG: annotation-renderer emits invisible rect<br/>(same precedent as lyric "lyrhit" rect)
        Resolve->>Hit: parseDataHit("annotation:<id>") — always hits
        Hit-->>Resolve: { kind: "annotation", annotationId }
        Resolve-->>App: onHit(annotation region)
        App->>Store: enter annotation mode + select THAT id (works for any stack member)
        Store-->>Client: clicked annotation selected (FIXED)
    end
```

## 2. Annotation delete + stack navigation — keyboard (issues 2, 3)

```mermaid
sequenceDiagram
    autonumber
    actor Client as User (keyboard)
    participant KH as handleAnnotationModeKey<br/>[src/hooks/useKeyboardHandler]
    participant Mut as deleteAnnotation / findAnnotationAtSlot<br/>[src/model/mutations/annotations]
    participant Store as useEditorStore<br/>[src/store]

    Client->>KH: Delete (annotation selected, stack of 2 at slot)
    KH->>Mut: deleteAnnotation(score, selectedAnnotationId)
    Mut-->>KH: new score (annotation removed)
    KH->>Store: setScore(new score)

    alt Current behavior (issue 2)
        KH->>Store: setEditorState(selectedAnnotationId null)
        Store-->>Client: nothing selected — must move cursor away and back
    else Fixed behavior
        KH->>Mut: findAnnotationAtSlot(POST-delete score, band partId, measureIndex, noteId)
        Mut-->>KH: remaining annotation (or undefined)
        KH->>Store: setEditorState(selectedAnnotationId = remaining?.id ?? null)
        Store-->>Client: next annotation in stack auto-selected
    end

    Client->>KH: Alt+ArrowUp (issue 3 — cycle within stack)
    KH->>Mut: annotationsAtSlot(score, band partId, measureIndex, noteId) (NEW accessor)
    Mut-->>KH: ordered stack [a0 closest-to-notes, a1, ...]
    KH->>KH: index of selected annotation ± 1 (clamp or wrap)
    KH->>Store: setEditorState(selectedAnnotationId = neighbor.id)
    Store-->>Client: non-last annotation selected — editable/deletable
```

## 3. Line break toggle — desired "break after bar N" semantics (issue 4, option b: UI-mapping only)

```mermaid
sequenceDiagram
    autonumber
    actor Client as User
    participant KH as handleGlobalKey (Ctrl+Shift+Enter)<br/>[src/hooks/useKeyboardHandler]
    participant Mut as toggleLineBreak<br/>[src/model/mutations/measure-ops]
    participant Layout as packMeasuresIntoRows<br/>[src/renderer/layout]
    participant BR as drawLineBreakMarkers<br/>[src/renderer/barline-renderer]

    Client->>KH: Ctrl+Shift+Enter on bar 10 (cursor)
    KH->>Mut: toggleLineBreak(score, measureIndex 10 + 1) — UI maps "after N" to stored "before N+1"
    Mut-->>KH: score.lineBreaks now contains 11
    KH-->>Layout: re-render triggers layout
    Layout->>Layout: pmHasForcedBreak(pm 11) → row break BEFORE measure 11 (storage semantics unchanged)
    Layout-->>BR: rows (bar 10 ends row, bar 11 starts next row)
    BR->>BR: marker for stored index 11 renders at RIGHT edge of measure 10 (index - 1), beside its closing barline
    BR-->>Client: ↵ shown at end of bar 10, bars 11+ on next line
```

## 4. Right-click collapse with active selection (issue 8)

```mermaid
sequenceDiagram
    autonumber
    actor Client as User
    participant CM as ContextMenu item "Collapse"<br/>[src/App.tsx]
    participant Sel as resolveCollapseAction<br/>[src/model/mutations/measure-ops]
    participant Mut as collapseMeasures<br/>[src/model/mutations/measure-ops]
    participant Store as useEditorStore<br/>[src/store]

    Client->>CM: right-click bar inside a 4-measure selection, choose Collapse
    CM->>CM: withValidTarget re-validates (partId, measureIndex)

    alt Current behavior (bug)
        CM->>Mut: collapseMeasures(score, clickedIndex, 1) — hardcoded count
        Mut-->>Client: only clicked bar collapsed (WRONG)
    else Fixed behavior
        CM->>Sel: selection spans measures AND clicked measure inside range?
        alt Yes — use selection range (same logic as Ctrl+Shift+M / toolbar)
            Sel-->>CM: { startIndex, count } from selection
            CM->>Mut: collapseMeasures(score, startIndex, count)
        else No — single measure fallback
            CM->>Mut: collapseMeasures(score, clickedIndex, 1)
        end
        Mut-->>CM: score or { rejected } (all-rest precondition)
        alt rejected
            CM-->>Client: toast with reject reason
        else ok
            CM->>Store: setScore(collapsed score)
            Store-->>Client: whole selected range collapsed to multi-rest block
        end
    end
```
