# Sequence diagrams: Anacrusis

Companion to [2026-11-11-anacrusis.md](2026-11-11-anacrusis.md). Flows use the decided Option B (`MeasureProperty.partialLength`) — not built yet. "Client" = the user. The final response is the re-rendered SVG.

## A. Toggling the pickup

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant Panel as Score panel or New Score dialog<br/>[components/editor]
    participant App as App handlers<br/>[src/App]
    participant Mut as setAnacrusis (new)<br/>[src/model/mutations/anacrusis]
    participant Fact as greedyFill and makeRest<br/>[src/model/accessors/note-factory]
    participant Store as useEditorStore<br/>[src/store]
    participant Canvas as ScoreCanvas + layout<br/>[src/renderer]

    Client->>Panel: pickup on, length 2 beats
    Panel->>App: onAnacrusisChange(length 2/4)
    App->>Mut: setAnacrusis(score, 2/4)
    alt fewer than 2 bars or length not inside the bar
        Mut-->>App: rejected with reason
        App-->>Client: toast, nothing changed
    else trimmed region holds notes or a tuplet crosses the cut
        Mut-->>App: rejected with bar and beats to clear
        App-->>Client: toast, nothing changed
    else turning on or changing L
        Mut->>Fact: every part, resize bar 0 to L at its start
        Mut->>Fact: every part, resize last bar to full minus L at its end
        Fact-->>Mut: rests added or dropped to hit each target
        Mut->>Mut: partialLength L on bar 0 and full minus L on last bar
        Mut-->>App: new score
    else turning off
        Mut->>Fact: resize bar 0 to full by prepending rests
        Mut->>Fact: resize last bar to full by appending rests, only if it has partialLength
        Fact-->>Mut: rest notes
        Mut->>Mut: clear partialLength on both bars
        Mut-->>App: new score
    end
    App->>Store: setScore (one undo step)
    Store-->>Canvas: new score
    Canvas-->>Client: re-rendered SVG
```

## B. Rendering and validation with a pickup

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant Layout as computeLayout<br/>[src/renderer/layout]
    participant Acc as expectedMeasureTicks and displayBarNumber (new)<br/>[src/model/accessors]
    participant Beam as overline-renderer<br/>[src/renderer]
    participant Bar as barline-renderer<br/>[src/renderer]

    Client->>Layout: score with pickup on
    loop each bar
        Layout->>Acc: expectedMeasureTicks(score, i, division)
        Acc-->>Layout: partialLength ticks or time-signature ticks
        Layout->>Layout: flag only if actual ticks differ (pickup and closing bar pass)
    end
    Layout-->>Beam: bar 0 notes
    Beam->>Beam: beat grouping counted from bar end for bar 0
    Layout-->>Bar: rows
    Bar->>Acc: displayBarNumber(score, firstMeasureOfRow)
    alt pickup on
        Acc-->>Bar: index (row 0 shows 0)
    else pickup off
        Acc-->>Bar: index plus 1
    end
    Bar->>Bar: draw the box as today
    Bar-->>Client: score numbered from 0 with no yellow boxes on the two partial bars
```

## C. Typing into the pickup (no engine change)

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant Keys as handleNoteEntryModeKey<br/>[src/hooks/useKeyboardHandler]
    participant Entry as placeSequence and buildConsumeChain<br/>[src/model/mutations/entry]
    participant Store as useEditorStore<br/>[src/store]
    participant Canvas as ScoreCanvas<br/>[src/renderer]

    Client->>Keys: digit in input mode at bar 0
    Keys->>Entry: insertNoteAtCursor
    Entry->>Entry: consume existing rests, bar 0 only holds 2 beats of them
    Entry->>Entry: overflow continues into bar 1 as today
    Entry-->>Keys: score + new cursor
    Keys->>Store: setScore
    Store-->>Canvas: new score
    Canvas-->>Client: note placed, pickup still 2 beats
```
