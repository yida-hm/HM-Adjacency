import { useMemo, useState, type Dispatch, type MouseEvent, type ReactNode } from 'react';
import {
  deptRef, endLabel, findRating, isDeptRef, isSelfPair, nextRating, orphanedAdjacencies, ordered, RATING_LABEL, RATINGS,
  refId, spaceIndex, spaceRef,
} from '../model/adjacency';
import { deptKey, lineArea, splitDeptKey } from '../model/project';
import type { Adjacency, EndRef, Project, Rating } from '../model/types';
import type { Action } from '../state/store';
import { MatrixGuide, MatrixStart } from './MatrixGuide';

/** The half-matrix (Q36): departments by default, expand one to rate its spaces; click a cell to cycle its rating. */

const H = 26; // row height; a cell is a diamond with this diagonal
const LABEL_W = 320;
const m2 = (n: number) => Math.round(n).toLocaleString('en-GB');

interface Row {
  ref: EndRef;
  dept: string;
  isDept: boolean;
  expanded: boolean;
  label: string;
  /** Area, shown at the right of the label. */
  sub: string;
  /** Tooltip detail. */
  detail: string;
  colour: string;
}

interface Cell {
  explicit?: Adjacency;
  /** Links between spaces folded into a collapsed department on either side. */
  rolled: Adjacency[];
  self: boolean;
  /** A space-level rating that overrides a different department-level rating (Q17), or rolled-up links that disagree. */
  conflict: boolean;
}

const positive = (r: Rating) => r !== 'A';

interface Props {
  project: Project;
  dispatch: Dispatch<Action>;
  /** Extra cards for the side panel (suggestions, presets). */
  side?: ReactNode;
}

export function MatrixView({ project, dispatch, side }: Props) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [hover, setHover] = useState<[number, number] | null>(null);
  const [selected, setSelected] = useState<[EndRef, EndRef] | null>(null);
  const [guide, setGuide] = useState(false);
  const spaces = useMemo(() => spaceIndex(project), [project]);

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    for (const d of project.departments) {
      const members = project.spaces.filter((s) => s.included && deptKey(s) === d.key);
      if (!members.length) continue;
      const [facility, name] = splitDeptKey(d.key);
      const open = expanded.has(d.key);
      out.push({
        ref: deptRef(d.key), dept: d.key, isDept: true, expanded: open, colour: d.colour,
        label: name, sub: `${m2(members.reduce((a, s) => a + lineArea(s), 0))} m²`,
        detail: `${facility ? `${facility}, ` : ''}${members.length} line${members.length > 1 ? 's' : ''}`,
      });
      if (open) {
        for (const s of members) {
          out.push({
            ref: spaceRef(s.id), dept: d.key, isDept: false, expanded: false, colour: d.colour,
            label: `${s.source === 'revit' && s.roomNumber ? `${s.roomNumber} ` : ''}${s.name}${s.quantity > 1 ? ` ×${s.quantity}` : ''}`,
            sub: `${m2(lineArea(s))} m²`, detail: s.id,
          });
        }
      }
    }
    return out;
  }, [project.departments, project.spaces, expanded]);

  // Where each matrix entry shows: on its own pair of rows, or rolled up onto a collapsed department's row.
  const cells = useMemo(() => {
    const index = new Map(rows.map((r, i) => [r.ref, i]));
    const rowOf = (e: EndRef): number | undefined => {
      const exact = index.get(e);
      if (exact !== undefined) return exact;
      if (isDeptRef(e)) return undefined;
      const s = spaces.get(refId(e));
      if (!s || !s.included) return undefined;
      const d = index.get(deptRef(deptKey(s)));
      return d !== undefined && !rows[d].expanded ? d : undefined;
    };
    const map = new Map<string, Cell>();
    const get = (i: number, j: number) => {
      const k = `${Math.min(i, j)}|${Math.max(i, j)}`;
      let c = map.get(k);
      if (!c) { c = { rolled: [], self: false, conflict: false }; map.set(k, c); }
      return c;
    };
    for (const e of project.adjacencies ?? []) {
      const i = rowOf(e.a), j = rowOf(e.b);
      if (i === undefined || j === undefined || i === j) continue;
      const c = get(i, j);
      if (rows[i].ref === e.a && rows[j].ref === e.b || rows[i].ref === e.b && rows[j].ref === e.a) c.explicit = e;
      else c.rolled.push(e);
    }
    for (const [k, c] of map) {
      const [i, j] = k.split('|').map(Number);
      if (c.explicit) {
        if (c.rolled.some((e) => positive(e.rating) !== positive(c.explicit!.rating))) c.conflict = true;
        // A space-level rating that overrides its departments' rating.
        if (!(rows[i].isDept && rows[j].isDept) && rows[i].dept !== rows[j].dept) {
          const parent = findRating(project.adjacencies, deptRef(rows[i].dept), deptRef(rows[j].dept));
          if (parent && positive(parent.rating) !== positive(c.explicit.rating)) c.conflict = true;
        }
      }
    }
    return map;
  }, [rows, project.adjacencies, spaces]);

  const cellAt = (i: number, j: number): Cell => {
    const c = cells.get(`${Math.min(i, j)}|${Math.max(i, j)}`) ?? { rolled: [], self: false, conflict: false };
    return { ...c, self: isSelfPair(project, rows[i].ref, rows[j].ref, spaces) };
  };

  function click(e: MouseEvent, i: number, j: number) {
    e.preventDefault();
    const a = rows[i].ref, b = rows[j].ref;
    if (isSelfPair(project, a, b, spaces)) return;
    const current = findRating(project.adjacencies, a, b)?.rating;
    dispatch({ type: 'setRating', a, b, rating: nextRating(current, e.shiftKey || e.type === 'contextmenu') });
    setSelected(ordered(a, b));
  }

  const toggle = (key: string) => setExpanded((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  const allKeys = rows.filter((r) => r.isDept).map((r) => r.dept);

  const n = rows.length;
  const width = LABEL_W + Math.max(1, n - 1) * (H / 2) + H;
  const height = n * H + 8;
  const counts = { E: 0, D: 0, A: 0 } as Record<Rating, number>;
  for (const e of project.adjacencies ?? []) counts[e.rating]++;
  const orphans = orphanedAdjacencies(project);

  return (
    <div className="body">
      <aside className="side">
        <div className="card">
          <h3>Ratings</h3>
          <div className="legend">
            {RATINGS.map((r) => <span key={r}><i className={`key r${r}`}>{r}</i>{RATING_LABEL[r]} <b>{counts[r]}</b></span>)}
          </div>
          <p className="small-note">Click a cell to cycle Essential → Desirable → Avoid → none. Shift-click or right-click goes back.
            Outlined letters are rolled up from the spaces of a collapsed department; a red corner means one of them is Avoid.</p>
        </div>
        <PairCard project={project} pair={selected} dispatch={dispatch} />
        {orphans.length > 0 && (
          <div className="notice">
            {orphans.length} rating{orphans.length > 1 ? 's refer' : ' refers'} to departments or spaces that are no longer in the project.
            {' '}<button className="btn small" onClick={() => dispatch({ type: 'removeAdjacencies', entries: orphans })}>Remove</button>
          </div>
        )}
        {side}
      </aside>
      <section className="main">
        <div className="toolbar">
          <h2>Adjacency matrix</h2>
          <button className="btn small" onClick={() => setExpanded(new Set(allKeys))}>Expand all</button>
          <button className="btn small" onClick={() => setExpanded(new Set())}>Collapse all</button>
          <span className="sep" />
          <button className="btn small" onClick={() => setGuide(true)}>How to use</button>
        </div>
        {guide && <MatrixGuide onClose={() => setGuide(false)} />}
        {n >= 2 && !project.adjacencies?.length && <MatrixStart onGuide={() => setGuide(true)} />}
        {n >= 2 && <PairLine a={hover && rows[hover[0]]} b={hover && rows[hover[1]]} cell={hover ? cellAt(hover[0], hover[1]) : null} />}
        {n < 2 ? <p className="tip">The matrix needs at least two departments with counted spaces.</p> : (
          <svg className="matrix" width={width} height={height} onMouseLeave={() => setHover(null)} role="grid" aria-label="Adjacency matrix">
            {rows.map((r, i) => {
              const hot = hover && (hover[0] === i || hover[1] === i);
              return (
                <g key={r.ref} transform={`translate(0 ${i * H})`} className={`row${r.isDept ? ' dept' : ' space'}${hot ? ' hot' : ''}`}
                  onClick={r.isDept ? () => toggle(r.dept) : undefined}>
                  <rect className="rowbg" x={0} y={0} width={LABEL_W} height={H} />
                  <rect x={r.isDept ? 4 : 22} y={7} width={12} height={12} rx={3} fill={r.colour} opacity={r.isDept ? 1 : 0.45} />
                  {r.isDept && <text className="chev" x={LABEL_W - 14} y={17}>{r.expanded ? '▾' : '▸'}</text>}
                  <text className="lbl" x={r.isDept ? 22 : 40} y={17}>{clip(r.label, r.isDept ? 32 : 30)}</text>
                  <text className="sub" x={LABEL_W - 26} y={17} textAnchor="end">{r.sub}</text>
                  <title>{r.isDept ? `${r.label}: ${r.detail}, ${r.sub}. Click to ${r.expanded ? 'collapse' : 'show its spaces'}.` : `${r.label}, ${r.sub}`}</title>
                </g>
              );
            })}
            {hover && <Guides i={hover[0]} j={hover[1]} />}
            {rows.map((_, i) => rows.map((__, j) => {
              if (j <= i) return null;
              const c = cellAt(i, j);
              const cx = LABEL_W + (j - i) * (H / 2);
              const cy = (i + j) * (H / 2) + H / 2;
              const shown = c.explicit?.rating ?? strongest(c.rolled);
              const avoidCorner = !c.explicit && c.rolled.some((e) => e.rating === 'A') && shown !== 'A';
              const sel = selected && ordered(rows[i].ref, rows[j].ref).join('|') === selected.join('|');
              const cls = ['cell', c.self ? 'self' : '', shown ? `r${shown}` : 'empty', c.explicit ? 'set' : shown ? 'rolled' : '', c.conflict ? 'conflict' : '', sel ? 'sel' : ''].join(' ');
              const d = H / 2 - 0.6;
              return (
                <g key={`${i}-${j}`} className={cls}
                  onMouseEnter={() => setHover([i, j])}
                  onClick={(e) => click(e, i, j)} onContextMenu={(e) => click(e, i, j)}>
                  <polygon points={`${cx},${cy - d} ${cx + d},${cy} ${cx},${cy + d} ${cx - d},${cy}`} />
                  {shown && <text x={cx} y={cy + 4} textAnchor="middle">{shown}</text>}
                  {avoidCorner && <polygon className="avoid-corner" points={`${cx + d},${cy} ${cx + d - 6},${cy - 6} ${cx + d - 6},${cy + 6}`} />}
                  <title>{tip(project, rows[i], rows[j], c, shown)}</title>
                </g>
              );
            }))}
          </svg>
        )}
      </section>
    </div>
  );
}

function Guides({ i, j }: { i: number; j: number }) {
  const cx = LABEL_W + (j - i) * (H / 2);
  const cy = (i + j) * (H / 2) + H / 2;
  return (
    <g className="guides" pointerEvents="none">
      <line x1={LABEL_W} y1={i * H + H / 2} x2={cx} y2={cy} />
      <line x1={LABEL_W} y1={j * H + H / 2} x2={cx} y2={cy} />
    </g>
  );
}

/** Names the pair under the pointer, so it's clear which two rows a diamond joins. */
function PairLine({ a, b, cell }: { a: Row | null; b: Row | null; cell: Cell | null }) {
  if (!a || !b || !cell) return <p className="pairline muted">Point at a diamond to see which two rows it joins; click it to rate them.</p>;
  const shown = cell.explicit?.rating ?? strongest(cell.rolled);
  const what = cell.self ? `${b.label} is one of ${a.label}'s rooms`
    : cell.explicit ? `${RATING_LABEL[cell.explicit.rating]} (${SOURCE_LABEL[cell.explicit.source]})`
      : shown ? `${RATING_LABEL[shown]}, rolled up from its rooms` : 'no requirement: click to rate';
  return (
    <p className="pairline">
      <span className="chip" style={{ background: a.colour }} /><b>{a.label}</b> <span className="muted">↔</span>{' '}
      <span className="chip" style={{ background: b.colour }} /><b>{b.label}</b>
      <span className={`what${shown && !cell.self ? ` r${shown}` : ''}`}>{what}</span>
      {cell.conflict && <span className="warn"> · disagrees with another rating</span>}
    </p>
  );
}

function strongest(list: Adjacency[]): Rating | undefined {
  if (list.some((e) => e.rating === 'E')) return 'E';
  if (list.some((e) => e.rating === 'D')) return 'D';
  if (list.some((e) => e.rating === 'A')) return 'A';
  return undefined;
}

function clip(s: string, n: number) {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

const SOURCE_LABEL: Record<Adjacency['source'], string> = { user: 'set by you', preset: 'from a preset', brief: "from the brief's adjacency text" };

function tip(project: Project, a: Row, b: Row, c: Cell, shown?: Rating): string {
  if (c.self) return `${a.label} contains ${b.label}`;
  const head = `${a.label} ↔ ${b.label}`;
  if (c.explicit) {
    return `${head}: ${RATING_LABEL[c.explicit.rating]} (${SOURCE_LABEL[c.explicit.source]})${c.explicit.note ? `\n${c.explicit.note}` : ''}${c.conflict ? '\nDisagrees with a department-level or space-level rating.' : ''}`;
  }
  if (shown) return `${head}: no rating of its own; rolled up from ${c.rolled.length} space-level link${c.rolled.length > 1 ? 's' : ''}:\n${c.rolled.map((e) => `• ${endLabel(project, e.a)} ↔ ${endLabel(project, e.b)}: ${RATING_LABEL[e.rating]}`).join('\n')}`;
  return `${head}: no requirement. Click to rate.`;
}

function PairCard({ project, pair, dispatch }: { project: Project; pair: [EndRef, EndRef] | null; dispatch: Dispatch<Action> }) {
  if (!pair) {
    return <div className="card"><h3>Selected pair</h3><p className="small-note" style={{ margin: 0 }}>Click a cell to rate it and see its details here.</p></div>;
  }
  const [a, b] = pair;
  const e = findRating(project.adjacencies, a, b);
  return (
    <div className="card">
      <h3>Selected pair</h3>
      <div className="pair"><b>{endLabel(project, a)}</b><span>↔</span><b>{endLabel(project, b)}</b></div>
      <div className="seg rate" role="radiogroup" aria-label="Rating">
        {RATINGS.map((r) => (
          <button key={r} className={e?.rating === r ? `on r${r}` : ''} onClick={() => dispatch({ type: 'setRating', a, b, rating: r })}>{RATING_LABEL[r]}</button>
        ))}
        <button className={!e ? 'on' : ''} onClick={() => dispatch({ type: 'setRating', a, b, rating: null })}>None</button>
      </div>
      {e && <p className="small-note">{SOURCE_LABEL[e.source]}{e.note ? `: ${e.note}` : ''}</p>}
    </div>
  );
}
