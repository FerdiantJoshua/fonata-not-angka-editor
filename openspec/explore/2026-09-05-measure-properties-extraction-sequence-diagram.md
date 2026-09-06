# Sequence Diagram: Measure property read/write, before and after extraction

Two flows are traced side by side: a **write** (user sets a key change at measure 5) and a
**read** (the renderer asks what key/meter is in effect). The `alt` branches contrast today's
duplicated-per-part storage with the proposed single score-level source.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Dialog as KeyChangeDialog<br/>[components/editor]
    participant App as App<br/>[src/App.tsx]
    participant Store as useEditorStore<br/>[src/store]
    participant Mut as setMeasureKeyChange<br/>[src/model/mutations/annotations.ts]
    participant Score as Score object<br/>[src/model/types.ts]
    participant Acc as effectiveTonicMode / effectiveTimeSignatures<br/>[src/model/accessors/access.ts]
    participant Layout as computeLayout<br/>[src/renderer/layout.ts]
    participant Header as renderKeyChangeLabels<br/>[src/renderer/header-renderer.tsx]

    User->>Dialog: choose key "E" and tonic mode "do" at measure 5
    Dialog->>App: onApply(keyName, tonicMode)
    App->>Mut: setMeasureKeyChange(score, 5, { key, tonicMode })

    alt CURRENT — one copy per part, writer fans out
        Mut->>Score: parts.map(p => measures.map(m, i => i===5 ? {...m, keyChange} : m))
        Note over Mut,Score: N parts rewritten. Every part now holds<br/>an identical copy. Any writer that forgets<br/>the fan-out silently desyncs one part.
        Score-->>Mut: new Score with N duplicated keyChange values
    else PROPOSED — one score-level entry
        Mut->>Score: measureProperties[5] = { ...prev, keyChange }
        Note over Mut,Score: parts untouched. Desync is not<br/>representable in the type.
        Score-->>Mut: new Score with one keyChange value
    end

    Mut-->>App: { score }
    App->>Store: setScore(nextScore)
    Store-->>App: re-render with new score

    App->>Layout: computeLayout(score, ...)

    alt CURRENT — reader picks a part and hopes
        Layout->>Acc: effectiveTimeSignatures(score)
        Acc->>Score: read score.parts[0].measures[i].timeSignatureChange
        Note over Acc,Score: access.ts calls parts[0] "the score-wide<br/>SSOT copy" in its own comment.<br/>layout.ts:346 reads visibleParts[0] instead —<br/>a different part when part 0 is hidden.
        Score-->>Acc: per-measure meter marks from part 0
    else PROPOSED — reader has one place to look
        Layout->>Acc: effectiveTimeSignatures(score)
        Acc->>Score: read score.measureProperties[i].timeSignatureChange
        Note over Acc,Score: No part choice to get wrong.<br/>visibleParts[0] vs parts[0] question<br/>disappears entirely.
        Score-->>Acc: per-measure meter marks
    end

    Acc-->>Layout: TimeSignature per measure index
    Layout-->>App: LayoutPlan
    App->>Header: renderKeyChangeLabels(plan, score)
    Header->>Score: keyChange and timeSignatureChange at each rendered measure
    Score-->>Header: label sources
    Header-->>App: SVG label elements
    App-->>User: score canvas showing "(Do = E)" at bar 6
```

## Structural edits — where index-keying costs something

Insert and delete shift every measure index above the edit point. Score-level
index-keyed collections must be rekeyed; this already happens for `lineBreaks`,
`pageBreaks` and `annotations.measureIndex`.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Kbd as useKeyboardHandler<br/>[src/hooks]
    participant Ops as insertMeasureAfterCursor<br/>[src/model/mutations/measure-ops.ts]
    participant Shift as shiftMeasureIndicesForInsert<br/>[src/model/mutations/measure-ops.ts]
    participant Score as Score object<br/>[src/model/types.ts]

    User->>Kbd: insert measure after bar 3
    Kbd->>Ops: insertMeasureAfterCursor(score, cursor)
    Ops->>Score: parts.map to splice a fresh Measure into every part
    Note over Ops,Score: No re-index pass afterwards —<br/>Measure.index is gone, position is the index.
    Ops->>Shift: shiftMeasureIndicesForInsert(score, 4)
    Shift->>Score: lineBreaks / pageBreaks / annotations.measureIndex all +1 above 4
    Score-->>Shift: shifted collections

    Ops->>Score: measureProperties.splice(4, 0, createMeasureProperty("normal"))
    Note over Ops,Score: One splice — no rekeying pass.<br/>Length stays equal to the measure count<br/>by construction and becomes the authoritative<br/>count, retiring score.parts[0].measures.length<br/>(measure-ops.ts:29, 111, 182, 300; layout.ts:920).

    Score-->>Ops: new Score
    Ops-->>Kbd: { score, newCursor }
    Kbd-->>User: canvas re-renders with the new bar
```
