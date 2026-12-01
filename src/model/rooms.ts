import { bounds, rectGap, type Rect } from './blockplan';
import { deptKey } from './project';
import { summarise, type StackingSummary } from './stacking';
import type { DesignOption, Project, RoomBlock, Space } from './types';

/**
 * Departments opened into their rooms on the block plan (and so in the axon). A department on a level can be shown
 * as one block (its grossed-up area) or as its rooms, each a rectangle at its net area that can be moved, stretched
 * and snapped like a block; the difference is the department's circulation. Rooms keep their places when the
 * department is closed again, and follow the stacking: a room that's no longer on the level goes.
 */

const round = (v: number) => Math.round(v * 1000) / 1000;
const MIN_SIDE = 1;

export const openKey = (level: string, dept: string) => `${level}|${dept}`;
export const roomKey = (r: Pick<RoomBlock, 'space' | 'n' | 'void'>) => `${r.space}|${r.n}${r.void ? '|void' : ''}`;
export const isOpen = (option: DesignOption, level: string, dept: string) => !!option.openBlocks?.includes(openKey(level, dept));

export interface RoomNeed { space: Space; n: number; void: boolean; area: number }

/** The rooms a department has on a level: each room of its space lines there, then the voids over rooms below. */
export function roomsNeeded(summary: StackingSummary, level: string, dept: string): RoomNeed[] {
  const d = summary.levels.find((r) => r.level.id === level)?.depts.find((x) => x.dept === dept);
  if (!d) return [];
  const out: RoomNeed[] = [];
  for (const { space, count } of d.rooms) for (let n = 0; n < count; n++) out.push({ space, n, void: false, area: space.areaEach });
  for (const { space, count } of d.voids) for (let n = 0; n < count; n++) out.push({ space, n, void: true, area: space.areaEach });
  return out.filter((r) => r.area > 0.01);
}

/**
 * Lays rooms out inside a rectangle, from its north side down, in rows across its width (largest rooms first).
 * Each row takes rooms while that keeps them nearer square. Rooms add up to less than the block (net against
 * gross), so the rows stop short of the south side, which is left for circulation.
 */
export function packRooms(box: Rect, areas: number[]): Rect[] {
  const order = areas.map((a, i) => ({ a, i })).sort((x, y) => y.a - x.a);
  const out: Rect[] = new Array(areas.length);
  const W = Math.max(MIN_SIDE, box.w);
  let top = box.y + box.h;
  let k = 0;
  const worst = (row: number[], h: number) => Math.max(...row.map((a) => { const w = a / h; return Math.max(w / h, h / w); }));
  while (k < order.length) {
    const row = [order[k].a];
    let j = k + 1;
    while (j < order.length) {
      const sum = row.reduce((s, a) => s + a, 0);
      const next = [...row, order[j].a];
      if (worst(next, (sum + order[j].a) / W) > worst(row, sum / W)) break;
      row.push(order[j].a);
      j++;
    }
    const h = row.reduce((s, a) => s + a, 0) / W;
    let x = box.x;
    for (let m = k; m < j; m++) {
      const w = order[m].a / h;
      out[order[m].i] = { x: round(x), y: round(top - h), w: round(w), h: round(h) };
      x += w;
    }
    top -= h;
    k = j;
  }
  return out;
}

/** A room at a new area, keeping its proportions and centre. */
function resizeRoom(r: RoomBlock, area: number): RoomBlock {
  const aspect = r.w / r.h;
  const w = Math.sqrt(area * aspect), h = area / w;
  return { ...r, x: round(r.x + (r.w - w) / 2), y: round(r.y + (r.h - h) / 2), w: round(w), h: round(h) };
}

/**
 * Keeps the rooms in step with the stacking: rooms still on their level keep their place (resized about their centre
 * if the space's area changed, unless the room's size was set freely); rooms that have gone are dropped; an opened department gets any rooms it's missing,
 * laid out in its block. Departments no longer on a level are closed.
 */
export function syncRooms(project: Project, option: DesignOption, summary: StackingSummary = summarise(project, option)): DesignOption {
  if (!option.openBlocks?.length && !option.rooms?.length) return option;
  const spaces = new Map(project.spaces.map((s) => [s.id, s]));
  const blocks = new Map((option.blocks ?? []).map((b) => [openKey(b.level, b.dept), b]));
  const open = (option.openBlocks ?? []).filter((k) => blocks.has(k));
  const kept = new Map<string, RoomBlock>();
  for (const r of option.rooms ?? []) {
    const s = spaces.get(r.space);
    if (!s) continue;
    const need = roomsNeeded(summary, r.level, deptKey(s)).find((x) => x.space.id === r.space && x.n === r.n && x.void === !!r.void);
    if (!need) continue;
    const k = `${r.level}|${roomKey(r)}`;
    if (kept.has(k)) continue;
    kept.set(k, !r.free && Math.abs(r.w * r.h - need.area) > Math.max(0.01, need.area * 1e-4) ? resizeRoom(r, need.area) : r);
  }
  for (const key of open) {
    const b = blocks.get(key)!;
    const missing = roomsNeeded(summary, b.level, b.dept).filter((n) => !kept.has(`${b.level}|${roomKey({ space: n.space.id, n: n.n, void: n.void })}`));
    if (!missing.length) continue;
    const placed = packRooms(b, missing.map((m) => m.area));
    missing.forEach((m, i) => {
      const r: RoomBlock = { space: m.space.id, level: b.level, n: m.n, ...placed[i] };
      if (m.void) r.void = true;
      kept.set(`${b.level}|${roomKey(r)}`, r);
    });
  }
  const next: DesignOption = { ...option };
  const rooms = [...kept.values()];
  if (rooms.length) next.rooms = rooms; else delete next.rooms;
  if (open.length) next.openBlocks = open; else delete next.openBlocks;
  return next;
}

/** The rooms of a department on a level. */
export function roomsOf(project: Project, option: DesignOption, level: string, dept: string): RoomBlock[] {
  const spaces = new Map(project.spaces.map((s) => [s.id, s]));
  return (option.rooms ?? []).filter((r) => r.level === level && spaces.get(r.space) && deptKey(spaces.get(r.space)!) === dept);
}

/** Opens a department on a level into its rooms (laid out in its block the first time). */
export function openRooms(project: Project, option: DesignOption, level: string, dept: string): DesignOption {
  const key = openKey(level, dept);
  if (option.openBlocks?.includes(key)) return option;
  return syncRooms(project, { ...option, openBlocks: [...(option.openBlocks ?? []), key] });
}

/** Shows a department as one block again, centred where its rooms are. The rooms keep their places for next time. */
export function closeRooms(project: Project, option: DesignOption, level: string, dept: string): DesignOption {
  const key = openKey(level, dept);
  const rooms = roomsOf(project, option, level, dept);
  const openBlocks = (option.openBlocks ?? []).filter((k) => k !== key);
  const next: DesignOption = { ...option, openBlocks };
  if (!openBlocks.length) delete next.openBlocks;
  if (rooms.length) {
    const bb = bounds(rooms.flatMap((r) => [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y + r.h }]));
    next.blocks = (option.blocks ?? []).map((b) => (b.level === level && b.dept === dept
      ? { ...b, x: round(bb.x + bb.w / 2 - b.w / 2), y: round(bb.y + bb.h / 2 - b.h / 2) } : b));
  }
  return next;
}

/** Moves an opened department's rooms (and its block with them). */
export function moveRooms(project: Project, option: DesignOption, level: string, dept: string, dx: number, dy: number): DesignOption {
  const mine = new Set(roomsOf(project, option, level, dept));
  return {
    ...option,
    rooms: (option.rooms ?? []).map((r) => (mine.has(r) ? { ...r, x: round(r.x + dx), y: round(r.y + dy) } : r)),
    blocks: (option.blocks ?? []).map((b) => (b.level === level && b.dept === dept ? { ...b, x: round(b.x + dx), y: round(b.y + dy), placed: true } : b)),
  };
}

/**
 * What each department occupies on a level, for the checks: its block when placed, or the rooms of an opened one
 * (void rooms count: they're its footprint upstairs).
 */
export function deptShapes(project: Project, option: DesignOption, level: string): Map<string, { name: string; r: Rect }[]> {
  const out = new Map<string, { name: string; r: Rect }[]>();
  const spaces = new Map(project.spaces.map((s) => [s.id, s]));
  for (const b of (option.blocks ?? []).filter((x) => x.level === level)) {
    if (isOpen(option, level, b.dept)) {
      const rooms = roomsOf(project, option, level, b.dept);
      out.set(b.dept, rooms.map((r) => ({ name: roomName(spaces.get(r.space)!, r), r })));
    } else if (b.placed) out.set(b.dept, [{ name: b.dept, r: b }]);
  }
  return out;
}

/** "Classroom 3", or "Classroom" for a line of one; "Hall (void)" for a void. */
export function roomName(space: Space, r: Pick<RoomBlock, 'n' | 'void'>): string {
  const base = space.quantity > 1 ? `${space.name} ${r.n + 1}` : space.name;
  return r.void ? `${base} (void)` : base;
}

/** The closest two departments' shapes come, edge to edge. */
export function shapesGap(a: { r: Rect }[], b: { r: Rect }[]): number {
  let g = Infinity;
  for (const x of a) for (const y of b) g = Math.min(g, rectGap(x.r, y.r));
  return g;
}


// ---- reshaping rooms (one or several at once) ----

/**
 * A room at a new width and/or depth, about its centre. A room keeping the schedule's area takes the one typed and
 * the other follows; a freely sized room takes what's typed as it is.
 */
export function sizeRoom(r: RoomBlock, size: { w?: number; h?: number }): RoomBlock {
  const area = r.w * r.h;
  let w = r.w, h = r.h;
  if (r.free) {
    if (size.w !== undefined) w = Math.max(MIN_SIDE, size.w);
    if (size.h !== undefined) h = Math.max(MIN_SIDE, size.h);
  } else if (size.w !== undefined) {
    w = Math.min(area / MIN_SIDE, Math.max(MIN_SIDE, size.w)); h = area / w;
  } else if (size.h !== undefined) {
    h = Math.min(area / MIN_SIDE, Math.max(MIN_SIDE, size.h)); w = area / h;
  }
  return { ...r, x: round(r.x + (r.w - w) / 2), y: round(r.y + (r.h - h) / 2), w: round(w), h: round(h) };
}

/** A room at a proportion of long side to short side, keeping its area and the way it runs. */
export function proportionRoom(r: RoomBlock, ratio: number): RoomBlock {
  const long = Math.sqrt(r.w * r.h * Math.max(1, ratio));
  const short = (r.w * r.h) / long;
  return withFree(sizeRoom({ ...r, free: true }, r.w >= r.h ? { w: long, h: short } : { w: short, h: long }), !!r.free);
}

/** A room turned through 90° about its centre. */
export const turnRoom = (r: RoomBlock): RoomBlock => withFree(sizeRoom({ ...r, free: true }, { w: r.h, h: r.w }), !!r.free);

/** The room with its size set freely, or keeping the schedule's area (put back to it as the project updates). */
export function withFree(r: RoomBlock, free: boolean): RoomBlock {
  const { free: _f, ...rest } = r;
  return free ? { ...rest, free: true } : rest;
}

/** Freely sized rooms whose area isn't the schedule's (by more than 0.05 m²): the derogations, on a level or all. */
export function roomsOffSchedule(project: Project, option: DesignOption, level?: string): { room: RoomBlock; name: string; dept: string; area: number; schedule: number }[] {
  const spaces = new Map(project.spaces.map((s) => [s.id, s]));
  const open = new Set(option.openBlocks ?? []);
  const out = [];
  for (const r of option.rooms ?? []) {
    const s = spaces.get(r.space);
    if (!s || !r.free || (level && r.level !== level) || !open.has(openKey(r.level, deptKey(s)))) continue;
    const area = r.w * r.h;
    if (Math.abs(area - s.areaEach) > 0.05) out.push({ room: r, name: roomName(s, r), dept: deptKey(s), area, schedule: s.areaEach });
  }
  return out;
}
