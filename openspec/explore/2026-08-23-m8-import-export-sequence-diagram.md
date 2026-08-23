# M8 Import / Export — Sequence Diagrams

**Status:** Reflects the decided design (Decisions 1–21 in the exploration doc). Not yet implemented.
**Last updated:** 2026-08-24 (decision 14 revised)

There is no HTTP layer — this is a client-only SPA — so "the final response to Client" is the store update plus canvas re-render the user actually observes.

**Change 1** = diagrams 1 and 2 (`.notangka` + PDF). **Change 2** = diagrams 3 and 4 (MusicXML).

## 1. `.notangka` save and open — change 1

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant TopBar as TopBar<br/>[components/editor]
    participant App as App<br/>[src]
    participant IO as notangka-file<br/>[src/io] (new)
    participant Schema as score-schema (zod)<br/>[src/io] (new)
    participant Migrate as migrations<br/>[src/io] (new)
    participant Store as useEditorStore<br/>[src/store]
    participant Canvas as ScoreCanvas<br/>[src/components/editor]
    participant Disk as Browser download / file input

    Note over User,Disk: Save — Ctrl+S or File > Save (always "Save As", decision 4)
    User->>TopBar: click Save
    TopBar->>App: onSaveFile()
    App->>Store: read score + exportPrefs
    Store-->>App: Score, ExportPrefs
    App->>IO: serializeNotangka(score, exportPrefs)
    IO->>IO: build envelope { format "notangka", version 1.1, score, exportPrefs, savedAt }
    IO-->>App: JSON string
    App->>Disk: anchor download as <currentFilename>.notangka
    Disk-->>User: file saved
    App->>Store: setUiState(isDirty false, currentFilename)
    Store-->>TopBar: filename without modified marker

    Note over User,Disk: Open — Ctrl+O or File > Open
    User->>TopBar: click Open...
    TopBar->>App: onOpenFile()
    App->>Store: read isDirty
    alt isDirty is true
        App-->>User: discard unsaved changes dialog
        User->>App: confirm
    end
    App->>Disk: file input accepting .notangka and .json
    Disk-->>App: File text
    App->>IO: parseNotangka(text)

    IO->>IO: JSON.parse
    alt not valid JSON
        IO-->>App: HardError "not a valid file"
        App-->>User: toast, score unchanged
    else parsed
        IO->>IO: disambiguate shape (decisions 4 and 12)
        alt envelope with format "notangka"
            IO->>IO: take envelope.score and envelope.exportPrefs
        else bare Score object
            IO->>IO: take as score, exportPrefs defaulted
        else localStorage dump { "not-angka-score-v1": "..." }
            IO->>IO: unwrap inner string, JSON.parse again
        else unrecognised
            IO-->>App: HardError "unrecognised file shape"
        end

        IO->>Migrate: migrate(raw, raw.version -> CURRENT_VERSION)
        Migrate->>Migrate: normalizeKeyChange pre-pass (legacy string keyChange)
        alt version newer than CURRENT_VERSION
            Migrate-->>IO: MigrationError
            IO-->>App: HardError "created with a newer version of the editor"
            App-->>User: toast, score unchanged
        else 1.0 -> 1.1 (additive only, no Migration object)
            Migrate->>Migrate: default pageSize and showBarNumbers from DEFAULT_DISPLAY_SETTINGS
            Migrate-->>IO: Score
        end

        IO->>Schema: parse(score)
        alt schema invalid
            Schema-->>IO: issues[]
            IO-->>App: { score, warnings }
            App-->>User: warning dialog listing bad fields, offer to load anyway (decision 9)
            User->>App: load anyway
        else valid
            Schema-->>IO: Score
            IO-->>App: { score }
        end

        App->>Store: setScore(score), setUiState(currentFilename, isDirty false)
        Store->>Store: debounced localStorage write (2s)
        Store-->>Canvas: score prop
        Canvas-->>User: score rendered
    end

    Note over Store: App start uses this same pipeline (decision 10) —<br/>loadScore() calls parseNotangka on the localStorage value
```

## 2. PDF export — change 1

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant TopBar as TopBar<br/>[components/editor]
    participant App as App<br/>[src]
    participant Dialog as PrintSettingsDialog<br/>[components/editor] (new)
    participant Store as useEditorStore<br/>[src/store]
    participant Canvas as ScoreCanvas<br/>[src/components/editor]
    participant Print as Browser Print API

    User->>TopBar: click Export PDF
    TopBar->>App: onExportPdf()
    App->>Store: setUiState(printSettingsDialogOpen true)
    Store-->>Dialog: open, seeded from score.displaySettings + score.measuresPerRow
    Dialog-->>User: page size, margins, font size, measures per row, bar numbers
    User->>Dialog: adjust settings
    Dialog->>Store: setScore(displaySettings with pageSize and showBarNumbers, measuresPerRow)
    Note right of Store: persisted into .notangka — MINOR bump 1.0 to 1.1 (decision 8)
    Store-->>Canvas: re-render with new settings (WYSIWYG, principle 4)
    Canvas-->>User: live preview of the print layout
    User->>Dialog: confirm Print
    Dialog->>App: onConfirm()
    App->>Print: window.print()
    Print->>Print: apply print stylesheet<br/>hide toolbar, panels, cursor and selection overlay<br/>set @page size and margins
    Print-->>User: system print dialog, save as PDF
```

## 3. MusicXML export — change 2

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant TopBar as TopBar<br/>[components/editor]
    participant App as App<br/>[src]
    participant Dialog as MusicXmlExportDialog<br/>[components/editor] (new)
    participant Exporter as musicxml-export<br/>[src/io/musicxml] (new)
    participant Pitch as pitch-resolver<br/>[src/io/musicxml] (new)
    participant Ticks as ticks accessors<br/>[src/model/accessors]
    participant Overline as overline grouping<br/>[src/renderer]
    participant Store as useEditorStore<br/>[src/store]
    participant Disk as Browser download

    User->>TopBar: File > Export MusicXML
    TopBar->>App: onExportMusicXml()
    App->>Store: read exportPrefs from the envelope state
    Store-->>Dialog: seed anchorOctave, per-part octave overrides, per-part clef
    Dialog-->>User: global anchor octave, per part octave and clef (decisions 1 and 17)
    User->>Dialog: adjust and confirm
    Dialog->>Store: setExportPrefs(prefs)
    Note right of Store: written into the .notangka envelope on next save (decision 6)<br/>so export to import round-trip is octave stable
    Dialog->>Exporter: exportMusicXml(score, prefs)

    Exporter->>Exporter: emit score-partwise version 4.0 (decision 5)
    Exporter->>Exporter: emit work, identification, defaults
    Exporter->>Exporter: emit credit blocks for title, composer, lyricist, footer (decision 16)
    Exporter->>Exporter: emit part-list from Score.parts

    loop for each Part
        Exporter->>Pitch: anchorFor(part, prefs)
        Pitch-->>Exporter: { tonicStep, tonicAlter, baseOctave, clef }
        loop for each Measure
            Exporter->>Exporter: emit attributes on change<br/>divisions 120, fifths, time, clef
            Exporter->>Exporter: emit print new-system when index is in lineBreaks
            Note right of Exporter: collapsed multi-rest expands to individual<br/>rest measures (spec decision 7.7)
            Exporter->>Ticks: noteTicks(note) for each note
            Ticks-->>Exporter: tick counts
            Exporter->>Exporter: group runs — head plus trailing dots (spec 4.4.1)
            alt run total matches a plain type
                Exporter->>Exporter: note with type, no dot
            else run total matches type times 1.5
                Exporter->>Exporter: note with type plus exactly one dot
            else would need two or more dots
                Exporter->>Exporter: tied chain instead (single-dot-max)
            end
            alt note is a tuplet member
                Exporter->>Exporter: duration verbatim (whole and half allowed)<br/>plus time-modification and tuplet
            end
            Exporter->>Overline: beam groups for this measure
            Overline-->>Exporter: begin / continue / end per note
            Exporter->>Exporter: notations — slur number and placement, tied, articulations, fermata
            Note right of Exporter: no bezier-x or bezier-y (decision 5)
            Exporter->>Exporter: lyric from LyricLine.syllables[noteId]
            Exporter->>Exporter: direction for annotations at this measure<br/>partId null routed to the first visible part
        end
    end
    Exporter-->>App: MusicXML 4.0 string
    App->>Disk: download <currentFilename>.musicxml
    Disk-->>User: file saved
```

## 4. MusicXML import — change 2

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant TopBar as TopBar<br/>[components/editor]
    participant App as App<br/>[src]
    participant Parser as fast-xml-parser<br/>[dependency] (new)
    participant Importer as musicxml-import<br/>[src/io/musicxml] (new)
    participant Pitch as pitch-resolver<br/>[src/io/musicxml] (new)
    participant Report as ConversionReportDialog<br/>[components/editor] (new)
    participant Store as useEditorStore<br/>[src/store]
    participant Canvas as ScoreCanvas<br/>[src/components/editor]

    User->>TopBar: File > Import MusicXML...
    TopBar->>App: onImportMusicXml()
    App->>Store: read isDirty
    alt isDirty is true
        App-->>User: discard unsaved changes dialog (decision 20)
        User->>App: confirm
    end
    App-->>User: file input accepting .xml and .musicxml
    Note over App: .mxl deferred to a future milestone (decision 15)
    User->>App: choose file
    App->>Parser: parse(xmlText)
    alt XML is unparseable
        Parser-->>App: error
        App-->>User: toast, score unchanged (only hard failure, decision 13)
    else parsed
        Parser-->>App: raw object tree
        App->>Importer: importMusicXml(tree)

        Importer->>Importer: read work-title, credit, identification, part-list
        alt more than 5 parts
            Importer->>Report: "parts 6+ dropped"
        end
        Importer->>Importer: read attributes — divisions, fifths, time
        Importer->>Importer: normalize divisions to 120 (decision 21)
        alt divisions not evenly divisible
            Importer->>Report: "durations rounded"
        end
        Importer->>Pitch: guessTonicMode(finalBassNote, keySignature)
        Pitch-->>Importer: suggested "do" or "la"
        Importer-->>User: key and tonic mode dialog — ALWAYS shown (decision 14)<br/>autofilled with detected key and suggested tonic mode
        Note right of Importer: heuristic autofills, it does not consent —<br/>import blocks until the user confirms
        User->>Importer: confirmed key and tonic mode
        Importer->>Pitch: inferReferenceOctave(part, all pitches)
        Pitch-->>Importer: baseOctave per part, stored as exportPrefs

        loop for each part / measure / note
            alt note has a chord element
                Importer->>Report: "chord collapsed to top note"
            end
            alt note is a grace note
                Importer->>Report: "grace note dropped"
            end
            alt duration is 64th or shorter
                Importer->>Report: "rounded up to 32nd"
            end
            Importer->>Pitch: toDegree(step, alter, octave, key, tonicMode, baseOctave)
            Pitch-->>Importer: { degree, octave, accidental }
            alt inside a tuplet
                Importer->>Importer: duration verbatim, populate Note.tuplet
            else whole or half outside a tuplet
                Importer->>Importer: expand to head quarter plus dot quarters (spec 4.4.1)
            else rest of whole or half
                Importer->>Importer: expand to a run of quarter rests, never dots
            end
            Importer->>Importer: fold tie start onto the predecessor's tied flag
            Importer->>Importer: collect slurs, lyrics, directions, articulations
            Importer->>Importer: print new-system to Score.lineBreaks
        end

        Importer-->>App: { score, exportPrefs, report }
        alt report has entries
            App->>Report: open modal (decision 19)
            Report-->>User: list of every lossy decision
            User->>Report: acknowledge
            Report->>App: final score
        end
        App->>Store: setScore(score), setExportPrefs, setUiState(isDirty true)
        Store-->>Canvas: score prop
        Canvas-->>User: imported score rendered
    end
```
