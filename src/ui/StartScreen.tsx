interface Props {
  onBrief: () => void;
  onManual: () => void;
  onBb103: () => void;
  onRevit: () => void;
  onOpen: () => void;
}

/** First screen for an empty project: the four ways spaces come in (Q7), plus opening a saved project. */
export function StartScreen({ onBrief, onManual, onBb103, onRevit, onOpen }: Props) {
  return (
    <div className="start">
      <h1>Start with the spaces</h1>
      <p className="lead">
        Everything else (the adjacency matrix, bubbles, stacking, block plan and axon) is built on a list of spaces.
        Files you open stay on this computer; anything the tool makes is a download.
      </p>
      <div className="starts">
        <button onClick={onBrief}>
          <span className="tile">B</span>
          <span><b>Bring in an HM Brief</b><small>An *HM-Brief-Bnn.xlsx file from the Accommodation workflow. The brief stays in charge of names and areas; bring in a new revision whenever it changes.</small></span>
        </button>
        <button onClick={onManual}>
          <span className="tile">+</span>
          <span><b>Type spaces in</b><small>For Stages 0–1, before there's a brief. Name, department, quantity and area per line.</small></span>
        </button>
        <button onClick={onBb103}>
          <span className="tile">103</span>
          <span><b>Generate from BB103</b><small>Primary or secondary, from forms of entry or pupil places. Areas from the BB103 formulas, rooms from DfE's 2026 model schedules (England).</small></span>
        </button>
        <button onClick={onRevit}>
          <span className="tile">R</span>
          <span><b>Rooms from Revit</b><small>Existing rooms from a survey model: the Rooms to Adjacency button in the Accommodation panel, or a room schedule exported from Revit as .csv or .txt. For refurbishments and extensions.</small></span>
        </button>
      </div>
      <p style={{ marginTop: 20 }}><button className="btn" onClick={onOpen}>Open a saved project…</button></p>
    </div>
  );
}
