import { AVOID_MIN_GAP, ESSENTIAL_MAX_GAP } from '../model/bubbles';

/**
 * Help for the adjacency matrix: a short guide (opened from the toolbar) and a getting-started card shown while the
 * matrix is empty.
 */

/** A four-row half-matrix with one cell's guide lines drawn, to show how a diamond joins two rows. */
function Example() {
  const H = 34, LW = 150;
  const rows = ['Kitchen', 'Dining', 'Hall', 'Library'];
  const rated: Record<string, 'E' | 'D' | 'A'> = { '0|1': 'E', '1|2': 'D', '0|3': 'A', '2|3': 'D' };
  const at = (i: number, j: number) => ({ cx: LW + (j - i) * (H / 2), cy: (i + j) * (H / 2) + H / 2 });
  const hi = [0, 3];
  const { cx, cy } = at(hi[0], hi[1]);
  const d = H / 2 - 0.8;
  return (
    <svg className="matrix example" width={LW + 3 * (H / 2) + H + 150} height={rows.length * H + 8} aria-label="Example: the Kitchen and Library rows meet at an Avoid diamond">
      {rows.map((r, i) => (
        <g key={r} transform={`translate(0 ${i * H})`} className={`row dept${hi.includes(i) ? ' hot' : ''}`}>
          <rect className="rowbg" x={0} y={0} width={LW} height={H} />
          <text className="lbl" x={10} y={H / 2 + 4}>{r}</text>
        </g>
      ))}
      {rows.map((_, i) => rows.map((__, j) => {
        if (j <= i) return null;
        const c = at(i, j);
        const r = rated[`${i}|${j}`];
        return (
          <g key={`${i}-${j}`} className={`cell ${r ? `set r${r}` : 'empty'}`}>
            <polygon points={`${c.cx},${c.cy - d} ${c.cx + d},${c.cy} ${c.cx},${c.cy + d} ${c.cx - d},${c.cy}`} />
            {r && <text x={c.cx} y={c.cy + 4} textAnchor="middle">{r}</text>}
          </g>
        );
      }))}
      <g className="follow">
        <line x1={LW} y1={hi[0] * H + H / 2} x2={cx - d / 2} y2={cy - d / 2} />
        <line x1={LW} y1={hi[1] * H + H / 2} x2={cx - d / 2} y2={cy + d / 2} />
      </g>
      <text className="callout" x={cx + d + 10} y={cy + 4}>Kitchen ↔ Library: Avoid</text>
    </svg>
  );
}

export function MatrixGuide({ onClose }: { onClose: () => void }) {
  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog wide guide" role="dialog" aria-labelledby="guide-title" onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
        <header>
          <h2 id="guide-title">How to use the adjacency matrix</h2>
          <p>The matrix records which parts of the brief need to be next to each other, and which should be kept apart.</p>
        </header>
        <div className="content">
          <section>
            <h4>1. Read it: every diamond is a pair</h4>
            <p>Each department (or room) has a row. A diamond is where two rows meet: follow its two diagonal lines back
              up to the left to find the two names. Point at any diamond and the matrix draws those lines and names the pair
              above it.</p>
            <Example />
          </section>

          <section>
            <h4>2. Rate the pairs that matter</h4>
            <ul className="ratings">
              <li><i className="key rE">E</i><span><b>Essential</b>: must be next to each other, sharing a wall or a door. Kitchen and dining. The bubble diagram and block plan flag an Essential pair more than {ESSENTIAL_MAX_GAP} m apart.</span></li>
              <li><i className="key rD">D</i><span><b>Desirable</b>: better close, but not critical. Pulls the two together gently; never flagged.</span></li>
              <li><i className="key rA">A</i><span><b>Avoid</b>: keep apart (noise, smells, safeguarding). Kitchen and library. Flagged when closer than {AVOID_MIN_GAP} m.</span></li>
              <li><i className="key">·</i><span><b>Blank</b>: no requirement. Most pairs should stay blank; keep Essential for the few that really must touch.</span></li>
            </ul>
            <p><b>Click a diamond</b> to step through Essential → Desirable → Avoid → blank. Shift-click or right-click steps
              back. Or click it once and use the buttons in <i>Selected pair</i> on the left, which also shows where a
              rating came from.</p>
          </section>

          <section>
            <h4>3. Go down to rooms when you need to</h4>
            <p>Click a department’s name (▸) to open it into its rooms, then rate one room against another room or a whole
              department, for example Reception classrooms Essential to Nursery. <i>Expand all</i> and <i>Collapse all</i> do
              every department at once. When a department is closed, its rooms’ ratings show on its row as outlined letters;
              a red corner means one of them is Avoid.</p>
          </section>

          <section>
            <h4>4. A quick way to start</h4>
            <ol>
              <li><b>Presets</b> (left): <i>DfE draft: primary</i> or <i>secondary</i> fills in department ratings from DfE
                guidance. Check them: some are our reading of the guidance, marked as inference.</li>
              <li><b>Suggestions</b> (left, when the HM Brief has adjacency notes): turns the client’s wording into ratings to
                accept or dismiss.</li>
              <li>Add the handful of room-level pairs that matter.</li>
              <li>Open <b>Bubbles</b> to see the result. Essential and Desirable pairs pull together and Avoid pairs push apart;
                come back here and adjust.</li>
            </ol>
          </section>
        </div>
        <footer>
          <button className="btn primary" onClick={onClose}>Got it</button>
        </footer>
      </div>
    </div>
  );
}

/** Shown above an empty matrix. */
export function MatrixStart({ onGuide }: { onGuide: () => void }) {
  return (
    <div className="tip matrix-start">
      <b>New to the matrix?</b> Each diamond is one pair of departments: point at it to see which two. Click it to rate
      the pair Essential, Desirable or Avoid. The quickest start is a DfE preset in <i>Presets</i> on the left.
      {' '}<button className="btn small" onClick={onGuide}>How to use the matrix</button>
    </div>
  );
}
