# Sequence: .mxl import and export (proposed)

```mermaid
sequenceDiagram
    autonumber
    actor Client as User
    participant App as App.tsx<br/>[src shell]
    participant Read as readMusicXml<br/>[src/io/musicxml/import/read.ts]
    participant Mxl as unpackMxl / packMxl<br/>[src/io/musicxml/mxl.ts - new]
    participant Zip as fflate<br/>[npm dependency - new]
    participant Scan as scanMusicXml + dialog + build<br/>[src/io/musicxml/import]
    participant Export as serializeMusicXml<br/>[src/io/musicxml/export.ts]

    Note over Client,Export: Import
    Client->>App: File - Import MusicXML - pick .mxl or .musicxml
    App->>Read: readMusicXml(bytes)
    alt bytes start with PK 03 04 (zip)
        Read->>Mxl: unpackMxl(bytes)
        Mxl->>Zip: unzipSync(bytes, filter rejects entry over 50 MB uncompressed)
        Zip-->>Mxl: entries
        Mxl->>Mxl: read META-INF/container.xml - first rootfile that is MusicXML or untyped
        alt container or rootfile missing or too large
            Mxl-->>Read: throw broken-archive
            Read-->>App: MusicXmlImportError
            App-->>Client: error toast - nothing changes
        else ok
            Mxl-->>Read: score XML text
        end
    else plain XML
        Read->>Read: UTF-8 decode
    end
    Read->>Read: validate + parse - score-partwise check
    Read-->>App: XmlElement
    App->>Scan: scan - dialog - build (unchanged)
    Scan-->>App: score + exportPrefs + report
    App-->>Client: score replaced - report or toast

    Note over Client,Export: Export
    Client->>App: File - Export MusicXML - format .mxl by default - Export
    App->>Export: serializeMusicXml(score, prefs, includedPartIds)
    Export-->>App: xml string
    alt format is .mxl
        App->>Mxl: packMxl(xml)
        Mxl->>Zip: zipSync(mimetype stored + container.xml + score.musicxml, fixed mtime)
        Zip-->>Mxl: bytes
        Mxl-->>App: Uint8Array
        App-->>Client: download title.mxl
    else format is .musicxml
        App-->>Client: download title.musicxml
    end
```
