# Sequence Diagram: MusicXML Import / Export (proposed)

Status: draft, updated 2026-11-18 — export ships first (change 2a), import second (2b). Part mapping = option B, octave = C4 default + manual per-part offset.

## Export

```mermaid
sequenceDiagram
    autonumber
    actor Client as User
    participant TopBar as TopBar<br/>[components/editor/top-bar.tsx]
    participant App as App shell<br/>[src/App.tsx]
    participant Dialog as MusicXmlExportDialog<br/>[components/editor]
    participant Store as useEditorStore<br/>[src/store]
    participant Serializer as serializeMusicXml<br/>[src/io/musicxml-export.ts]
    participant Browser as Browser download<br/>[a download]

    Client->>TopBar: File > Export MusicXML
    TopBar->>App: onExportMusicXml()
    App->>Store: read score + exportPrefs
    Store-->>App: score, exportPrefs (per-part octave offset, clef)
    App->>Dialog: open(prefill from exportPrefs)
    Client->>Dialog: set octave offset per part (T and B by hand) and clef
    Dialog-->>App: chosen prefs
    App->>Store: setExportPrefs(chosen prefs)
    App->>Serializer: serializeMusicXml(score, prefs)
    Note over Serializer: degree + key + base octave + part shift -> step/alter/octave<br/>alter per note, no carry<br/>divisions = one per part, lcm(120, tuplet sizes in part)<br/>printed accidental marks by Western bar rules<br/>dot runs -> single-dot-max collapse (4.4.1)<br/>divisi -> chord notes<br/>measureProperties -> attributes, barline, repeat, ending<br/>annotations -> dynamics, wedge, segno, coda, words, rehearsal<br/>chords -> harmony, root + bass parsed, rest in kind text
    Serializer-->>App: XML string (version 4.0)
    App->>Browser: downloadTextFile(title.musicxml)
    Browser-->>Client: file saved
```

## Import

```mermaid
sequenceDiagram
    autonumber
    actor Client as User
    participant TopBar as TopBar<br/>[components/editor/top-bar.tsx]
    participant App as App shell<br/>[src/App.tsx]
    participant Guard as Unsaved-changes prompt<br/>[src/App.tsx]
    participant Parser as parseMusicXml<br/>[src/io/musicxml-import.ts]
    participant KeyDialog as Key and parts dialog<br/>[components/editor]
    participant Converter as toScore<br/>[src/io/musicxml-import.ts]
    participant Schema as scoreSchema<br/>[src/io/score-schema.ts]
    participant Report as ConversionReportDialog<br/>[components/editor]
    participant Store as useEditorStore<br/>[src/store]

    Client->>TopBar: File > Import MusicXML
    TopBar->>App: onImportMusicXml()
    alt score is dirty
        App->>Guard: confirm discard
        Guard-->>App: proceed or cancel
    end
    Client->>App: pick .musicxml / .xml file (no .mxl)
    App->>Parser: parseMusicXml(text) via fast-xml-parser
    alt not XML or not score-partwise
        Parser-->>App: hard failure
        App-->>Client: error toast, score unchanged
    else parsed
        Parser-->>App: raw tree + detected key (fifths) + guessed tonic + (part, staff, voice) candidates
        App->>KeyDialog: open(prefill key, tonic, inventory)
        Note over KeyDialog: always shown (A14)<br/>each (part, staff, voice) = checkbox + name, max 10<br/>octave offset per part, set by hand<br/>flags notes beyond 4 dots at the chosen offset
        Client->>KeyDialog: confirm key, tonic, parts, offsets
        KeyDialog-->>App: import options
        App->>Converter: toScore(tree, options)
        Note over Converter: durations from type, dot, time-modification<br/>divisions only to place backup, forward, offsets<br/>pitch -> degree + octave + accidental from alter vs key scale<br/>half/whole/dotted -> note + dot runs (4.4.1)<br/>lossy choices -> report entries
        Converter-->>App: Score + report entries
        App->>Schema: validate(score)
        Schema-->>App: ok or issues
        App->>Store: setScore(score), setExportPrefs(offsets chosen on import)
        App->>Report: open(report entries)
        Report-->>Client: conversion report
    end
```
