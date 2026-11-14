# Sequence diagrams: Polish, mobile & deploy batch

Companion to [2026-11-14-polish-mobile-deploy-batch.md](2026-11-14-polish-mobile-deploy-batch.md). These describe the **proposed** flows, not current behaviour, unless marked "today".

## Item 3: localStorage recovery on load

```mermaid
sequenceDiagram
    autonumber
    actor Client as User<br/>(browser)
    participant Store as useEditorStore<br/>[src/store]
    participant IO as parseNotangka<br/>[src/io]
    participant LS as localStorage<br/>[browser]
    participant App as App + RecoveryDialog<br/>[src/App.tsx]

    Client->>Store: open page (module init)
    Store->>LS: getItem(LOCALSTORAGE_KEY)
    LS-->>Store: raw string or null
    alt no saved score
        Store-->>App: score = DEMO_SCORE, recovery = null
        App-->>Client: editor with demo score
    else saved score exists
        Store->>IO: parseNotangka(raw)
        alt success
            IO-->>Store: kind success
            Store-->>App: score, recovery = null
            App-->>Client: editor with saved score
        else soft-failure or hard-failure
            IO-->>Store: kind soft-failure (score, issues) or hard-failure (message)
            Store->>LS: setItem(KEY-recovery, raw)
            Store->>Store: recoveryPending = true (autosave paused)
            Store-->>App: score = partial score or DEMO_SCORE, recovery = kind, reason, raw
            App-->>Client: blocking dialog - Download raw data / Start a new score / Keep editing (soft only)
            opt Download raw data
                Client->>App: click Download raw data
                App-->>Client: file fonata-recovery-timestamp.json (dialog stays open)
            end
            alt Start a new score
                Client->>App: click Start a new score
                App->>Store: setScore(new score), recoveryPending = false
                Store->>LS: autosave resumes (debounced write)
                App-->>Client: editor with empty new score (backup key kept)
            else Keep editing (soft-failure only)
                Client->>App: click Keep editing
                App->>Store: recoveryPending = false
                Store->>LS: autosave resumes
                App-->>Client: editor with partly valid score
            end
        end
    end
```

Today (for contrast): a hard failure returns `DEMO_SCORE` with no message. The next store change starts the 2s autosave, which overwrites the raw data.

## Item 8: unsaved-changes guard

```mermaid
sequenceDiagram
    autonumber
    actor Client as User<br/>(browser)
    participant Store as useEditorStore<br/>[src/store]
    participant Guard as beforeunload guard<br/>[src/App.tsx or hook]
    participant Browser as Browser chrome<br/>[window]

    Client->>Store: edit score
    Store->>Store: setScore - isDirty = true
    Store-->>Guard: isDirty changed to true
    Guard->>Browser: addEventListener beforeunload
    Client->>Browser: close tab or quit browser
    Browser->>Guard: beforeunload event
    Guard->>Browser: event.preventDefault()
    alt user confirms leave
        Browser-->>Client: tab closes
    else user cancels
        Browser-->>Client: stays on the editor
    end
    Client->>Store: Save file (Ctrl+S)
    Store->>Store: isDirty = false
    Store-->>Guard: isDirty changed to false
    Guard->>Browser: removeEventListener beforeunload
    Browser-->>Client: later close happens with no prompt
```

## Item 9: PDF filename from the score title

```mermaid
sequenceDiagram
    autonumber
    actor Client as User<br/>(browser)
    participant App as App / TopBar<br/>[src/App.tsx]
    participant Hook as print title hook<br/>[src/hooks]
    participant Doc as document.title<br/>[browser DOM]
    participant Print as Print dialog<br/>[browser]

    alt Export PDF button
        Client->>App: click Export PDF
        App->>Print: window.print()
    else Ctrl+P
        Client->>Print: Ctrl+P
    end
    Print->>Hook: beforeprint event
    Hook->>Doc: save previous title (Fonata)
    Hook->>Doc: set title = score.title or Fonata if empty
    Print-->>Client: print dialog - suggested file name is the score title + .pdf
    Client->>Print: save or cancel
    Print->>Hook: afterprint event
    Hook->>Doc: restore previous title
    Doc-->>Client: tab title back to Fonata
```
