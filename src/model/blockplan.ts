import { endDepartment, spaceIndex } from './adjacency';
import { AVOID_MIN_GAP, ESSENTIAL_MAX_GAP } from './bubbles';
import { blockArea, essentialsBetweenFloors, summarise, type FloorLink, type StackingSummary } from './stacking';
import { deptShapes, shapesGap } from './rooms';
import type { Block, Core, DesignOption, Point, Project, Rating } from './types';

/**
 * The department block plan (stage 5, Q26, Q27, Q34). One rectangle per department per level, its area the
 * department's grossed-up area on that level; stretching keeps the area. Metres, x east, y north. No auto-arrange:
 * blocks the user hasn't placed wait in a tray beside the footprint.
 */

export const DEFAULT_GRID = 0.5;
/** Default core sizes (Q34), to be confirmed: a two-flight school stair and an 8-person lift shaft. */
export const CORE_SIZE: Record<Core['kind'], { w: number; h: number; name: string }> = {
  stair: { w: 6.6, h: 3.0, name: 'Stair' },
  lift: { w: 2.5, h: 2.5, name: 'Lift' },
};
/** A core serves an Essential pair between floors when it's within this distance of both departments' blocks (Q10). */
export const CORE_REACH = 10;
const MIN_SIDE = 2;

export type Rect = { x: number; y: number; w: number; h: number };

// ---- rounded corners (drawing only: areas, fit and rules use the rectangle) ----

/** The corner radius a block is drawn with: its own, else the plan's, never more than half its shorter side. */
export function cornerRadius(option: Pick<DesignOption, 'cornerRadius'>, b: Rect & { radius?: number }): number {
  const r = b.radius ?? option.cornerRadius ?? 0;
  return Number.isFinite(r) ? Math.max(0, Math.min(r, b.w / 2, b.h / 2)) : 0;
}

/** Area of a rectangle with rounded corners: each corner cuts off (1 - π/4) r². */
export function roundedArea(w: number, h: number, r: number): number {
  return w * h - (4 - Math.PI) * r * r;
}

/** Outline of a rectangle with rounded corners, anticlockwise from the south-east, `seg` straight pieces per corner. */
export function roundedOutline(b: Rect, r: number, seg = 6): Point[] {
  if (r <= 0) return [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }];
  const corners: [number, number, number][] = [
    [b.x + b.w - r, b.y + r, -90], [b.x + b.w - r, b.y + b.h - r, 0], [b.x + r, b.y + b.h - r, 90], [b.x + r, b.y + r, 180],
  ];
  const out: Point[] = [];
  for (const [cx, cy, start] of corners) {
    for (let i = 0; i <= seg; i++) {
      const t = ((start + (90 * i) / seg) * Math.PI) / 180;
      out.push({ x: cx + r * Math.cos(t), y: cy + r * Math.sin(t) });
    }
  }
  return out;
}

// ---- geometry ----

export function polygonArea(pts: Point[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p.x * q.y - q.x * p.y; }
  return Math.abs(a) / 2;
}

export function bounds(pts: Point[]): Rect {
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

export const rectangle = (w: number, d: number, x = 0, y = 0): Point[] => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + d }, { x, y: y + d }];
export const rectPoints = (r: Rect): Point[] => rectangle(r.w, r.h, r.x, r.y);

export function pointInPolygon(p: Point, pts: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** The rectangle lies within the outline (to 5 cm). */
export function rectInPolygon(r: Rect, pts: Point[]): boolean {
  const e = 0.05;
  const inner = { x: r.x + e, y: r.y + e, w: r.w - 2 * e, h: r.h - 2 * e };
  if (!rectPoints(inner).every((p) => pointInPolygon(p, pts))) return false;
  return !pts.some((p) => p.x > inner.x && p.x < inner.x + inner.w && p.y > inner.y && p.y < inner.y + inner.h);
}

/** Edge-to-edge distance between two rectangles; 0 when they touch or overlap. */
export function rectGap(a: Rect, b: Rect): number {
  const dx = Math.max(0, b.x - (a.x + a.w), a.x - (b.x + b.w));
  const dy = Math.max(0, b.y - (a.y + a.h), a.y - (b.y + b.h));
  return Math.hypot(dx, dy);
}

export function overlapArea(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

const round = (v: number) => Math.round(v * 1000) / 1000;

// ---- blocks ----

/** Block area per department on each level ("levelId|dept" → m²). */
export function blockTargets(project: Project, option: DesignOption, summary: StackingSummary = summarise(project, option)): Map<string, number> {
  const out = new Map<string, number>();
  for (const row of summary.levels) {
    for (const d of row.depts) {
      const a = blockArea(d, summary.spread);
      if (a > 0.01) out.set(`${row.level.id}|${d.dept}`, a);
    }
  }
  return out;
}

/** The block at a new area, keeping its proportions and centre. */
export function resizeBlock<T extends Rect>(b: T, area: number): T {
  const aspect = b.w / b.h;
  const w = Math.sqrt(area * aspect), h = area / w;
  return { ...b, x: round(b.x + (b.w - w) / 2), y: round(b.y + (b.h - h) / 2), w: round(w), h: round(h) };
}

/**
 * Stretches a block by one edge to a new position, keeping its area (Q27): moving the east or west edge changes
 * the width and the height follows, with the north edge fixed; moving the north or south edge changes the height
 * and the width follows, with the west edge fixed.
 */
export function stretchBlock<T extends Rect>(b: T, edge: 'n' | 's' | 'e' | 'w', to: number): T {
  const area = b.w * b.h;
  const top = b.y + b.h;
  if (edge === 'e' || edge === 'w') {
    const right = b.x + b.w;
    const w = Math.min(area / MIN_SIDE, Math.max(MIN_SIDE, edge === 'e' ? to - b.x : right - to));
    const h = area / w;
    return { ...b, x: round(edge === 'e' ? b.x : right - w), w: round(w), h: round(h), y: round(top - h) };
  }
  const h = Math.min(area / MIN_SIDE, Math.max(MIN_SIDE, edge === 'n' ? to - b.y : top - to));
  const w = area / h;
  return { ...b, y: round(edge === 'n' ? b.y : top - h), h: round(h), w: round(w) };
}

/**
 * The block at a new width (east–west), keeping its area: the depth follows. A placed block keeps its centre; a
 * block in the tray keeps its north-west corner, so it stays in its row.
 */
export function reshapeBlock<T extends Rect & { placed?: boolean }>(b: T, width: number): T {
  const area = b.w * b.h;
  const w = Math.min(area / MIN_SIDE, Math.max(MIN_SIDE, width));
  const h = area / w;
  if (b.placed) return { ...b, x: round(b.x + (b.w - w) / 2), y: round(b.y + (b.h - h) / 2), w: round(w), h: round(h) };
  return { ...b, y: round(b.y + b.h - h), w: round(w), h: round(h) };
}

/** The block at a proportion of long side to short side (1 is square), still running the way it did. */
export function proportionBlock<T extends Rect & { placed?: boolean }>(b: T, ratio: number): T {
  const long = Math.sqrt(b.w * b.h * Math.max(1, ratio));
  return reshapeBlock(b, b.w >= b.h ? long : (b.w * b.h) / long);
}

/** The block turned through 90°: width and depth swap. */
export const turnBlock = <T extends Rect & { placed?: boolean }>(b: T): T => reshapeBlock(b, b.h);

// ---- editing a footprint outline ----

const roundPoint = (p: Point): Point => ({ x: round(p.x), y: round(p.y) });

/** The outline with corner i moved to p. */
export function moveVertex(pts: Point[], i: number, p: Point): Point[] {
  return pts.map((q, j) => (j === i ? roundPoint(p) : q));
}

/**
 * The outline with edge i (corner i to corner i+1) moved by the part of `by` square to it, so the edge stays
 * parallel and the edges either side get longer or shorter: pulling a façade out or in.
 */
export function moveEdge(pts: Point[], i: number, by: Point): Point[] {
  const j = (i + 1) % pts.length;
  const a = pts[i], b = pts[j];
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len < 1e-9) return pts;
  const n = { x: -(b.y - a.y) / len, y: (b.x - a.x) / len };
  const d = by.x * n.x + by.y * n.y;
  return pts.map((q, k) => (k === i || k === j ? roundPoint({ x: q.x + d * n.x, y: q.y + d * n.y }) : q));
}

/** The outline with a new corner p on edge i (after corner i). */
export function insertVertex(pts: Point[], i: number, p: Point): Point[] {
  return [...pts.slice(0, i + 1), roundPoint(p), ...pts.slice(i + 1)];
}

/** The outline without corner i; an outline keeps at least three corners. */
export function removeVertex(pts: Point[], i: number): Point[] {
  return pts.length > 3 ? pts.filter((_, j) => j !== i) : pts;
}

/** The outline without corners repeated one after the other (left when a corner is dragged onto its neighbour). */
export function tidyOutline(pts: Point[]): Point[] {
  const out = pts.filter((p, i) => { const q = pts[(i + 1) % pts.length]; return Math.hypot(p.x - q.x, p.y - q.y) > 1e-3; });
  return out.length ? out : pts.slice(0, 1);
}

/** Two edges of the outline cross (or overlap), so it isn't a usable footprint. */
export function outlineCrosses(pts: Point[]): boolean {
  const n = pts.length;
  const side = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const onSeg = (a: Point, b: Point, c: Point) => Math.min(a.x, b.x) - 1e-9 <= c.x && c.x <= Math.max(a.x, b.x) + 1e-9 && Math.min(a.y, b.y) - 1e-9 <= c.y && c.y <= Math.max(a.y, b.y) + 1e-9;
  const hit = (p1: Point, p2: Point, p3: Point, p4: Point) => {
    const d1 = side(p3, p4, p1), d2 = side(p3, p4, p2), d3 = side(p1, p2, p3), d4 = side(p1, p2, p4);
    if (((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9))) return true;
    const z = (v: number) => Math.abs(v) <= 1e-9;
    return (z(d1) && onSeg(p3, p4, p1)) || (z(d2) && onSeg(p3, p4, p2)) || (z(d3) && onSeg(p1, p2, p3)) || (z(d4) && onSeg(p1, p2, p4));
  };
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue; // neighbours share a corner
      if (hit(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) return true;
    }
  }
  return false;
}

/** Why an edited outline can't be used, or null when it can. */
export function outlineProblem(pts: Point[]): string | null {
  if (pts.length < 3) return 'A footprint needs at least three corners.';
  if (outlineCrosses(pts)) return 'That would make the footprint cross itself.';
  if (polygonArea(pts) < 1) return 'That footprint has no area.';
  return null;
}

function footprintBounds(option: DesignOption, level: string): Rect | undefined {
  const fp = option.footprints?.[level];
  if (fp?.length) return bounds(fp);
  const placed = (option.blocks ?? []).filter((b) => b.level === level && b.placed);
  if (!placed.length) return undefined;
  return bounds(placed.flatMap(rectPoints));
}

/**
 * Finds tray places for blocks that need one (new blocks, and waiting blocks not east of the footprint): rows to the
 * east of the footprint, below the blocks already waiting there. Blocks already in the tray stay where they are,
 * so placing one block doesn't shuffle the rest.
 */
function packTray(option: DesignOption, level: string, blocks: Block[], needs: Set<Block>): Block[] {
  if (!blocks.some((b) => needs.has(b))) return blocks;
  const fb = footprintBounds({ ...option, blocks }, level) ?? { x: 0, y: 0, w: 0, h: 0 };
  const maxW = Math.max(40, fb.w);
  const x0 = fb.x + fb.w + 8;
  const waiting = blocks.filter((b) => b.level === level && !b.placed && !needs.has(b));
  let rowTop = waiting.length ? Math.min(...waiting.map((b) => b.y)) - 3 : fb.y + fb.h;
  let x = x0, rowH = 0;
  return blocks.map((b) => {
    if (b.level !== level || !needs.has(b)) return b;
    if (x > x0 && x + b.w > x0 + maxW) { x = x0; rowTop -= rowH + 3; rowH = 0; }
    const placed = { ...b, x: round(x), y: round(rowTop - b.h) };
    x += b.w + 3;
    rowH = Math.max(rowH, b.h);
    return placed;
  });
}

/**
 * Keeps the blocks in step with the stacking: one per department per level, at its current area. Existing blocks
 * keep their proportions and centre; new ones are square and go in the tray; blocks for departments no longer on
 * a level are removed.
 */
export function syncBlocks(project: Project, option: DesignOption): DesignOption {
  const targets = blockTargets(project, option);
  const levels = new Set(option.levels.map((l) => l.id));
  const seen = new Set<string>();
  let blocks: Block[] = [];
  for (const b of option.blocks ?? []) {
    const k = `${b.level}|${b.dept}`;
    const area = targets.get(k);
    if (!area || seen.has(k) || !levels.has(b.level)) continue;
    seen.add(k);
    blocks.push(Math.abs(b.w * b.h - area) > Math.max(0.05, area * 1e-4) ? resizeBlock(b, area) : b); // sizes are rounded to 1 mm
  }
  const needs = new Set<Block>();
  for (const [k, area] of targets) {
    if (seen.has(k)) continue;
    const i = k.indexOf('|');
    const side = round(Math.sqrt(area));
    const b: Block = { dept: k.slice(i + 1), level: k.slice(0, i), x: 0, y: 0, w: side, h: side };
    blocks.push(b);
    needs.add(b);
  }
  for (const l of option.levels) {
    const fb = footprintBounds({ ...option, blocks }, l.id);
    // The tray is always east of the footprint: a waiting block anywhere else (sent back from the plan, or there
    // before the footprint was drawn or grew) gets a new tray place.
    if (fb) for (const b of blocks) if (b.level === l.id && !b.placed && b.x < fb.x + fb.w + 8 - 0.01) needs.add(b);
    blocks = packTray(option, l.id, blocks, needs);
  }
  const cores = option.cores ?? [];
  const next: DesignOption = { ...option, blocks };
  if (!blocks.length) delete next.blocks;
  if (!cores.length) delete next.cores;
  return next;
}

/**
 * Lays a level's tray out again from the top, in department order: after a waiting block changes shape, so the
 * waiting blocks don't overlap.
 */
export function repackTray(option: DesignOption, level: string): DesignOption {
  const blocks = option.blocks ?? [];
  const needs = new Set(blocks.filter((b) => b.level === level && !b.placed));
  return needs.size ? { ...option, blocks: packTray(option, level, blocks, needs) } : option;
}

/** Puts a block back in the tray. */
export const unplace = (b: Block): Block => { const { placed: _p, ...rest } = b; return rest; };

// ---- snapping ----

/** Snaps a moving edge: to the nearest other edge within `tol`, else to the grid. */
export function snapValue(v: number, edges: number[], grid: number, tol: number): number {
  let best = v, dist = tol;
  for (const e of edges) if (Math.abs(e - v) < dist) { best = e; dist = Math.abs(e - v); }
  return dist < tol ? best : Math.round(v / grid) * grid;
}

/** Snaps a rectangle being moved: whichever of its edges is closest to another edge, else its corner to the grid. */
export function snapRect<T extends Rect>(r: T, xs: number[], ys: number[], grid: number, tol: number): T {
  const pick = (lo: number, size: number, edges: number[]) => {
    let best: number | undefined, dist = tol;
    for (const e of edges) {
      if (Math.abs(e - lo) < dist) { best = e; dist = Math.abs(e - lo); }
      if (Math.abs(e - (lo + size)) < dist) { best = e - size; dist = Math.abs(e - (lo + size)); }
    }
    return best ?? Math.round(lo / grid) * grid;
  };
  return { ...r, x: round(pick(r.x, r.w, xs)), y: round(pick(r.y, r.h, ys)) };
}

/**
 * Stretches a block by one edge (keeping its area, as stretchBlock), snapping so that either the edge being dragged
 * or the side that follows it (the south side for an east or west edge, the east side for a north or south edge)
 * lines up with another edge, whichever is nearer; else the dragged edge goes to the grid.
 */
export function snapStretch<T extends Rect>(b: T, edge: 'n' | 's' | 'e' | 'w', to: number, xs: number[], ys: number[], grid: number, tol: number): T {
  const area = b.w * b.h;
  const top = b.y + b.h, right = b.x + b.w;
  const across = edge === 'e' || edge === 'w';
  const own = across ? xs : ys;
  // Where the dragged edge would be for the following side to sit on each of the other edges.
  const follow = (across ? ys : xs).map((v) => {
    if (across) { const h = top - v; if (h <= 0) return NaN; const w = area / h; return edge === 'e' ? b.x + w : right - w; }
    const w = v - b.x; if (w <= 0) return NaN; const h = area / w; return edge === 'n' ? b.y + h : top - h;
  });
  let best: number | undefined, dist = tol;
  for (const v of [...own, ...follow]) if (Number.isFinite(v) && Math.abs(v - to) < dist) { best = v; dist = Math.abs(v - to); }
  return stretchBlock(b, edge, best ?? Math.round(to / grid) * grid);
}

/**
 * Moves one edge of a rectangle on its own (the area changes; the opposite edge stays put), snapping it to another
 * edge nearby, else to the grid. For a room sized freely.
 */
export function snapStretchFree<T extends Rect>(b: T, edge: 'n' | 's' | 'e' | 'w', to: number, xs: number[], ys: number[], grid: number, tol: number): T {
  const v = snapValue(to, edge === 'e' || edge === 'w' ? xs : ys, grid, tol);
  const top = b.y + b.h, right = b.x + b.w;
  if (edge === 'e') return { ...b, w: round(Math.max(MIN_SIDE, v - b.x)) };
  if (edge === 'w') { const x = Math.min(v, right - MIN_SIDE); return { ...b, x: round(x), w: round(right - x) }; }
  if (edge === 'n') return { ...b, h: round(Math.max(MIN_SIDE, v - b.y)) };
  const y = Math.min(v, top - MIN_SIDE);
  return { ...b, y: round(y), h: round(top - y) };
}

/** The other edges a rectangle's sides sit on (to 1 mm), to draw as guides while it's dragged. */
export function alignedWith(r: Rect, xs: number[], ys: number[]): { xs: number[]; ys: number[] } {
  const on = (v: number, list: number[]) => list.some((e) => Math.abs(e - v) < 1e-3);
  return { xs: [r.x, r.x + r.w].filter((v) => on(v, xs)), ys: [r.y, r.y + r.h].filter((v) => on(v, ys)) };
}

/**
 * Tidies the placed blocks on a level (moving them, never changing their shape): working out from the south-west,
 * each block's sides are lined up with the nearest edge of the footprint, a core or a block already tidied, when
 * one is within `tol` metres, which also closes small gaps between neighbours. A move that would make a block
 * overlap another, or leave the footprint, is skipped.
 */
export function alignBlocks(option: DesignOption, level: string, tol = 1.5): { option: DesignOption; moved: number } {
  const fp = option.footprints?.[level];
  const cores = option.cores ?? [];
  const fixedX: number[] = [], fixedY: number[] = [];
  for (const p of fp ?? []) { fixedX.push(p.x); fixedY.push(p.y); }
  for (const c of cores) { fixedX.push(c.x, c.x + c.w); fixedY.push(c.y, c.y + c.h); }
  const done: Rect[] = [...cores];
  const placed = (option.blocks ?? []).filter((b) => b.level === level && b.placed).sort((a, b) => a.x + a.y - (b.x + b.y));
  const out = new Map<Block, Block>();
  let moved = 0;
  const overlap = (r: Rect) => done.reduce((s, d) => s + overlapArea(r, d), 0);
  const leaves = (r: Rect, before: Rect) => !!fp && rectInPolygon(before, fp) && !rectInPolygon(r, fp);
  /**
   * The best place along one axis: of the positions within `tol` that put a side on an edge, the one leaving the
   * least overlap with what's already tidied, then the nearest. Staying put counts, so nothing gets worse.
   */
  const best = (r: Block, axis: 'x' | 'y', edges: number[]): number => {
    const lo = r[axis], size = axis === 'x' ? r.w : r.h;
    let pick = lo, score = overlap(r) * 1000 + tol;
    for (const e of edges) {
      for (const v of [e, e - size]) {
        const dist = Math.abs(v - lo);
        if (dist >= tol) continue;
        const moved = { ...r, [axis]: v };
        if (leaves(moved, r)) continue;
        const s = overlap(moved) * 1000 + dist;
        if (s < score - 1e-9) { pick = v; score = s; }
      }
    }
    return round(pick);
  };
  for (const b of placed) {
    let r: Block = b;
    // x, then y, then x again, so a block can slide clear on one axis before settling on the other
    for (const axis of ['x', 'y', 'x'] as const) {
      const v = best(r, axis, axis === 'x' ? fixedX : fixedY);
      if (v !== r[axis]) r = { ...r, [axis]: v };
    }
    if (r !== b) { out.set(b, r); moved++; }
    done.push(r);
    fixedX.push(r.x, r.x + r.w); fixedY.push(r.y, r.y + r.h);
  }
  if (!moved) return { option, moved };
  return { option: { ...option, blocks: (option.blocks ?? []).map((b) => out.get(b) ?? b) }, moved };
}

/**
 * Edges on a level to snap to: placed blocks and rooms (other than `except`), cores, footprint corners, and the
 * underlay's lines when one is shown (`extra`).
 */
export function snapEdges(option: DesignOption, level: string, except?: Rect | Rect[], extra?: { xs: number[]; ys: number[] }): { xs: number[]; ys: number[] } {
  const skip = new Set(Array.isArray(except) ? except : except ? [except] : []);
  const xs: number[] = extra ? [...extra.xs] : [], ys: number[] = extra ? [...extra.ys] : [];
  const open = new Set(option.openBlocks ?? []);
  const blocks = (option.blocks ?? []).filter((b) => b.level === level && b.placed && !open.has(`${level}|${b.dept}`));
  for (const r of [...blocks, ...(option.rooms ?? []).filter((x) => x.level === level), ...(option.cores ?? [])]) {
    if (skip.has(r)) continue;
    xs.push(r.x, r.x + r.w); ys.push(r.y, r.y + r.h);
  }
  for (const p of option.footprints?.[level] ?? []) { xs.push(p.x); ys.push(p.y); }
  return { xs, ys };
}

// ---- cores ----

export function addCore(option: DesignOption, kind: Core['kind']): DesignOption {
  const cores = option.cores ?? [];
  let n = 1;
  while (cores.some((c) => c.id === `C${n}`)) n++;
  const size = CORE_SIZE[kind];
  const count = cores.filter((c) => c.kind === kind).length + 1;
  const fb = footprintBounds(option, option.levels[0]?.id ?? '') ?? { x: 0, y: 0, w: 0, h: 0 };
  const core: Core = {
    id: `C${n}`, kind, name: `${size.name} ${count}`, w: size.w, h: size.h,
    x: round(Math.round((fb.x + fb.w / 2 - size.w / 2) / DEFAULT_GRID) * DEFAULT_GRID),
    y: round(Math.round((fb.y + fb.h / 2 - size.h / 2) / DEFAULT_GRID) * DEFAULT_GRID),
  };
  return { ...option, cores: [...cores, core] };
}

/** A school stair (to be checked against Approved Document K): risers no more than 170 mm, goings at least 280 mm. */
export const STAIR = { maxRiser: 0.17, minGoing: 0.28, well: 0.1 };

export interface StairLayout {
  /** Along the long side: true when the flights run east–west. */
  alongX: boolean;
  risers: number;
  /** Risers in the first and second flight. */
  flights: [number, number];
  riser: number;
  /** Tread depth, from the length left between the landings. */
  going: number;
  flightWidth: number;
  landing: number;
  /** The stair can't fit this floor height in its length: the goings would be under the minimum. */
  tooShort: boolean;
  /** Length a stair of this width needs for this floor height, at the minimum going. */
  lengthNeeded: number;
}

/**
 * A dog-leg stair in a core: two flights side by side along the long side, a floor landing at one end and a half
 * landing at the other. The risers follow the floor-to-floor height; the going is what the length leaves.
 */
export function stairLayout(c: Pick<Core, 'w' | 'h' | 'landing'>, floorHeight: number): StairLayout {
  const alongX = c.w >= c.h;
  const long = alongX ? c.w : c.h, short = alongX ? c.h : c.w;
  const flightWidth = Math.max(0.3, (short - STAIR.well) / 2);
  const landing = Math.min(c.landing ?? flightWidth, long / 3);
  const risers = Math.max(2, Math.ceil(floorHeight / STAIR.maxRiser - 1e-9));
  const flights: [number, number] = [Math.ceil(risers / 2), Math.floor(risers / 2)];
  const treads = Math.max(1, flights[0] - 1);
  const going = (long - 2 * landing) / treads;
  const lengthNeeded = 2 * (c.landing ?? flightWidth) + treads * STAIR.minGoing;
  return { alongX, risers, flights, riser: floorHeight / risers, going, flightWidth, landing, tooShort: going < STAIR.minGoing - 1e-6, lengthNeeded };
}

/** A stair core lengthened (or shortened) to what its width needs for this floor height, keeping its centre. */
export function fitStair(c: Core, floorHeight: number): Core {
  const s = stairLayout(c, floorHeight);
  const need = Math.ceil(s.lengthNeeded * 10) / 10;
  return s.alongX
    ? { ...c, x: round(c.x + (c.w - need) / 2), w: round(need) }
    : { ...c, y: round(c.y + (c.h - need) / 2), h: round(need) };
}

/**
 * The lines of a stair's plan symbol, in plan metres: the landings' edges, the well, the treads of both flights,
 * and the walking line up the first flight (its last point is the arrow's tip).
 */
export function stairLines(c: Core, floorHeight: number): { lines: [Point, Point][]; walk: Point[]; label: Point; layout: StairLayout } {
  const s = stairLayout(c, floorHeight);
  const long = s.alongX ? c.w : c.h, short = s.alongX ? c.h : c.w;
  // Work in (u along the long side, v across), with the half landing at the far end (u = long) unless flipped.
  const at = (u: number, v: number): Point => {
    const uu = c.flip ? long - u : u;
    const vv = c.mirror ? short - v : v;
    return s.alongX ? { x: c.x + uu, y: c.y + vv } : { x: c.x + vv, y: c.y + uu };
  };
  const u0 = s.landing, u1 = long - s.landing;
  const lines: [Point, Point][] = [];
  lines.push([at(u0, 0), at(u0, short)], [at(u1, 0), at(u1, short)]);
  // the well between the flights
  const v1 = s.flightWidth, v2 = short - s.flightWidth;
  lines.push([at(u0, v1), at(u1, v1)]);
  if (v2 - v1 > 0.02) lines.push([at(u0, v2), at(u1, v2)]);
  const treads = Math.max(1, s.flights[0] - 1);
  const step = (u1 - u0) / treads;
  for (let i = 1; i < treads; i++) {
    const u = u0 + i * step;
    lines.push([at(u, 0), at(u, v1)], [at(u, v2), at(u, short)]);
  }
  // up the first flight (v from 0 to v1) towards the half landing
  const mid = v1 / 2;
  const walk = [at(u0 - s.landing * 0.35, mid), at(u1 + s.landing * 0.3, mid)];
  return { lines, walk, label: at(s.landing / 2, short / 2), layout: s };
}

// ---- fit and rules ----

export interface LevelFit {
  footprint: number;
  blocks: number;
  cores: number;
  /** Blocks and cores: the floor area the level needs (voids included in their block). */
  needed: number;
  /** Departments whose block isn't placed yet. */
  unplaced: string[];
  /** Placed blocks that stick out of the footprint. */
  outside: string[];
  /** Pairs of placed blocks (or a block and a core) that overlap. */
  overlaps: [string, string][];
}

/**
 * How a level fits: areas, blocks still in the tray, and what sticks out of the footprint or overlaps. With the
 * project, a department opened into its rooms is checked room by room (names "Department › Room").
 */
export function levelFit(option: DesignOption, level: string, project?: Project): LevelFit {
  const fp = option.footprints?.[level];
  const blocks = (option.blocks ?? []).filter((b) => b.level === level);
  const cores = option.cores ?? [];
  const shapes = project ? deptShapes(project, option, level) : new Map(blocks.filter((b) => b.placed).map((b) => [b.dept, [{ name: b.dept, r: b as Rect }]]));
  const items: { dept: string; name: string; r: Rect }[] = [
    ...[...shapes].flatMap(([dept, list]) => list.map((s) => ({ dept, name: s.name === dept ? dept : `${dept} › ${s.name}`, r: s.r }))),
    ...cores.map((c) => ({ dept: `core:${c.id}`, name: c.name, r: c as Rect })),
  ];
  const overlaps: [string, string][] = [];
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) if (overlapArea(items[i].r, items[j].r) > 0.05) overlaps.push([items[i].name, items[j].name]);
  const blockArea = blocks.reduce((a, b) => a + b.w * b.h, 0);
  const coreArea = cores.reduce((a, c) => a + c.w * c.h, 0);
  return {
    footprint: fp ? polygonArea(fp) : 0,
    blocks: blockArea, cores: coreArea, needed: blockArea + coreArea,
    unplaced: blocks.filter((b) => !b.placed && !shapes.get(b.dept)?.length).map((b) => b.dept),
    outside: fp ? items.filter((x) => !x.dept.startsWith('core:') && !rectInPolygon(x.r, fp)).map((x) => x.name) : [],
    overlaps,
  };
}

export interface BlockLink {
  a: string;
  b: string;
  rating: Rating;
  /** Edge-to-edge gap between the two blocks, metres. */
  gap: number;
  status: 'ok' | 'too-far' | 'too-close' | 'n/a';
}

/**
 * Adjacency between placed blocks on a level, from every matrix entry between their departments (a positive
 * rating beats Avoid, as in the matrix roll-up), checked like the bubbles: Essential more than 3 m apart is red,
 * Avoid less than 6 m apart amber.
 */
export function blockLinks(project: Project, option: DesignOption, level: string): BlockLink[] {
  // A department opened into rooms is measured from its nearest room.
  const shapes = deptShapes(project, option, level);
  const placed = new Map([...shapes].filter(([, list]) => list.length).map(([dept, list]) => [dept, list]));
  const spaces = spaceIndex(project);
  const pairs = new Map<string, { a: string; b: string; ratings: Rating[] }>();
  for (const e of project.adjacencies ?? []) {
    const da = endDepartment(project, e.a, spaces), db = endDepartment(project, e.b, spaces);
    if (!da || !db || da === db || !placed.has(da) || !placed.has(db)) continue;
    const [a, b] = da < db ? [da, db] : [db, da];
    const k = `${a}|${b}`;
    const p = pairs.get(k) ?? { a, b, ratings: [] };
    p.ratings.push(e.rating);
    pairs.set(k, p);
  }
  return [...pairs.values()].map(({ a, b, ratings }) => {
    const rating: Rating = ratings.includes('E') ? 'E' : ratings.includes('D') ? 'D' : 'A';
    const gap = shapesGap(placed.get(a)!, placed.get(b)!);
    const status = rating === 'E' ? (gap > ESSENTIAL_MAX_GAP ? 'too-far' : 'ok') : rating === 'A' ? (gap < AVOID_MIN_GAP ? 'too-close' : 'ok') : 'n/a';
    return { a, b, rating, gap, status };
  });
}

/** Essential pairs between floors (Q10), each with whether a core is near both departments' blocks. */
export function coresForFloorLinks(project: Project, option: DesignOption): (FloorLink & { core?: Core })[] {
  const spaces = spaceIndex(project);
  return essentialsBetweenFloors(project, option).map((f) => {
    const da = endDepartment(project, f.entry.a, spaces), db = endDepartment(project, f.entry.b, spaces);
    const blocksOf = (dept: string | undefined, levels: string[]) => (option.blocks ?? []).filter((b) => b.dept === dept && b.placed && levels.includes(b.level));
    const ba = blocksOf(da, f.a), bb = blocksOf(db, f.b);
    const core = (option.cores ?? []).find((c) => ba.some((b) => rectGap(c, b) <= CORE_REACH) && bb.some((b) => rectGap(c, b) <= CORE_REACH));
    return { ...f, core };
  });
}

/** A rectangular footprint sized for the largest level (blocks and cores), about 3:2, rounded up to the grid. */
export function suggestedFootprint(option: DesignOption): Point[] {
  const cores = (option.cores ?? []).reduce((a, c) => a + c.w * c.h, 0);
  const need = Math.max(100, ...option.levels.map((l) => (option.blocks ?? []).filter((b) => b.level === l.id).reduce((a, b) => a + b.w * b.h, 0) + cores));
  const w = Math.ceil(Math.sqrt(need * 1.5)), d = Math.ceil(need / w);
  return rectangle(w, d);
}
