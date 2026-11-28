import { isDeptRef, isSelfPair, refId, spaceIndex } from './adjacency';
import { deptKey } from './project';
import type { Adjacency, DesignOption, EndRef, Level, Project, Space } from './types';

/**
 * Stacking (stage 4, Q28, Q33, Q34, Q10): which level each room is on, and the net and gross areas that follow.
 */

export const DEFAULT_FACTOR = 1.45;

/** Net-to-gross presets (Q34, Q42). */
export const GROSSING_PRESETS: { id: string; label: string; factor: number }[] = [
  { id: 'default', label: 'Office default', factor: 1.45 },
  { id: 'bb103-primary', label: 'BB103 minimum, primary', factor: 1.42 },
  { id: 'bb103-secondary', label: 'BB103 minimum, secondary', factor: 1.4 },
  { id: 'dfe-2026', label: '2026 DfE models', factor: 1.5 },
];

/** Rooms the BB103 generator keeps but tags Non-net (toilets, kitchens): their area is inside the grossing allowance. */
export const isNonNet = (s: Space) => s.bb103Category === 'Non-net';

export function grossingFactor(project: Project): number {
  const f = project.grossing?.factor ?? project.bb103?.grossingFactor ?? DEFAULT_FACTOR;
  return Number.isFinite(f) && f >= 1 ? f : DEFAULT_FACTOR;
}

export interface RoomsOnLevel { space: Space; count: number }

export interface DeptOnLevel {
  dept: string;
  /** Net area of its rooms on this level. */
  net: number;
  /** Area of its Non-net rooms (inside the grossing allowance). */
  nonNet: number;
  /** Void above its double-height spaces on a level below: footprint, not floor area. */
  void: number;
  rooms: RoomsOnLevel[];
  voids: RoomsOnLevel[];
}

export interface LevelArea {
  level: Level;
  index: number;
  /** Height of its floor above the lowest level, metres. */
  elevation: number;
  depts: DeptOnLevel[];
  net: number;
  nonNet: number;
  void: number;
  /** Rooms grossed up (cores come on top in the block plan). */
  gross: number;
}

export interface StackingSummary {
  levels: LevelArea[];
  factor: number;
  /**
   * The factor applied to every room, Non-net ones included, so the building's gross is still net × factor:
   * factor × net / (net + Non-net). Equal to the factor when there are no Non-net rooms.
   */
  spread: number;
  net: number;
  nonNet: number;
  gross: number;
}

export function summarise(project: Project, option: DesignOption): StackingSummary {
  const factor = grossingFactor(project);
  const index = new Map(option.levels.map((l, i) => [l.id, i]));
  const order = new Map(project.departments.map((d, i) => [d.key, i]));
  let elevation = 0;
  const levels: LevelArea[] = option.levels.map((level, i) => {
    const row = { level, index: i, elevation, depts: [], net: 0, nonNet: 0, void: 0, gross: 0 };
    elevation += level.height;
    return row;
  });
  const on = (row: LevelArea, dept: string): DeptOnLevel => {
    let d = row.depts.find((x) => x.dept === dept);
    if (!d) { d = { dept, net: 0, nonNet: 0, void: 0, rooms: [], voids: [] }; row.depts.push(d); }
    return d;
  };
  for (const s of project.spaces) {
    if (!s.included) continue;
    const span = Math.max(1, option.spans?.[s.id] ?? 1);
    for (const [lid, n] of Object.entries(option.stacking[s.id] ?? {})) {
      const i = index.get(lid);
      if (i === undefined || !(n > 0)) continue;
      const d = on(levels[i], deptKey(s));
      d.rooms.push({ space: s, count: n });
      if (isNonNet(s)) d.nonNet += n * s.areaEach; else d.net += n * s.areaEach;
      for (let k = 1; k < span && i + k < levels.length; k++) {
        const v = on(levels[i + k], deptKey(s));
        v.void += n * s.areaEach;
        v.voids.push({ space: s, count: n });
      }
    }
  }
  let net = 0, nonNet = 0;
  for (const row of levels) {
    row.depts.sort((a, b) => (order.get(a.dept) ?? 0) - (order.get(b.dept) ?? 0));
    for (const d of row.depts) { row.net += d.net; row.nonNet += d.nonNet; row.void += d.void; }
    net += row.net; nonNet += row.nonNet;
  }
  const spread = net > 0 ? (net * factor) / (net + nonNet) : factor;
  for (const row of levels) row.gross = (row.net + row.nonNet) * spread;
  return { levels, factor, spread, net, nonNet, gross: (net + nonNet) * spread };
}

/** A department's block area on a level: its rooms, and any void over its spaces below, grossed up. */
export const blockArea = (d: DeptOnLevel, spread: number) => (d.net + d.nonNet + d.void) * spread;

export interface FloorLink {
  entry: Adjacency;
  /** Level IDs each end is on. */
  a: string[];
  b: string[];
}

/** Essential pairs with no level in common: each needs a stair or lift beside it (Q10). */
export function essentialsBetweenFloors(project: Project, option: DesignOption): FloorLink[] {
  const spaces = spaceIndex(project);
  const order = new Map(option.levels.map((l, i) => [l.id, i]));
  const levelsOf = (r: EndRef): string[] => {
    const set = new Set<string>();
    const add = (s: Space) => { for (const [l, n] of Object.entries(option.stacking[s.id] ?? {})) if (n > 0) set.add(l); };
    if (isDeptRef(r)) { for (const s of project.spaces) if (s.included && deptKey(s) === refId(r)) add(s); }
    else { const s = spaces.get(refId(r)); if (s?.included) add(s); }
    return [...set].sort((x, y) => (order.get(x) ?? 0) - (order.get(y) ?? 0));
  };
  const out: FloorLink[] = [];
  for (const e of project.adjacencies ?? []) {
    if (e.rating !== 'E' || isSelfPair(project, e.a, e.b, spaces)) continue;
    const a = levelsOf(e.a), b = levelsOf(e.b);
    if (a.length && b.length && !a.some((l) => b.includes(l))) out.push({ entry: e, a, b });
  }
  return out;
}

/** Moves every room of these space lines that is on one level to another (dragging a department or a room, Q33). */
export function moveRooms(option: DesignOption, spaceIds: string[], from: string, to: string): DesignOption {
  if (from === to) return option;
  const stacking = { ...option.stacking };
  for (const id of spaceIds) {
    const counts = { ...(stacking[id] ?? {}) };
    const n = counts[from] ?? 0;
    if (!n) continue;
    delete counts[from];
    counts[to] = (counts[to] ?? 0) + n;
    stacking[id] = counts;
  }
  return { ...option, stacking };
}

/**
 * Sets how many of a line's rooms are on a level, taking the difference from (or giving it to) the line's other
 * levels: the level with the most of its rooms first, else the next level down (or up).
 */
export function setRoomCount(option: DesignOption, space: Space, level: string, count: number): DesignOption {
  const qty = Math.max(0, Math.round(space.quantity));
  const counts = { ...(option.stacking[space.id] ?? {}) };
  const n = Math.min(qty, Math.max(0, Math.round(count)));
  let delta = n - (counts[level] ?? 0);
  counts[level] = n;
  const others = () => Object.keys(counts).filter((l) => l !== level && counts[l] > 0).sort((x, y) => counts[y] - counts[x]);
  while (delta > 0) {
    const from = others()[0];
    if (!from) break;
    const take = Math.min(delta, counts[from]);
    counts[from] -= take;
    delta -= take;
  }
  if (delta < 0) {
    const i = option.levels.findIndex((l) => l.id === level);
    const to = others()[0] ?? option.levels[i > 0 ? i - 1 : i + 1]?.id;
    if (to) counts[to] = (counts[to] ?? 0) - delta;
  }
  for (const l of Object.keys(counts)) if (!counts[l]) delete counts[l];
  return { ...option, stacking: { ...option.stacking, [space.id]: counts } };
}

/** Makes a space line rise through this many levels (1 = an ordinary room). */
export function setSpan(option: DesignOption, spaceId: string, levels: number): DesignOption {
  const spans = { ...(option.spans ?? {}) };
  if (levels > 1) spans[spaceId] = Math.round(levels); else delete spans[spaceId];
  return { ...option, spans };
}
