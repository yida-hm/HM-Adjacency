import { useEffect, useMemo, useRef, useState, type Dispatch, type PointerEvent as RPointerEvent } from 'react';
import { ColoursButton } from './ColoursDialog';
import { buildAxon, CORNER_NAMES, DEFAULT_AXON, spreadLabels, type AxonScene, type Face, type XY } from '../model/axon';
import { splitDeptKey } from '../model/project';
import type { AxonSettings, Project } from '../model/types';
import type { Action } from '../state/store';
import { OptionBar, useActiveOption } from './OptionBar';
import { downloadPng, downloadSvg, FONT, layerId, safeName } from './svgExport';
import { StyleMenu } from './StyleMenu';
import { drawingStyle } from '../model/styles';

/**
 * The exploded axon (stage 6, Q29, Q30, Q31): exploded levels with dashed alignment lines, department colours with
 * darker sides, white cores, grey slabs, labels on leaders, level tags, the assembled model below and a legend.
 * Seen from any of four corners, isometric or planometric; a 3D bubble view from the same renderer. SVG and PNG.
 */

const INK = '#10263d', SUB = '#3c4650';
type View = { k: number; x: number; y: number };

export function AxonView({ project, dispatch, onError }: { project: Project; dispatch: Dispatch<Action>; onError: (e: unknown) => void }) {
  const option = useActiveOption(project, dispatch);
  const settings = project.axon ?? DEFAULT_AXON;
  const set = (patch: Partial<AxonSettings>) => dispatch({ type: 'update', recipe: (p) => ({ ...p, axon: { ...(p.axon ?? DEFAULT_AXON), ...patch } }) });
  const scene = useMemo(() => (option ? buildAxon(project, option, settings) : undefined), [project, option, settings]);
  const assembled = useMemo(() => (option ? buildAxon(project, option, { ...settings }, 0) : undefined), [project, option, settings]);
  const colour = useMemo(() => new Map(project.departments.map((d) => [d.key, d.colour])), [project.departments]);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ sx: number; sy: number; v: View } | null>(null);
  const vRef = useRef<View>({ k: 1, x: 0, y: 0 });
  /** A label, leader end or bend being dragged: where it started and where it is, on screen. */
  const [moving, setMoving] = useState<{ key: string; part: LeaderPart; sx: number; sy: number; from: XY; at: XY; base: XY; guides?: { x?: number; y?: number } } | null>(null);
  const style = drawingStyle(project.styles?.axon, 'axon');
  const leader = settings.leader ?? 'shoulder';

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.floor(e.contentRect.width), h: Math.floor(e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [!!option]);

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const px = e.clientX - rect.left, py = e.clientY - rect.top;
      const cur = vRef.current;
      const k = Math.min(400, Math.max(0.2, cur.k * Math.exp(-e.deltaY * 0.0015)));
      const next = { k, x: px - ((px - cur.x) * k) / cur.k, y: py - ((py - cur.y) * k) / cur.k };
      vRef.current = next;
      setView(next);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [!!option]);

  if (!option || !scene || !assembled) return <div className="main"><p className="tip">Setting up Option A…</p></div>;

  const placed = (option.blocks ?? []).filter((b) => b.placed).length;
  const waiting = (option.blocks ?? []).length - placed;
  const empty = settings.show === 'blocks' ? placed === 0 : scene.depts.length === 0;
  // The label column and the level tags widen with the text, but never take more than about half the page between them.
  const labelW = settings.labels ? Math.round(Math.min(size.w * 0.3, 190 * style.textScale + (style.areas ? 70 * style.textScale : 0))) : 24;
  const tagW = Math.round(Math.min(size.w * 0.2, 170 * style.textScale)), bottom = 150;
  const fit = fitInto(scene, { x: labelW, y: 44, w: Math.max(50, size.w - labelW - tagW), h: Math.max(50, size.h - 44 - bottom) });
  const v = view ?? fit;
  vRef.current = v;
  const P = (pt: XY): XY => [pt[0] * v.k + v.x, pt[1] * v.k + v.y];
  const inset = fitInto(assembled, { x: size.w - 250, y: size.h - bottom + 8, w: 230, h: bottom - 30 });
  const Q = (pt: XY): XY => [pt[0] * inset.k + inset.x, pt[1] * inset.k + inset.y];

  // Labels on leaders: in a column on the left, spread so they don't overlap, unless dragged somewhere else. Each
  // leader runs from the label (`from`), by a shoulder and a bend when it has them, to its end (`at`) on the block.
  // Moved labels, ends and bends are kept relative to the block's top centre (`base`), in drawing units.
  const keyPrefix = `${option.id}|${settings.show}|${settings.projection}|${settings.corner}|`;
  const raw = scene.levels.flatMap((l) => l.anchors.map((a) => {
    const key = `${keyPrefix}${l.id}|${a.dept}`;
    return { ...a, key, base: P(a.at), offset: settings.labelAt?.[key], end: settings.leaderEnd?.[key], bendAt: settings.leaderBend?.[key] };
  }));
  const column = raw.filter((a) => !a.offset);
  const columnYs = settings.labels ? spreadLabels(column.map((a) => (a.end ? a.base[1] + a.end[1] * v.k : a.base[1])), 15 * style.textScale) : [];
  const rel = (base: XY, o?: [number, number]): XY | undefined => (o ? [base[0] + o[0] * v.k, base[1] + o[1] * v.k] : undefined);
  const anchors = raw.map((a) => {
    const live = (part: LeaderPart) => (moving?.key === a.key && moving.part === part ? moving.at : undefined);
    const from: XY = live('label') ?? rel(a.base, a.offset) ?? [labelW - 12, columnYs[column.indexOf(a)]];
    const at: XY = live('end') ?? rel(a.base, a.end) ?? a.base;
    const bend: XY | undefined = leader === 'elbow' ? live('bend') ?? rel(a.base, a.bendAt) ?? [from[0] + (at[0] - from[0]) * 0.6, from[1]] : undefined;
    return { ...a, from, at, bend };
  });
  const movedLabels = raw.filter((a) => a.offset || a.end || a.bendAt).length;
  const resetLabels = () => dispatch({
    type: 'update',
    recipe: (p) => {
      const ax = { ...(p.axon ?? DEFAULT_AXON) };
      for (const field of ['labelAt', 'leaderEnd', 'leaderBend'] as const) {
        const kept = Object.fromEntries(Object.entries(ax[field] ?? {}).filter(([k]) => !k.startsWith(keyPrefix)));
        if (Object.keys(kept).length) ax[field] = kept; else delete ax[field];
      }
      return { ...p, axon: ax };
    },
  });
  function downPart(e: RPointerEvent, a: (typeof anchors)[number], part: LeaderPart) {
    if (e.button !== 0) return;
    e.stopPropagation();
    svgRef.current!.setPointerCapture(e.pointerId);
    const from = part === 'label' ? a.from : part === 'end' ? a.at : a.bend!;
    setMoving({ key: a.key, part, sx: e.clientX, sy: e.clientY, from, at: from, base: a.base });
  }
  /**
   * Where a dragged label, leader end or bend goes: it lines up (within 6 pixels) with the other labels, with the
   * other points of its own leader so its pieces run level or upright, and a leader end goes back to the block's
   * top centre when it's near.
   */
  function snapPart(m: NonNullable<typeof moving>, p: XY): { at: XY; guides: { x?: number; y?: number } } {
    const a = anchors.find((x) => x.key === m.key)!;
    const xs: number[] = [], ys: number[] = [];
    if (m.part === 'label') {
      for (const o of anchors) if (o.key !== m.key) { xs.push(o.from[0]); ys.push(o.from[1]); }
      ys.push((a.bend ?? a.at)[1]);
    } else if (m.part === 'end') {
      if (Math.hypot(p[0] - a.base[0], p[1] - a.base[1]) < 8) return { at: a.base, guides: {} };
      ys.push(a.from[1]);
      if (a.bend) { xs.push(a.bend[0]); ys.push(a.bend[1]); }
    } else {
      ys.push(a.from[1]); xs.push(a.at[0]);
    }
    const near = (v: number, list: number[]) => {
      let best: number | undefined, d = 6;
      for (const c of list) if (Math.abs(c - v) < d) { best = c; d = Math.abs(c - v); }
      return best;
    };
    const gx = near(p[0], xs), gy = near(p[1], ys);
    return { at: [gx ?? p[0], gy ?? p[1]], guides: { x: gx, y: gy } };
  }

  const title = `${project.info.name} · ${option.name} · ${settings.show === 'bubbles' ? '3D bubble view' : 'Exploded axon'}`;
  const fileBase = `${safeName(project.info.name)} - ${option.name} - ${settings.show === 'bubbles' ? '3D bubbles' : 'axon'}`;
  const exportAs = async (kind: 'svg' | 'png') => {
    try {
      if (kind === 'svg') downloadSvg(svgRef.current!, size.w, size.h, title, fileBase, style.background);
      else await downloadPng(svgRef.current!, size.w, size.h, title, fileBase, style.background);
    } catch (e) { onError(e); }
  };
  const turn = (d: number) => set({ corner: (((settings.corner + d) % 4) + 4) % 4 });
  const legendRows = Math.max(1, Math.floor((bottom - 30) / 17));

  return (
    <div className="body">
      <aside className="side">
        <div className="card">
          <h3>View</h3>
          <div className="stat"><span>Seen from the</span><b>{CORNER_NAMES[settings.corner]}</b></div>
          <div className="acts" style={{ marginTop: 4 }}>
            <button className="btn small" onClick={() => turn(-1)} title="Turn the model the other way">⟲ Turn</button>
            <button className="btn small" onClick={() => turn(1)} title="Turn the model a quarter">Turn ⟳</button>
          </div>
          <div className="seg small" role="radiogroup" aria-label="Drawing">
            <button className={settings.projection === 'iso' ? 'on' : ''} onClick={() => set({ projection: 'iso' })}>Isometric</button>
            <button className={settings.projection === 'planometric' ? 'on' : ''} onClick={() => set({ projection: 'planometric' })}>Planometric</button>
          </div>
          <div className="seg small" role="radiogroup" aria-label="Show">
            <button className={settings.show === 'blocks' ? 'on' : ''} onClick={() => set({ show: 'blocks' })}>Blocks</button>
            <button className={settings.show === 'bubbles' ? 'on' : ''} onClick={() => set({ show: 'bubbles' })}>3D bubbles</button>
          </div>
          <label className="slider">
            <span>Explode <b>{scene.explode} m{settings.explode === undefined ? ' (auto)' : ''}</b></span>
            {/* The range is fixed by the building's size (not by the value), so the drawing stays on the page. */}
            <input type="range" min={0} max={scene.maxExplode} step={1} value={scene.explode}
              onChange={(e) => { set({ explode: Number(e.target.value) }); setView(null); }} />
          </label>
          {settings.explode !== undefined && <button className="btn small quiet" onClick={() => { setView(null); dispatch({ type: 'update', recipe: (p) => { const { explode: _e, ...rest } = p.axon ?? DEFAULT_AXON; return { ...p, axon: rest }; } }); }}>Back to auto ({scene.autoExplode} m)</button>}
          <label className="check"><input type="checkbox" checked={settings.labels} onChange={(e) => set({ labels: e.target.checked })} /> Labels on leaders</label>
          {settings.labels && (
            <>
              <div className="seg small" role="radiogroup" aria-label="Leaders" style={{ marginTop: 6 }}>
                {(['straight', 'shoulder', 'elbow'] as const).map((l) => (
                  <button key={l} className={leader === l ? 'on' : ''} onClick={() => set({ leader: l === 'shoulder' ? undefined : l })}
                    title={l === 'straight' ? 'A straight line from the label' : l === 'shoulder' ? 'A short level shoulder at the label, then straight' : 'With a bend you can drag, level from the label then down to the block'}>
                    {l === 'straight' ? 'Straight' : l === 'shoulder' ? 'Shoulder' : 'Bend'}
                  </button>
                ))}
              </div>
              <p className="small-note" style={{ marginBottom: 0 }}>Drag a label, the dot at a leader's end{leader === 'elbow' ? ', or the square at its bend' : ''} to move it. They line up with each other as you drag, so leaders run level.</p>
              {movedLabels > 0 && <button className="btn small quiet" onClick={resetLabels}>Put {movedLabels === 1 ? 'the moved label' : `the ${movedLabels} moved labels`} back</button>}
            </>
          )}
        </div>
        <div className="card">
          <h3>What's drawn</h3>
          {settings.show === 'blocks' ? (
            <p className="small-note" style={{ margin: 0 }}>
              {option.name}'s block plan: {placed} placed block{placed === 1 ? '' : 's'}, {(option.cores ?? []).length} core{(option.cores ?? []).length === 1 ? '' : 's'}, and each level's footprint as its slab.
              {waiting > 0 && ` ${waiting} block${waiting === 1 ? ' is' : 's are'} still in the block plan's tray and not drawn.`}
            </p>
          ) : (
            <p className="small-note" style={{ margin: 0 }}>Each department as a disc on each level it's stacked on, sized to its area there, at its place in the bubble diagram.</p>
          )}
          <p className="small-note">Drag to pan, scroll to zoom. Downloads are the view as it is (Q31).</p>
        </div>
      </aside>
      <section className="main canvas">
        <div className="toolbar">
          <h2>Axon</h2>
          <OptionBar project={project} dispatch={dispatch} />
          <span className="sep" />
          <ColoursButton />
          <StyleMenu project={project} dispatch={dispatch} kind="axon" />
          <button className="btn small" onClick={() => setView(null)} disabled={!view}>Fit</button>
          <button className="btn small" onClick={() => exportAs('svg')} disabled={empty}>SVG</button>
          <button className="btn small" onClick={() => exportAs('png')} disabled={empty}>PNG</button>
        </div>
        <div className="stage" ref={boxRef}>
          <svg ref={svgRef} className="bubbles" width={size.w} height={size.h} fontFamily={FONT}
            onPointerDown={(e: RPointerEvent) => { if (e.button !== 0) return; svgRef.current!.setPointerCapture(e.pointerId); drag.current = { sx: e.clientX, sy: e.clientY, v }; }}
            onPointerMove={(e) => {
              if (moving) { const s = snapPart(moving, [moving.from[0] + e.clientX - moving.sx, moving.from[1] + e.clientY - moving.sy]); setMoving({ ...moving, ...s }); return; }
              const d = drag.current; if (d && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 3) setView({ ...d.v, x: d.v.x + e.clientX - d.sx, y: d.v.y + e.clientY - d.sy });
            }}
            onPointerUp={() => {
              drag.current = null;
              if (!moving) return;
              setMoving(null);
              if (Math.hypot(moving.at[0] - moving.from[0], moving.at[1] - moving.from[1]) < 2) return;
              // Kept relative to the block's top centre, in drawing units, so it stays put when zooming or exploding.
              const at: [number, number] = [(moving.at[0] - moving.base[0]) / v.k, (moving.at[1] - moving.base[1]) / v.k];
              const field = moving.part === 'label' ? 'labelAt' : moving.part === 'end' ? 'leaderEnd' : 'leaderBend';
              const next = { ...(settings[field] ?? {}) };
              if (moving.part === 'end' && at[0] === 0 && at[1] === 0) delete next[moving.key]; else next[moving.key] = at;
              set({ [field]: next });
            }}>
            <g id="Levels">
              {scene.levels.map((l) => (
                <g key={l.id} id={layerId(`Level ${l.name}`)}>
                  {l.faces.map((f, i) => <FacePath key={i} f={f} T={P} width={f.strokeWidth ?? 0.8} />)}
                  {l.guides.map(([a, b], i) => {
                    const [x1, y1] = P(a), [x2, y2] = P(b);
                    return <line key={`g${i}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#7d8790" strokeWidth={1} strokeDasharray="4 4" />;
                  })}
                </g>
              ))}
            </g>
            <g id="Level-tags">
              {scene.levels.map((l) => {
                const [x, y] = P(l.tag);
                return (
                  <g key={`t-${l.id}`}>
                    <line x1={x + 4} y1={y} x2={x + 16} y2={y} stroke="#7d8790" strokeWidth={1} />
                    <text x={x + 20} y={y - 2} fontSize={13 * style.textScale} fontWeight={700} fill={INK}>{l.name}</text>
                    <text x={x + 20} y={y + 2 + 11 * style.textScale} fontSize={11 * style.textScale} fill={SUB}>{l.sub}</text>
                  </g>
                );
              })}
            </g>
            {settings.labels && (
              <g id="Labels">
                {anchors.map((a) => {
                  const [ax, ay] = a.at, [lx, ly] = a.from;
                  // The text sits on the far side of the leader's start from where the leader goes.
                  const toward = a.bend ?? a.at;
                  const right = lx > toward[0];
                  const pts: XY[] = leader === 'straight' ? [a.from, a.at] : [a.from, [right ? lx - 10 : lx + 10, ly], ...(a.bend ? [a.bend] : []), a.at];
                  const fs = 11.5 * style.textScale;
                  const text = `${clip(splitDeptKey(a.dept)[1], 26)}${style.areas && a.area ? ` · ${Math.round(a.area).toLocaleString('en-GB')} m²` : ''}`;
                  return (
                    <g key={a.key}>
                      <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke="#7d8790" strokeWidth={0.8 * style.lineScale} pointerEvents="none" />
                      <circle cx={ax} cy={ay} r={2 * Math.max(1, style.lineScale * 0.8)} fill={INK} pointerEvents="none" />
                      <circle data-ui cx={ax} cy={ay} r={7} fill="transparent" style={{ cursor: 'move' }} onPointerDown={(e) => downPart(e, a, 'end')}><title>Drag to move the leader's end</title></circle>
                      {a.bend && <rect data-ui x={a.bend[0] - 3.5} y={a.bend[1] - 3.5} width={7} height={7} fill="#fff" stroke="#7d8790" style={{ cursor: 'move' }} onPointerDown={(e) => downPart(e, a, 'bend')}><title>Drag to move the bend</title></rect>}
                      <text x={right ? lx + 4 : lx - 4} y={ly + fs * 0.35} fontSize={fs} textAnchor={right ? 'start' : 'end'} fill={INK}
                        onPointerDown={(e) => downPart(e, a, 'label')} style={{ cursor: moving?.key === a.key ? 'grabbing' : 'grab' }}>{text}</text>
                    </g>
                  );
                })}
                {moving?.guides && (
                  <g data-ui stroke="#d6336c" strokeWidth={1} strokeDasharray="4 3" pointerEvents="none">
                    {moving.guides.x !== undefined && <line x1={moving.guides.x} y1={0} x2={moving.guides.x} y2={size.h} />}
                    {moving.guides.y !== undefined && <line x1={0} y1={moving.guides.y} x2={size.w} y2={moving.guides.y} />}
                  </g>
                )}
              </g>
            )}
            {settings.show === 'blocks' && (
              <g id="Assembled">
                {assembled.levels.map((l) => l.faces.map((f, i) => <FacePath key={`a-${l.id}-${i}`} f={f} T={Q} width={0.5} />))}
                <text x={size.w - 135} y={size.h - 10} fontSize={11} textAnchor="middle" fill={SUB}>Assembled</text>
              </g>
            )}
            <g id="Legend">
              {scene.depts.map((d, i) => {
                const col = Math.floor(i / legendRows), row = i % legendRows;
                const x = 20 + col * 190, y = size.h - bottom + 22 + row * 17;
                return (
                  <g key={d}>
                    <rect x={x} y={y - 10} width={12} height={12} rx={2} fill={colour.get(d)} />
                    <text x={x + 18} y={y} fontSize={11.5 * Math.min(1.3, style.textScale)} fill={INK}>{clip(splitDeptKey(d)[1], 28)}</text>
                  </g>
                );
              })}
              {settings.show === 'blocks' && (option.cores ?? []).length > 0 && (() => {
                const i = scene.depts.length, col = Math.floor(i / legendRows), row = i % legendRows;
                const x = 20 + col * 190, y = size.h - bottom + 22 + row * 17;
                return <g><rect x={x} y={y - 10} width={12} height={12} rx={2} fill="#fff" stroke="#5b6670" /><text x={x + 18} y={y} fontSize={11.5} fill={INK}>Stair and lift cores</text></g>;
              })()}
            </g>
          </svg>
          {empty && (
            <p className="tip stage-tip">
              {settings.show === 'blocks'
                ? 'Nothing to draw yet: place department blocks in the Block plan tab, or switch to 3D bubbles.'
                : 'Nothing to draw yet: stack some departments first.'}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}

function fitInto(scene: AxonScene, box: { x: number; y: number; w: number; h: number }): View {
  const b = scene.bounds;
  const bw = Math.max(1, b.x1 - b.x0), bh = Math.max(1, b.y1 - b.y0);
  const k = Math.max(0.05, Math.min(box.w / bw, box.h / bh));
  return { k, x: box.x + (box.w - bw * k) / 2 - b.x0 * k, y: box.y + (box.h - bh * k) / 2 - b.y0 * k };
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** One face of the axon: a polygon, or a path when it has openings (a slab with a void cut out). */
function FacePath({ f, T, width }: { f: Face; T: (pt: XY) => XY; width: number }) {
  const pts = (ring: XY[]) => ring.map((pt) => T(pt).join(',')).join(' ');
  const common = { fill: f.fill, stroke: f.stroke, strokeWidth: f.stroke === 'none' ? 0 : width, strokeLinejoin: 'round' as const, strokeDasharray: f.dash, opacity: f.opacity };
  if (!f.holes?.length) return <polygon points={pts(f.points)} {...common} />;
  const d = [f.points, ...f.holes].map((ring) => `M${pts(ring).replace(/ /g, 'L')}Z`).join('');
  return <path d={d} fillRule="evenodd" {...common} />;
}

type LeaderPart = 'label' | 'end' | 'bend';
