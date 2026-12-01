import { syncBlocks } from './blockplan';
import { syncRooms } from './rooms';
import type { DesignOption, Level, Project, Space } from './types';

/**
 * Design options (Q35) and their levels. Stacking, block plan and axon belong to an option; spaces, matrix and
 * bubbles are shared. Options are kept consistent with the spaces by normaliseOptions, run after every change.
 */

export const LEVEL_NAMES = ['Ground floor', 'First floor', 'Second floor', 'Third floor', 'Fourth floor', 'Fifth floor', 'Sixth floor'];
/** Suggested floor-to-floor heights (Q28), to be confirmed against the office standard. */
export const GROUND_HEIGHT = 4.5;
export const UPPER_HEIGHT = 4.2;

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh'];

/** "Ground", "GF", "Level 1", "First Floor", "2nd" → 0, 0, 1, 1, 2. Undefined when the text names no level. */
export function levelIndexFromText(text: string | undefined): number | undefined {
  const t = (text ?? '').toLowerCase().trim();
  if (!t) return undefined;
  if (/\b(ground|gf|g\/f)\b|^g$|^(level|l|lvl)\s*0+$|^0+$/.test(t)) return 0;
  const o = ORDINALS.findIndex((w) => t.includes(w));
  if (o >= 0) return o + 1;
  const m = /^(?:level|lvl|l|floor)\s*(\d+)$|^(\d+)(?:st|nd|rd|th)?(?:\s+floor)?$/.exec(t);
  return m ? Number(m[1] ?? m[2]) : undefined;
}

const levelName = (i: number) => LEVEL_NAMES[i] ?? `Level ${i}`;

function nextLevelId(levels: Level[]): string {
  let max = 0;
  for (const l of levels) { const m = /^L(\d+)$/.exec(l.id); if (m) max = Math.max(max, Number(m[1])); }
  return `L${max + 1}`;
}

/**
 * Levels for a new option: the Revit model's levels when rooms came from Revit, otherwise enough floors for the
 * brief's preferred levels (at least two, or one for a single-storey BB103 school).
 */
export function defaultLevels(project: Project): Level[] {
  const levels: Level[] = [];
  const revit = [...(project.revit?.levels ?? [])].sort((a, b) => a.elevation - b.elevation);
  const used = new Set(project.spaces.filter((s) => s.source === 'revit' && s.level).map((s) => s.level!.toLowerCase()));
  const withRooms = revit.map((l, i) => (used.has(l.name.toLowerCase()) ? i : -1)).filter((i) => i >= 0);
  const chosen = withRooms.length ? revit.slice(Math.min(...withRooms), Math.max(...withRooms) + 1) : revit;
  chosen.forEach((l, i) => {
    const next = chosen[i + 1];
    const height = next ? Math.round((next.elevation - l.elevation) / 50) / 20 : i === 0 ? GROUND_HEIGHT : UPPER_HEIGHT;
    levels.push({ id: `L${i + 1}`, name: l.name, height: height > 0 ? height : UPPER_HEIGHT });
  });
  const wanted = Math.max(
    project.bb103?.singleStorey ? 1 : 2,
    ...project.spaces.filter((s) => s.included).map((s) => (levelIndexFromText(s.preferredLevel) ?? 0) + 1),
  );
  while (levels.length < wanted) {
    const i = levels.length;
    levels.push({ id: nextLevelId(levels), name: levelName(i), height: i === 0 ? GROUND_HEIGHT : UPPER_HEIGHT });
  }
  return levels;
}

/** Where a space line starts: an existing Revit room on its own level, a brief line on its preferred level, else the bottom level. */
export function defaultLevelFor(space: Space, levels: Level[]): string {
  const byName = (name?: string) => name ? levels.find((l) => l.name.toLowerCase() === name.toLowerCase().trim()) : undefined;
  const found = byName(space.level) ?? byName(space.preferredLevel);
  if (found) return found.id;
  const i = levelIndexFromText(space.preferredLevel) ?? levelIndexFromText(space.level);
  return levels[i !== undefined && i < levels.length ? i : 0].id;
}

export function nextOptionId(options: DesignOption[]): string {
  const used = new Set(options.map((o) => o.id));
  for (let i = 0; i < 26 * 27; i++) {
    const id = i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(64 + Math.floor(i / 26)) + String.fromCharCode(65 + (i % 26));
    if (!used.has(id)) return id;
  }
  return `O${options.length + 1}`;
}

export function createOption(project: Project, id = nextOptionId(project.options ?? [])): DesignOption {
  return normaliseOption(project, { id, name: `Option ${id}`, levels: defaultLevels(project), stacking: {} });
}

export function activeOption(project: Project): DesignOption | undefined {
  const all = project.options ?? [];
  return all.find((o) => o.id === project.activeOption) ?? all[0];
}

/** The project with this option (matched by ID) replaced. */
export function withOption(project: Project, option: DesignOption): Project {
  return { ...project, options: (project.options ?? []).map((o) => (o.id === option.id ? option : o)) };
}

export function addOption(project: Project, copyOf?: DesignOption): Project {
  const id = nextOptionId(project.options ?? []);
  const option = copyOf ? { ...structuredClone(copyOf), id, name: `Option ${id}` } : createOption(project, id);
  return { ...project, options: [...(project.options ?? []), option], activeOption: id };
}

export function deleteOption(project: Project, id: string): Project {
  const options = (project.options ?? []).filter((o) => o.id !== id);
  return { ...project, options, activeOption: options[0]?.id };
}

/** Adds a level on top, copying the top level's footprint. */
export function addLevel(option: DesignOption): DesignOption {
  const i = option.levels.length;
  const level: Level = { id: nextLevelId(option.levels), name: levelName(i), height: i === 0 ? GROUND_HEIGHT : UPPER_HEIGHT };
  const top = option.levels[i - 1];
  const footprints = { ...(option.footprints ?? {}) };
  if (top && footprints[top.id]) footprints[level.id] = footprints[top.id].map((p) => ({ ...p }));
  return { ...option, levels: [...option.levels, level], footprints };
}

/** Removes a level; its rooms move to the level below (or above, for the bottom level). */
export function removeLevel(option: DesignOption, id: string): DesignOption {
  const i = option.levels.findIndex((l) => l.id === id);
  if (i < 0 || option.levels.length < 2) return option;
  const to = option.levels[i > 0 ? i - 1 : 1].id;
  const stacking: DesignOption['stacking'] = {};
  for (const [sid, counts] of Object.entries(option.stacking)) {
    const c = { ...counts };
    if (c[id]) { c[to] = (c[to] ?? 0) + c[id]; delete c[id]; }
    stacking[sid] = c;
  }
  const footprints = { ...(option.footprints ?? {}) };
  delete footprints[id];
  return {
    ...option, stacking, footprints,
    levels: option.levels.filter((l) => l.id !== id),
    blocks: option.blocks?.filter((b) => b.level !== id),
  };
}

export function updateLevel(option: DesignOption, id: string, patch: Partial<Level>): DesignOption {
  return { ...option, levels: option.levels.map((l) => (l.id === id ? { ...l, ...patch, id } : l)) };
}

/**
 * Keeps an option consistent with the project: every counted space line has all its rooms on existing levels,
 * spans and footprints refer to things that exist, and the block plan has one block per department per level at
 * its current area. Returns the same object when nothing changes.
 */
export function normaliseOption(project: Project, option: DesignOption): DesignOption {
  const levels = option.levels.length ? option.levels : defaultLevels(project);
  const ids = new Set(levels.map((l) => l.id));
  const stacking: DesignOption['stacking'] = {};
  const spans: Record<string, number> = {};
  for (const s of project.spaces) {
    if (!s.included) continue;
    const qty = Math.max(0, Math.round(s.quantity));
    const counts: Record<string, number> = {};
    for (const [l, n] of Object.entries(option.stacking[s.id] ?? {})) {
      const v = Math.round(n);
      if (ids.has(l) && v > 0) counts[l] = v;
    }
    let sum = Object.values(counts).reduce((a, n) => a + n, 0);
    for (const l of [...levels].reverse().map((x) => x.id)) {
      if (sum <= qty) break;
      const cut = Math.min(counts[l] ?? 0, sum - qty);
      if (cut) { counts[l] -= cut; sum -= cut; if (!counts[l]) delete counts[l]; }
    }
    if (sum < qty) {
      const most = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] ?? defaultLevelFor(s, levels);
      counts[most] = (counts[most] ?? 0) + qty - sum;
    }
    stacking[s.id] = counts;
    const span = option.spans?.[s.id];
    if (span && span > 1) spans[s.id] = Math.min(Math.round(span), levels.length);
  }
  const footprints: Record<string, { x: number; y: number }[]> = {};
  for (const [l, pts] of Object.entries(option.footprints ?? {})) if (ids.has(l) && pts.length >= 3) footprints[l] = pts;
  let next: DesignOption = { ...option, levels, stacking };
  if (Object.keys(spans).length) next.spans = spans; else delete next.spans;
  if (Object.keys(footprints).length) next.footprints = footprints; else delete next.footprints;
  next = syncRooms(project, syncBlocks(project, next));
  return JSON.stringify(next) === JSON.stringify(option) ? option : next;
}

export function normaliseOptions(project: Project): Project {
  if (!project.options?.length) return project;
  let changed = false;
  const options = project.options.map((o) => { const n = normaliseOption(project, o); if (n !== o) changed = true; return n; });
  const active = options.some((o) => o.id === project.activeOption) ? project.activeOption : options[0].id;
  return changed || active !== project.activeOption ? { ...project, options, activeOption: active } : project;
}
