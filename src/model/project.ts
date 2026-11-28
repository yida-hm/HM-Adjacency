import { DEFAULT_PALETTE, nextColour, paletteById, type Palette } from './palettes';
import type { Department, Project, Space } from './types';

export const UNASSIGNED = 'Unassigned';

/** Between facility and department in a department key. Not a slash: department names use slashes ("Secondary / FE classrooms"). */
export const FACILITY_SEPARATOR = ' › ';

export function createProject(name = 'Untitled project', now = new Date()): Project {
  const t = now.toISOString();
  return { format: 'hm-adjacency', version: 1, info: { name }, departments: [], spaces: [], createdAt: t, updatedAt: t };
}

/** The key a space is grouped under: "Facility › Department" when it has a facility. */
export function deptKey(space: Pick<Space, 'facility' | 'department'>): string {
  const dept = space.department.trim() || UNASSIGNED;
  const fac = space.facility.trim();
  return fac ? `${fac}${FACILITY_SEPARATOR}${dept}` : dept;
}

/** "Facility › Department" -> ["Facility", "Department"]; a key without a facility -> ["", key]. */
export function splitDeptKey(key: string): [string, string] {
  const i = key.indexOf(FACILITY_SEPARATOR);
  return i < 0 ? ['', key] : [key.slice(0, i), key.slice(i + FACILITY_SEPARATOR.length)];
}

export function lineArea(space: Space): number {
  return space.quantity * space.areaEach;
}

/**
 * Adds a colour for every department key in use, keeping existing colours: a new department takes the next colour
 * of the project's palette not already used. Drops keys no longer used.
 */
export function syncDepartments(departments: Department[], spaces: Space[], palette: Palette = DEFAULT_PALETTE): Department[] {
  const used: string[] = [];
  for (const s of spaces) {
    const k = deptKey(s);
    if (!used.includes(k)) used.push(k);
  }
  const byKey = new Map(departments.map((d) => [d.key, d]));
  const kept = used.filter((k) => byKey.has(k));
  const taken = kept.map((k) => byKey.get(k)!.colour);
  const out: Department[] = [];
  for (const key of used) {
    const existing = byKey.get(key);
    if (existing) { out.push(existing); continue; }
    const colour = nextColour(palette, taken);
    taken.push(colour);
    out.push({ key, colour });
  }
  return out;
}

export interface DepartmentTotal {
  key: string;
  colour: string;
  lines: number;
  rooms: number;
  area: number;
}

/** Net totals per department, counting included lines only. Ordered as the departments list. */
export function departmentTotals(project: Project): DepartmentTotal[] {
  return project.departments.map((d) => {
    const lines = project.spaces.filter((s) => s.included && deptKey(s) === d.key);
    return {
      key: d.key,
      colour: d.colour,
      lines: lines.length,
      rooms: lines.reduce((n, s) => n + s.quantity, 0),
      area: lines.reduce((a, s) => a + lineArea(s), 0),
    };
  });
}

export function totalNetArea(project: Project): number {
  return project.spaces.filter((s) => s.included).reduce((a, s) => a + lineArea(s), 0);
}

/** Next free ID with the given prefix, e.g. M-001, M-002. */
export function nextId(spaces: Space[], prefix: string): string {
  let max = 0;
  const re = new RegExp(`^${prefix}-(\\d+)$`);
  for (const s of spaces) {
    const m = re.exec(s.id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}-${String(max + 1).padStart(3, '0')}`;
}

/** Brief and Revit spaces are owned by their source: only "included" can change in the tool. */
export function isEditable(space: Space): boolean {
  return space.source === 'manual' || space.source === 'bb103';
}

export function newManualSpace(spaces: Space[], department = '', facility = ''): Space {
  return {
    id: nextId(spaces, 'M'),
    source: 'manual',
    name: 'New space',
    facility,
    department,
    lineType: 'Room',
    quantity: 1,
    areaEach: 0,
    status: 'new',
    included: true,
  };
}

/** Returns a copy with departments re-synced and updatedAt stamped. */
export function touch(project: Project, now = new Date()): Project {
  const departments = syncDepartments(project.departments, project.spaces, paletteById(project.palette));
  // Keep the same list when nothing changed, so views that depend on it (the bubble layout) don't rebuild.
  const same = departments.length === project.departments.length && departments.every((d, i) => d === project.departments[i]);
  return { ...project, departments: same ? project.departments : departments, updatedAt: now.toISOString() };
}
