# Sequence diagram: custom print layout + mid-bar line breaks (proposed)

Shows the chosen designs: option A (a print dialog before Export PDF) and model L1 (mid-bar break as a layout instruction). Nothing here is built yet. NEW marks proposed steps.

## 1. Editing vs printing

```mermaid
sequenceDiagram
    autonumber
    actor Client as User<br/>(browser)
    participant App as App + useLayoutPlan<br/>[src/hooks]
    participant Dialog as Print layout dialog<br/>[components/editor] NEW
    participant Layout as computeLayout Pass 1<br/>[src/renderer/layout.ts]
    participant Canvas as ScoreCanvas + passes 2-12<br/>[src/components/editor + src/renderer]

    Client->>App: edit score
    App->>Layout: computeLayout(score, width, page view)<br/>no print options
    Layout-->>App: LayoutPlan with ragged rows
    App->>Canvas: render editor canvas
    Canvas-->>Client: editor view (unchanged from today)

    Client->>App: File then Export PDF
    App->>Dialog: open with exportPrefs.pdf (absent means Custom layout off)
    Client->>Dialog: turn on Custom layout, set toggles, Print
    Dialog-->>App: print options (saved to exportPrefs.pdf)
    App->>App: window.print() fires beforeprint, isPrinting = true
    App->>Layout: computeLayout(score, width, page view), then applyPrintLayout(plan, settings) NEW
    Layout->>Layout: rows and pages are the same as the editor's page view
    alt column alignment on
        Layout->>Layout: group rows (rule G2)<br/>column k width = widest column k in group
        alt group overflows the row width
            Layout->>Layout: fall back to per-row stretch for that group
        end
    end
    alt stretch on and row is not the last row
        Layout->>Layout: spread leftover width over tick slots
    end
    Layout->>Layout: move page 1 rows up if key and tempo share one line
    alt fill page height on
        Layout->>Layout: spread leftover page height between rows, capped
    end
    Layout-->>App: print LayoutPlan
    App->>Canvas: render print pages
    alt verse numbers on and row shows 2 or more verses
        Canvas->>Canvas: draw N. beside each verse line in the left column
    end
    Canvas-->>Client: browser print preview then PDF
    App->>App: afterprint, isPrinting = false, editor plan again
    Note over Client,App: Ctrl+P skips the dialog and prints with the saved settings
```

## 2. Mid-bar line break (model L1)

```mermaid
sequenceDiagram
    autonumber
    actor Client as User<br/>(browser)
    participant App as App context menu<br/>[src/App.tsx]
    participant Ops as toggleMidBarBreak, setMidBarBreakBarline<br/>[src/model/mutations] NEW
    participant Store as useEditorStore<br/>[src/store]
    participant Layout as computeLayout Pass 1<br/>[src/renderer/layout.ts]
    participant Bar as barline-renderer Pass 5<br/>[src/renderer]

    Client->>App: right-click a note, Force line (or page) break after this note
    App->>Ops: toggleMidBarBreak(score, noteId)
    alt not on an eighth boundary, inside a tuplet, or a note in any part crosses it
        Ops-->>App: rejected with reason
        App-->>Client: toast explains why
    else valid
        Ops-->>App: score with the new break, barline none
        App->>Store: setScore (one undo step)
        Store->>Layout: computeLayout(score)
        Layout->>Layout: split the bar into head and tail pieces
        Layout->>Layout: pack rows, tail starts a new row (and page, for a page break)
        Layout-->>Bar: LayoutPlan, one bar in two rows
        Bar-->>Client: chosen barline at the head's end, screen-only marker
    end

    opt choose the barline
        Client->>App: right-click the same note, Barline at this break
        App->>Ops: setMidBarBreakBarline(score, break, type)
        Ops-->>App: updated score
        App-->>Client: new barline drawn
    end

    opt remove
        Client->>App: click the marker, or right-click then Remove
        App->>Ops: toggleMidBarBreak(score, noteId)
        Ops-->>App: score without the break and its barline
        App-->>Client: bar is back in one row
    end
```
