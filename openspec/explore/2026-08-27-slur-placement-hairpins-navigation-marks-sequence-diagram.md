# Sequence Diagram: Slur placement, hairpins, navigation marks

**Last updated:** 2026-09-05
**Status:** Reflects decisions D1–D40. `PROPOSED` marks work not yet built.
Barline **type** editing and `Measure.barlineStart` are dropped from this iteration (D25, D26).

There is no HTTP layer in this project — it is a local-first SPA. The equivalent of "the final
response to Client" is the committed SVG the user sees on the score canvas, so each flow ends with
the rendered canvas reaching the User.

## Flow 1 — Slur: create, flip direction, render above or below

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Keys as useKeyboardHandler<br/>[src/hooks]
    participant Panel as properties-panel<br/>[components/editor]
    participant Store as useEditorStore<br/>[src/store]
    participant Sel as selection.ts<br/>[src/model/mutations]
    participant Layout as computeLayout<br/>[src/renderer/layout]
    participant SlurR as renderSlurs<br/>[src/renderer/slur-renderer]
    participant Canvas as ScoreCanvas<br/>[src/components/editor]

    User->>Keys: Shift+Arrow to build a range selection in select mode
    Keys->>Sel: extendSelection(score, editorState, direction)
    Sel-->>Keys: patch with selection and selectionAnchor
    Keys->>Store: applyPatch(patch)

    User->>Keys: Ctrl+Shift+S
    Keys->>Sel: toggleSlurOnSelection(score, editorState)
    Note over Sel: D5 - creation default stays "above"
    Sel-->>Keys: nextScore with the new Slur
    Keys->>Store: setScore(nextScore)

    User->>Canvas: click the slur arc
    Canvas->>Store: setEditorState selectedSlurId, uiState panelMode "slur"
    Note over Panel: D3 - fills the dead "slur" panel state<br/>header already renders SLUR today, body renders nothing
    Store-->>Panel: selected slur

    alt flip via panel
        User->>Panel: click Flip direction
    else flip via shortcut
        User->>Keys: press x
        Note over Keys: D4 - x is unbound today, only Ctrl+X exists<br/>D27 - no toolbar button, panel plus shortcut only
    end
    Panel->>Sel: setSlurDirection(score, slurId, "below")
    Sel-->>Store: setScore(nextScore)

    Store->>Layout: computeLayout(score, canvasWidth, viewMode)
    Note over Layout: D1 - NO band reserved for slurs in either direction<br/>below-slur overflow into the lyric band is accepted
    Layout-->>Store: LayoutPlan

    Store->>Canvas: render(score, plan, editorState)
    Canvas->>SlurR: renderSlurs(plan, score, editorState)
    SlurR->>SlurR: D8 L1 - flat baseline from min over EVERY note in the span
    SlurR->>SlurR: D7 - lean INWARD, x1 to start-note right edge, x2 to end-note left edge

    alt slur.direction === "above"
        SlurR->>SlurR: anchor above the topmost overline, apex upward
    else slur.direction === "below"
        SlurR->>SlurR: anchor below maxBelow octave dots, apex downward
    end
    SlurR-->>Canvas: ReactElement arrays bucketed by pageIndex
    Canvas-->>User: SVG - slur arcs as the topmost layer
```

## Flow 2 — Slur split across a row break, both directions

```mermaid
sequenceDiagram
    autonumber
    participant SlurR as renderSlurs<br/>[src/renderer/slur-renderer]
    participant Resolve as resolveNote<br/>[src/renderer/slur-renderer]
    participant Plan as LayoutPlan<br/>[src/renderer/layout]
    participant Pages as elementsByPage<br/>[render output buckets]

    SlurR->>Resolve: resolveNote(plan, slur.startNoteId)
    Resolve->>Plan: scan flattenRows for the noteId
    Plan-->>Resolve: NoteLayout and RowLayout
    Resolve-->>SlurR: startInfo
    SlurR->>Resolve: resolveNote(plan, slur.endNoteId)
    Resolve-->>SlurR: endInfo

    alt same row
        SlurR->>Pages: push one dome arc into elements[startRow.pageIndex]
    else spans a row break - renderSplitSlur
        alt direction "above"
            SlurR->>Pages: start-row segment RISES by SLUR_RISE at the row right edge
        else direction "below"
            SlurR->>Pages: D6 - start-row segment DESCENDS by SLUR_RISE at the row right edge
        end
        loop interior rows for 3+ row spans
            SlurR->>Pages: shallow arc, above or below the part baseline per direction
        end
        SlurR->>Pages: end-row segment from the row left edge to the end note
    end
    Note over Pages: a page break is structurally a row break,<br/>so each segment already lands in its own page bucket
```

## Flow 3 — Hairpin: annotation-mode-first creation

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Keys as useKeyboardHandler<br/>[src/hooks]
    participant Tool as toolbar<br/>[components/editor]
    participant Ann as annotations.ts<br/>[src/model/mutations]
    participant Store as useEditorStore<br/>[src/store]
    participant Panel as properties-panel<br/>[components/editor]

    User->>Keys: Ctrl+Alt+K - enter annotation mode
    Keys->>Store: setEditorState mode "annotation", annotationBand "part"
    Keys->>Store: setUiState panelMode "annotation"

    User->>Keys: Shift+Arrow to select a note range
    Note over Keys: D41 - handleAnnotationModeKey has NO shiftKey branch today<br/>and swallows the key at line 241. The fix is one branch:<br/>extendSelection is mode-agnostic (selection.ts:11) and the<br/>highlight is not mode-gated (cursor-renderer.tsx:129), so both reuse cleanly.
    Keys->>Keys: extendSelection(score, editorState, direction)
    Keys->>Store: setEditorState selection and selectionAnchor

    alt insert via toolbar
        User->>Tool: click the hairpin button
        Note over Tool: D29 - sits between the sfz dynamic button (line 282)<br/>and the cresc. text button (line 297)
    else insert via shortcut
        User->>Keys: Ctrl+Shift+H
    end

    Tool->>Ann: createAnnotation type "hairpin", value "cresc", startNoteId, endNoteId
    Note over Ann: D28 - new AnnotationType "hairpin"<br/>D9 D10 - endNoteId is a GENERAL Annotation field, null means point<br/>D32 - partId may be null, a system-band hairpin is allowed<br/>Q37 - single-note span (start === end) allowed for hairpins
    Ann-->>Store: setScore(nextScore)

    User->>Store: click the hairpin
    Store-->>Panel: panelMode "annotation", hairpin selected
    Panel-->>User: dedicated hairpin panel with a cresc./decresc. switch
    User->>Panel: switch to decresc.
    Panel->>Ann: updateAnnotation(id, value "dim")
    Ann-->>Store: setScore(nextScore)
```

## Flow 4 — Hairpin rendering through the separate span lane

```mermaid
sequenceDiagram
    autonumber
    participant Store as useEditorStore<br/>[src/store]
    participant Layout as computeAnnotationBandMetrics<br/>[src/renderer/layout]
    participant Canvas as ScoreCanvas<br/>[src/components/editor]
    participant AnnR as renderAnnotations<br/>[src/renderer/annotation-renderer]
    participant SpanR as renderSpanAnnotations<br/>[src/renderer] PROPOSED
    actor User

    Store->>Layout: reserve annotation band height
    Note over Layout: D2 D11 - TWO lanes<br/>span lane sized by max interval-overlap depth<br/>point lane keeps slot-equality depth, untouched
    Layout-->>Store: LayoutPlan with band metrics for both lanes

    Store->>Canvas: render(score, plan, editorState)

    par point lane
        Canvas->>AnnR: renderAnnotations - dynamics, text, modulationCue, tempoChange
        Note over AnnR: existing key partId:measureIndex:noteId<br/>UNCHANGED - zero regression risk
        AnnR-->>Canvas: point glyph elements
    and span lane
        Canvas->>SpanR: renderSpanAnnotations - annotations with endNoteId not null
        SpanR->>SpanR: stack by INTERVAL OVERLAP, not slot equality
        SpanR->>SpanR: D37 - lean OUTWARD, mouth start = start-note LEFT edge,<br/>mouth end = end-note RIGHT edge (INVERSE of the slur rule D7)
        alt value === "cresc"
            SpanR->>SpanR: two lines opening left to right
        else value === "dim"
            SpanR->>SpanR: two lines closing left to right
        end
        alt span crosses a row break
            SpanR->>SpanR: D14 D38 - split like a slur, mouth height PROPORTIONAL<br/>to the fraction of the span consumed, continuous across the break
        end
        SpanR-->>Canvas: wedge elements
    end
    Canvas-->>User: SVG with hairpins above the part, dynamics stacked in their own lane
```

## Flow 5 — Span lifecycle: measure delete clamps rather than deletes

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Keys as useKeyboardHandler<br/>[src/hooks]
    participant MOps as measure-ops.ts<br/>[src/model/mutations]
    participant Store as useEditorStore<br/>[src/store]

    User->>Keys: Ctrl+Backspace to delete a measure
    Keys->>MOps: deleteMeasure(score, measureIndex)
    MOps->>MOps: collect deletedIdSet of note ids in the removed column
    MOps->>MOps: shift later measure indices, lineBreaks, pageBreaks, annotation anchors

    alt annotation is a point anchor (endNoteId null)
        MOps->>MOps: existing rule - drop when noteId is in deletedIdSet
    else annotation is a span (endNoteId not null)
        alt only the end note was deleted
            MOps->>MOps: D16 - CLAMP endNoteId to the last surviving note in range
        else only the start note was deleted
            MOps->>MOps: D16 - CLAMP startNoteId to the first surviving note in range
        else the whole span was deleted
            MOps->>MOps: drop the annotation
        end
    end
    MOps->>MOps: prune slurs by the same existing rule
    MOps-->>Keys: nextScore
    Keys->>Store: setScore(nextScore)
    Store-->>User: canvas re-renders with the hairpin shortened, not lost
```

## Flow 6 — Barline click-select and navigation marks

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Canvas as ScoreCanvas<br/>[src/components/editor]
    participant Hit as hit-testing.ts<br/>[src/renderer]
    participant Store as useEditorStore<br/>[src/store]
    participant Panel as properties-panel<br/>[components/editor]
    participant Ann as annotations.ts<br/>[src/model/mutations]
    participant BarR as renderBarlines<br/>[src/renderer/barline-renderer]
    participant NavR as renderAnnotations nav branch<br/>[src/renderer/annotation-renderer]

    User->>Canvas: click a barline
    Canvas->>Hit: closest data-hit, then parseDataHit
    Note over Hit: PROPOSED - new vocabulary "barline:measureIndex"<br/>D33 - needs a ~6px invisible corridor, a barline is 1px
    Hit-->>Canvas: HitRegion barline
    Note over Canvas: D42 - the barline selects the measure to its LEFT,<br/>the measure that owns it via barlineEnd.<br/>A collapsed block resolves to measureIndex + collapsedCount - 1.
    Canvas->>Store: setEditorState selectedBarlineMeasureIndex, uiState panelMode measure
    Note over Store: D34 - new transient field, cleared like selectedSlurId
    Store-->>Panel: selected measure boundary

    Note over Panel: D26 - barline TYPE editing is DROPPED this iteration.<br/>Nothing writes Measure.barlineEnd, so the parts[0]<br/>mirroring risk does not arise. Panel scope is Q36.

    User->>Panel: pick a template - Segno, Coda, To Coda, D.S. al Coda, Fine, free text
    Panel->>Ann: createAnnotation partId null, measureIndex N, noteId null,<br/>type "navigation", value template
    Note over Ann: D20 - reuses the built system band and measure-anchored path<br/>NO new anchor field
    Ann-->>Store: setScore(nextScore)

    Store->>Canvas: re-render
    Canvas->>BarR: renderBarlines(plan, score)
    BarR-->>Canvas: barline glyphs, all five types already implemented and unchanged
    Canvas->>NavR: renderAnnotations - navigation branch
    NavR->>NavR: D20 - resolve x to ml.x + ml.width and render right-aligned
    Note over NavR: D39 - stack key includes alignment, so a right-aligned Fine<br/>and a left-aligned rit. in the same bar stack independently
    alt sign template - Segno or Coda
        NavR->>NavR: D21 - Unicode glyph in SCORE_FONT, fermata precedent
    else text template
        NavR->>NavR: D35 - bold roman, italic forced false
    end
    NavR-->>Canvas: navigation mark elements
    Canvas-->>User: SVG with the navigation mark over the barline
```

## Flow 7 — Save and load across the format bump

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Store as useEditorStore<br/>[src/store]
    participant Schema as score-schema.ts<br/>[src/io]
    participant Mig as migrations.ts<br/>[src/io]

    User->>Store: open a .notangka file written at format 1.2
    Store->>Schema: parse(raw)
    Schema-->>Store: Score, endNoteId absent
    Store->>Mig: migrate(score) from 1.2 to 1.3
    Note over Mig: D23 - the ONLY migration step is<br/>default Annotation.endNoteId to null.<br/>Slur.direction already ships in 1.2.<br/>New AnnotationType values are additive union widening.<br/>Measure.barlineEnd is untouched (D26).
    Mig-->>Store: Score at 1.3
    Store-->>User: score opens with every existing annotation as a point annotation
```
