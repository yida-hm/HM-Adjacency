import { buildGraph, freshLayout } from './bubbles';
import { cornerRadius, rectPoints, roundedOutline } from './blockplan';
import { isOpen, roomsOf } from './rooms';
import { blockArea, summarise, type DeptOnLevel } from './stacking';
import { drawingStyle, filletOutline, footprintStyle, outlineColour } from './styles';
import type { AxonSettings, Block, DesignOption, Point, Project } from './types';

/**
 * The exploded axon (stage 6, Q29, Q30, Q31): levels drawn as grey slabs with the department blocks standing on
 * them, cores in white, side faces darker, levels pulled apart with dashed alignment lines. The same renderer
 * draws a 3D bubble view (department discs on each level). Pure geometry: the view scales and labels it.
 */

export const DEFAULT_AXON: AxonSettings = { corner: 0, labels: true, projection: 'iso', show: 'blocks' };
/** Which corner each `corner` setting looks from. */
export const CORNER_NAMES = ['south-east', 'south-west', 'north-west', 'north-east'];
const SLAB = 0.3;

export type XY = [number, number];

export interface Face {
  points: XY[];
  fill: string;
  stroke: string;
  strokeWidth?: number;
  opacity?: number;
  /** Openings in the face (a slab with a void over a double-height space below). */
  holes?: XY[][];
  /** Dashed edges (the upper part of a double-height space, drawn see-through in the exploded view). */
  dash?: string;
}

export interface LevelScene {
  id: string;
  name: string;
  /** Height and gross, for the level's tag. */
  sub: string;
  faces: Face[];
  /** Top centre of each department's block (or disc) on this level, for labels on leaders, and its area. */
  anchors: { dept: string; at: XY; area?: number }[];
  /** Where the level's tag goes: the right-most point of its slab. */
  tag: XY;
  /** Dashed alignment lines up to the next level, drawn before it so it covers their far ends. */
  guides: [XY, XY][];
}

export interface AxonScene {
  /** The gap between levels used, metres. */
  explode: number;
  /** The gap the drawing would use by itself, and the most the slider offers. */
  autoExplode: number;
  maxExplode: number;
  levels: LevelScene[];
  /** Dashed alignment lines between exploded levels. */
  guides: [XY, XY][];
  bounds: { x0: number; y0: number; x1: number; y1: number };
  /** Departments drawn, for the legend. */
  depts: string[];
}

/** Darker shade of a #rrggbb colour, for side faces. */
export function shade(hex: string, f: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.round(Math.max(0, Math.min(255, v * f)));
  return `rgb(${c(n >> 16)}, ${c((n >> 8) & 255)}, ${c(n & 255)})`;
}

/**
 * Plan (metres, x east, y north) to drawing. The plan is turned so the chosen corner faces the viewer, then
 * projected: isometric (30°) or planometric (45°, the plan undistorted), verticals true height. Drawing y runs down.
 */
export function projector(settings: Pick<AxonSettings, 'corner' | 'projection'>, centre: Point) {
  const a = ((settings.projection === 'planometric' ? 45 : 30) * Math.PI) / 180;
  const ca = Math.cos(a), sa = Math.sin(a);
  const turns = ((Math.round(settings.corner) % 4) + 4) % 4;
  /** Plan point → (p, q): p and q grow towards the viewer. */
  const pq = (x: number, y: number): XY => {
    let dx = x - centre.x, dy = y - centre.y;
    for (let i = 0; i < turns; i++) [dx, dy] = [-dy, dx];
    return [dx, -dy];
  };
  const toScreen = (p: number, q: number, z: number): XY => [(p - q) * ca, (p + q) * sa - z];
  return { pq, toScreen, at: (x: number, y: number, z: number): XY => { const [p, q] = pq(x, y); return toScreen(p, q, z); } };
}

type Box = {
  p0: number; p1: number; q0: number; q1: number; z0: number; z1: number; fill: string; stroke: string; dept?: string;
  strokeWidth?: number;
  opacity?: number;
  /** The upper storeys of a double-height space, drawn see-through with dashed edges. */
  ghost?: boolean;
  area?: number;
  /** A block with rounded corners: its outline in (p, q). */
  outline?: XY[];
};

function boxFaces(b: Box, toScreen: (p: number, q: number, z: number) => XY): Face[] {
  const faces = b.outline ? roundedFaces(b, b.outline, toScreen) : squareFaces(b, toScreen);
  for (const f of faces) {
    if (b.opacity !== undefined && b.opacity < 1) f.opacity = b.opacity;
    if (b.strokeWidth !== undefined && f.stroke === b.stroke) f.strokeWidth = b.strokeWidth;
    if (b.ghost) { f.dash = '4 3'; f.stroke = shade(b.fill, 0.55); f.strokeWidth = 0.9; }
  }
  return faces;
}

function squareFaces(b: Box, toScreen: (p: number, q: number, z: number) => XY): Face[] {
  const s = (p: number, q: number, z: number) => toScreen(p, q, z);
  const side = b.fill === '#ffffff' ? '#e9edf1' : shade(b.fill, 0.78);
  const front = b.fill === '#ffffff' ? '#d8dee5' : shade(b.fill, 0.62);
  return [
    { points: [s(b.p1, b.q0, b.z0), s(b.p1, b.q1, b.z0), s(b.p1, b.q1, b.z1), s(b.p1, b.q0, b.z1)], fill: side, stroke: b.stroke },
    { points: [s(b.p0, b.q1, b.z0), s(b.p1, b.q1, b.z0), s(b.p1, b.q1, b.z1), s(b.p0, b.q1, b.z1)], fill: front, stroke: b.stroke },
    { points: [s(b.p0, b.q0, b.z1), s(b.p1, b.q0, b.z1), s(b.p1, b.q1, b.z1), s(b.p0, b.q1, b.z1)], fill: b.fill, stroke: b.stroke },
  ];
}

/**
 * A block with rounded corners: the sides facing the viewer, shaded from the side tone (facing +p) to the front
 * tone (facing +q) as they turn, then the top. Sides have no outline of their own, so the curve reads as one.
 */
function roundedFaces(b: Box, outline: XY[], toScreen: (p: number, q: number, z: number) => XY): Face[] {
  const pts = [...outline];
  let area = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], c = pts[(i + 1) % pts.length]; area += a[0] * c[1] - c[0] * a[1]; }
  if (area < 0) pts.reverse();
  const sides: { mid: number; face: Face }[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], c = pts[(i + 1) % pts.length];
    const nx = c[1] - a[1], ny = a[0] - c[0];
    if (nx + ny <= 1e-9) continue;
    const turn = Math.min(1, Math.max(0, Math.atan2(ny, nx) / (Math.PI / 2)));
    const fill = shade(b.fill, 0.78 - 0.16 * turn);
    sides.push({
      mid: a[0] + c[0] + a[1] + c[1],
      face: { points: [toScreen(a[0], a[1], b.z0), toScreen(c[0], c[1], b.z0), toScreen(c[0], c[1], b.z1), toScreen(a[0], a[1], b.z1)], fill, stroke: fill, strokeWidth: 0.6 },
    });
  }
  sides.sort((x, y) => x.mid - y.mid);
  return [...sides.map((s) => s.face), { points: pts.map(([p, q]) => toScreen(p, q, b.z1)), fill: b.fill, stroke: b.stroke }];
}

/**
 * Back-to-front order for boxes standing on one level: a box goes before another when it lies wholly behind it
 * along p or q. Overlapping boxes fall back to their centres.
 */
export function depthOrder<T extends { p0: number; p1: number; q0: number; q1: number }>(boxes: T[]): T[] {
  const behind = (a: T, b: T) => a.p1 <= b.p0 + 1e-6 || a.q1 <= b.q0 + 1e-6;
  const centre = (a: T) => a.p0 + a.p1 + a.q0 + a.q1;
  const left = [...boxes].sort((a, b) => centre(a) - centre(b));
  const out: T[] = [];
  while (left.length) {
    // the first box that no other remaining box must come before
    let i = left.findIndex((b) => !left.some((a) => a !== b && behind(a, b) && !behind(b, a)));
    if (i < 0) i = 0;
    out.push(left.splice(i, 1)[0]);
  }
  return out;
}

function slabFaces(outline: Point[], z: number, pq: (x: number, y: number) => XY, toScreen: (p: number, q: number, z: number) => XY, holes: Point[][] = []): Face[] {
  const pts = outline.map((p) => pq(p.x, p.y));
  // Make the outline anticlockwise in (p, q) so outward normals are consistent.
  let area = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; }
  if (area < 0) pts.reverse();
  const sides: { mid: number; face: Face }[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const nx = b[1] - a[1], ny = a[0] - b[0]; // outward normal for an anticlockwise outline
    if (nx + ny <= 1e-9) continue; // faces away from the viewer
    sides.push({
      mid: a[0] + b[0] + a[1] + b[1],
      face: { points: [toScreen(a[0], a[1], z - SLAB), toScreen(b[0], b[1], z - SLAB), toScreen(b[0], b[1], z), toScreen(a[0], a[1], z)], fill: '#b9c0c8', stroke: '#8d96a0', strokeWidth: 0.6 },
    });
  }
  sides.sort((x, y) => x.mid - y.mid);
  const top: Face = { points: pts.map(([p, q]) => toScreen(p, q, z)), fill: '#dde2e7', stroke: '#8d96a0', strokeWidth: 0.8 };
  if (holes.length) top.holes = holes.map((h) => h.map((p) => { const [a, b] = pq(p.x, p.y); return toScreen(a, b, z); }));
  return [...sides.map((s) => s.face), top];
}

/**
 * How many storeys a block rises through: its own setting, else as many as the tallest space in it on this level
 * (the Stacking tab's height), never past the top level.
 */
export function blockStoreys(option: DesignOption, block: Pick<Block, 'storeys'>, dept: DeptOnLevel | undefined, levelIndex: number): number {
  const spans = dept?.rooms.map((r) => option.spans?.[r.space.id] ?? 1) ?? [];
  const n = block.storeys ?? Math.max(1, ...spans);
  return Math.max(1, Math.min(Math.round(n), option.levels.length - levelIndex));
}

/** A block that is all void (over a double-height space below): it's cut out of the slab, not drawn as a block. */
export const isVoidOnly = (dept: DeptOnLevel | undefined) => !!dept && dept.void > 0 && dept.net + dept.nonNet <= 0;

/** The explode slider's top end: two and a half times the automatic gap, so upper levels stay in the drawing. */
export const explodeLimit = (auto: number) => Math.max(10, Math.round(auto * 2.5));

/** Convex hull (monotone chain), for the side of a disc. */
function hull(points: XY[]): XY[] {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: XY, a: XY, b: XY) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: XY[] = [], upper: XY[] = [];
  for (const p of pts) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
  for (const p of [...pts].reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/** Department bubble centres in plan metres (x east, y north), from the bubble diagram, laid out if it hasn't been. */
export function bubbleCentres(project: Project): Map<string, Point> {
  const out = new Map<string, Point>();
  const saved = project.bubbles?.positions ?? {};
  let fresh: Map<string, Point> | undefined;
  for (const d of project.departments) {
    let p: Point | undefined = saved[`d:${d.key}`];
    if (!p) {
      if (!fresh) {
        const g = buildGraph(project, { positions: saved, expanded: [] });
        fresh = new Map((g.unplaced ? freshLayout(project, []) : g).nodes.map((n) => [n.dept, { x: n.x, y: n.y }]));
      }
      p = fresh.get(d.key);
    }
    if (p) out.set(d.key, { x: p.x, y: -p.y }); // the bubble diagram's y runs down the screen
  }
  return out;
}

/**
 * The axon scene for an option. `explode` overrides the settings (0 for the assembled model); when neither sets
 * it, levels are pulled apart by about 60% of a level's drawn depth, so a big footprint doesn't hide the level
 * below it.
 */
export function buildAxon(project: Project, option: DesignOption, settings: AxonSettings, explodeOverride?: number): AxonScene {
  const summary = summarise(project, option);
  const colour = new Map(project.departments.map((d) => [d.key, d.colour]));
  const placed = (option.blocks ?? []).filter((b) => b.placed);
  const cores = option.cores ?? [];
  const discs = settings.show === 'bubbles' ? bubbleCentres(project) : undefined;

  // Centre the turn on everything drawn, so the drawing stays in place as the corner changes.
  const plan: Point[] = discs
    ? [...discs.values()]
    : [...Object.values(option.footprints ?? {}).flat(), ...placed.flatMap((b) => [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y + b.h }])];
  const xs = plan.map((p) => p.x), ys = plan.map((p) => p.y);
  const centre = plan.length ? { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 } : { x: 0, y: 0 };
  const { pq, toScreen } = projector(settings, centre);
  const sumPQ = plan.map((p) => { const [a, b] = pq(p.x, p.y); return a + b; });
  const depth = sumPQ.length ? (Math.max(...sumPQ) - Math.min(...sumPQ)) * Math.sin(((settings.projection === 'planometric' ? 45 : 30) * Math.PI) / 180) : 0;
  const autoExplode = Math.max(4, Math.round(depth * 0.6));
  const maxExplode = explodeLimit(autoExplode);
  const explode = explodeOverride ?? Math.min(settings.explode ?? autoExplode, maxExplode);

  const style = drawingStyle(project.styles?.axon, 'axon');
  const slabStyle = footprintStyle(project.styles?.footprint);
  const edge = (fill: string) => (style.outline === 'none' ? 'none' : outlineColour(style, fill));
  const exploded = explode > 0;
  /** The upper storeys of double-height blocks, by level index, for the exploded view. */
  const ghosts: { r: Block; radius: number; fill: string }[][] = [];
  const levels: LevelScene[] = [];
  const guides: [XY, XY][] = [];
  const depts = new Set<string>();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = (pt: XY) => { x0 = Math.min(x0, pt[0]); y0 = Math.min(y0, pt[1]); x1 = Math.max(x1, pt[0]); y1 = Math.max(y1, pt[1]); };

  summary.levels.forEach((row, i) => {
    const level = row.level;
    const base = row.elevation + i * explode;
    const top = base + level.height - SLAB;
    const faces: Face[] = [];
    const anchors: LevelScene['anchors'] = [];
    const outline = option.footprints?.[level.id];

    if (discs) {
      const items = row.depts.map((d) => ({ d, c: discs.get(d.dept), r: Math.sqrt(blockArea(d, summary.spread) / Math.PI) }))
        .filter((x): x is { d: typeof x.d; c: Point; r: number } => !!x.c && x.r > 0);
      const depth = (c: Point) => { const [p, q] = pq(c.x, c.y); return p + q; };
      items.sort((a, b) => depth(a.c) - depth(b.c));
      const z1 = base + Math.min(level.height * 0.4, 1.8);
      for (const { d, c, r } of items) {
        const ring = (z: number) => Array.from({ length: 40 }, (_, k) => {
          const t = (k / 40) * Math.PI * 2;
          const [p, q] = pq(c.x + r * Math.cos(t), c.y + r * Math.sin(t));
          return toScreen(p, q, z);
        });
        const fill = colour.get(d.dept) ?? '#999999';
        faces.push({ points: hull([...ring(base), ...ring(z1)]), fill: shade(fill, 0.7), stroke: shade(fill, 0.55), strokeWidth: 0.6 });
        faces.push({ points: ring(z1), fill, stroke: '#ffffff', strokeWidth: 0.8 });
        const [p, q] = pq(c.x, c.y);
        anchors.push({ dept: d.dept, at: toScreen(p, q, z1) });
        depts.add(d.dept);
      }
    } else {
      const boxes: Box[] = [];
      const holes: Point[][] = [];
      const toBox = (r: { x: number; y: number; w: number; h: number }, fill: string, stroke: string, dept?: string, radius = 0, z1 = top): Box => {
        const a = pq(r.x, r.y), b = pq(r.x + r.w, r.y + r.h);
        const box: Box = { p0: Math.min(a[0], b[0]), p1: Math.max(a[0], b[0]), q0: Math.min(a[1], b[1]), q1: Math.max(a[1], b[1]), z0: base, z1, fill, stroke, dept };
        if (radius > 0) box.outline = roundedOutline(r, radius).map((p) => pq(p.x, p.y));
        return box;
      };
      for (const b of placed.filter((x) => x.level === level.id)) {
        const d = row.depts.find((x) => x.dept === b.dept);
        const radius = cornerRadius(option, b);
        const fill = colour.get(b.dept) ?? '#999999';
        if (isOpen(option, level.id, b.dept)) {
          // Opened into rooms: each room a box as tall as its space rises (or the block's own setting), voids cut out.
          const rooms = roomsOf(project, option, level.id, b.dept);
          let biggest: Box | undefined;
          for (const r of rooms) {
            if (r.void) { holes.push(rectPoints(r)); continue; }
            const span = b.storeys ?? option.spans?.[r.space] ?? 1;
            const n = Math.max(1, Math.min(Math.round(span), option.levels.length - i));
            const tall = exploded ? level.height : summary.levels.slice(i, i + n).reduce((s, x) => s + x.level.height, 0);
            const box = { ...toBox(r, fill, edge(fill), undefined, 0, base + tall - SLAB), strokeWidth: style.outlineWidth, opacity: style.opacity };
            boxes.push(box);
            if (!biggest || r.w * r.h > (biggest.p1 - biggest.p0) * (biggest.q1 - biggest.q0)) biggest = box;
            if (exploded) for (let k = 1; k < n; k++) (ghosts[i + k] ??= []).push({ r: { ...b, ...r, x: r.x, y: r.y, w: r.w, h: r.h }, radius: 0, fill });
          }
          if (biggest) { biggest.dept = b.dept; biggest.area = b.w * b.h; depts.add(b.dept); }
          continue;
        }
        if (isVoidOnly(d)) { holes.push(roundedOutline(b, radius)); continue; }
        // A double-height block rises through the storeys above. Assembled, it's one tall block; exploded, each
        // storey is drawn on its own floor, the upper ones see-through in the void.
        const n = blockStoreys(option, b, d, i);
        const tall = exploded ? level.height : summary.levels.slice(i, i + n).reduce((s, r) => s + r.level.height, 0);
        const box = toBox(b, fill, edge(fill), b.dept, radius, base + tall - SLAB);
        boxes.push({ ...box, strokeWidth: style.outlineWidth, opacity: style.opacity, area: b.w * b.h });
        if (exploded) for (let k = 1; k < n; k++) (ghosts[i + k] ??= []).push({ r: b, radius, fill });
        depts.add(b.dept);
      }
      for (const g of ghosts[i] ?? []) boxes.push({ ...toBox(g.r, g.fill, g.fill, undefined, g.radius), ghost: true, opacity: 0.35 });
      if (outline && slabStyle.axon !== 'hide') {
        const slab = slabFaces(filletOutline(outline, slabStyle.radius), base, pq, toScreen, holes);
        if (slabStyle.axonOpacity < 1) for (const f of slab) f.opacity = slabStyle.axonOpacity;
        faces.push(...slab);
      }
      for (const c of cores) boxes.push(toBox(c, '#ffffff', '#5b6670', undefined, Math.max(0, Math.min(c.radius ?? 0, c.w / 2, c.h / 2))));
      for (const b of depthOrder(boxes)) {
        faces.push(...boxFaces(b, toScreen));
        if (b.dept) anchors.push({ dept: b.dept, at: toScreen((b.p0 + b.p1) / 2, (b.q0 + b.q1) / 2, b.z1), area: b.area });
      }
    }

    for (const f of faces) for (const pt of f.points) grow(pt);
    // The level's tag sits at the right-most point of what's drawn on it.
    let tag: XY = toScreen(0, 0, base);
    for (const f of faces) for (const pt of f.points) if (pt[0] >= tag[0]) tag = pt;
    // Dashed lines from this level's footprint corners up to the next level's slab.
    const up: [XY, XY][] = [];
    const next = summary.levels[i + 1];
    if (!discs && next && explode > 0) {
      const nextBase = next.elevation + (i + 1) * explode;
      for (const p of option.footprints?.[next.level.id] ?? outline ?? []) {
        const [pp, qq] = pq(p.x, p.y);
        up.push([toScreen(pp, qq, top), toScreen(pp, qq, nextBase - SLAB)]);
      }
    }
    guides.push(...up);
    levels.push({
      id: level.id, name: level.name, faces, anchors, tag, guides: up,
      sub: `${level.height.toLocaleString('en-GB')} m · ${Math.round(row.gross).toLocaleString('en-GB')} m² gross`,
    });
  });
  if (!Number.isFinite(x0)) { x0 = y0 = 0; x1 = y1 = 1; }
  const order = new Map(project.departments.map((d, i) => [d.key, i]));
  return { levels, guides, bounds: { x0, y0, x1, y1 }, explode, autoExplode, maxExplode, depts: [...depts].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0)) };
}

/**
 * Spreads labels down a column so they don't overlap: each wants to sit level with its anchor, at least `gap`
 * apart, in anchor order.
 */
export function spreadLabels(wanted: number[], gap: number): number[] {
  const idx = wanted.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  const ys = idx.map((x) => x.y);
  for (let k = 1; k < ys.length; k++) ys[k] = Math.max(ys[k], ys[k - 1] + gap);
  // pull the stack back up so it's centred on what it wanted
  const shift = (ys.reduce((a, y) => a + y, 0) - idx.reduce((a, x) => a + x.y, 0)) / Math.max(1, ys.length);
  const out = new Array<number>(wanted.length);
  idx.forEach((x, k) => { out[x.i] = ys[k] - shift; });
  for (let k = 1; k < idx.length; k++) {
    const a = idx[k - 1].i, b = idx[k].i;
    if (out[b] < out[a] + gap) out[b] = out[a] + gap;
  }
  return out;
}
