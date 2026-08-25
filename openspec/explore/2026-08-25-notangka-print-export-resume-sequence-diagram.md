# Sequence Diagrams: Page Settings and Printing

**Last updated:** 2026-08-25

Two flows in the final scope. Steps marked **NEW** do not exist yet and correspond to tasks 5.2–5.7.

## 1. Editing page settings — the canvas is the preview

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant TopBar as TopBar<br/>[components/editor]
    participant App as App<br/>[src]
    participant Store as useEditorStore<br/>[src/store]
    participant Panel as PropertiesPanel score section<br/>[components/editor]
    participant Canvas as ScoreCanvas<br/>[src/components/editor]
    participant Layout as computeLayout<br/>[src/renderer]

    alt Reach the panel via the settings button - task 5.7
        User->>TopBar: click the settings gear
        TopBar->>App: onOpenSettings()
        Note over App: currently a no-op at App.tsx:788<br/>NEW - point it at panelMode "score"
        App->>Store: setUiState panelMode "score" NEW
    else Reach it by clicking the score header - existing
        User->>Canvas: click the title block
        Canvas->>App: hit test resolves to the header
        App->>Store: setUiState panelMode "score"
    end

    Store-->>Panel: panelMode "score"
    Panel->>Store: read score.displaySettings + score.measuresPerRow
    Store-->>Panel: fontSize, margins, measuresPerRow, lineSpacing, voiceRowHeight<br/>plus pageSize and showBarNumbers NEW

    loop each control change
        User->>Panel: adjust a setting
        alt pageSize or showBarNumbers - task 5.5 NEW
            Panel->>Store: setScore - writes score.displaySettings
        else measuresPerRow - existing
            Panel->>Store: setScore - writes score.measuresPerRow on Score itself
        else fontSize or margins - existing
            Panel->>Store: setScore - writes score.displaySettings
        end
        Note over Store: one zundo entry per write - limit 100,<br/>no throttle. Pre-existing, accepted
        Store-->>Canvas: score changed
        Canvas->>Layout: computeLayout(score, pageWidthPx, undefined, viewMode)
        Layout-->>Canvas: repaginated LayoutPlan
        Canvas-->>User: canvas re-lays out - the editor IS the preview
    end
```

## 2. Printing — the current bug and the verified fix

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Toolbar as Toolbar<br/>[components/editor]
    participant TopBar as TopBar File menu<br/>[components/editor]
    participant App as App<br/>[src]
    participant Browser as Browser print pipeline
    participant Canvas as ScoreCanvas<br/>[src/components/editor]
    participant Layout as computeLayout<br/>[src/renderer]
    participant CSS as index.css @media print<br/>[src]
    participant Shell as App shell DOM<br/>[src/App.tsx]

    alt from the toolbar - task 5.6 NEW
        User->>Toolbar: click Print NEW
        Toolbar->>App: onExportPdf()
    else from the File menu - existing
        User->>TopBar: File - Export PDF
        TopBar->>App: onExportPdf()
    else Ctrl+P - browser native
        User->>Browser: Ctrl+P
    end

    App->>Browser: window.print()
    Note over App: no settings dialog is interposed -<br/>settings already applied to the visible score

    Browser->>Canvas: beforeprint / matchMedia("print")
    Note over Canvas: usePrintDetection - isPrinting true<br/>forces viewMode "page" and zoom 1
    Canvas->>Layout: computeLayout(score, pageWidthPx, undefined, "page")
    Layout-->>Canvas: paginated plan - 3 pages for DEMO_SCORE
    Canvas->>Browser: one svg per page + at-page size margin 0<br/>each .score-page carries break-after page

    Browser->>CSS: apply @media print

    rect rgb(255, 235, 235)
        Note over CSS,Shell: THE BUG - measured live
        CSS-->>Shell: current rules release only .score-canvas-container
        Note over Shell: that rule is inert - the container is flex 1 1 0 percent<br/>so its flex parent assigns the height regardless
        Shell-->>Browser: body.scrollHeight 720 - ONE viewport<br/>content is 3369 - only page 1 prints
    end

    rect rgb(235, 255, 235)
        Note over CSS,Shell: THE FIX - task 5.2, verified live 720 to 4803
        Shell->>Shell: stable class hooks added at App.tsx:772 and :816 NEW
        CSS-->>Shell: html body height auto overflow visible NEW
        CSS-->>Shell: app shell height auto display block overflow visible NEW
        CSS-->>Shell: editor row height auto display block overflow visible NEW
        CSS-->>Shell: .score-canvas-container flex none NEW
        Shell-->>Browser: all 3 pages laid out at y 337 1460 2583
    end

    CSS-->>Browser: hide header, panels, tooltips, .screen-only - existing
    CSS-->>Browser: hide toolbar CONTAINER, toasts, popovers,<br/>context menus, dialog overlay NEW - task 5.3
    CSS-->>Browser: hide the cursor group by CLASS NEW - task 5.4<br/>covers cursor + selection + active-part bar together
    CSS-->>Browser: hide the annotation drag ghost NEW - task 5.4
    CSS-->>Browser: delete the two dead rules - .score-cursor and<br/>the score-selection fill selector match nothing NEW

    Browser-->>User: print preview - all pages, score only
    User->>Browser: Save as PDF
    Browser-->>User: PDF file

    Note over Browser,User: ACCEPTED v1 LIMITATION - scale, paper choice and<br/>browser headers belong to this dialog, not the editor.<br/>Page assignment is structural, so a scale mismatch<br/>fragments visibly from page 1 rather than drifting
```

## Why this shape

`score.displaySettings.pageSize` is the single source of page geometry. The properties panel writes it, `computeLayout` consumes it, and the canvas the user has been editing is exactly what the print pipeline receives — no separate preview surface, no settings dialog, no second UI writing the same fields.

The only thing outside the editor's control is the browser's own print dialog. That is accepted for v1 and now stated as a requirement rather than left implied; removing it would mean generating the PDF directly, which is the v2 upgrade path the architecture note in §3.20 deliberately preserves.
