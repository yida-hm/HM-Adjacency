import { deptKey } from './project';
import type { Adjacency, EndRef, Project, Rating, Space } from './types';

/**
 * The adjacency matrix (stage 2, design decisions Q5, Q17, Q36).
 * Pairs can be department ↔ department, space ↔ space or space ↔ department. A space-level rating overrides the
 * department rating for that pair; when a department is collapsed its space-level links roll up onto it.
 */

export const RATINGS: Rating[] = ['E', 'D', 'A'];
export const RATING_LABEL: Record<Rating, string> = { E: 'Essential', D: 'Desirable', A: 'Avoid' };

export const deptRef = (key: string): EndRef => `d:${key}`;
export const spaceRef = (id: string): EndRef => `s:${id}`;
export const isDeptRef = (r: EndRef) => r.startsWith('d:');
export const refId = (r: EndRef) => r.slice(2);

/** The pair in stored order (a < b), so each pair has one entry. */
export function ordered(a: EndRef, b: EndRef): [EndRef, EndRef] {
  return a < b ? [a, b] : [b, a];
}
export const pairKey = (a: EndRef, b: EndRef) => ordered(a, b).join('|');

export function findRating(adjs: Adjacency[] | undefined, a: EndRef, b: EndRef): Adjacency | undefined {
  const [x, y] = ordered(a, b);
  return adjs?.find((e) => e.a === x && e.b === y);
}

/** Sets (or clears, with null) the rating of a pair. Returns a new list. */
export function setRating(
  adjs: Adjacency[] | undefined, a: EndRef, b: EndRef, rating: Rating | null,
  source: Adjacency['source'] = 'user', note?: string,
): Adjacency[] {
  if (a === b) return adjs ?? [];
  const [x, y] = ordered(a, b);
  const rest = (adjs ?? []).filter((e) => !(e.a === x && e.b === y));
  if (!rating) return rest;
  const entry: Adjacency = { a: x, b: y, rating, source };
  if (note) entry.note = note;
  return [...rest, entry];
}

/** Click order in the matrix: blank → Essential → Desirable → Avoid → blank (backwards with shift). */
export function nextRating(r: Rating | undefined, backwards = false): Rating | null {
  const order: (Rating | null)[] = [null, 'E', 'D', 'A'];
  const i = order.indexOf(r ?? null);
  return order[(i + (backwards ? order.length - 1 : 1)) % order.length];
}

/** Which department an end belongs to (its own key for a department), or undefined if it no longer exists. */
export function endDepartment(project: Project, r: EndRef, spaces = spaceIndex(project)): string | undefined {
  if (isDeptRef(r)) return project.departments.some((d) => d.key === refId(r)) ? refId(r) : undefined;
  const s = spaces.get(refId(r));
  return s ? deptKey(s) : undefined;
}

export function spaceIndex(project: Project): Map<string, Space> {
  return new Map(project.spaces.map((s) => [s.id, s]));
}

const positive = (r: Rating) => r === 'E' || r === 'D';
const stronger = (a: Rating | undefined, b: Rating): Rating => (a === 'E' || b === 'E' ? 'E' : 'D');

export interface DepartmentPair {
  /** The rating set between the two departments themselves. */
  explicit?: Adjacency;
  /** Strongest positive rating among the space-level links between them. */
  rolledUp?: Rating;
  /** Some space-level link between them is Avoid (drawn separately so a positive rating can't hide it). */
  avoid: boolean;
  /** Space-level links that disagree with the department rating (e.g. departments Avoid, rooms Essential). */
  conflicts: Adjacency[];
  /** All space-level links between the two departments. */
  links: Adjacency[];
}

/** What a department ↔ department cell shows when both are collapsed (Q17). */
export function departmentPair(project: Project, d1: string, d2: string, spaces = spaceIndex(project)): DepartmentPair {
  const explicit = findRating(project.adjacencies, deptRef(d1), deptRef(d2));
  const out: DepartmentPair = { explicit, avoid: false, conflicts: [], links: [] };
  for (const e of project.adjacencies ?? []) {
    if (e === explicit) continue;
    const da = endDepartment(project, e.a, spaces);
    const db = endDepartment(project, e.b, spaces);
    if (!((da === d1 && db === d2) || (da === d2 && db === d1))) continue;
    out.links.push(e);
    if (positive(e.rating)) out.rolledUp = stronger(out.rolledUp, e.rating);
    else out.avoid = true;
    if (explicit && positive(explicit.rating) !== positive(e.rating)) out.conflicts.push(e);
  }
  return out;
}

/**
 * The rating that applies between two spaces: their own pair first, then space ↔ department (either way round),
 * then their departments. For checks between individual spaces, such as Essential links between floors (stacking).
 */
export function effectiveRating(project: Project, s1: Space, s2: Space): { rating?: Rating; from?: Adjacency } {
  const adjs = project.adjacencies;
  const tries: [EndRef, EndRef][] = [
    [spaceRef(s1.id), spaceRef(s2.id)],
    [spaceRef(s1.id), deptRef(deptKey(s2))],
    [deptRef(deptKey(s1)), spaceRef(s2.id)],
  ];
  for (const [a, b] of tries) {
    const e = findRating(adjs, a, b);
    if (e) return { rating: e.rating, from: e };
  }
  if (deptKey(s1) !== deptKey(s2)) {
    const e = findRating(adjs, deptRef(deptKey(s1)), deptRef(deptKey(s2)));
    if (e) return { rating: e.rating, from: e };
  }
  return {};
}

/** Entries whose department or space no longer exists (renamed, deleted, or left the brief and was deleted). */
export function orphanedAdjacencies(project: Project): Adjacency[] {
  const spaces = spaceIndex(project);
  return (project.adjacencies ?? []).filter((e) => !endDepartment(project, e.a, spaces) || !endDepartment(project, e.b, spaces));
}

/** Pairs that make no sense: a department with one of its own spaces. */
export function isSelfPair(project: Project, a: EndRef, b: EndRef, spaces = spaceIndex(project)): boolean {
  if (a === b) return true;
  if (isDeptRef(a) === isDeptRef(b)) return false;
  const [d, s] = isDeptRef(a) ? [a, b] : [b, a];
  return endDepartment(project, s, spaces) === refId(d);
}

export function endLabel(project: Project, r: EndRef, spaces = spaceIndex(project)): string {
  if (isDeptRef(r)) return refId(r);
  const s = spaces.get(refId(r));
  if (!s) return '(deleted space)';
  return s.source === 'revit' && s.roomNumber ? `${s.roomNumber} ${s.name}` : s.name;
}
