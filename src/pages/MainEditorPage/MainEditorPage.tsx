import { Row, Col } from "react-bootstrap"
import { useRef, useEffect, useState } from "react"

import PageWithMainNavbar from "components/PageWithMainNavbar";
import useWindowSize from "pages/MainEditorPage/hooks/useWindowSize";
import { Bar, NoteContainer, Note, ContainerType, NoteSize, NoteDuration } from "models/Notes";
import "./MainEditorPage.css";

// Define initial music score data
const initialMusicScore = [
  { numberOfBeats: 4,
    noteSize: NoteSize.FOURTH,
    beats: [
      {type: ContainerType.TERMINAL, value: {duration: NoteDuration.CROTCHET, value: 5 } as Note} as NoteContainer,
      {type: ContainerType.CONTAINER, value: [
        {type: ContainerType.TERMINAL, value: {duration: NoteDuration.QUAVER, value: 3 } as Note} as NoteContainer,
        {type: ContainerType.TERMINAL, value: {duration: NoteDuration.QUAVER, value: 4 } as Note} as NoteContainer,
      ]},
      {type: ContainerType.TERMINAL, value: {duration: NoteDuration.CROTCHET, value: 5 } as Note} as NoteContainer,
      {type: ContainerType.CONTAINER, value: [
        {type: ContainerType.TERMINAL, value: {duration: NoteDuration.QUAVER, value: 3 } as Note} as NoteContainer,
        {type: ContainerType.TERMINAL, value: {duration: NoteDuration.QUAVER, value: 1 } as Note} as NoteContainer,
      ]},
    ]
  } as Bar,
  { numberOfBeats: 4,
    noteSize: NoteSize.FOURTH,
    beats: [
      {type: ContainerType.TERMINAL, value: {duration: NoteDuration.CROTCHET, value: 2 } as Note} as NoteContainer,
      {type: ContainerType.CONTAINER, value: [
        {type: ContainerType.TERMINAL, value: {duration: NoteDuration.QUAVER, value: 3 } as Note} as NoteContainer,
        {type: ContainerType.TERMINAL, value: {duration: NoteDuration.QUAVER, value: 4 } as Note} as NoteContainer,
      ]},
      {type: ContainerType.TERMINAL, value: {duration: NoteDuration.CROTCHET, value: 3 } as Note} as NoteContainer,
      {type: ContainerType.TERMINAL, value: {duration: NoteDuration.CROTCHET, value: 1 } as Note} as NoteContainer,
    ]
  } as Bar,
];

function iterateContainer(result: string[], container: NoteContainer) {
  if (container.type === ContainerType.TERMINAL){
    let note = container.value as Note
    if (note.duration === NoteDuration.QUAVER){
      result.push(note.value + "^ ")
    } else {
      result.push(note.value + " ")
    }
  } else if (container.type === ContainerType.CONTAINER){
    let childContainers = container.value as NoteContainer[]
    for(let childContainer of childContainers){
      iterateContainer(result, childContainer);
    }
  }
}

function MainEditorPage() {
  const [canvasHeight, setCanvasHeight] = useState<number>(500);
  const [windowWidth, windowHeight] = useWindowSize();

  const navbar = document.querySelector("#navbar-main");
  const navbarHeight = navbar?.clientHeight || 0;

  const refCanvas = useRef<HTMLDivElement>(null);

  const canvasStyle = {
    marginLeft: "auto",
    marginRight: "auto",
    padding: "1vw",
    width: "800px",
    height: canvasHeight,
  };

  // State for storing music score data
  const [musicScore, setMusicScore] = useState(initialMusicScore);
  // State for storing the score metadata
  const [metadata, setMetadata] = useState({
    title: "Title",
    subtitle: "Subtitle",
    composer: "Composer",
    arranger: "Arranger"
  });

  const [output, setOutput] = useState("");

  useEffect(() => {
    const currentCanvas = refCanvas?.current
    const canvasHorizontalScrollbarHeight = !currentCanvas ? 0 : currentCanvas.offsetHeight - currentCanvas.clientHeight;
    console.log("windowHeight height", windowHeight);
    console.log("navbarHeight height", navbarHeight);
    console.log("scrollbar height", canvasHorizontalScrollbarHeight);
    setCanvasHeight(windowHeight-navbarHeight-canvasHorizontalScrollbarHeight);
    
  }, [windowHeight, navbarHeight]);

  useEffect(() => {
    console.log(JSON.stringify(musicScore, null, 2));
    let result = [];
    for(let bar of musicScore){
      result.push("| ")
      for (let container of bar.beats){
        iterateContainer(result, container);
      }
    }
    result.push("|")
   setOutput(result.join(" "));
  }, [musicScore])

  return (
    <PageWithMainNavbar>
      <div id="canvas-wrapper" ref={refCanvas}>
        <div id="canvas" style={canvasStyle}>
          <Row id="editor-title">
            <Col xs={12}>
              <div className="d-flex justify-content-center"><input type="text" id="title" value={ metadata.title } style={{ textAlign: "center" }}></input></div>
              <div className="d-flex justify-content-center"><input type="text" id="subtitle" value={ metadata.subtitle } style={{ textAlign: "center" }}></input></div>
            </Col>
          </Row>

          <Row id="editor-title-metadata">
            <Col xs={6}>
              <div className="d-flex justify-content-start textbox-metadata"><input type="text" id="metadata-left-1" value={ metadata.composer }></input></div>
              <div className="d-flex justify-content-start textbox-metadata"><input type="text" id="metadata-left-2" value={ metadata.composer }></input></div>
            </Col>
            <Col xs={6}>
              <div className="d-flex justify-content-end textbox-metadata"><input type="text" id="metadata-right-1" value={ metadata.arranger } style={{ textAlign: "right" }}></input></div>
              <div className="d-flex justify-content-end textbox-metadata"><input type="text" id="metadata-right-2" value={ metadata.arranger } style={{ textAlign: "right" }}></input></div>
            </Col>
          </Row>

          <Row>
            <Col xs={12}>
              <textarea></textarea>
              <br/>
              <p>Hello world!</p>
              <br/>
              {output}
            </Col>
          </Row>
        </div>
      </div>
    </PageWithMainNavbar>
  );
}

export default MainEditorPage;
