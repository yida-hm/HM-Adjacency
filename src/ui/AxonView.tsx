import { useEffect, useMemo, useRef, useState, type Dispatch, type PointerEvent as RPointerEvent } from 'react';
import { ColoursButton } from './ColoursDialog';
import { buildAxon, CORNER_NAMES, DEFAULT_AXON, spreadLabels, type AxonScene, type XY } from '../model/axon';
import { splitDeptKey } from '../model/project';
import type { AxonSettings, Project } from '../model/types';
import type { Action } from '../state/store';
import { OptionBar, useActiveOption } from './OptionBar';
import { downloadPng, downloadSvg, FONT, safeName } from './svgExport';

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
  const labelW = settings.labels ? 190 : 24, tagW = 170, bottom = 150;
  const fit = fitInto(scene, { x: labelW, y: 44, w: Math.max(50, size.w - labelW - tagW), h: Math.max(50, size.h - 44 - bottom) });
  const v = view ?? fit;
  vRef.current = v;
  const P = (pt: XY): XY => [pt[0] * v.k + v.x, pt[1] * v.k + v.y];
  const inset = fitInto(assembled, { x: size.w - 250, y: size.h - bottom + 8, w: 230, h: bottom - 30 });
  const Q = (pt: XY): XY => [pt[0] * inset.k + inset.x, pt[1] * inset.k + inset.y];

  // Labels on leaders, in a column on the left, spread so they don't overlap.
  const anchors = scene.levels.flatMap((l) => l.anchors.map((a) => ({ ...a, at: P(a.at) })));
  const labelYs = settings.labels ? spreadLabels(anchors.map((a) => a.at[1]), 15) : [];

  const title = `${project.info.name} · ${option.name} · ${settings.show === 'bubbles' ? '3D bubble view' : 'Exploded axon'}`;
  const fileBase = `${safeName(project.info.name)} - ${option.name} - ${settings.show === 'bubbles' ? '3D bubbles' : 'axon'}`;
  const exportAs = async (kind: 'svg' | 'png') => {
    try {
      if (kind === 'svg') downloadSvg(svgRef.current!, size.w, size.h, title, fileBase);
      else await downloadPng(svgRef.current!, size.w, size.h, title, fileBase);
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
            <input type="range" min={0} max={Math.max(30, scene.explode * 2)} step={1} value={scene.explode} onChange={(e) => set({ explode: Number(e.target.value) })} />
          </label>
          {settings.explode !== undefined && <button className="btn small quiet" onClick={() => dispatch({ type: 'update', recipe: (p) => { const { explode: _e, ...rest } = p.axon ?? DEFAULT_AXON; return { ...p, axon: rest }; } })}>Back to auto</button>}
          <label className="check"><input type="checkbox" checked={settings.labels} onChange={(e) => set({ labels: e.target.checked })} /> Labels on leaders</label>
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
          <button className="btn small" onClick={() => setView(null)} disabled={!view}>Fit</button>
          <button className="btn small" onClick={() => exportAs('svg')} disabled={empty}>SVG</button>
          <button className="btn small" onClick={() => exportAs('png')} disabled={empty}>PNG</button>
        </div>
        <div className="stage" ref={boxRef}>
          <svg ref={svgRef} className="bubbles" width={size.w} height={size.h} fontFamily={FONT}
            onPointerDown={(e: RPointerEvent) => { if (e.button !== 0) return; svgRef.current!.setPointerCapture(e.pointerId); drag.current = { sx: e.clientX, sy: e.clientY, v }; }}
            onPointerMove={(e) => { const d = drag.current; if (d && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 3) setView({ ...d.v, x: d.v.x + e.clientX - d.sx, y: d.v.y + e.clientY - d.sy }); }}
            onPointerUp={() => { drag.current = null; }}>
            {scene.levels.map((l) => (
              <g key={l.id}>
                {l.faces.map((f, i) => (
                  <polygon key={i} points={f.points.map((pt) => P(pt).join(',')).join(' ')} fill={f.fill} stroke={f.stroke} strokeWidth={f.strokeWidth ?? 0.8} strokeLinejoin="round" />
                ))}
                {l.guides.map(([a, b], i) => {
                  const [x1, y1] = P(a), [x2, y2] = P(b);
                  return <line key={`g${i}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#7d8790" strokeWidth={1} strokeDasharray="4 4" />;
                })}
              </g>
            ))}
            {scene.levels.map((l) => {
              const [x, y] = P(l.tag);
              return (
                <g key={`t-${l.id}`}>
                  <line x1={x + 4} y1={y} x2={x + 16} y2={y} stroke="#7d8790" strokeWidth={1} />
                  <text x={x + 20} y={y - 2} fontSize={13} fontWeight={700} fill={INK}>{l.name}</text>
                  <text x={x + 20} y={y + 13} fontSize={11} fill={SUB}>{l.sub}</text>
                </g>
              );
            })}
            {settings.labels && anchors.map((a, i) => {
              const y = labelYs[i];
              const [ax, ay] = a.at;
              return (
                <g key={`l${i}`} pointerEvents="none">
                  <polyline points={`${labelW - 12},${y} ${labelW - 2},${y} ${ax},${ay}`} fill="none" stroke="#7d8790" strokeWidth={0.8} />
                  <circle cx={ax} cy={ay} r={2} fill={INK} />
                  <text x={labelW - 16} y={y + 4} fontSize={11.5} textAnchor="end" fill={INK}>{clip(splitDeptKey(a.dept)[1], 26)}</text>
                </g>
              );
            })}
            {settings.show === 'blocks' && (
              <g>
                {assembled.levels.map((l) => l.faces.map((f, i) => (
                  <polygon key={`a-${l.id}-${i}`} points={f.points.map((pt) => Q(pt).join(',')).join(' ')} fill={f.fill} stroke={f.stroke} strokeWidth={0.5} strokeLinejoin="round" />
                )))}
                <text x={size.w - 135} y={size.h - 10} fontSize={11} textAnchor="middle" fill={SUB}>Assembled</text>
              </g>
            )}
            <g>
              {scene.depts.map((d, i) => {
                const col = Math.floor(i / legendRows), row = i % legendRows;
                const x = 20 + col * 190, y = size.h - bottom + 22 + row * 17;
                return (
                  <g key={d}>
                    <rect x={x} y={y - 10} width={12} height={12} rx={2} fill={colour.get(d)} />
                    <text x={x + 18} y={y} fontSize={11.5} fill={INK}>{clip(splitDeptKey(d)[1], 28)}</text>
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
