import type { Simulation } from 'd3-force';
import { ColoursButton } from './ColoursDialog';
import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type PointerEvent } from 'react';
import { downloadPng as savePng, downloadSvg as saveSvg } from './svgExport';
import { StyleMenu } from './StyleMenu';
import { drawingStyle, outlineColour } from '../model/styles';
import { endLabel, RATING_LABEL, refId } from '../model/adjacency';
import {
  AVOID_MIN_GAP, buildGraph, checkLinks, createSimulation, ESSENTIAL_MAX_GAP, freshLayout, HULL_PAD, needsSettle, outline,
  setOpen, shownDepartments, snapshot, type BubbleGraph, type BubbleNode, type LinkCheck, type Shape,
} from '../model/bubbles';
import { splitDeptKey } from '../model/project';
import type { EndRef, Project, Rating } from '../model/types';
import type { Action } from '../state/store';

/**
 * The bubble diagram (stage 3, Q4, Q6, Q13). Drawn with inline attributes rather than CSS classes so that the
 * SVG and PNG downloads look the same as the screen.
 */

const C = { navy: '#1D3C5E', red: '#C62828', amber: '#E08E0B', desirable: '#4E95CF', avoid: '#8A96A3', ink: '#10263d', sub: '#3c4650' };
const FONT = '"HK Grotesk Pro", "Hanken Grotesk", "Segoe UI", Arial, sans-serif';
const m2 = (n: number) => `${Math.round(n).toLocaleString('en-GB')} m²`;

type View = { k: number; x: number; y: number };
const LINES_KEY = 'hm-adjacency-bubble-lines';
type Selection = { node: EndRef } | { link: string } | null;
type Drag =
  | { mode: 'node'; node: BubbleNode; sx: number; sy: number; ox: number; oy: number; moved: boolean }
  | { mode: 'pan'; sx: number; sy: number; v: View; moved: boolean; dept?: string };

interface Props {
  project: Project;
  dispatch: Dispatch<Action>;
  onError: (e: unknown) => void;
}

export function BubblesView({ project, dispatch, onError }: Props) {
  const [fresh, setFresh] = useState(0);
  const [sel, setSel] = useState<Selection>(null);
  const [showAvoid, setShowAvoid] = useState(false);
  const style = drawingStyle(project.styles?.bubbles);
  // Adjacency lines over the bubbles (easier to see) or under them; remembered in this browser.
  const [linesOnTop, setLinesOnTopState] = useState(() => localStorage.getItem(LINES_KEY) !== 'under');
  const setLinesOnTop = (on: boolean) => {
    setLinesOnTopState(on);
    try { if (on) localStorage.removeItem(LINES_KEY); else localStorage.setItem(LINES_KEY, 'under'); } catch { /* not kept */ }
  };
  const [view, setView] = useState<View | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [, setFrame] = useState(0);
  const expanded = useMemo(() => project.bubbles?.expanded ?? [], [project.bubbles?.expanded]);
  const expandedKey = expanded.join('\n');
  const projectRef = useRef(project);
  projectRef.current = project;

  // Positions are read from the saved layout when the bubbles or links change; the simulation owns them after that.
  const { graph, prerun } = useMemo(() => {
    const g = buildGraph(project);
    const first = g.nodes.length > 0 && g.unplaced === g.nodes.length;
    return { graph: first ? freshLayout(project) : g, prerun: first };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.departments, project.spaces, project.adjacencies, expandedKey, fresh]);
  const graphRef = useRef(graph);
  graphRef.current = graph;

  /** Saves where the bubbles are into the project (when the layout comes to rest, and after opening or closing). */
  const persist = useCallback(() => {
    const p = projectRef.current;
    const next = snapshot(p, graphRef.current);
    if (JSON.stringify(next) !== JSON.stringify(p.bubbles)) dispatch({ type: 'setBubbles', bubbles: next });
  }, [dispatch]);

  const simRef = useRef<Simulation<BubbleNode, undefined> | null>(null);
  useEffect(() => {
    const sim = createSimulation(graph);
    simRef.current = sim;
    let raf = 0;
    sim.on('tick', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; setFrame((f) => f + 1); }); });
    sim.on('end', persist);
    if (prerun) persist();
    else if (needsSettle(graph, projectRef.current.bubbles)) sim.alpha(0.5).restart();
    return () => { sim.stop(); cancelAnimationFrame(raf); };
  }, [graph, prerun, persist]);

  const boxRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.floor(e.contentRect.width), h: Math.floor(e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Until the user zooms or pans, the view keeps the whole diagram in frame.
  const v = view ?? fitView(graph, size);
  const vRef = useRef(v);
  vRef.current = v;

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const px = e.clientX - rect.left, py = e.clientY - rect.top;
      const cur = vRef.current;
      const k = Math.min(80, Math.max(0.05, cur.k * Math.exp(-e.deltaY * 0.0015)));
      const next = { k, x: px - ((px - cur.x) * k) / cur.k, y: py - ((py - cur.y) * k) / cur.k };
      vRef.current = next;
      setView(next);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  const openDepts = (keys: string[]) => dispatch({ type: 'setBubbles', bubbles: setOpen(projectRef.current, graphRef.current, keys) });
  const openDept = (key: string) => openDepts([...expanded, key]);
  const closeDept = (key: string) => openDepts(expanded.filter((k) => k !== key));
  const reheat = (alpha: number) => simRef.current?.alpha(alpha).restart();
  function unpin(nodes: BubbleNode[]) {
    for (const n of nodes) { n.pinned = false; n.fx = null; n.fy = null; }
    reheat(0.5);
    persist();
  }
  function startAgain() {
    if (graph.nodes.some((n) => n.pinned) && !window.confirm('Start the layout again from scratch? Pinned bubbles are let go.')) return;
    dispatch({ type: 'setBubbles', bubbles: { positions: {}, expanded } });
    setFresh((f) => f + 1);
    setView(null);
  }

  // ---- pointer: drag a bubble to move and pin it, drag the background to pan, double-click to open or close ----
  const drag = useRef<Drag | null>(null);
  const lastClick = useRef<{ id: string; t: number } | null>(null);
  const toModel = (e: { clientX: number; clientY: number }) => {
    const rect = svgRef.current!.getBoundingClientRect();
    const cur = vRef.current;
    return { x: (e.clientX - rect.left - cur.x) / cur.k, y: (e.clientY - rect.top - cur.y) / cur.k };
  };
  function clicked(id: string, onDouble: () => void) {
    const now = performance.now();
    const l = lastClick.current;
    if (l && l.id === id && now - l.t < 400) { lastClick.current = null; onDouble(); } else lastClick.current = { id, t: now };
  }
  function downNode(e: PointerEvent, n: BubbleNode) {
    if (e.button !== 0) return;
    e.stopPropagation();
    svgRef.current!.setPointerCapture(e.pointerId);
    const p = toModel(e);
    drag.current = { mode: 'node', node: n, sx: e.clientX, sy: e.clientY, ox: p.x - n.x, oy: p.y - n.y, moved: false };
  }
  function downBackground(e: PointerEvent, dept?: string) {
    if (e.button !== 0) return;
    e.stopPropagation();
    svgRef.current!.setPointerCapture(e.pointerId);
    drag.current = { mode: 'pan', sx: e.clientX, sy: e.clientY, v: vRef.current, moved: false, dept };
  }
  function move(e: PointerEvent) {
    const d = drag.current;
    if (!d) return;
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4) return;
      d.moved = true;
      if (d.mode === 'node') { setView(vRef.current); simRef.current?.alphaTarget(0.3).restart(); }
    }
    if (d.mode === 'pan') setView({ ...d.v, x: d.v.x + e.clientX - d.sx, y: d.v.y + e.clientY - d.sy });
    else {
      const p = toModel(e);
      d.node.fx = p.x - d.ox;
      d.node.fy = p.y - d.oy;
    }
  }
  function up() {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.mode === 'node') {
      const n = d.node;
      // Saved straight away, so the pin isn't lost if the user moves on before the layout comes to rest.
      if (d.moved) { n.pinned = true; simRef.current?.alphaTarget(0); persist(); return; }
      setSel({ node: n.id });
      clicked(n.id, () => (n.kind === 'dept' ? openDept(n.dept) : closeDept(n.dept)));
    } else if (!d.moved) {
      if (d.dept) { const k = d.dept; clicked(`hull:${k}`, () => closeDept(k)); } else setSel(null);
    }
  }

  // ---- downloads ----
  const fileBase = `${(project.info.name || 'Untitled project').replace(/[\\/:*?"<>|]+/g, '-').trim()} - bubble diagram`;
  const exportTitle = `${project.info.name} · Bubble diagram`;
  function downloadSvg() {
    try { saveSvg(svgRef.current!, size.w, size.h, exportTitle, fileBase, style.background); } catch (e) { onError(e); }
  }
  async function downloadPng() {
    try { await savePng(svgRef.current!, size.w, size.h, exportTitle, fileBase, style.background); } catch (e) { onError(e); }
  }

  // ---- what to draw ----
  const checks = checkLinks(graph);
  const broken = checks.filter((c) => c.status === 'too-far' || c.status === 'too-close')
    .sort((a, b) => (a.status === b.status ? 0 : a.status === 'too-far' ? -1 : 1));
  const groups = [...graph.shapes.values()].filter((s) => s.group);
  const selNode = sel && 'node' in sel ? graph.nodes.find((n) => n.id === sel.node) : undefined;
  const selCheck = sel && 'link' in sel ? checks.find((c) => c.link.key === sel.link) : undefined;
  const touches = (c: LinkCheck, n: BubbleNode) => [c.link.a, c.link.b].some((id) => graph.shapes.get(id)!.nodes.includes(n));
  const related = (c: LinkCheck) => (selNode ? touches(c, selNode) : selCheck ? c === selCheck : true);
  const label = (id: EndRef) => shapeLabel(graph, id);
  const X = (x: number) => x * v.k + v.x;
  const Y = (y: number) => y * v.k + v.y;
  const pinned = graph.nodes.filter((n) => n.pinned);
  const allOpen = shownDepartments(project).every((k) => expanded.includes(k));
  const counts: Record<Rating, number> = { E: 0, D: 0, A: 0 };
  for (const c of checks) counts[c.link.rating]++;
  const scale = niceMetres(90 / v.k);
  const shownLines = checks
    .filter((c) => !(c.link.rating === 'A' && c.status !== 'too-close' && !showAvoid))
    .map((c) => ({ c, at: { x1: X(c.from.x), y1: Y(c.from.y), x2: X(c.to.x), y2: Y(c.to.y) } }));
  // Over the bubbles, each line gets a thin white edge so it reads against any colour.
  const lineLayer = (
    <g id="Adjacency-lines" pointerEvents="none">
      {shownLines.map(({ c, at }) => {
        const st = lineStyle(c.link.rating, c.status);
        const dim = !related(c);
        return (
          <g key={c.link.key} opacity={dim ? 0.15 : 1} data-dim={dim || undefined}>
            {linesOnTop && <line {...at} stroke="#fff" strokeWidth={st.width * style.lineScale + 2.5} strokeDasharray={st.dash} strokeLinecap="round" opacity={0.85} />}
            <line {...at} stroke={st.colour} strokeWidth={st.width * style.lineScale} strokeDasharray={st.dash} strokeLinecap="round" />
          </g>
        );
      })}
    </g>
  );

  return (
    <div className="body">
      <aside className="side">
        <div className="card">
          <h3>Bubble diagram</h3>
          <div className="legend lines">
            {(['E', 'D', 'A'] as Rating[]).map((r) => (
              <span key={r}><LineKey rating={r} />{RATING_LABEL[r]} <b>{counts[r]}</b></span>
            ))}
            <span><LineKey rating="E" status="too-far" />Essential, too far apart</span>
            <span><LineKey rating="A" status="too-close" />Avoid, too close</span>
          </div>
          <label className="check" style={{ marginTop: 8 }}>
            <input type="checkbox" checked={showAvoid} onChange={(e) => setShowAvoid(e.target.checked)} /> Show every Avoid pair
          </label>
          <label className="check">
            <input type="checkbox" checked={linesOnTop} onChange={(e) => setLinesOnTop(e.target.checked)} /> Lines over the bubbles
          </label>
          <p className="small-note">
            Bubble areas are to scale. Red: an Essential pair more than {ESSENTIAL_MAX_GAP} m apart, edge to edge. Amber: an Avoid
            pair less than {AVOID_MIN_GAP} m apart. Dashed outline: existing space.
          </p>
          <p className="small-note">
            Drag a bubble to move and pin it. Double-click a department to show its spaces; double-click a space or the outline to
            close it again. Scroll to zoom, drag the background to pan.
          </p>
        </div>
        <div className="card">
          <h3>Rules not met{broken.length ? ` (${broken.length})` : ''}</h3>
          {broken.length === 0 ? (
            <p className="small-note" style={{ margin: 0 }}>
              {counts.E + counts.A ? 'Every Essential pair is touching and no Avoid pair is close.' : 'There are no Essential or Avoid ratings yet.'}
            </p>
          ) : (
            <ul className="rules">
              {broken.map((c) => (
                <li key={c.link.key} className={selCheck === c ? 'on' : ''}>
                  <button onClick={() => setSel({ link: c.link.key })}>
                    <i style={{ background: c.status === 'too-far' ? C.red : C.amber }} />
                    <span><b>{label(c.link.a)}</b> ↔ <b>{label(c.link.b)}</b><small>{RATING_LABEL[c.link.rating]}, {gapText(c.gap)}</small></span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="card">
          <h3>Selected</h3>
          {selNode ? (
            <>
              <div className="pick-title"><span className="chip" style={{ background: selNode.colour }} /><b>{selNode.label}</b></div>
              <div className="stat"><span>Net area</span><b>{m2(selNode.area)}</b></div>
              {selNode.facility && <div className="stat"><span>Facility</span><b>{selNode.facility}</b></div>}
              {selNode.kind === 'space' && <div className="stat"><span>Department</span><b>{splitDeptKey(selNode.dept)[1]}</b></div>}
              <div className="acts">
                {selNode.kind === 'dept'
                  ? <button className="btn small" onClick={() => openDept(selNode.dept)}>Show its spaces</button>
                  : <button className="btn small" onClick={() => closeDept(selNode.dept)}>Close the department</button>}
                {selNode.pinned && <button className="btn small" onClick={() => unpin([selNode])}>Unpin</button>}
              </div>
              <LinkList checks={checks.filter((c) => touches(c, selNode))} label={label} onPick={(c) => setSel({ link: c.link.key })} />
            </>
          ) : selCheck ? (
            <>
              <div className="pair"><b>{label(selCheck.link.a)}</b><span>↔</span><b>{label(selCheck.link.b)}</b></div>
              <div className="stat"><span>Rating</span><b>{RATING_LABEL[selCheck.link.rating]}</b></div>
              <div className="stat"><span>Closest bubbles</span><b>{gapText(selCheck.gap)}</b></div>
              {selCheck.status === 'too-far' && <p className="small-note" style={{ color: C.red }}>Essential pairs should touch (within {ESSENTIAL_MAX_GAP} m).</p>}
              {selCheck.status === 'too-close' && <p className="small-note" style={{ color: C.amber }}>Avoid pairs should be at least {AVOID_MIN_GAP} m apart.</p>}
              <p className="small-note">From the matrix:</p>
              <ul className="entries">
                {selCheck.link.entries.map((e) => (
                  <li key={`${e.a}|${e.b}`}>{endLabel(project, e.a)} ↔ {endLabel(project, e.b)}: <b>{RATING_LABEL[e.rating]}</b></li>
                ))}
              </ul>
              {selCheck.link.mixed && <p className="small-note">Some of these are Avoid and some positive; the positive rating is drawn, as in the matrix.</p>}
              <p className="small-note">Change ratings in the Matrix tab.</p>
            </>
          ) : (
            <p className="small-note" style={{ margin: 0 }}>Click a bubble, a line or a rule above to see its details here.</p>
          )}
        </div>
      </aside>
      <section className="main canvas">
        <div className="toolbar">
          <h2>Bubble diagram</h2>
          <button className="btn small" onClick={() => openDepts(shownDepartments(project))} disabled={allOpen}>Show all spaces</button>
          <button className="btn small" onClick={() => openDepts([])} disabled={!expanded.length}>Departments only</button>
          <span className="sep" />
          <button className="btn small" onClick={() => reheat(1)} title="Run the layout again from where the bubbles are; pinned bubbles stay put">Shake</button>
          <button className="btn small" onClick={() => unpin(pinned)} disabled={!pinned.length}>Unpin all{pinned.length ? ` (${pinned.length})` : ''}</button>
          <button className="btn small quiet" onClick={startAgain}>Start again</button>
          <span className="sep" />
          <ColoursButton />
          <StyleMenu project={project} dispatch={dispatch} kind="bubbles" />
          <button className="btn small" onClick={() => setView(null)} disabled={!view}>Fit</button>
          <button className="btn small" onClick={downloadSvg} disabled={!graph.nodes.length}>SVG</button>
          <button className="btn small" onClick={downloadPng} disabled={!graph.nodes.length}>PNG</button>
        </div>
        {!project.adjacencies?.length && graph.nodes.length > 0 && (
          <p className="tip" style={{ margin: '0 0 10px' }}>There are no ratings yet, so the bubbles are only packed together by size. Rate pairs in the Matrix tab.</p>
        )}
        <div className="stage" ref={boxRef}>
          <svg
            ref={svgRef} className="bubbles" width={size.w} height={size.h} fontFamily={FONT}
            onPointerDown={(e) => downBackground(e)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          >
            <g id="Department-outlines">
              {groups.map((g) => <Hull key={g.id} shape={g} X={X} Y={Y} k={v.k} onDown={(e) => downBackground(e, refId(g.id))} />)}
            </g>
            {/* Lines are picked here, under the bubbles, so they never get in the way of dragging a bubble. */}
            <g data-ui>
              {shownLines.map(({ c, at }) => (
                <line key={c.link.key} {...at} stroke="transparent" strokeWidth={12} style={{ cursor: 'pointer' }}
                  onPointerDown={(e) => { e.stopPropagation(); setSel({ link: c.link.key }); }}>
                  <title>{`${label(c.link.a)} ↔ ${label(c.link.b)}: ${RATING_LABEL[c.link.rating]}, ${gapText(c.gap)}`}</title>
                </line>
              ))}
            </g>
            {!linesOnTop && lineLayer}
            <g id="Bubbles">
              {graph.nodes.map((n) => (
                <g key={n.id} onPointerDown={(e) => downNode(e, n)} style={{ cursor: 'grab' }}>
                  <circle
                    cx={X(n.x)} cy={Y(n.y)} r={n.r * v.k} fill={n.colour} fillOpacity={n.kind === 'dept' ? style.opacity : style.opacity * 0.95}
                    stroke={n.existing ? C.ink : style.outline === 'none' ? 'none' : outlineColour(style, n.colour)}
                    strokeWidth={n.existing ? Math.max(1.5, style.outlineWidth) : style.outlineWidth} strokeDasharray={n.existing ? '4 3' : undefined}
                  />
                  <title>{nodeTip(n)}</title>
                </g>
              ))}
            </g>
            {linesOnTop && lineLayer}
            <g id="Bubble-labels">
              {graph.nodes.map((n) => <BubbleLabel key={n.id} n={n} r={n.r * v.k} cx={X(n.x)} cy={Y(n.y)} scale={style.textScale} areas={style.areas} />)}
            </g>
            {pinned.map((n) => (
              <circle key={`pin-${n.id}`} data-ui cx={X(n.x)} cy={Y(n.y) - n.r * v.k} r={4} fill="#fff" stroke={C.navy} strokeWidth={1.5} pointerEvents="none" />
            ))}
            {selNode && <circle data-ui cx={X(selNode.x)} cy={Y(selNode.y)} r={selNode.r * v.k + 3} fill="none" stroke={C.navy} strokeWidth={2.5} pointerEvents="none" />}
            {selCheck && [selCheck.from, selCheck.to].map((n) => (
              <circle key={`sel-${n.id}`} data-ui cx={X(n.x)} cy={Y(n.y)} r={n.r * v.k + 3} fill="none" stroke={C.navy} strokeWidth={2.5} pointerEvents="none" />
            ))}
            {groups.map((g) => <HullLabel key={`l-${g.id}`} shape={g} X={X} Y={Y} k={v.k} scale={style.textScale} areas={style.areas} />)}
            {size.h > 0 && (
              <g transform={`translate(16 ${size.h - 18})`} pointerEvents="none">
                <line x1={0} y1={0} x2={scale * v.k} y2={0} stroke={C.ink} strokeWidth={2} />
                <line x1={0} y1={-4} x2={0} y2={4} stroke={C.ink} strokeWidth={1.5} />
                <line x1={scale * v.k} y1={-4} x2={scale * v.k} y2={4} stroke={C.ink} strokeWidth={1.5} />
                <text x={scale * v.k + 6} y={4} fontSize={11} fill={C.ink}>{scale} m</text>
              </g>
            )}
          </svg>
          {graph.nodes.length === 0 && <p className="tip stage-tip">No spaces are counted, so there is nothing to draw. Tick spaces in on the Spaces tab.</p>}
        </div>
      </section>
    </div>
  );
}

/** An opened department: a tinted outline round its spaces. Drawn as the union of padded circles. */
function Hull({ shape, X, Y, k, onDown }: { shape: Shape; X: (x: number) => number; Y: (y: number) => number; k: number; onDown: (e: PointerEvent) => void }) {
  const colour = shape.nodes[0].colour;
  const pad = HULL_PAD * k;
  return (
    <g onPointerDown={onDown}>
      <g opacity={0.55}>{shape.nodes.map((n) => <circle key={n.id} cx={X(n.x)} cy={Y(n.y)} r={n.r * k + pad + 1.5} fill={colour} />)}</g>
      {shape.nodes.map((n) => <circle key={n.id} cx={X(n.x)} cy={Y(n.y)} r={n.r * k + pad} fill={tint(colour)} />)}
      <title>{`${splitDeptKey(refId(shape.id))[1]}: double-click the outline to close the department`}</title>
    </g>
  );
}

function HullLabel({ shape, X, Y, k, scale = 1, areas = true }: { shape: Shape; X: (x: number) => number; Y: (y: number) => number; k: number; scale?: number; areas?: boolean }) {
  const c = outline(shape);
  const top = Math.min(...shape.nodes.map((n) => Y(n.y) - (n.r + HULL_PAD) * k));
  return (
    <text x={X(c.x)} y={top - 6} textAnchor="middle" fontSize={13 * scale} fontWeight={700} fill={C.ink}
      stroke="#fff" strokeWidth={3.5} strokeLinejoin="round" paintOrder="stroke" pointerEvents="none">
      {splitDeptKey(refId(shape.id))[1]}{areas && <tspan fontWeight={400} fill={C.sub}> {m2(shape.area)}</tspan>}
    </text>
  );
}

function BubbleLabel({ n, r, cx, cy, scale = 1, areas = true }: { n: BubbleNode; r: number; cx: number; cy: number; scale?: number; areas?: boolean }) {
  if (r < 13 / Math.max(0.6, scale)) return null;
  const fs = scale * (n.kind === 'dept' ? Math.min(15, Math.max(11.5, r / 5)) : Math.min(13, Math.max(10.5, r / 5)));
  const maxChars = Math.max(4, Math.floor((r * 1.75) / (fs * 0.56)));
  const lines = wrap(n.label, maxChars, r > 46 ? 3 : r > 26 ? 2 : 1);
  const showArea = areas && r > 22;
  const lh = fs * 1.15;
  const total = lines.length + (showArea ? 1 : 0);
  const y0 = cy - ((total - 1) * lh) / 2 + fs * 0.35;
  return (
    <text x={cx} textAnchor="middle" pointerEvents="none" fill={C.ink} stroke="#fff" strokeWidth={3} strokeLinejoin="round" paintOrder="stroke">
      {lines.map((l, i) => <tspan key={i} x={cx} y={y0 + i * lh} fontSize={fs} fontWeight={600}>{l}</tspan>)}
      {showArea && <tspan x={cx} y={y0 + lines.length * lh} fontSize={fs * 0.85} fill={C.sub}>{m2(n.area)}</tspan>}
    </text>
  );
}

function LinkList({ checks, label, onPick }: { checks: LinkCheck[]; label: (id: EndRef) => string; onPick: (c: LinkCheck) => void }) {
  if (!checks.length) return <p className="small-note">No links to other bubbles.</p>;
  return (
    <ul className="rules" style={{ marginTop: 8 }}>
      {checks.map((c) => (
        <li key={c.link.key}>
          <button onClick={() => onPick(c)}>
            <i style={{ background: c.status === 'too-far' ? C.red : c.status === 'too-close' ? C.amber : c.link.rating === 'E' ? C.navy : c.link.rating === 'D' ? C.desirable : C.avoid }} />
            <span>{label(c.link.a)} ↔ {label(c.link.b)}<small>{RATING_LABEL[c.link.rating]}, {gapText(c.gap)}</small></span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function LineKey({ rating, status = 'ok' }: { rating: Rating; status?: LinkCheck['status'] }) {
  const st = lineStyle(rating, status);
  return (
    <svg width={30} height={12} aria-hidden>
      <line x1={3} y1={6} x2={27} y2={6} stroke={st.colour} strokeWidth={st.width} strokeDasharray={st.dash} strokeLinecap="round" />
    </svg>
  );
}

function lineStyle(rating: Rating, status: LinkCheck['status']): { colour: string; width: number; dash?: string } {
  if (rating === 'E') return status === 'too-far' ? { colour: C.red, width: 3.5 } : { colour: C.navy, width: 3 };
  if (rating === 'D') return { colour: C.desirable, width: 1.75, dash: '7 5' };
  return status === 'too-close' ? { colour: C.amber, width: 3.5, dash: '1 7' } : { colour: C.avoid, width: 1.75, dash: '1 5' };
}

function shapeLabel(graph: BubbleGraph, id: EndRef): string {
  const s = graph.shapes.get(id);
  if (!s || s.group || s.nodes[0].kind === 'dept') return splitDeptKey(refId(id))[1];
  return s.nodes[0].label;
}

function nodeTip(n: BubbleNode): string {
  return [
    `${n.label}${n.facility ? ` (${n.facility})` : ''}`,
    `${m2(n.area)} net${n.existing ? ', existing' : ''}`,
    n.pinned ? 'Pinned. Unpin it in the side panel.' : 'Drag to move and pin it.',
    n.kind === 'dept' ? 'Double-click to show its spaces.' : 'Double-click to close the department.',
  ].join('\n');
}

const gapText = (gap: number) => (gap < 1.5 ? 'touching' : `${Math.round(gap)} m apart`);

function fitView(graph: BubbleGraph, size: { w: number; h: number }): View {
  if (!graph.nodes.length || size.w < 10 || size.h < 10) return { k: 1, x: size.w / 2, y: size.h / 2 };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of graph.nodes) {
    const r = n.r + HULL_PAD;
    x0 = Math.min(x0, n.x - r); y0 = Math.min(y0, n.y - r);
    x1 = Math.max(x1, n.x + r); y1 = Math.max(y1, n.y + r);
  }
  const pad = 36, top = 18;
  const k = Math.max(0.05, Math.min(60, (size.w - 2 * pad) / (x1 - x0), (size.h - 2 * pad - top) / (y1 - y0)));
  return { k, x: size.w / 2 - ((x0 + x1) / 2) * k, y: (size.h + top) / 2 - ((y0 + y1) / 2) * k };
}

/** A round length for the scale bar: 1, 2 or 5 × 10ⁿ metres. */
function niceMetres(target: number): number {
  const p = 10 ** Math.floor(Math.log10(Math.max(target, 0.1)));
  const f = target / p;
  return (f >= 5 ? 5 : f >= 2 ? 2 : 1) * p;
}

/** The department colour mixed with white, for the outline round an opened department. */
function tint(hex: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return '#eef2f6';
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.round(c + (255 - c) * 0.86);
  return `rgb(${f(n >> 16)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
}

/** Word-wraps a label into at most `max` lines of about `width` characters. */
function wrap(text: string, width: number, max: number): string[] {
  const lines: string[] = [];
  let cur = '';
  for (const w of text.split(/\s+/).filter(Boolean)) {
    if (!cur) cur = w;
    else if (`${cur} ${w}`.length <= width) cur = `${cur} ${w}`;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  const out = lines.slice(0, max).map((l) => (l.length > width ? `${l.slice(0, width - 1)}…` : l));
  if (lines.length > max) {
    const last = out[max - 1];
    out[max - 1] = `${last.length >= width ? last.slice(0, width - 1) : last}…`;
  }
  return out;
}
