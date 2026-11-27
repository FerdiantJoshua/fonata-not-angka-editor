# Sequence Diagram: Extract Divisi (proposed)
Last updated: 2026-11-27

```mermaid
sequenceDiagram
    autonumber
    actor Client as User
    participant Panel as VoicePanel more-options menu<br/>[components/editor]
    participant Dialog as ExtractDivisiDialog<br/>[components/editor]
    participant Store as useEditorStore<br/>[src/store]
    participant Mut as extractLastDivisi<br/>[src/model/mutations/divisi.ts]

    Client->>Panel: open Soprano menu and pick Extract divisi
    Panel->>Dialog: open(sourcePartId)
    Dialog->>Mut: planExtraction(score, sourcePartId, targetPartId)<br/>pure preview, no write
    Mut-->>Dialog: { movable: events, skipped: events with bar numbers }
    Dialog-->>Client: target picker + preview counts<br/>e.g. 61 to move, 3 skipped in bars 90, 94
    Client->>Dialog: pick Alto and confirm
    Dialog->>Store: applyExtraction(sourcePartId, targetPartId)
    Store->>Mut: extractLastDivisi(score, sourcePartId, targetPartId)
    loop each split host note in source part
        Mut->>Mut: event span = host note + its sustain dots<br/>may cross a barline
        alt target span is all rests
            Mut->>Mut: write last line as target main pitch<br/>copy source rhythm (note + dots, tuplet)
            Mut->>Mut: remove last line from source host<br/>delete divisi field when empty
        else target span has any note or dot
            Mut->>Mut: skip and record bar number
        end
    end
    Mut-->>Store: { score, moved, skipped }
    Store->>Store: one set() so zundo records one undo step
    Store-->>Client: toast Moved 61 pitches to Alto. 3 skipped in bars 90, 94
```

## Post-import hint

```mermaid
sequenceDiagram
    autonumber
    actor Client as User
    participant App as App import handler<br/>[src/App.tsx]
    participant Build as buildScoreFromMusicXml<br/>[src/io/musicxml/import]
    participant Detect as detectDivisiSplitCandidates<br/>[src/model/accessors]
    participant Report as ConversionReportDialog<br/>[components/editor]
    participant Hint as DivisiSplitHintDialog<br/>[components/editor]
    participant Dialog as ExtractDivisiDialog<br/>[components/editor]

    Client->>App: File then Import MusicXML and confirm choices
    App->>Build: build(scan, choices)
    Build-->>App: { score, report }
    App->>Detect: detect(score)
    Detect-->>App: pairs e.g. S to A and T to B
    alt report has lines
        App-->>Client: show ConversionReportDialog
        Client->>Report: close
    end
    alt at least one pair found
        App-->>Client: show hint listing pairs plus menu path
        alt user clicks Extract now
            Client->>Hint: Extract now
            Hint->>Dialog: open pre-filled with first pair
            Dialog-->>Client: preview counts then confirm as in main flow
        else user clicks Not now
            Client->>Hint: Not now
            Hint-->>Client: close and nothing changes
        end
    end
```
