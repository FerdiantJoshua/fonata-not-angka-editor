# Sequence diagrams: Notation polish batch + divisi

Companion to [2026-11-14-notation-polish-and-divisi.md](2026-11-14-notation-polish-and-divisi.md).

## Item 5 — click on header / footer opens Score Settings (proposed)

```mermaid
sequenceDiagram
    autonumber
    actor Client as User
    participant Canvas as ScoreCanvas<br/>[src/components/editor]
    participant App as App handleCanvasHit<br/>[src/App.tsx]
    participant Hit as hitTest<br/>[src/renderer/hit-testing.ts]
    participant Store as useEditorStore<br/>[src/store]
    participant Panel as PropertiesPanel<br/>[components/editor]

    Client->>Canvas: click on page 3 running head or footer
    Canvas->>Canvas: closest data-hit lookup
    alt element carries data-hit header (proposed for running head and footer text)
        Canvas->>App: onHit({ kind header })
    else no data-hit
        Canvas->>Hit: hitTest(x, y, plan, score)
        Hit->>Hit: find page by y then check running-head band and footer band
        Hit-->>Canvas: { kind header } (today only above the first row of page 1)
        Canvas->>App: onHit({ kind header })
    end
    App->>Store: setUiState({ panelMode score })
    Store-->>Panel: re-render
    Panel-->>Client: Score Settings shown
```

## Item 1 — modulation cue render with syntax (proposed)

```mermaid
sequenceDiagram
    autonumber
    actor Client as User
    participant Panel as Annotation editor<br/>[components/editor/properties-panel.tsx]
    participant Mut as updateAnnotation<br/>[src/model/mutations/annotations.ts]
    participant Ann as renderAnnotations<br/>[src/renderer/annotation-renderer.tsx]
    participant Parse as parseCueTokens (new)<br/>[src/renderer]

    Client->>Panel: types [.5/=1] into a modulationCue
    Panel->>Mut: updateAnnotation(score, id, { value })
    Mut-->>Panel: new score (value stored as raw text)
    Panel->>Ann: re-render with new score
    Ann->>Parse: parseCueTokens(value)
    Parse-->>Ann: literal [ then numeral 5 with lowDots 1 and sharp then literal =1]
    Ann->>Ann: lay out segments left to right, measure each
    Ann->>Ann: draw numerals as text, dots as circles, slash as line (same geometry as note-renderer)
    Ann-->>Client: cue drawn with not-angka marks
```

## Item 7 — voices via divisi pitches on the host note (decided)

```mermaid
sequenceDiagram
    autonumber
    actor Client as User
    participant Keys as useKeyboardHandler<br/>[src/hooks]
    participant Mut as setDivisiPitch (new)<br/>[src/model/mutations]
    participant Store as useEditorStore<br/>[src/store]
    participant Layout as computeLayout<br/>[src/renderer/layout.ts]
    participant Notes as note and overline passes<br/>[src/renderer]

    Client->>Keys: pick voice line 2 (toolbar button or Alt+Down or click on the stacked numeral) then type 3
    Keys->>Mut: setDivisiPitch(score, cursor, lineIndex 1, degree 3)
    alt lineIndex beyond max 3 voices
        Mut-->>Keys: rejected
    else ok
        Mut-->>Keys: score with note.divisi[0] set (duration and tuplet untouched)
    end
    Keys->>Store: setScore(score)
    Store->>Layout: computeLayout(score)
    Layout->>Layout: per row count max voice lines per part then grow that part band
    Layout-->>Notes: LayoutPlan with per-line y offsets
    Notes->>Notes: draw host numeral on line 1 and divisi numerals on lines 2 and 3, one overline above the top numeral
    Notes-->>Client: stacked S1 and S2 numerals, lyrics under the bottom line
```

## Item 4 — split slur render (today vs proposed)

```mermaid
sequenceDiagram
    autonumber
    participant Canvas as ScoreCanvas<br/>[src/components/editor]
    participant Slur as renderSlurs<br/>[src/renderer/slur-renderer.tsx]
    participant Split as renderSplitSlur<br/>[src/renderer/slur-renderer.tsx]
    participant Plan as LayoutPlan<br/>[src/renderer/layout.ts]

    Canvas->>Slur: renderSlurs(plan, score)
    Slur->>Plan: resolveNote(start) and resolveNote(end)
    Plan-->>Slur: note layouts with rows
    alt same row
        Slur->>Slur: sample all spanned notes then symmetric dome
    else different rows
        Slur->>Split: renderSplitSlur(...)
        alt today
            Split->>Split: start seg asymmetric arc, edge end pushed 6px out (hook)
            Split->>Split: end seg from row left edge, can be about 18px wide (curl)
        else proposed
            Split->>Plan: sample spanned notes per segment
            Split->>Split: each segment is one half of a full dome, open end at apex height
        end
    end
    Slur-->>Canvas: path elements per page
```
