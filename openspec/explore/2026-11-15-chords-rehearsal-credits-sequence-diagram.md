# Sequence diagram: Chord Mode entry (proposed)

Draft. Assumes anchor option D (`Score.chords[]` keyed by `measureIndex + tickOffset`) and the shared cursor plus chordTickOffset. All ticks in this diagram are in the fixed chord unit (CHORD_TICKS_PER_QUARTER, derived from DEFAULT_DIVISION and the tuplet bounds 2 to 11). Updated as decisions land.

```mermaid
sequenceDiagram
    autonumber
    actor Client as User<br/>(keyboard)
    participant Keys as useKeyboardHandler<br/>[src/hooks]
    participant Store as useEditorStore<br/>[src/store]
    participant Mut as chords mutations (new)<br/>[src/model/mutations]
    participant Slots as score-wide slot stepper (new)<br/>[src/model/mutations/navigation]
    participant Layout as computeLayout Pass 1<br/>[src/renderer/layout]
    participant Canvas as ScoreCanvas + chord pass (new)<br/>[src/components/editor + src/renderer]

    Client->>Keys: Ctrl+Alt+C
    Keys->>Store: enterMode chord, chordTickOffset = start tick of note under cursor
    Store-->>Keys: editorState with chordTickOffset and chordDraft of that slot
    Client->>Keys: printable keys incl. - and _ e.g. "C/E" or "Am7-5"
    Keys->>Store: append to chordDraft (not in score yet)
    Client->>Keys: Space
    Keys->>Mut: setChord(score, measureIndex, tickOffset, draft)
    alt draft is empty
        Mut-->>Keys: score with chord removed at that tick
    else draft has text
        Mut-->>Keys: score with chord upserted at that tick
    end
    Keys->>Slots: next tick in union of all visible parts onsets
    alt last tick of the measure
        Slots-->>Keys: first tick of the next measure
    else more ticks in this measure
        Slots-->>Keys: next tick in this measure
    end
    Keys->>Store: setScore (one undo step) + new chordTickOffset + cursorPosition on active part note sounding at that tick + draft of next slot
    Store->>Layout: score changed
    Layout->>Layout: convert chord ticks to each measure division<br/>layoutTick = chordTick / (CHORD_TICKS_PER_QUARTER / division)
    alt displaySettings.showChords is true
        Layout-->>Canvas: plan with chord band in the top part band stack, slots = note starts plus chord ticks, slot width includes chord text
    else chords hidden
        Layout-->>Canvas: plan with no chord band
    end
    Canvas-->>Client: SVG with chord line below system annotations, above top part annotations
```

# Sequence diagram: adding a rehearsal mark (proposed)

```mermaid
sequenceDiagram
    autonumber
    actor Client as User
    participant UI as annotation input (TBD)<br/>[components/editor]
    participant Mut as annotations mutations<br/>[src/model/mutations/annotations]
    participant Layout as computeLayout Pass 1<br/>[src/renderer/layout]
    participant Canvas as annotation-renderer Pass 11<br/>[src/renderer]

    Client->>UI: add rehearsal mark on measure N
    UI->>Mut: suggestRehearsalText(score, N)
    alt earlier mark is a letter
        Mut-->>UI: next letter e.g. B after A
    else earlier mark is a number
        Mut-->>UI: number plus 1
    else no earlier mark
        Mut-->>UI: A
    end
    Client->>UI: confirm or edit text (max 4 chars)
    UI->>Mut: addAnnotation type rehearsal, partId null, noteId null, measureIndex N
    Mut-->>UI: score updated
    UI->>Layout: score changed
    Layout-->>Canvas: rehearsal band at top of band stack
    Canvas-->>Client: boxed mark right of measure N left barline
```
