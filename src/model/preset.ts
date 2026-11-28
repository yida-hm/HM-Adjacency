import { deptRef, findRating, isDeptRef, refId, setRating } from './adjacency';
import { splitDeptKey, touch } from './project';
import { normalise } from './suggestions';
import type { Project, Rating } from './types';

/**
 * Adjacency presets (Q19, Q24): department-level default ratings, applied to a project by matching the preset's
 * departments to the project's. Format: docs/formats/preset.md. The DfE-based drafts ship with the app; a
 * practice's own preset is a file kept on OneDrive and opened like a project.
 */

export interface PresetDepartment { code: string; name: string; aliases?: string[] }
export interface PresetAdjacency { a: string; b: string; rating: Rating; basis?: string; note?: string }
export interface Preset {
  format: 'hm-adjacency-preset';
  version: 1;
  name: string;
  status?: 'draft' | 'reviewed';
  source?: string;
  basisKey?: Record<string, string>;
  departments: PresetDepartment[];
  adjacencies: PresetAdjacency[];
}

/** Project department key -> the preset department codes it stands for. */
export type PresetMapping = Record<string, string[]>;

export function parsePreset(json: string, fileName = 'the file'): Preset {
  let d: Partial<Preset>;
  try { d = JSON.parse(json); } catch { throw new Error(`${fileName} isn't valid JSON, so it isn't an adjacency preset.`); }
  if (d?.format !== 'hm-adjacency-preset') throw new Error(`${fileName} isn't an HM Adjacency preset.`);
  if (d.version !== 1) throw new Error(`${fileName} was made by a newer version of HM Adjacency.`);
  if (!Array.isArray(d.departments) || !Array.isArray(d.adjacencies)) throw new Error(`${fileName} is incomplete.`);
  const codes = new Set(d.departments.map((x) => x.code));
  const adjacencies = d.adjacencies.filter((e) => codes.has(e.a) && codes.has(e.b) && e.a !== e.b && ['E', 'D', 'A'].includes(e.rating));
  return { ...(d as Preset), name: d.name || 'Unnamed preset', adjacencies };
}

/**
 * Suggests which preset departments each project department stands for, by name and aliases (whole words,
 * plurals ignored). Where two matches overlap ("staff" inside "staff office"), the longer one wins; separate
 * matches are all kept ("Music and drama" is both Music and Drama).
 */
export function matchDepartments(preset: Preset, project: Project): PresetMapping {
  const mapping: PresetMapping = {};
  for (const d of project.departments) {
    const n = normalise(splitDeptKey(d.key)[1]);
    const hits: { code: string; alias: string }[] = [];
    for (const p of preset.departments) {
      const best = [p.name, ...(p.aliases ?? [])]
        .map((a) => normalise(a))
        .filter((a) => a.trim() && n.includes(a))
        .sort((x, y) => y.length - x.length)[0];
      if (best) hits.push({ code: p.code, alias: best });
    }
    mapping[d.key] = hits
      .filter((h) => !hits.some((o) => o.code !== h.code && o.alias.length > h.alias.length && o.alias.includes(h.alias)))
      .map((h) => h.code);
  }
  return mapping;
}

export interface PresetPlan {
  /** Department pairs the preset would rate, with the rating and its note. */
  ratings: { a: string; b: string; rating: Rating; note: string; existing?: Rating }[];
}

const rank = (r: Rating) => (r === 'E' ? 3 : r === 'D' ? 2 : 1);

/** What applying the preset with this mapping would do. Several preset pairs landing on one pair: positive beats Avoid, Essential beats Desirable. */
export function planPreset(preset: Preset, project: Project, mapping: PresetMapping): PresetPlan {
  const byCode = new Map<string, string[]>();
  for (const [key, codes] of Object.entries(mapping)) for (const c of codes) byCode.set(c, [...(byCode.get(c) ?? []), key]);
  const best = new Map<string, { a: string; b: string; rating: Rating; note: string }>();
  for (const e of preset.adjacencies) {
    for (const ka of byCode.get(e.a) ?? []) {
      for (const kb of byCode.get(e.b) ?? []) {
        if (ka === kb) continue;
        const [a, b] = ka < kb ? [ka, kb] : [kb, ka];
        const basis = e.basis && preset.basisKey?.[e.basis] ? `, ${preset.basisKey[e.basis]}` : '';
        const note = `${preset.name}${basis}${e.note ? `. ${e.note}` : ''}`;
        const k = `${a}|${b}`;
        const prev = best.get(k);
        if (!prev || rank(e.rating) > rank(prev.rating)) best.set(k, { a, b, rating: e.rating, note });
      }
    }
  }
  return {
    ratings: [...best.values()].map((r) => ({ ...r, existing: findRating(project.adjacencies, deptRef(r.a), deptRef(r.b))?.rating })),
  };
}

/** Applies a plan. Pairs already rated are kept unless `replace` is set. */
export function applyPreset(project: Project, preset: Preset, plan: PresetPlan, replace = false, now = new Date()): { project: Project; added: number; replaced: number; kept: number } {
  let adjs = project.adjacencies ?? [];
  let added = 0, replaced = 0, kept = 0;
  for (const r of plan.ratings) {
    if (r.existing && !replace) { kept++; continue; }
    if (r.existing) replaced++; else added++;
    adjs = setRating(adjs, deptRef(r.a), deptRef(r.b), r.rating, 'preset', r.note);
  }
  const presetsApplied = [...(project.presetsApplied ?? []), { name: preset.name, appliedAt: now.toISOString() }];
  return { project: touch({ ...project, adjacencies: adjs, presetsApplied }, now), added, replaced, kept };
}

/** The project's department-level ratings as a preset, to start or update a practice preset from a real project. */
export function presetFromProject(project: Project, name: string): Preset {
  const used = new Set<string>();
  const adjacencies: PresetAdjacency[] = [];
  for (const e of project.adjacencies ?? []) {
    if (!isDeptRef(e.a) || !isDeptRef(e.b)) continue;
    const a = splitDeptKey(refId(e.a))[1], b = splitDeptKey(refId(e.b))[1];
    if (a === b) continue;
    used.add(a); used.add(b);
    adjacencies.push({ a, b, rating: e.rating, ...(e.note ? { note: e.note } : {}) });
  }
  return {
    format: 'hm-adjacency-preset', version: 1, name, status: 'draft',
    source: `Saved from the project "${project.info.name}" on ${new Date().toLocaleDateString('en-GB')}.`,
    departments: [...used].sort().map((n) => ({ code: n, name: n, aliases: [] })),
    adjacencies,
  };
}
