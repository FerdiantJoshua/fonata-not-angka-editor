# Sequence Diagrams: Repeat System

Reflects Decisions 1-23 in `2026-09-06-repeat-system.md`. No open questions remain.

## Flow 1 — User toggles repeatStart, producing a composite `:||:` boundary

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Canvas as ScoreCanvas<br/>[src/components/editor]
    participant Hit as hit-testing<br/>[src/renderer]
    participant Panel as MeasureForm<br/>[components/editor/properties-panel.tsx]
    participant Store as useEditorStore<br/>[src/store]
    participant Mut as repeat mutations<br/>[src/model/mutations]
    participant Layout as computeLayout<br/>[src/renderer/layout.ts]
    participant Bar as barline-renderer<br/>[src/renderer Pass 5]

    User->>Canvas: click barline corridor between m6 and m7
    Canvas->>Hit: closest("[data-hit]") then parseDataHit(value)
    Hit-->>Canvas: HitRegion barline measureIndex 6 (measure on the LEFT)
    Canvas->>Store: setSelectedMeasure(6)
    Store-->>Panel: uiState selection is measure 6
    Panel->>Store: read score.measureProperties[6]
    Store-->>Panel: barlineEnd, repeatStart, repeatEnd, repetitionCount

    User->>Panel: toggle repeatEnd ON for m6, set count 3
    Panel->>Store: setMeasureRepeat(6, { repeatEnd: true, repetitionCount: 3 })
    Store->>Mut: setMeasureRepeat(score, 6, patch)
    Note over Mut: Decision 14 - barlineEnd is preserved but ignored while repeatEnd is true<br/>disable, do not destroy
    Mut-->>Store: new Score (immutable, zundo records an undo entry)

    User->>Panel: navigate to m7, toggle repeatStart ON
    Panel->>Store: setMeasureRepeat(7, { repeatStart: true })
    Store->>Mut: setMeasureRepeat(score, 7, patch)
    Mut-->>Store: new Score
    Store-->>Canvas: score changed, re-render

    Canvas->>Layout: computeLayout(score)
    Note over Layout: reserve volta band height on rows any volta overlaps (always depth 1)<br/>Decision 15 - NO barline width reservation, same as every barline today<br/>the 15px composite fits the existing 18px pad slack
    Layout-->>Canvas: LayoutPlan with voltaBandTop per row

    Canvas->>Bar: renderBarlines(plan, score)
    Note over Bar: NEW - iterate BOUNDARIES not measures
    loop for each boundary b in the row
        Bar->>Bar: resolveBoundaryGlyph(left, right, position)
    end
    alt boundary 6/7 sits mid-row
        Bar-->>Canvas: single composite ":|:" glyph
    else boundary 6/7 falls on a line break
        Bar-->>Canvas: ":||" at rowEnd of row N, "||:" at rowStart of row N+1
    end
    Note over Bar: Decision 19 - the "3x" label is drawn here, not in volta-renderer<br/>positioned from row.voltaBandTop<br/>a plain repeat with no volta can still be 3x
    Canvas-->>User: SVG with the back-to-back repeat and a "3x" label above it
```

## Flow 2 — User creates a volta bracket

There is **no measure-range selection** in this editor: `EditorState.selection` is a `string[]` of
note ids. Rather than add one, volta creation derives its measure range from the note selection,
reusing the pattern `resolveCollapseAction` already uses (`measure-ops.ts:362`) — Decision 18.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Canvas as ScoreCanvas<br/>[src/components/editor]
    participant Store as useEditorStore<br/>[src/store]
    participant Res as resolveVoltaAction<br/>[src/model/mutations]
    participant Mut as addVolta<br/>[src/model/mutations]
    participant Layout as computeLayout<br/>[src/renderer/layout.ts]
    participant Volta as volta-renderer<br/>[src/renderer NEW pass]

    User->>Canvas: select notes spanning bars 5 and 6
    Canvas->>Store: selection = note id list
    Note over Store: toolbar recomputes voltaState = "add"<br/>button beside the collapse button lights up
    User->>Store: click the volta button, or press Ctrl+Shift+B
    Store->>Res: resolveVoltaAction(score, editorState)

    alt cursor or selection sits inside an existing volta
        Res-->>Store: { kind "remove", voltaId }
        Note over Store: same key removes it - Ctrl+Shift+B is a toggle,<br/>like Ctrl+Shift+M and Ctrl+Shift+S
    else selection is non-empty
        Note over Res: mirror resolveCollapseAction - map each measure to<br/>whether any of its notes is in the selection set<br/>then take min and max of the matching indices
        Res-->>Store: { kind "add", startIndex 5, endIndex 6 }
    else cursor only, no selection
        Res-->>Store: { kind "add" } with both indices = cursorPosition.measureIndex
    else neither
        Res-->>Store: { kind "none" } - button is disabled
    end

    Store->>Mut: addVolta(score, 5, 6)
    Note over Mut: default text = score.voltas.length + 1 then "."<br/>no backward contiguity walk is needed
    alt the range overlaps an existing volta
        Mut-->>Store: rejected - voltas may not overlap
        Store-->>User: toast, mirroring COLLAPSE_REJECT_MESSAGE, no score change
    else range is free
        Mut-->>Store: new Score with voltas + { id, startIndex 5, endIndex 6, text "1." }
    end

    Store-->>Canvas: score changed, re-render
    Canvas->>Layout: computeLayout(score)
    Note over Layout: a row gets volta band height only if some volta overlaps its measure range<br/>band depth is always 1 - voltas cannot overlap and all of them hook
    Layout-->>Canvas: LayoutPlan with voltaBandTop per row

    Canvas->>Volta: renderVoltas(plan, score)
    Note over Volta: reuse the hairpin SpanInterval convention -<br/>a volta crossing a row boundary splits into segments<br/>every segment ends with a downward hook (Decision 6)
    Volta-->>Canvas: bracket segments carrying data-hit voltaHitValue(id)
    Canvas-->>User: "1." bracket above measures 5-6
```

## Flow 2b — Editing an existing volta, without measure selection

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Canvas as ScoreCanvas<br/>[src/components/editor]
    participant Hit as hit-testing<br/>[src/renderer]
    participant Panel as VoltaForm<br/>[components/editor/properties-panel.tsx]
    participant Store as useEditorStore<br/>[src/store]
    participant Mut as volta mutations<br/>[src/model/mutations]

    User->>Canvas: click the volta bracket
    Canvas->>Hit: closest("[data-hit]") then parseDataHit(value)
    Hit-->>Canvas: HitRegion volta voltaId
    Note over Hit,Panel: mirrors the existing slur flow -<br/>slurHitValue plus SlurForm at properties-panel.tsx:688
    Canvas->>Store: setSelectedVolta(voltaId)
    Store-->>Panel: volta { startIndex, endIndex, text }

    alt user edits the text
        User->>Panel: type "2."
        Panel->>Store: setVoltaText(voltaId, "2.")
    else user adjusts the range
        User->>Panel: bump endIndex with the +/- control
        Panel->>Store: setVoltaRange(voltaId, 5, 7)
        Note over Store,Mut: numeric start/end sidesteps the missing<br/>measure-range selection primitive entirely
    end

    Store->>Mut: apply, rejecting any overlap with another volta
    Mut-->>Store: new Score (zundo records an undo entry)
    Store-->>Canvas: re-render
```

## Flow 3 — Measure insert shifts volta indices

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Store as useEditorStore<br/>[src/store]
    participant Ops as measure-ops<br/>[src/model/mutations]
    participant Shift as shiftMeasureIndicesForInsert<br/>[measure-ops.ts:16]

    User->>Store: insert measure after m4
    Store->>Ops: insertMeasureAfterCursor(score, cursor)
    Ops->>Shift: shift index-anchored collections for insertAt = 5

    Note over Shift: existing - lineBreaks, pageBreaks, annotations.measureIndex
    Shift->>Shift: NEW - voltas.map: startIndex >= 5 ? +1 : same
    Shift->>Shift: NEW - voltas.map: endIndex >= 5 ? +1 : same

    Note over Shift: a volta spanning the insert point simply GROWS by one measure<br/>text is untouched - the span model has no stale-numbering problem
    Shift-->>Ops: shifted collections
    Ops-->>Store: new Score with measureProperties spliced and voltas shifted
    Store-->>User: bracket redraws over its new range, text unchanged
```
