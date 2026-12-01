import { useEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type KeyboardEvent as RKeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { ColoursButton } from './ColoursDialog';
import { endLabel, RATING_LABEL } from '../model/adjacency';
import {
  addCore, blockLinks, bounds, CORE_REACH, coresForFloorLinks, DEFAULT_GRID, levelFit, polygonArea, rectangle, snapEdges, snapRect,
  snapValue, suggestedFootprint, unplace, type Rect,
  cornerRadius, roundedArea, roundedOutline,
  insertVertex, moveEdge, moveVertex, outlineProblem, pointInPolygon, proportionBlock, removeVertex, repackTray, reshapeBlock, tidyOutline, turnBlock,
  alignBlocks, alignedWith, fitStair, snapStretch, snapStretchFree, STAIR, stairLayout, stairLines,
} from '../model/blockplan';
import { blockStoreys, isVoidOnly } from '../model/axon';
import { closeRooms, moveRooms as moveDeptRooms, openRooms, roomKey, roomName, roomsNeeded, roomsOffSchedule } from '../model/rooms';
import { RoomsCard } from './RoomsCard';
import { deptKey } from '../model/project';
import { activeOption, withOption } from '../model/options';
import { splitDeptKey } from '../model/project';
import { summarise } from '../model/stacking';
import type { Block, Core, DesignOption, Point, Project, Rating, RoomBlock, Space, Underlay } from '../model/types';
import type { Action } from '../state/store';
import { OptionBar, useActiveOption } from './OptionBar';
import { FootprintStyleRows } from './StyleMenu';
import { UnderlayCard } from './UnderlayCard';
import { calibrate, fromPlan, linesPath, planTransform, snapLines, toPlan } from '../model/underlay';
import { linesBounds } from '../io/dxf';
import { filletOutline, footprintStyle } from '../model/styles';
import { downloadPng, downloadSvg, FONT, niceMetres, safeName, wrap } from './svgExport';

/**
 * The department block plan (stage 5, Q26, Q27, Q34): one block per department per level, dragged into the
 * footprint, stretched or reshaped (keeping its area), snapped to the grid and to each other, with adjacency lines.
 * The footprint is typed, drawn, or reshaped on the plan by its corners and sides. Stair and lift cores are on
 * every level. No auto-arrange.
 */

const C = { navy: '#1D3C5E', red: '#C62828', amber: '#E08E0B', desirable: '#4E95CF', avoid: '#8A96A3', ink: '#10263d', sub: '#3c4650', guide: '#d6336c' };
const m2 = (n: number) => `${Math.round(n).toLocaleString('en-GB')} m²`;
const len = (n: number) => `${(Math.round(n * 10) / 10).toLocaleString('en-GB')} m`;

type View = { k: number; x: number; y: number };
type Edge = 'n' | 's' | 'e' | 'w';
/** `rooms`: several rooms selected (shift-click), to move and change together. */
type Sel = { block: string } | { core: string } | { footprint: true } | { room: string } | { rooms: string[] } | { underlay: string } | null;
type Drag =
  | { mode: 'pan'; sx: number; sy: number; v: View; moved: boolean }
  | { mode: 'block'; dept: string; sx: number; sy: number; start: Block; moved: boolean }
  | { mode: 'core'; id: string; sx: number; sy: number; start: Core; moved: boolean }
  | { mode: 'edge'; dept: string; edge: Edge; sx: number; sy: number; start: Block; moved: boolean }
  | { mode: 'draw'; sx: number; sy: number; moved: boolean }
  // the footprint: a corner (`inserted` when it was just added from a side's +), or a side moved square to itself
  | { mode: 'vertex'; i: number; sx: number; sy: number; start: Point[]; moved: boolean; inserted?: boolean }
  | { mode: 'side'; i: number; sx: number; sy: number; start: Point[]; moved: boolean }
  // rooms of an opened department: one moved or stretched, or all of them moved together
  | { mode: 'room'; key: string; sx: number; sy: number; start: RoomBlock; moved: boolean }
  | { mode: 'roomEdge'; key: string; edge: Edge; sx: number; sy: number; start: RoomBlock; moved: boolean }
  | { mode: 'group'; dept: string; sx: number; sy: number; moved: boolean }
  // several selected rooms moved together, snapping by the one dragged
  | { mode: 'rooms'; keys: string[]; key: string; sx: number; sy: number; start: RoomBlock; moved: boolean }
  | { mode: 'underlay'; id: string; sx: number; sy: number; start: Underlay; moved: boolean };

export function BlockPlanView({ project, dispatch, onError }: { project: Project; dispatch: Dispatch<Action>; onError: (e: unknown) => void }) {
  const option = useActiveOption(project, dispatch);
  const [levelId, setLevelId] = useState<string | null>(null);
  const [sel, setSel] = useState<Sel>(null);
  const [draft, setDraft] = useState<{ block?: Block; core?: Core; footprint?: Point[]; room?: RoomBlock; group?: { dept: string; dx: number; dy: number }; multi?: { keys: string[]; dx: number; dy: number }; underlay?: Underlay } | null>(null);
  /** Setting an underlay's scale: the underlay and the points clicked so far. */
  const [calib, setCalib] = useState<{ id: string; pts: Point[] } | null>(null);
  const [drawing, setDrawing] = useState<Point[] | null>(null);
  const [cursor, setCursor] = useState<Point | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [showLines, setShowLines] = useState(true);
  /** Edges the dragged block or core lines up with, drawn as guides while dragging. */
  const [guides, setGuides] = useState<{ xs: number[]; ys: number[] } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const boxRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const lastTap = useRef<{ i: number; t: number } | null>(null); // two clicks on a footprint corner remove it

  const level = option?.levels.find((l) => l.id === levelId) ?? option?.levels[0];
  const fpStyle = footprintStyle(project.styles?.footprint);
  const colour = useMemo(() => new Map(project.departments.map((d) => [d.key, d.colour])), [project.departments]);
  const summary = useMemo(() => (option ? summarise(project, option) : undefined), [project, option]);
  // An underlay's lines as one path, built when its lines or layers change (moving it only changes a transform).
  const underlayPaths = useMemo(() => new Map((project.underlays ?? []).filter((u) => u.kind === 'dxf').map((u) => [u.id, linesPath(u)])), [project.underlays]);
  /** Each underlay's extent in its own units (a DXF's lines, a picture's pixels), to click on it and outline it. */
  const underlayBoxes = useMemo(() => new Map((project.underlays ?? []).map((u) => [u.id,
    u.kind === 'image' ? { x: 0, y: 0, w: u.px?.[0] ?? 0, h: u.px?.[1] ?? 0 } : linesBounds(u.lines ?? [])])), [project.underlays]);
  const underlaySnaps = useMemo(() => {
    const on = (project.underlays ?? []).filter((u) => u.snap && u.kind === 'dxf' && level && u.levels.includes(level.id));
    if (!on.length) return undefined;
    const xs: number[] = [], ys: number[] = [];
    for (const u of on) { const s = snapLines(u); xs.push(...s.xs); ys.push(...s.ys); }
    return { xs, ys };
  }, [project.underlays, level?.id]);

  const edit = (fn: (o: DesignOption) => DesignOption) =>
    dispatch({ type: 'update', recipe: (p) => { const o = activeOption(p); return o ? withOption(p, fn(o)) : p; } });
  /** Saves a block. When one waiting in the tray changes shape (or is sent back), the tray is laid out again. */
  const saveBlock = (nb: Block) => edit((o) => {
    const old = (o.blocks ?? []).find((b) => b.dept === nb.dept && b.level === nb.level);
    const next = { ...o, blocks: (o.blocks ?? []).map((b) => (b === old ? nb : b)) };
    return !nb.placed && old && (old.placed || old.w !== nb.w || old.h !== nb.h) ? repackTray(next, nb.level) : next;
  });

  // A first footprint, sized for the largest level, so there's somewhere to put the blocks.
  useEffect(() => {
    if (option && !option.footprints && option.blocks?.length) {
      edit((o) => (o.footprints ? o : { ...o, footprints: Object.fromEntries(o.levels.map((l) => [l.id, suggestedFootprint(o)])) }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [option?.id, !!option?.footprints, !!option?.blocks?.length]);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.floor(e.contentRect.width), h: Math.floor(e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [!!option]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setDrawing(null); setSel(null); setCalib(null); }
      if (e.key === 'Enter' && drawing && drawing.length >= 3 && level) { finishOutline(drawing); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const vRef = useRef<View>({ k: 1, x: 0, y: 0 });
  const blocks = (option?.blocks ?? []).filter((b) => b.level === level?.id).map((b) => (draft?.block && draft.block.dept === b.dept ? draft.block : b));
  const cores = (option?.cores ?? []).map((c) => (draft?.core && draft.core.id === c.id ? draft.core : c));
  const footprint = draft?.footprint ?? (level ? option?.footprints?.[level.id] : undefined);
  const spaceById = new Map(project.spaces.map((s) => [s.id, s]));
  const deptOfRoom = (r: RoomBlock) => { const s = spaceById.get(r.space); return s ? deptKey(s) : ''; };
  const allRooms = (option?.rooms ?? []).map((r) => {
    if (r.level !== level?.id) return r;
    if (draft?.room && roomKey(draft.room) === roomKey(r)) return draft.room;
    if (draft?.group && deptOfRoom(r) === draft.group.dept) return { ...r, x: r.x + draft.group.dx, y: r.y + draft.group.dy };
    if (draft?.multi && draft.multi.keys.includes(roomKey(r))) return { ...r, x: r.x + draft.multi.dx, y: r.y + draft.multi.dy };
    return r;
  });
  const levelRooms = allRooms.filter((r) => r.level === level?.id);
  const openHere = new Set((option?.openBlocks ?? []).filter((k) => k.startsWith(`${level?.id}|`)).map((k) => k.slice((level?.id.length ?? 0) + 1)));
  /** Underlay lines to snap to (set below when an underlay is shown). */
  const snapExtra = underlaySnaps;
  const v = view ?? fitView([...(footprint ?? []), ...blocks.flatMap(corners), ...cores.flatMap(corners)], size);
  vRef.current = v;

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const px = e.clientX - rect.left, py = e.clientY - rect.top;
      const cur = vRef.current;
      const k = Math.min(200, Math.max(0.2, cur.k * Math.exp(-e.deltaY * 0.0015)));
      const next = { k, x: px - ((px - cur.x) * k) / cur.k, y: py - ((py - cur.y) * k) / cur.k };
      vRef.current = next;
      setView(next);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [!!option]);

  if (!option || !level || !summary) return <div className="main"><p className="tip">Setting up Option A…</p></div>;

  const grid = option.grid ?? DEFAULT_GRID;
  const X = (x: number) => x * v.k + v.x;
  const Y = (y: number) => v.y - y * v.k;
  const toModel = (e: { clientX: number; clientY: number }): Point => {
    const rect = svgRef.current!.getBoundingClientRect();
    return { x: (e.clientX - rect.left - v.x) / v.k, y: (v.y - (e.clientY - rect.top)) / v.k };
  };
  const tol = 10 / v.k;
  const footprints = draft?.footprint ? { ...(option.footprints ?? {}), [level.id]: draft.footprint } : option.footprints;
  const drafted: DesignOption = { ...option, footprints, blocks: blocks.concat((option.blocks ?? []).filter((b) => b.level !== level.id)), cores, rooms: allRooms };
  const fit = levelFit(drafted, level.id, project);
  const links = showLines ? blockLinks(project, drafted, level.id) : [];
  const floorLinks = coresForFloorLinks(project, option);
  const below = option.levels[option.levels.indexOf(level) - 1];
  const ghosts = below ? (option.blocks ?? []).filter((b) => b.level === below.id && b.placed) : [];
  const flagged = new Set([...fit.outside, ...fit.overlaps.flat()]);
  /** Where a department is on this level: its block, or the outline of its rooms when opened. */
  const shapeOf = (dept: string): Rect => {
    const mine = openHere.has(dept) ? levelRooms.filter((r) => deptOfRoom(r) === dept) : [];
    return mine.length ? bounds(mine.flatMap(corners)) : blocks.find((b) => b.dept === dept)!;
  };

  // ---- pointer ----
  const capture = (e: RPointerEvent) => { e.stopPropagation(); svgRef.current!.setPointerCapture(e.pointerId); };
  function downBackground(e: RPointerEvent) {
    if (e.button !== 0) return;
    capture(e);
    drag.current = drawing ? { mode: 'draw', sx: e.clientX, sy: e.clientY, moved: false } : { mode: 'pan', sx: e.clientX, sy: e.clientY, v, moved: false };
  }
  function downBlock(e: RPointerEvent, b: Block) {
    if (e.button !== 0 || drawing || calib) return;
    capture(e);
    drag.current = { mode: 'block', dept: b.dept, sx: e.clientX, sy: e.clientY, start: b, moved: false };
  }
  function downRoom(e: RPointerEvent, r: RoomBlock) {
    if (e.button !== 0 || drawing || calib) return;
    capture(e);
    const key = roomKey(r);
    if (sel && 'rooms' in sel && sel.rooms.includes(key)) drag.current = { mode: 'rooms', keys: sel.rooms, key, sx: e.clientX, sy: e.clientY, start: r, moved: false };
    else drag.current = { mode: 'room', key, sx: e.clientX, sy: e.clientY, start: r, moved: false };
  }
  function downRoomEdge(e: RPointerEvent, r: RoomBlock, edge: Edge) {
    if (e.button !== 0) return;
    capture(e);
    drag.current = { mode: 'roomEdge', key: roomKey(r), edge, sx: e.clientX, sy: e.clientY, start: r, moved: false };
  }
  function downGroup(e: RPointerEvent, dept: string) {
    if (e.button !== 0 || drawing || calib) return;
    capture(e);
    drag.current = { mode: 'group', dept, sx: e.clientX, sy: e.clientY, moved: false };
  }
  function downUnderlay(e: RPointerEvent, u: Underlay) {
    if (e.button !== 0 || drawing || calib) return;
    capture(e);
    drag.current = { mode: 'underlay', id: u.id, sx: e.clientX, sy: e.clientY, start: u, moved: false };
  }
  const roomIn = (key: string) => (option!.rooms ?? []).find((r) => r.level === level!.id && roomKey(r) === key);
  function downCore(e: RPointerEvent, c: Core) {
    if (e.button !== 0 || drawing || calib) return;
    capture(e);
    drag.current = { mode: 'core', id: c.id, sx: e.clientX, sy: e.clientY, start: c, moved: false };
  }
  function downEdge(e: RPointerEvent, b: Block, edge: Edge) {
    if (e.button !== 0) return;
    capture(e);
    drag.current = { mode: 'edge', dept: b.dept, edge, sx: e.clientX, sy: e.clientY, start: b, moved: false };
  }
  function downVertex(e: RPointerEvent, i: number) {
    if (e.button !== 0 || !footprint) return;
    capture(e);
    drag.current = { mode: 'vertex', i, sx: e.clientX, sy: e.clientY, start: footprint, moved: false };
  }
  function downSide(e: RPointerEvent, i: number) {
    if (e.button !== 0 || !footprint) return;
    capture(e);
    drag.current = { mode: 'side', i, sx: e.clientX, sy: e.clientY, start: footprint, moved: false };
  }
  /** The + on a side: a new corner in its middle, which can be dragged out straight away. */
  function downMid(e: RPointerEvent, i: number) {
    if (e.button !== 0 || !footprint) return;
    capture(e);
    const a = footprint[i], b = footprint[(i + 1) % footprint.length];
    const start = insertVertex(footprint, i, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    setDraft({ footprint: start });
    drag.current = { mode: 'vertex', i: i + 1, sx: e.clientX, sy: e.clientY, start, moved: false, inserted: true };
  }
  function move(e: RPointerEvent) {
    if (drawing) setCursor(snapPoint(toModel(e)));
    else if (calib) setCursor(toModel(e));
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.sx) / v.k, dy = -(e.clientY - d.sy) / v.k;
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4) return;
      d.moved = true;
      if (d.mode !== 'pan' && d.mode !== 'draw') setView(v);
    }
    if (d.mode === 'pan') setView({ ...d.v, x: d.v.x + e.clientX - d.sx, y: d.v.y + e.clientY - d.sy });
    else if (d.mode === 'block') {
      const { xs, ys } = snapEdges(option!, level!.id, option!.blocks?.find((b) => b.dept === d.dept && b.level === level!.id), snapExtra);
      const nb = snapRect({ ...d.start, x: d.start.x + dx, y: d.start.y + dy }, xs, ys, grid, tol);
      setDraft({ block: nb });
      setGuides(alignedWith(nb, xs, ys));
    } else if (d.mode === 'core') {
      const { xs, ys } = snapEdges(option!, level!.id, option!.cores?.find((c) => c.id === d.id), snapExtra);
      const nc = snapRect({ ...d.start, x: d.start.x + dx, y: d.start.y + dy }, xs, ys, grid, tol);
      setDraft({ core: nc });
      setGuides(alignedWith(nc, xs, ys));
    } else if (d.mode === 'edge') {
      // The dragged side, or the side that follows it, snaps to the edges of the blocks, cores and footprint nearby.
      const p = toModel(e);
      const { xs, ys } = snapEdges(option!, level!.id, option!.blocks?.find((b) => b.dept === d.dept && b.level === level!.id), snapExtra);
      const nb = snapStretch(d.start, d.edge, d.edge === 'e' || d.edge === 'w' ? p.x : p.y, xs, ys, grid, tol);
      setDraft({ block: nb });
      setGuides(alignedWith(nb, xs, ys));
    } else if (d.mode === 'room') {
      const { xs, ys } = snapEdges(option!, level!.id, roomIn(d.key), snapExtra);
      const nr = snapRect({ ...d.start, x: d.start.x + dx, y: d.start.y + dy }, xs, ys, grid, tol);
      setDraft({ room: nr });
      setGuides(alignedWith(nr, xs, ys));
    } else if (d.mode === 'rooms') {
      const mine = (option!.rooms ?? []).filter((r) => r.level === level!.id && d.keys.includes(roomKey(r)));
      const { xs, ys } = snapEdges(option!, level!.id, mine, snapExtra);
      const nr = snapRect({ ...d.start, x: d.start.x + dx, y: d.start.y + dy }, xs, ys, grid, tol);
      setDraft({ multi: { keys: d.keys, dx: nr.x - d.start.x, dy: nr.y - d.start.y } });
      setGuides(alignedWith(nr, xs, ys));
    } else if (d.mode === 'roomEdge') {
      const p = toModel(e);
      const { xs, ys } = snapEdges(option!, level!.id, roomIn(d.key), snapExtra);
      // A room sized freely moves just the edge dragged; otherwise it keeps its area.
      const nr = (d.start.free ? snapStretchFree : snapStretch)(d.start, d.edge, d.edge === 'e' || d.edge === 'w' ? p.x : p.y, xs, ys, grid, tol);
      setDraft({ room: nr });
      setGuides(alignedWith(nr, xs, ys));
    } else if (d.mode === 'underlay') {
      setDraft({ underlay: { ...d.start, x: d.start.x + dx, y: d.start.y + dy } });
    } else if (d.mode === 'group') {
      // The rooms move together, snapping to the grid by the whole step.
      setDraft({ group: { dept: d.dept, dx: Math.round(dx / grid) * grid, dy: Math.round(dy / grid) * grid } });
    } else if (d.mode === 'vertex') {
      // A corner snaps to the grid and lines up with the other corners, so square corners are easy to keep.
      const p = toModel(e);
      const others = d.start.filter((_, j) => j !== d.i);
      const to = { x: snapValue(p.x, others.map((q) => q.x), grid, tol), y: snapValue(p.y, others.map((q) => q.y), grid, tol) };
      setDraft({ footprint: moveVertex(d.start, d.i, to) });
    } else if (d.mode === 'side') {
      const j = (d.i + 1) % d.start.length;
      const a = d.start[d.i], b = d.start[j];
      const others = d.start.filter((_, k) => k !== d.i && k !== j);
      let by = { x: dx, y: dy };
      if (Math.abs(a.y - b.y) < 1e-6) by = { x: 0, y: snapValue(a.y + dy, others.map((q) => q.y), grid, tol) - a.y };
      else if (Math.abs(a.x - b.x) < 1e-6) by = { x: snapValue(a.x + dx, others.map((q) => q.x), grid, tol) - a.x, y: 0 };
      setDraft({ footprint: moveEdge(d.start, d.i, by) });
    }
  }

  /**
   * What a click on an empty part of the plan picks: the footprint and any underlays under the point. Clicking the
   * same place again picks the next one down (the underlay under the footprint, say), as in CAD.
   */
  function clickPlan(p: Point) {
    const under = (project.underlays ?? []).filter((u) => u.levels.includes(level!.id)).reverse()
      .filter((u) => { const b = underlayBoxes.get(u.id); const q = fromPlan(u, p); return !!b && q.x >= b.x && q.x <= b.x + b.w && q.y >= b.y && q.y <= b.y + b.h; });
    const list: Sel[] = [
      ...under.filter((u) => u.onTop).map((u) => ({ underlay: u.id })),
      ...(footprint && pointInPolygon(p, footprint) ? [{ footprint: true as const }] : []),
      ...under.filter((u) => !u.onTop).map((u) => ({ underlay: u.id })),
    ];
    const key = (s: Sel) => (s && 'underlay' in s ? `u:${s.underlay}` : s && 'footprint' in s ? 'fp' : '');
    const i = list.findIndex((s) => key(s) === key(sel));
    setSel(list.length ? list[(i + 1) % list.length] : null);
  }
  /** A click while setting an underlay's scale: two points (snapped to its line ends), then the distance between them. */
  function calibrationClick(p0: Point) {
    if (!calib) return;
    const p = snapExtra ? { x: snapValue(p0.x, snapExtra.xs, 1e-9, tol), y: snapValue(p0.y, snapExtra.ys, 1e-9, tol) } : p0;
    const pts = [...calib.pts, p];
    if (pts.length < 2) { setCalib({ ...calib, pts }); return; }
    const now = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    const t = window.prompt(`Those points are ${len(now)} apart on the plan now. How far apart should they be, in metres?`, String(Math.round(now * 100) / 100));
    const metres = Number(t);
    const id = calib.id;
    setCalib(null);
    if (t === null || !(metres > 0)) return;
    dispatch({ type: 'update', recipe: (pr) => ({ ...pr, underlays: (pr.underlays ?? []).map((x) => (x.id === id ? { ...calibrate(x, pts[0], pts[1], metres), paperScale: undefined } : x)) }) });
  }
  /** Saves a room (moving one puts its department's block on the plan too, so the axon draws it). */
  const saveRoom = (nr: RoomBlock) => saveRooms([nr]);
  /** Saves rooms on one level, putting their departments' blocks on the plan. */
  function saveRooms(list: RoomBlock[]) {
    if (!list.length) return;
    const byKey = new Map(list.map((r) => [`${r.level}|${roomKey(r)}`, r]));
    const depts = new Set(list.map((r) => `${r.level}|${deptOfRoom(r)}`));
    edit((o) => ({
      ...o,
      rooms: (o.rooms ?? []).map((r) => byKey.get(`${r.level}|${roomKey(r)}`) ?? r),
      blocks: (o.blocks ?? []).map((b) => (depts.has(`${b.level}|${b.dept}`) && !b.placed ? { ...b, placed: true } : b)),
    }));
  }
  /** A shift- (or Ctrl-) click on a room adds it to the selection, or takes it out. */
  function toggleRoom(key: string) {
    const now = sel && 'rooms' in sel ? sel.rooms : sel && 'room' in sel ? [sel.room] : [];
    const next = now.includes(key) ? now.filter((k) => k !== key) : [...now, key];
    setSel(next.length === 0 ? null : next.length === 1 ? { room: next[0] } : { rooms: next });
  }
  /** Saves an edited footprint for this level, unless it no longer makes a usable outline. */
  function commitFootprint(pts: Point[]) {
    const clean = tidyOutline(pts);
    const problem = outlineProblem(clean);
    if (problem) { onError(new Error(`${problem} It was put back as it was.`)); return; }
    const id = level!.id;
    edit((o) => ({ ...o, footprints: { ...(o.footprints ?? {}), [id]: clean } }));
  }
  function up(e: RPointerEvent) {
    const d = drag.current;
    drag.current = null;
    setGuides(null);
    if (!d) return;
    if (d.mode === 'draw') {
      if (!d.moved && drawing) addOutlinePoint(snapPoint(toModel(e)));
      return;
    }
    if (d.mode === 'pan') {
      if (!d.moved && calib) { calibrationClick(toModel(e)); return; }
      // A click inside the footprint (not on a block) selects it for editing.
      if (!d.moved) clickPlan(toModel(e));
      return;
    }
    if (d.mode === 'vertex' || d.mode === 'side') {
      const dr = draft?.footprint;
      setDraft(null);
      if (d.moved) { if (dr) commitFootprint(dr); return; }
      if (d.mode === 'vertex' && d.inserted) { commitFootprint(d.start); return; }
      if (d.mode === 'vertex') {
        const now = Date.now(), t = lastTap.current;
        if (t && t.i === d.i && now - t.t < 450) {
          lastTap.current = null;
          if (d.start.length <= 3) onError(new Error('A footprint keeps at least three corners.'));
          else commitFootprint(removeVertex(d.start, d.i));
        } else lastTap.current = { i: d.i, t: now };
      }
      return;
    }
    if (!d.moved && (d.mode === 'room' || d.mode === 'rooms') && (e.shiftKey || e.ctrlKey || e.metaKey)) { setDraft(null); toggleRoom(d.key); return; }
    if (!d.moved) {
      setDraft(null);
      setSel(d.mode === 'rooms' ? { room: d.key } : d.mode === 'core' ? { core: d.id } : d.mode === 'room' || d.mode === 'roomEdge' ? { room: d.key } : d.mode === 'underlay' ? { underlay: d.id } : { block: d.dept });
      return;
    }
    const dr = draft;
    setDraft(null);
    if ((d.mode === 'room' || d.mode === 'roomEdge') && dr?.room) { saveRoom(dr.room); setSel({ room: d.key }); return; }
    if (d.mode === 'rooms' && dr?.multi) {
      const { keys, dx: mx, dy: my } = dr.multi;
      saveRooms((option!.rooms ?? []).filter((r) => r.level === level!.id && keys.includes(roomKey(r))).map((r) => ({ ...r, x: Math.round((r.x + mx) * 1000) / 1000, y: Math.round((r.y + my) * 1000) / 1000 })));
      return;
    }
    if (d.mode === 'underlay' && dr?.underlay) {
      const nu = dr.underlay;
      dispatch({ type: 'update', recipe: (p) => ({ ...p, underlays: (p.underlays ?? []).map((x) => (x.id === nu.id ? { ...x, x: nu.x, y: nu.y } : x)) }) });
      return;
    }
    if (d.mode === 'group' && dr?.group) {
      const g = dr.group, lid = level!.id;
      edit((o) => moveDeptRooms(project, o, lid, g.dept, g.dx, g.dy));
      setSel({ block: d.dept });
      return;
    }
    if ((d.mode === 'block' || d.mode === 'edge') && dr?.block) {
      // Moving a block puts it on the plan; stretching one leaves it where it was (in the tray, or on the plan).
      saveBlock(d.mode === 'block' ? { ...dr.block, placed: true } : dr.block);
      setSel({ block: d.dept });
    } else if (d.mode === 'core' && dr?.core) {
      const nc = dr.core;
      edit((o) => ({ ...o, cores: (o.cores ?? []).map((c) => (c.id === nc.id ? nc : c)) }));
      setSel({ core: d.id });
    }
  }

  // ---- footprint outline drawing ----
  function snapPoint(p: Point): Point {
    const pts = drawing ?? [];
    const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
    return { x: snapValue(p.x, xs, grid, tol), y: snapValue(p.y, ys, grid, tol) };
  }
  function addOutlinePoint(p: Point) {
    if (!drawing) return;
    if (drawing.length >= 3 && Math.hypot(p.x - drawing[0].x, p.y - drawing[0].y) * v.k < 10) { finishOutline(drawing); return; }
    setDrawing([...drawing, p]);
  }
  function finishOutline(pts: Point[]) {
    if (pts.length < 3 || polygonArea(pts) < 1) { setDrawing(null); return; }
    const id = level!.id;
    edit((o) => ({ ...o, footprints: { ...(o.footprints ?? {}), [id]: pts } }));
    setDrawing(null);
    setCursor(null);
  }

  // ---- downloads ----
  const title = `${project.info.name} · ${option.name} · ${level.name} block plan`;
  const fileBase = `${safeName(project.info.name)} - ${option.name} - ${level.name} block plan`;
  const exportAs = async (kind: 'svg' | 'png') => {
    try {
      if (kind === 'svg') downloadSvg(svgRef.current!, size.w, size.h, title, fileBase);
      else await downloadPng(svgRef.current!, size.w, size.h, title, fileBase);
    } catch (err) { onError(err); }
  };

  const selBlock = sel && 'block' in sel ? blocks.find((b) => b.dept === sel.block) : undefined;
  const selCore = sel && 'core' in sel ? cores.find((c) => c.id === sel.core) : undefined;
  const selRoom = sel && 'room' in sel ? levelRooms.find((r) => roomKey(r) === sel.room) : undefined;
  const selKeys = new Set(sel && 'rooms' in sel ? sel.rooms : selRoom ? [roomKey(selRoom)] : []);
  const pickedRooms = levelRooms.filter((r) => selKeys.has(roomKey(r)))
    .map((r) => { const s = spaceById.get(r.space)!; return { r, name: roomName(s, r), dept: deptOfRoom(r), schedule: s.areaEach }; });
  /** Rooms shown on this level (of departments opened here). */
  const shownRooms = levelRooms.filter((r) => openHere.has(deptOfRoom(r)));
  /** Ways to select more rooms like the selected ones: the same space line, the same department, everything. */
  const selectMore = (() => {
    if (!pickedRooms.length) return [];
    const out: { label: string; keys: string[]; title?: string }[] = [];
    const spaceIds = new Set(pickedRooms.map((x) => x.r.space));
    const likeSpace = shownRooms.filter((r) => spaceIds.has(r.space));
    if (spaceIds.size === 1 && likeSpace.length > pickedRooms.length) {
      const s = spaceById.get([...spaceIds][0])!;
      out.push({ label: `Every ${s.name} (${likeSpace.length})`, keys: likeSpace.map(roomKey), title: `Selects all the ${s.name} rooms on ${level.name}` });
    }
    const deptIds = new Set(pickedRooms.map((x) => x.dept));
    const likeDept = shownRooms.filter((r) => deptIds.has(deptOfRoom(r)));
    if (deptIds.size === 1 && likeDept.length > pickedRooms.length && likeDept.length > likeSpace.length) {
      out.push({ label: `All of ${splitDeptKey([...deptIds][0])[1]} (${likeDept.length})`, keys: likeDept.map(roomKey) });
    }
    return out;
  })();
  const offSchedule = roomsOffSchedule(project, drafted, level.id);
  const selFoot = !!(sel && 'footprint' in sel && footprint && !drawing);
  const selUnderlay = sel && 'underlay' in sel ? (project.underlays ?? []).find((u) => u.id === sel.underlay && u.levels.includes(level.id)) : undefined;
  const hasSelection = !drawing && (pickedRooms.length > 0 || !!selBlock || !!selCore || selFoot || !!selUnderlay);
  const startDrawing = () => { setDrawing([]); setSel(null); };
  /**
   * The underlays shown on this level, under the blocks or (`top`) over them. Drawn in plan metres through the
   * view's transform, so zooming and panning don't rebuild the lines. Not in the downloads.
   */
  function renderUnderlays(top: boolean) {
    const list = (project.underlays ?? []).filter((u) => u.levels.includes(level!.id) && !!u.onTop === top)
      .map((u) => (draft?.underlay?.id === u.id ? draft.underlay : u));
    if (!list.length) return null;
    return (
      <g data-ui transform={`matrix(${v.k} 0 0 ${-v.k} ${v.x} ${v.y})`}>
        {list.map((u) => (
          <g key={u.id} transform={planTransform(u)} opacity={u.opacity} pointerEvents={u.unlocked ? 'visiblePainted' : 'none'}
            style={{ cursor: u.unlocked ? 'move' : undefined }} onPointerDown={(e) => downUnderlay(e, u)}>
            {u.kind === 'dxf'
              ? <path d={underlayPaths.get(u.id)} fill="none" stroke="#2b2f33" strokeWidth={0.8} vectorEffect="non-scaling-stroke" />
              : u.image && u.px && (
                <g transform="scale(1 -1)"><image href={u.image} x={0} y={-u.px[1]} width={u.px[0]} height={u.px[1]} preserveAspectRatio="none" /></g>
              )}
          </g>
        ))}
      </g>
    );
  }
  function alignLevel() {
    const r = alignBlocks(option!, level!.id);
    if (r.moved) edit(() => r.option);
    setNotice(r.moved ? `Lined up ${r.moved} block${r.moved === 1 ? '' : 's'} on ${level!.name}.` : `Nothing to line up on ${level!.name}: no edges within 1.5 m of each other that could move without overlapping.`);
    window.setTimeout(() => setNotice(null), 4000);
  }
  /** Floor-to-floor height of this level: a stair's risers follow it. */
  const floorHeight = level.height;
  const coreRadiusOf = (c: Core) => Math.max(0, Math.min(c.radius ?? 0, c.w / 2, c.h / 2));
  const copyFootprint = () => edit((o) => ({ ...o, footprints: Object.fromEntries(o.levels.map((l) => [l.id, (footprint ?? []).map((p) => ({ ...p }))])) }));
  const broken = links.filter((l) => l.status === 'too-far' || l.status === 'too-close');
  const scale = niceMetres(90 / v.k);
  const deptOnLevel = (dept: string) => summary.levels.find((r) => r.level.id === level.id)?.depts.find((d) => d.dept === dept);

  return (
    <div className="body">
      <aside className="side">
        <div className="card">
          <h3>{level.name}</h3>
          <div className="stat"><span>Footprint</span><b>{footprint ? m2(fit.footprint) : 'not set'}</b></div>
          <div className="stat"><span>Department blocks</span><b>{m2(fit.blocks)}</b></div>
          <div className="stat"><span>Cores</span><b>{m2(fit.cores)}</b></div>
          <div className="stat"><span>Gross floor area needed</span><b>{m2(fit.needed)}</b></div>
          {footprint && (
            <p className={`small-note${fit.needed > fit.footprint ? ' bad' : ''}`}>
              {fit.needed > fit.footprint ? `Over the footprint by ${m2(fit.needed - fit.footprint)}.` : `Fits, with ${m2(fit.footprint - fit.needed)} to spare (${Math.round((fit.needed / fit.footprint) * 100)}% used).`}
            </p>
          )}
          {fit.unplaced.length > 0 && <p className="small-note">In the tray: {fit.unplaced.map((d) => splitDeptKey(d)[1]).join(', ')}. Drag them into the footprint.</p>}
          {fit.outside.length > 0 && <p className="small-note bad">Outside the footprint: {fit.outside.map((d) => splitDeptKey(d)[1]).join(', ')}.</p>}
          {offSchedule.length > 0 && (
            <p className="small-note">Rooms off the schedule: {offSchedule.map((x) => `${x.name} ${x.area > x.schedule ? '+' : '−'}${Math.round(Math.abs(x.area - x.schedule) * 10) / 10} m²`).join(', ')}.</p>
          )}
          {fit.overlaps.length > 0 && <p className="small-note bad">Overlapping: {fit.overlaps.map(([a, b]) => `${splitDeptKey(a)[1]} / ${splitDeptKey(b)[1]}`).join('; ')}.</p>}
        </div>
        <FootprintCard
          option={option} levelId={level.id} drawing={!!drawing}
          onRect={(w, d, all) => edit((o) => ({ ...o, footprints: { ...(o.footprints ?? {}), ...Object.fromEntries((all ? o.levels.map((l) => l.id) : [level.id]).map((id) => [id, rectangle(w, d)])) } }))}
          onDraw={startDrawing} onCopy={copyFootprint} onEdit={() => setSel({ footprint: true })}
        ><FootprintStyleRows project={project} dispatch={dispatch} /></FootprintCard>
        <UnderlayCard project={project} dispatch={dispatch} level={level} onError={onError}
          target={footprint?.length ? (() => { const b = bounds(footprint); return { x: b.x + b.w / 2, y: b.y + b.h / 2 }; })() : { x: 0, y: 0 }}
          calibrating={calib?.id ?? null} onCalibrate={(id) => setCalib(id ? { id, pts: [] } : null)} />
        <div className="card">
          <h3>Cores</h3>
          <div className="acts" style={{ marginTop: 0 }}>
            <button className="btn small" onClick={() => edit((o) => addCore(o, 'stair'))}>Add a stair</button>
            <button className="btn small" onClick={() => edit((o) => addCore(o, 'lift'))}>Add a lift</button>
          </div>
          {cores.length > 0 && (
            <ul className="rules" style={{ marginTop: 6 }}>
              {cores.map((c) => (
                <li key={c.id} className={selCore?.id === c.id ? 'on' : ''}><button onClick={() => setSel({ core: c.id })}>
                  <i style={{ background: '#fff', border: `1.5px solid ${C.ink}`, borderRadius: 2 }} /><span>{c.name}<small>{len(c.w)} × {len(c.h)}, on every level</small></span>
                </button></li>
              ))}
            </ul>
          )}
          <p className="small-note">Cores are counted in gross on every level (Q34).</p>
        </div>
        <div className="card">
          <h3>Rules not met{broken.length ? ` (${broken.length})` : ''}</h3>
          {broken.length === 0
            ? <p className="small-note" style={{ margin: 0 }}>{links.length ? 'Placed blocks meet their Essential and Avoid ratings.' : 'No ratings between the blocks placed so far.'}</p>
            : (
              <ul className="rules">
                {broken.map((l) => (
                  <li key={`${l.a}|${l.b}`}><button onClick={() => setSel({ block: l.a })}>
                    <i style={{ background: l.status === 'too-far' ? C.red : C.amber }} />
                    <span><b>{splitDeptKey(l.a)[1]}</b> ↔ <b>{splitDeptKey(l.b)[1]}</b><small>{RATING_LABEL[l.rating]}, {l.gap < 0.05 ? 'touching' : `${len(l.gap)} apart`}</small></span>
                  </button></li>
                ))}
              </ul>
            )}
          {floorLinks.length > 0 && (
            <>
              <p className="small-note" style={{ fontWeight: 600 }}>Essential across floors (Q10)</p>
              <ul className="rules">
                {floorLinks.map((f) => (
                  <li key={`${f.entry.a}|${f.entry.b}`}><button disabled>
                    <i style={{ background: f.core ? C.navy : C.red }} />
                    <span>{endLabel(project, f.entry.a).replace(/^.* › /, '')} ↔ {endLabel(project, f.entry.b).replace(/^.* › /, '')}
                      <small>{f.core ? `${f.core.name} serves both` : `No core within ${CORE_REACH} m of both`}</small></span>
                  </button></li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className="card">
          <h3>Selected</h3>
          <p className="small-note" style={{ margin: 0 }}>Click a block, room, core, the footprint or an underlay to edit it in the panel on the plan. Shift-click rooms to pick several.</p>
        </div>
      </aside>
      <section className="main canvas">
        <div className="toolbar">
          <h2>Block plan</h2>
          <OptionBar project={project} dispatch={dispatch} />
          <span className="sep" />
          <div className="seg small levels" role="tablist" aria-label="Level">
            {[...option.levels].reverse().map((l) => (
              <button key={l.id} role="tab" aria-selected={l.id === level.id} className={l.id === level.id ? 'on' : ''} onClick={() => { setLevelId(l.id); setSel(null); setDrawing(null); }}>{l.name}</button>
            ))}
          </div>
          <span className="sep" />
          <label className="check"><input type="checkbox" checked={showLines} onChange={(e) => setShowLines(e.target.checked)} /> Adjacency lines</label>
          {(option.openBlocks?.length ?? 0) > 0 && (
            <label className="check" title="The dashed outline round a department opened into rooms. Off: it shows only while the department is selected, and isn't in the downloads.">
              <input type="checkbox" checked={!option.hideRoomOutlines} onChange={(e) => edit(({ hideRoomOutlines: _h, ...o }) => (e.target.checked ? o : { ...o, hideRoomOutlines: true }))} /> Room outlines</label>
          )}
          <button className="btn small" onClick={alignLevel} disabled={!blocks.some((b) => b.placed)}
            title="Lines up the placed blocks on this level with each other, the cores and the footprint where they're within 1.5 m, closing small gaps. Blocks are moved, not reshaped.">Align</button>
          <label className="check">Grid
            <select value={grid} onChange={(e) => edit((o) => ({ ...o, grid: Number(e.target.value) }))}>
              {[0.25, 0.5, 1, 1.2, 1.5, 3].map((g) => <option key={g} value={g}>{g} m</option>)}
            </select>
          </label>
          <label className="check" title="Corner radius of the department blocks. Drawing only: areas are of the full rectangle.">Corners
            <input className="radius" type="number" min={0} step={0.5} value={option.cornerRadius ?? 0} aria-label="Corner radius, m"
              onChange={(e) => { const r = Math.max(0, Number(e.target.value) || 0); edit(({ cornerRadius: _, ...o }) => (r ? { ...o, cornerRadius: r } : o)); }} /> m
          </label>
          <ColoursButton />
          <button className="btn small" onClick={() => setView(null)} disabled={!view}>Fit</button>
          <button className="btn small" onClick={() => exportAs('svg')}>SVG</button>
          <button className="btn small" onClick={() => exportAs('png')}>PNG</button>
        </div>
        {drawing && (
          <p className="tip" style={{ margin: '0 0 10px' }}>
            Click the corners of the footprint ({drawing.length} so far). Click the first corner, or press Enter, to finish; Esc cancels.
          </p>
        )}
        {notice && !drawing && <p className="tip" style={{ margin: '0 0 10px' }}>{notice}</p>}
        {calib && <p className="tip" style={{ margin: '0 0 10px' }}>Click {calib.pts.length ? 'the second point' : 'a point on the underlay'} (they snap to its line ends), then type the real distance. Esc cancels.</p>}
        <div className="stage" ref={boxRef}>
          <svg ref={svgRef} className="bubbles plan" width={size.w} height={size.h} fontFamily={FONT}
            onPointerDown={downBackground} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; setDraft(null); }}
            style={{ cursor: drawing || calib ? 'crosshair' : undefined }}>
            <Grid v={v} size={size} grid={grid} />
            <g id="Footprint">
              {footprint && (
                <path d={`M${filletOutline(footprint, fpStyle.radius).map((p) => `${X(p.x)},${Y(p.y)}`).join('L')}Z`} fill="#f3f5f7" fillOpacity={fpStyle.fill}
                  stroke={fpStyle.line === 'none' ? 'none' : fpStyle.colour} strokeWidth={fpStyle.weight} strokeDasharray={fpStyle.line === 'dashed' ? `${fpStyle.weight * 5} ${fpStyle.weight * 3}` : undefined} />
              )}
            </g>
            {renderUnderlays(false)}
            <g id="Level-below">
              {ghosts.map((b) => (
                <rect key={`g-${b.dept}`} x={X(b.x)} y={Y(b.y + b.h)} width={b.w * v.k} height={b.h * v.k} rx={cornerRadius(option, b) * v.k} fill="none" stroke="#9aa3ad" strokeDasharray="4 3" strokeWidth={1} pointerEvents="none" />
              ))}
            </g>
            {blocks.some((b) => !b.placed) && <TrayLabel blocks={blocks.filter((b) => !b.placed)} X={X} Y={Y} />}
            <g id="Blocks">
            {blocks.filter((b) => openHere.has(b.dept)).map((b) => (
              <DeptRooms key={`open-${b.dept}`} dept={b.dept} rooms={levelRooms.filter((r) => deptOfRoom(r) === b.dept)} spaces={spaceById}
                colour={colour.get(b.dept) ?? '#999'} X={X} Y={Y} k={v.k} selected={selKeys} flagged={flagged}
                onGroup={(e) => downGroup(e, b.dept)} onRoom={downRoom} selectedDept={selBlock?.dept === b.dept} outline={!option.hideRoomOutlines} />
            ))}
            {blocks.filter((b) => !openHere.has(b.dept)).map((b) => {
              const isSel = selBlock?.dept === b.dept;
              const bad = flagged.has(b.dept);
              const voidHere = (deptOnLevel(b.dept)?.void ?? 0) > 0;
              const rx = cornerRadius(option, b) * v.k;
              return (
                <g key={b.dept} onPointerDown={(e) => downBlock(e, b)} style={{ cursor: 'grab' }}>
                  <rect x={X(b.x)} y={Y(b.y + b.h)} width={b.w * v.k} height={b.h * v.k} rx={rx} fill={colour.get(b.dept) ?? '#999'}
                    fillOpacity={b.placed ? 0.88 : 0.5} stroke={bad ? C.red : '#fff'} strokeWidth={bad ? 2.5 : 1.5} strokeDasharray={b.placed ? undefined : '5 3'} />
                  {voidHere && <rect x={X(b.x)} y={Y(b.y + b.h)} width={b.w * v.k} height={b.h * v.k} rx={rx} fill="url(#void-hatch)" pointerEvents="none" />}
                  <BlockLabel b={b} k={v.k} X={X} Y={Y} voidHere={voidHere} />
                  {isSel && <rect data-ui x={X(b.x) - 2} y={Y(b.y + b.h) - 2} width={b.w * v.k + 4} height={b.h * v.k + 4} rx={rx ? rx + 2 : 0} fill="none" stroke={C.navy} strokeWidth={2.5} pointerEvents="none" />}
                  <title>{`${splitDeptKey(b.dept)[1]}: ${m2(b.w * b.h)}, ${len(b.w)} × ${len(b.h)}${b.placed ? '' : '. Drag it into the footprint.'}`}</title>
                </g>
              );
            })}
            </g>
            <g id="Cores">
              {cores.map((c) => <CoreShape key={c.id} c={c} X={X} Y={Y} k={v.k} sel={selCore?.id === c.id} onDown={(e) => downCore(e, c)} floorHeight={floorHeight} radius={coreRadiusOf(c)} />)}
            </g>
            <g id="Adjacency-lines">
              {links.map((l) => {
                const a = shapeOf(l.a), b = shapeOf(l.b);
                if (l.rating === 'A' && l.status !== 'too-close') return null;
                const st = lineStyle(l.rating, l.status);
                return (
                  <line key={`${l.a}|${l.b}`} x1={X(a.x + a.w / 2)} y1={Y(a.y + a.h / 2)} x2={X(b.x + b.w / 2)} y2={Y(b.y + b.h / 2)}
                    stroke={st.colour} strokeWidth={st.width} strokeDasharray={st.dash} strokeLinecap="round" opacity={0.85} pointerEvents="none" />
                );
              })}
            </g>
            {renderUnderlays(true)}
            {selUnderlay && (() => {
              const u = draft?.underlay?.id === selUnderlay.id ? draft.underlay : selUnderlay;
              const b = underlayBoxes.get(u.id);
              if (!b) return null;
              const pts = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]].map(([x, y]) => toPlan(u, x, y));
              return <polygon data-ui points={pts.map((q) => `${X(q.x)},${Y(q.y)}`).join(' ')} fill="none" stroke={C.guide} strokeWidth={2} strokeDasharray="8 5" pointerEvents="none" />;
            })()}
            {calib && (
              <g data-ui pointerEvents="none">
                {calib.pts.map((p, i) => <circle key={i} cx={X(p.x)} cy={Y(p.y)} r={5} fill="#fff" stroke={C.guide} strokeWidth={2} />)}
                {calib.pts.length === 1 && cursor && <line x1={X(calib.pts[0].x)} y1={Y(calib.pts[0].y)} x2={X(cursor.x)} y2={Y(cursor.y)} stroke={C.guide} strokeDasharray="5 4" />}
              </g>
            )}
            {guides && (
              <g data-ui pointerEvents="none" stroke={C.guide} strokeWidth={1} strokeDasharray="5 4">
                {guides.xs.map((x) => <line key={`gx${x}`} x1={X(x)} y1={0} x2={X(x)} y2={size.h} />)}
                {guides.ys.map((y) => <line key={`gy${y}`} x1={0} y1={Y(y)} x2={size.w} y2={Y(y)} />)}
              </g>
            )}
            {/* In the tray, only the east and south handles: the block keeps its place in the row. */}
            {selBlock && !openHere.has(selBlock.dept) && ((selBlock.placed ? ['n', 's', 'e', 'w'] : ['e', 's']) as Edge[]).map((edge) => {
              const b = selBlock;
              const cx = edge === 'e' ? b.x + b.w : edge === 'w' ? b.x : b.x + b.w / 2;
              const cy = edge === 'n' ? b.y + b.h : edge === 's' ? b.y : b.y + b.h / 2;
              return (
                <rect key={edge} data-ui x={X(cx) - 5} y={Y(cy) - 5} width={10} height={10} rx={2} fill="#fff" stroke={C.navy} strokeWidth={1.5}
                  style={{ cursor: edge === 'e' || edge === 'w' ? 'ew-resize' : 'ns-resize' }} onPointerDown={(e) => downEdge(e, b, edge)}>
                  <title>Drag to change its shape; the area stays the same</title>
                </rect>
              );
            })}
            {selRoom && (['n', 's', 'e', 'w'] as Edge[]).map((edge) => {
              const r = selRoom;
              const cx = edge === 'e' ? r.x + r.w : edge === 'w' ? r.x : r.x + r.w / 2;
              const cy = edge === 'n' ? r.y + r.h : edge === 's' ? r.y : r.y + r.h / 2;
              return (
                <rect key={`r${edge}`} data-ui x={X(cx) - 5} y={Y(cy) - 5} width={10} height={10} rx={2} fill="#fff" stroke={C.navy} strokeWidth={1.5}
                  style={{ cursor: edge === 'e' || edge === 'w' ? 'ew-resize' : 'ns-resize' }} onPointerDown={(e) => downRoomEdge(e, r, edge)}>
                  <title>{r.free ? 'Drag to move this side; the area changes (sized freely)' : 'Drag to change the room\'s shape; its area stays the same'}</title>
                </rect>
              );
            })}
            {selFoot && footprint && <FootprintHandles pts={footprint} X={X} Y={Y} k={v.k} onCorner={downVertex} onSide={downSide} onAdd={downMid} />}
            {drawing && (
              <g data-ui pointerEvents="none">
                <polyline points={[...drawing, ...(cursor ? [cursor] : [])].map((p) => `${X(p.x)},${Y(p.y)}`).join(' ')} fill="none" stroke={C.navy} strokeWidth={2} strokeDasharray="6 4" />
                {drawing.map((p, i) => <circle key={i} cx={X(p.x)} cy={Y(p.y)} r={i === 0 ? 6 : 3.5} fill={i === 0 ? '#fff' : C.navy} stroke={C.navy} strokeWidth={1.5} />)}
              </g>
            )}
            <defs>
              <pattern id="void-hatch-dark" width={8} height={8} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <line x1={0} y1={0} x2={0} y2={8} stroke="#8d96a0" strokeWidth={1} />
              </pattern>
              <pattern id="void-hatch" width={8} height={8} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <line x1={0} y1={0} x2={0} y2={8} stroke="#fff" strokeWidth={2.5} opacity={0.7} />
              </pattern>
            </defs>
            {size.h > 0 && (
              <g pointerEvents="none">
                <g transform={`translate(16 ${size.h - 18})`}>
                  <line x1={0} y1={0} x2={scale * v.k} y2={0} stroke={C.ink} strokeWidth={2} />
                  <line x1={0} y1={-4} x2={0} y2={4} stroke={C.ink} strokeWidth={1.5} />
                  <line x1={scale * v.k} y1={-4} x2={scale * v.k} y2={4} stroke={C.ink} strokeWidth={1.5} />
                  <text x={scale * v.k + 6} y={4} fontSize={11} fill={C.ink}>{scale} m</text>
                </g>
                <g transform={`translate(${size.w - 28} 30)`}>
                  <path d="M0,-14 L6,6 L0,2 L-6,6 Z" fill={C.ink} />
                  <text x={0} y={20} fontSize={11} fontWeight={700} textAnchor="middle" fill={C.ink}>N</text>
                </g>
              </g>
            )}
          </svg>
          {hasSelection && (
            <div className="inspector" onPointerDown={(e) => e.stopPropagation()}>
              <button className="inspector-close" onClick={() => setSel(null)} title="Close (Esc)" aria-label="Close the panel">×</button>
                  {pickedRooms.length > 0 ? (
                <RoomsCard rooms={pickedRooms} level={level.name} colour={colour} onRooms={saveRooms} select={selectMore}
                  onSelect={(keys) => setSel(keys.length === 1 ? { room: keys[0] } : { rooms: keys })}
                  onCloseRooms={(dept) => { setSel({ block: dept }); edit((o) => closeRooms(project, o, level.id, dept)); }} />
              ) : selUnderlay ? (
                <UnderlayCard project={project} dispatch={dispatch} level={level} onError={onError} focus={selUnderlay.id}
                  target={{ x: 0, y: 0 }} calibrating={calib?.id ?? null} onCalibrate={(id) => setCalib(id ? { id, pts: [] } : null)} />
              ) : (
              <SelectedCard
                block={selBlock} core={selCore} level={level.name} colour={colour} planRadius={option.cornerRadius ?? 0}
                footprint={selFoot ? footprint : undefined} levels={option.levels.length} onRedraw={startDrawing} onCopyFootprint={copyFootprint}
                voidArea={selBlock ? (deptOnLevel(selBlock.dept)?.void ?? 0) * summary.spread : 0}
                storeys={selBlock ? { now: blockStoreys(option, selBlock, deptOnLevel(selBlock.dept), option.levels.indexOf(level)), auto: blockStoreys(option, {}, deptOnLevel(selBlock.dept), option.levels.indexOf(level)), max: option.levels.length - option.levels.indexOf(level), voidOnly: isVoidOnly(deptOnLevel(selBlock.dept)) } : undefined}
                floorHeight={floorHeight}
                onBlock={saveBlock}
                onRadiusEverywhere={(r) => edit(({ cornerRadius: _c, ...o }) => ({ ...o, ...(r > 0 ? { cornerRadius: r } : {}), blocks: (o.blocks ?? []).map(({ radius: _r, ...b }) => b) }))}
                rooms={selBlock ? { open: openHere.has(selBlock.dept), count: roomsNeeded(summary, level.id, selBlock.dept).length } : undefined}
                onOpenRooms={(dept) => edit((o) => openRooms(project, o, level.id, dept))}
                onCloseRooms={(dept) => { setSel({ block: dept }); edit((o) => closeRooms(project, o, level.id, dept)); }}
                onCoreRadiusEverywhere={(r) => edit((o) => ({ ...o, cores: (o.cores ?? []).map(({ radius: _r, ...c }) => (r > 0 ? { ...c, radius: r } : c)) }))}
                onCore={(c) => edit((o) => ({ ...o, cores: (o.cores ?? []).map((x) => (x.id === c.id ? c : x)) }))}
                onDeleteCore={(id) => { setSel(null); edit((o) => ({ ...o, cores: (o.cores ?? []).filter((x) => x.id !== id) })); }}
                onSelectRooms={(dept) => { const keys = shownRooms.filter((r) => deptOfRoom(r) === dept).map(roomKey); setSel(keys.length === 1 ? { room: keys[0] } : keys.length ? { rooms: keys } : null); }}
              />
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

const corners = (r: Rect): Point[] => [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y + r.h }];

function fitView(pts: Point[], size: { w: number; h: number }): View {
  if (!pts.length || size.w < 10 || size.h < 10) return { k: 4, x: 40, y: size.h - 40 };
  const b = bounds(pts);
  const pad = 40;
  const k = Math.max(0.2, Math.min(200, (size.w - 2 * pad) / Math.max(1, b.w), (size.h - 2 * pad) / Math.max(1, b.h)));
  return { k, x: size.w / 2 - (b.x + b.w / 2) * k, y: size.h / 2 + (b.y + b.h / 2) * k };
}

function Grid({ v, size, grid }: { v: View; size: { w: number; h: number }; grid: number }) {
  let step = grid;
  while (step * v.k < 12) step *= 5;
  if (size.w < 10) return null;
  const x0 = Math.floor(-v.x / v.k / step) * step, x1 = (size.w - v.x) / v.k;
  const y0 = Math.floor((v.y - size.h) / v.k / step) * step, y1 = v.y / v.k;
  const lines = [];
  for (let x = x0; x <= x1 && lines.length < 400; x += step) lines.push(<line key={`x${x}`} x1={x * v.k + v.x} y1={0} x2={x * v.k + v.x} y2={size.h} />);
  for (let y = y0; y <= y1 && lines.length < 800; y += step) lines.push(<line key={`y${y}`} x1={0} y1={v.y - y * v.k} x2={size.w} y2={v.y - y * v.k} />);
  return <g data-ui stroke="#edf0f3" strokeWidth={1} pointerEvents="none">{lines}</g>;
}

function TrayLabel({ blocks, X, Y }: { blocks: Block[]; X: (x: number) => number; Y: (y: number) => number }) {
  const b = bounds(blocks.flatMap(corners));
  return <text data-ui x={X(b.x)} y={Y(b.y + b.h) - 8} fontSize={12} fill="#6b6d6e" pointerEvents="none">Not placed yet: drag into the footprint</text>;
}

function BlockLabel({ b, k, X, Y, voidHere, plain }: { b: Block; k: number; X: (x: number) => number; Y: (y: number) => number; voidHere: boolean; plain?: boolean }) {
  const w = b.w * k, h = b.h * k;
  if (w < 30 || h < 18) return null;
  const fs = Math.min(14, Math.max(10, Math.min(w, h) / 6));
  const lines = wrap(plain ? b.dept : splitDeptKey(b.dept)[1], Math.max(4, Math.floor((w * 0.9) / (fs * 0.56))), h > 70 ? 3 : h > 44 ? 2 : 1);
  const showArea = h > lines.length * fs * 1.2 + fs;
  const lh = fs * 1.15;
  const total = lines.length + (showArea ? 1 : 0);
  const cx = X(b.x + b.w / 2), cy = Y(b.y + b.h / 2);
  const y0 = cy - ((total - 1) * lh) / 2 + fs * 0.35;
  return (
    <text x={cx} textAnchor="middle" pointerEvents="none" fill={C.ink} stroke="#fff" strokeWidth={3} strokeLinejoin="round" paintOrder="stroke">
      {lines.map((l, i) => <tspan key={i} x={cx} y={y0 + i * lh} fontSize={fs} fontWeight={600}>{l}</tspan>)}
      {showArea && <tspan x={cx} y={y0 + lines.length * lh} fontSize={fs * 0.85} fill={C.sub}>{m2(b.w * b.h)}{voidHere ? ' incl. void' : ''}</tspan>}
    </text>
  );
}

/**
 * A core. A lift: its shaft with a cross. A stair: a dog-leg, drawn from its floor-to-floor height on this level:
 * the treads of both flights, the well between them, the floor and half landings, and a walking line with an arrow
 * up the first flight. The name sits on the floor landing when it fits.
 */
/**
 * A department opened into its rooms: a dashed outline round them (drag it to move them all) and each room in the
 * department's colour with its name and area; a void hatched.
 */
function DeptRooms({ dept, rooms, spaces, colour, X, Y, k, selected, flagged, onGroup, onRoom, selectedDept, outline }: {
  dept: string; rooms: RoomBlock[]; spaces: Map<string, Space>; colour: string; X: (x: number) => number; Y: (y: number) => number; k: number;
  selected: Set<string>; flagged: Set<string>; onGroup: (e: RPointerEvent) => void; onRoom: (e: RPointerEvent, r: RoomBlock) => void; selectedDept: boolean;
  /** The dashed outline round the rooms; without it, it's drawn only while the department is selected (not downloaded). */
  outline: boolean;
}) {
  if (!rooms.length) return null;
  const bb = bounds(rooms.flatMap(corners));
  const pad = 0.6;
  const showOutline = outline || selectedDept;
  return (
    <g>
      {showOutline && <rect data-ui={outline ? undefined : true} x={X(bb.x - pad)} y={Y(bb.y + bb.h + pad)} width={(bb.w + 2 * pad) * k} height={(bb.h + 2 * pad) * k} rx={4} fill={colour} fillOpacity={0.08}
        stroke={colour} strokeWidth={selectedDept ? 2.5 : 1.5} strokeDasharray="6 4" style={{ cursor: 'grab' }} onPointerDown={onGroup}>
        <title>{`${splitDeptKey(dept)[1]}: drag to move all its rooms`}</title>
      </rect>}
      {outline && k * bb.w > 60 && <text x={X(bb.x - pad) + 3} y={Y(bb.y + bb.h + pad) - 4} fontSize={11} fontWeight={700} fill={C.ink} pointerEvents="none">{splitDeptKey(dept)[1]}</text>}
      {rooms.map((r) => {
        const s = spaces.get(r.space);
        const name = s ? roomName(s, r) : r.space;
        const isSel = selected.has(roomKey(r));
        const bad = flagged.has(`${dept} › ${name}`);
        return (
          <g key={roomKey(r)} onPointerDown={(e) => onRoom(e, r)} style={{ cursor: 'grab' }}>
            <rect x={X(r.x)} y={Y(r.y + r.h)} width={r.w * k} height={r.h * k} fill={r.void ? '#fff' : colour} fillOpacity={r.void ? 0.6 : 0.9}
              stroke={bad ? C.red : r.void ? colour : '#fff'} strokeWidth={bad ? 2.5 : 1.2} strokeDasharray={r.void ? '4 3' : undefined} />
            {r.void && <rect x={X(r.x)} y={Y(r.y + r.h)} width={r.w * k} height={r.h * k} fill="url(#void-hatch-dark)" pointerEvents="none" />}
            <BlockLabel b={{ dept: name, level: r.level, x: r.x, y: r.y, w: r.w, h: r.h }} k={k} X={X} Y={Y} voidHere={false} plain />
            {isSel && <rect data-ui x={X(r.x) - 2} y={Y(r.y + r.h) - 2} width={r.w * k + 4} height={r.h * k + 4} fill="none" stroke={C.navy} strokeWidth={2.5} pointerEvents="none" />}
            <title>{`${name}: ${m2(r.w * r.h)}, ${len(r.w)} × ${len(r.h)}${r.free ? ' (sized freely)' : ''}. Shift-click to select several.`}</title>
          </g>
        );
      })}
    </g>
  );
}

function CoreShape({ c, X, Y, k, sel, onDown, floorHeight, radius }: {
  c: Core; X: (x: number) => number; Y: (y: number) => number; k: number; sel: boolean; onDown: (e: RPointerEvent) => void; floorHeight: number; radius: number;
}) {
  const x = X(c.x), y = Y(c.y + c.h), w = c.w * k, h = c.h * k;
  const marks = [];
  let label: { x: number; y: number } | undefined;
  if (c.kind === 'lift') {
    const inset = Math.min(radius * 0.3, c.w / 4, c.h / 4) * k; // keep the cross inside rounded corners
    marks.push(<line key="a" x1={x + inset} y1={y + inset} x2={x + w - inset} y2={y + h - inset} />, <line key="b" x1={x + w - inset} y1={y + inset} x2={x + inset} y2={y + h - inset} />);
  } else {
    const s = stairLines(c, floorHeight);
    s.lines.forEach(([a, b], i) => marks.push(<line key={i} x1={X(a.x)} y1={Y(a.y)} x2={X(b.x)} y2={Y(b.y)} />));
    const [p, q] = s.walk.map((pt) => [X(pt.x), Y(pt.y)]);
    const ang = Math.atan2(q[1] - p[1], q[0] - p[0]);
    const head = Math.min(7, Math.max(3, s.layout.flightWidth * k * 0.35));
    const wing = (t: number) => `${q[0] - head * Math.cos(ang + t)},${q[1] - head * Math.sin(ang + t)}`;
    marks.push(
      <line key="walk" x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} strokeDasharray="5 3" />,
      <polyline key="arrow" points={`${wing(0.5)} ${q[0]},${q[1]} ${wing(-0.5)}`} fill="none" />,
    );
    const lw = s.layout.landing * k, sw = (s.layout.alongX ? c.h : c.w) * k;
    if (Math.min(lw, sw) > 30 && c.name.length * 5.6 < (s.layout.alongX ? lw : sw) - 4) label = { x: X(s.label.x), y: Y(s.label.y) };
  }
  const outline = radius > 0
    ? <path d={`M${roundedOutline(c, radius).map((p) => `${X(p.x)},${Y(p.y)}`).join('L')}Z`} fill="#fff" stroke={C.ink} strokeWidth={sel ? 2.5 : 1.5} />
    : <rect x={x} y={y} width={w} height={h} fill="#fff" stroke={C.ink} strokeWidth={sel ? 2.5 : 1.5} />;
  return (
    <g onPointerDown={onDown} style={{ cursor: 'grab' }}>
      {outline}
      <g stroke={C.ink} strokeWidth={0.8} pointerEvents="none">{marks}</g>
      {label
        ? <text x={label.x} y={label.y + 3.5} fontSize={10} textAnchor="middle" fill={C.ink} pointerEvents="none">{c.name}</text>
        : w > 34 && <text x={x + w / 2} y={y + h + 12} fontSize={10} textAnchor="middle" fill={C.ink} pointerEvents="none">{c.name}</text>}
      <title>{`${c.name}: ${len(c.w)} × ${len(c.h)}, on every level`}</title>
    </g>
  );
}

/** The selected footprint's corners and sides, to drag, with a + on each side to add a corner. Not in downloads. */
function FootprintHandles({ pts, X, Y, k, onCorner, onSide, onAdd }: {
  pts: Point[]; X: (x: number) => number; Y: (y: number) => number; k: number;
  onCorner: (e: RPointerEvent, i: number) => void; onSide: (e: RPointerEvent, i: number) => void; onAdd: (e: RPointerEvent, i: number) => void;
}) {
  const sides = pts.map((a, i) => ({ a, b: pts[(i + 1) % pts.length], i }));
  return (
    <g data-ui>
      <polygon points={pts.map((p) => `${X(p.x)},${Y(p.y)}`).join(' ')} fill="none" stroke={C.navy} strokeWidth={2.5} pointerEvents="none" />
      {sides.map(({ a, b, i }) => {
        const cursor = Math.abs(a.y - b.y) < 1e-6 ? 'ns-resize' : Math.abs(a.x - b.x) < 1e-6 ? 'ew-resize' : 'move';
        return (
          <line key={`s${i}`} x1={X(a.x)} y1={Y(a.y)} x2={X(b.x)} y2={Y(b.y)} stroke="transparent" strokeWidth={12} style={{ cursor }} onPointerDown={(e) => onSide(e, i)}>
            <title>Drag to move this side in or out</title>
          </line>
        );
      })}
      {sides.map(({ a, b, i }) => {
        if (Math.hypot(b.x - a.x, b.y - a.y) * k < 44) return null;
        const cx = X((a.x + b.x) / 2), cy = Y((a.y + b.y) / 2);
        return (
          <g key={`m${i}`} style={{ cursor: 'copy' }} onPointerDown={(e) => onAdd(e, i)}>
            <circle cx={cx} cy={cy} r={6.5} fill="#fff" stroke={C.navy} strokeWidth={1.2} />
            <path d={`M${cx - 3.5},${cy}H${cx + 3.5}M${cx},${cy - 3.5}V${cy + 3.5}`} stroke={C.navy} strokeWidth={1.5} />
            <title>Click to add a corner here, or drag to pull one out</title>
          </g>
        );
      })}
      {pts.map((p, i) => (
        <rect key={`v${i}`} x={X(p.x) - 5.5} y={Y(p.y) - 5.5} width={11} height={11} fill="#fff" stroke={C.navy} strokeWidth={1.8}
          style={{ cursor: 'move' }} onPointerDown={(e) => onCorner(e, i)}>
          <title>Drag to move this corner; double-click to remove it</title>
        </rect>
      ))}
    </g>
  );
}

function FootprintCard({ option, levelId, drawing, onRect, onDraw, onCopy, onEdit, children }: {
  children?: ReactNode;
  option: DesignOption; levelId: string; drawing: boolean;
  onRect: (w: number, d: number, all: boolean) => void; onDraw: () => void; onCopy: () => void; onEdit: () => void;
}) {
  const fp = option.footprints?.[levelId];
  const b = fp ? bounds(fp) : undefined;
  const [w, setW] = useState(b ? String(Math.round(b.w * 10) / 10) : '');
  const [d, setD] = useState(b ? String(Math.round(b.h * 10) / 10) : '');
  useEffect(() => { if (b) { setW(String(Math.round(b.w * 10) / 10)); setD(String(Math.round(b.h * 10) / 10)); } }, [levelId, b?.w, b?.h]);
  const wn = Number(w), dn = Number(d);
  const ok = wn > 0 && dn > 0;
  return (
    <div className="card">
      <h3>Footprint</h3>
      <div className="grossing">
        <input type="number" min={1} step={0.5} value={w} onChange={(e) => setW(e.target.value)} aria-label="Width east–west, m" placeholder="W" />
        <span style={{ alignSelf: 'center' }}>×</span>
        <input type="number" min={1} step={0.5} value={d} onChange={(e) => setD(e.target.value)} aria-label="Depth north–south, m" placeholder="D" />
        <span style={{ alignSelf: 'center', color: 'var(--mute)' }}>m</span>
      </div>
      <div className="acts">
        <button className="btn small" disabled={!ok} onClick={() => onRect(wn, dn, false)}>Set for this level</button>
        <button className="btn small" disabled={!ok} onClick={() => onRect(wn, dn, true)}>All levels</button>
      </div>
      <div className="acts">
        <button className="btn small" onClick={onEdit} disabled={!fp || drawing}>Reshape on the plan</button>
        <button className="btn small" onClick={onDraw} disabled={drawing}>Draw a new outline</button>
        <button className="btn small quiet" onClick={onCopy} disabled={!fp || option.levels.length < 2}>Copy to every level</button>
      </div>
      <p className="small-note">A rectangle typed in, or an outline drawn corner by corner. To reshape it, click the footprint on
        the plan and drag its corners and sides. For a site outline or a Revit plan, use an underlay.</p>
      <details className="look"><summary>Look: corners, line and fill</summary>{children}</details>
    </div>
  );
}

function SelectedCard({ block, core, footprint, level, levels, colour, planRadius, voidArea, storeys, floorHeight, onBlock, onCore, onDeleteCore, onRedraw, onCopyFootprint, onRadiusEverywhere, onCoreRadiusEverywhere, rooms, onOpenRooms, onCloseRooms, onSelectRooms }: {
  rooms?: { open: boolean; count: number }; onOpenRooms: (dept: string) => void; onCloseRooms: (dept: string) => void; onSelectRooms: (dept: string) => void;
  block?: Block; core?: Core; footprint?: Point[]; level: string; levels: number; colour: Map<string, string>; planRadius: number; voidArea: number;
  /** The selected block's height in the axon: now, by default (from the stacking), and the most it can be. */
  storeys?: { now: number; auto: number; max: number; voidOnly: boolean };
  floorHeight: number;
  onBlock: (b: Block) => void; onCore: (c: Core) => void; onDeleteCore: (id: string) => void; onRedraw: () => void; onCopyFootprint: () => void;
  onRadiusEverywhere: (r: number) => void; onCoreRadiusEverywhere: (r: number) => void;
}) {
  if (footprint) {
    const b = bounds(footprint);
    return (
      <div className="card">
        <h3>Selected</h3>
        <div className="pick-title"><b>Footprint</b></div>
        <div className="stat"><span>On {level}</span><b>{m2(polygonArea(footprint))}</b></div>
        <div className="stat"><span>Overall</span><b>{len(b.w)} × {len(b.h)}</b></div>
        <div className="stat"><span>Corners</span><b>{footprint.length}</b></div>
        <ul className="entries">
          <li>Drag a <b>corner</b> to move it.</li>
          <li>Drag a <b>side</b> to move it in or out; the sides next to it stretch.</li>
          <li>Click <b>+</b> on a side to add a corner there, or drag the + to pull one out.</li>
          <li>Double-click a corner to remove it.</li>
        </ul>
        <p className="small-note">Corners snap to the grid and line up with the other corners. Changes are for {level} only.</p>
        <div className="acts">
          <button className="btn small" onClick={onRedraw}>Draw a new outline</button>
          <button className="btn small quiet" onClick={onCopyFootprint} disabled={levels < 2}>Copy to every level</button>
        </div>
      </div>
    );
  }
  if (block) {
    const area = block.w * block.h;
    return (
      <div className="card">
        <h3>Selected</h3>
        <div className="pick-title"><span className="chip" style={{ background: colour.get(block.dept) }} /><b>{splitDeptKey(block.dept)[1]}</b></div>
        <div className="stat"><span>On {level}</span><b>{m2(area)}</b></div>
        {voidArea > 0 && <div className="stat"><span>of which void</span><b>{m2(voidArea)}</b></div>}
        {!rooms?.open && <BlockShape block={block} id={block.dept} onBlock={onBlock} />}
        <label className="stat radius-row"><span>Corner radius</span>
          <span><input className="radius" type="number" min={0} step={0.5} value={block.radius ?? ''} placeholder={String(planRadius)} aria-label="Corner radius for this block, m"
            onChange={(e) => { const t = e.target.value.trim(); const n = { ...block }; if (t === '') delete n.radius; else n.radius = Math.max(0, Number(t) || 0); onBlock(n); }} /> m</span>
        </label>
        {(() => {
          const r = cornerRadius({ cornerRadius: planRadius }, block);
          const mine = block.radius ?? planRadius;
          return (
            <>
              {r > 0 && <p className="small-note" style={{ marginTop: 2 }}>Drawn {m2(roundedArea(block.w, block.h, r))} with rounded corners; areas count the full rectangle.{block.radius === undefined ? ' Same radius as the plan (Corners); type one to change just this block.' : ''}</p>}
              <div className="acts" style={{ marginTop: 2 }}>
                <button className="btn small quiet" onClick={() => onRadiusEverywhere(mine)} title="Sets the plan's corner radius (Corners) to this and clears every block's own radius">
                  {mine > 0 ? `Use ${mine} m on every block` : 'Square corners on every block'}
                </button>
              </div>
            </>
          );
        })()}
        {storeys && levels > 1 && !storeys.voidOnly && (
          <label className="stat radius-row" title="How tall the block stands in the axon. Auto follows the space heights set in the Stacking tab."><span>Axon height</span>
            <select value={block.storeys ?? ''} style={{ maxWidth: '62%' }} onChange={(e) => { const n = { ...block }; if (e.target.value === '') delete n.storeys; else n.storeys = Number(e.target.value); onBlock(n); }}>
              <option value="">Auto: {storeys.auto === 1 ? '1 storey' : `${storeys.auto} storeys`}</option>
              {Array.from({ length: storeys.max }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n === 1 ? '1 storey' : `${n} storeys`}</option>)}
            </select>
          </label>
        )}
        {storeys?.voidOnly && <p className="small-note">All void here: it's over a double-height space below, so the axon cuts it out of this floor's slab.</p>}
        {rooms && rooms.count > 0 && (
          <div className="acts">
            {rooms.open && <button className="btn small" onClick={() => onSelectRooms(block.dept)} title="Selects all its rooms, to move or reshape together">Select its rooms</button>}
            {rooms.open
              ? <button className="btn small" onClick={() => onCloseRooms(block.dept)}>Show as one block</button>
              : <button className="btn small" onClick={() => onOpenRooms(block.dept)} title="Shows the department as its rooms, each to move, stretch and snap">Open into {rooms.count} room{rooms.count === 1 ? '' : 's'}</button>}
          </div>
        )}
        {rooms?.open && <p className="small-note">Drag the dashed outline to move all its rooms; click a room to move or reshape it, shift-click to pick several.</p>}
        {block.placed && !rooms?.open && <div className="acts"><button className="btn small quiet" onClick={() => onBlock(unplace(block))}>Back to the tray</button></div>}
        <p className="small-note">
          {block.placed ? 'Drag the handles' : 'Drag the east or south handle'} to change its shape, or type a width or depth;
          the area stays {m2(area)}. Its area follows the stacking and the net-to-gross factor.
        </p>
      </div>
    );
  }
  if (core) {
    const s = core.kind === 'stair' ? stairLayout(core, floorHeight) : undefined;
    const mm = (n: number) => `${Math.round(n * 1000)} mm`;
    return (
      <div className="card">
        <h3>Selected</h3>
        <div className="pick-title"><b>{core.name}</b></div>
        <div className="grossing">
          <input type="number" min={1} step={0.1} value={core.w} aria-label="Core width, m" onChange={(e) => { const v = Number(e.target.value); if (v > 0.5) onCore({ ...core, w: v }); }} />
          <span style={{ alignSelf: 'center' }}>×</span>
          <input type="number" min={1} step={0.1} value={core.h} aria-label="Core depth, m" onChange={(e) => { const v = Number(e.target.value); if (v > 0.5) onCore({ ...core, h: v }); }} />
          <span style={{ alignSelf: 'center', color: 'var(--mute)' }}>m</span>
        </div>
        <label className="stat radius-row"><span>Corner radius</span>
          <span><input className="radius" type="number" min={0} step={0.25} value={core.radius ?? ''} placeholder="0" aria-label="Corner radius of this core, m"
            onChange={(e) => { const r = Math.max(0, Number(e.target.value) || 0); const { radius: _r, ...rest } = core; onCore(r > 0 ? { ...rest, radius: r } : rest); }} /> m</span>
        </label>
        <div className="acts" style={{ marginTop: 2 }}>
          <button className="btn small quiet" onClick={() => onCoreRadiusEverywhere(core.radius ?? 0)}>{core.radius ? `Use ${core.radius} m on every stair and lift` : 'Square corners on every stair and lift'}</button>
        </div>
        {s && (
          <>
            <div className="stat"><span>On {level} ({len(floorHeight)} floor to floor)</span><b>{s.risers} risers</b></div>
            <div className="stat"><span>Flights</span><b>{s.flights[0]} + {s.flights[1]}, {len(s.flightWidth)} wide</b></div>
            <div className="stat"><span>Riser × going</span><b className={s.tooShort ? 'bad' : ''}>{mm(s.riser)} × {mm(s.going)}</b></div>
            <label className="stat radius-row"><span>Landings</span>
              <span><input className="radius" type="number" min={0.9} step={0.1} value={core.landing ?? ''} placeholder={dims(s.flightWidth)} aria-label="Landing depth, m"
                onChange={(e) => { const t = e.target.value.trim(); const { landing: _l, ...rest } = core; const n = Number(t); onCore(t !== '' && n > 0 ? { ...rest, landing: n } : rest); }} /> m</span>
            </label>
            {s.tooShort && <p className="small-note bad">Too short for this floor height: the goings are under {mm(STAIR.minGoing)}. It needs to be {len(s.lengthNeeded)} long.</p>}
            <div className="acts">
              <button className="btn small" onClick={() => onCore(fitStair(core, floorHeight))} title={`Lengthens or shortens the stair to suit ${len(floorHeight)} floor to floor, at ${mm(STAIR.minGoing)} goings`}>Fit to floor height</button>
              <button className="btn small" onClick={() => onCore({ ...core, w: core.h, h: core.w, x: core.x + (core.w - core.h) / 2, y: core.y + (core.h - core.w) / 2 })}>Turn 90°</button>
            </div>
            <div className="acts">
              <button className="btn small quiet" onClick={() => { const { flip, ...rest } = core; onCore(flip ? rest : { ...rest, flip: true }); }} title="The half landing at the other end">Swap ends</button>
              <button className="btn small quiet" onClick={() => { const { mirror, ...rest } = core; onCore(mirror ? rest : { ...rest, mirror: true }); }} title="The other flight goes up first">Swap flights</button>
            </div>
            <p className="small-note">A dog-leg stair: risers of no more than {mm(STAIR.maxRiser)} from each level's floor-to-floor height, in two flights with a half landing. Check it against Approved Document K.</p>
          </>
        )}
        <div className="acts">
          <button className="btn small" onClick={() => { const name = window.prompt('Name', core.name)?.trim(); if (name) onCore({ ...core, name }); }}>Rename</button>
          <button className="btn small danger" onClick={() => onDeleteCore(core.id)}>Delete</button>
        </div>
      </div>
    );
  }
  return <div className="card"><h3>Selected</h3><p className="small-note" style={{ margin: 0 }}>Click a block or a core. Drag blocks from the tray into the footprint; they snap to the grid and to each other.</p></div>;
}

/** Long side to short side. */
const PROPORTIONS: [string, number][] = [['1:1', 1], ['4:3', 4 / 3], ['3:2', 1.5], ['2:1', 2], ['3:1', 3]];
const dims = (n: number) => String(Math.round(n * 10) / 10);

/** A block's width and depth, typed (the other follows, keeping the area), proportions and a quarter turn. */
function BlockShape<T extends Rect & { placed?: boolean }>({ block, id, onBlock }: { block: T; id: string; onBlock: (b: T) => void }) {
  const [w, setW] = useState(dims(block.w));
  const [d, setD] = useState(dims(block.h));
  /** The field being typed in keeps what's typed; the other one follows the block as it changes. */
  const [typing, setTyping] = useState<'w' | 'd' | null>(null);
  useEffect(() => {
    if (typing !== 'w') setW(dims(block.w));
    if (typing !== 'd') setD(dims(block.h));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, block.w, block.h]);
  const area = block.w * block.h;
  const ratio = Math.max(block.w, block.h) / Math.min(block.w, block.h);
  // Live: the block changes as the number is typed or stepped, once it's a usable size.
  const liveW = (t: string) => { setW(t); const n = Number(t); if (n >= 1 && Math.abs(n - block.w) > 0.005) onBlock(reshapeBlock(block, n)); };
  const liveD = (t: string) => { setD(t); const n = Number(t); if (n >= 1 && Math.abs(n - block.h) > 0.005) onBlock(reshapeBlock(block, area / n)); };
  const done = () => { setTyping(null); setW(dims(block.w)); setD(dims(block.h)); };
  const onEnter = (e: RKeyboardEvent) => { if (e.key === 'Enter') done(); };
  return (
    <>
      <div className="stat shape-row"><span title="Width east–west × depth north–south">Size</span>
        <span>
          <input type="number" min={1} step={0.5} value={w} aria-label="Width, east–west, m" title="East–west. The depth follows, keeping the area."
            onFocus={() => setTyping('w')} onChange={(e) => liveW(e.target.value)} onBlur={done} onKeyDown={onEnter} />
          {' × '}
          <input type="number" min={1} step={0.5} value={d} aria-label="Depth, north–south, m" title="North–south. The width follows, keeping the area."
            onFocus={() => setTyping('d')} onChange={(e) => liveD(e.target.value)} onBlur={done} onKeyDown={onEnter} /> m
        </span>
      </div>
      <div className="stat"><span>Proportion</span><b>1 : {(Math.round(ratio * 100) / 100).toLocaleString('en-GB')}</b></div>
      <div className="shape-acts">
        <div className="seg small" role="group" aria-label="Proportion, long side to short side">
          {PROPORTIONS.map(([label, r]) => (
            <button key={label} className={Math.abs(ratio - r) / r < 0.02 ? 'on' : ''} onClick={() => onBlock(proportionBlock(block, r))}
              title={r === 1 ? 'Square' : `Long side ${label.replace(':', ' to ')} short side, running the way it does now`}>{label}</button>
          ))}
        </div>
        <button className="btn small" onClick={() => onBlock(turnBlock(block))} disabled={ratio < 1.01} title="Swap the width and depth">Turn 90°</button>
      </div>
    </>
  );
}

function lineStyle(rating: Rating, status: string): { colour: string; width: number; dash?: string } {
  if (rating === 'E') return status === 'too-far' ? { colour: C.red, width: 3 } : { colour: C.navy, width: 2.5 };
  if (rating === 'D') return { colour: C.desirable, width: 1.5, dash: '7 5' };
  return { colour: C.amber, width: 3, dash: '1 7' };
}
