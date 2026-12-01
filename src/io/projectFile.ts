import { normaliseHex, paletteById, PALETTES } from '../model/palettes';
import { syncDepartments } from '../model/project';
import { checkStyles } from '../model/styles';
import { checkUnderlays } from '../model/underlay';
import { LINE_TYPES, type Adjacency, type AxonSettings, type BubbleLayout, type Department, type DesignOption, type Project, type Space } from '../model/types';

/** The project file: one JSON file that is both what you save and what the Revit button reads. */
export function serializeProject(project: Project): string {
  // Underlays (thousands of line coordinates, or a picture) are written on one line at the end, not one number a line.
  const { underlays, ...rest } = project;
  const head = JSON.stringify(rest, null, 2);
  if (!underlays?.length) return head;
  return `${head.slice(0, head.lastIndexOf('}')).trimEnd()},\n  "underlays": ${JSON.stringify(underlays)}\n}`;
}

export function projectFileName(project: Project): string {
  const safe = (project.info.name || 'Untitled project').replace(/[\\/:*?"<>|]+/g, '-').trim();
  return `${safe} - HM Adjacency.json`;
}

/** Parses and checks a project file. Throws with a readable message when it isn't one. */
export function parseProject(json: string): Project {
  let data: unknown;
  try { data = JSON.parse(json); } catch { throw new Error("This file isn't valid JSON, so it isn't an HM Adjacency project."); }
  const p = data as Partial<Project>;
  if ((data as { format?: string })?.format === 'hm-adjacency-rooms') {
    throw new Error('This is a rooms export from Revit, not a project. Use Bring in spaces → Rooms from Revit.');
  }
  if (!p || p.format !== 'hm-adjacency') throw new Error("This JSON file isn't an HM Adjacency project.");
  if (p.version !== 1) throw new Error(`This project was saved by a newer version of HM Adjacency (file version ${String(p.version)}).`);
  if (!Array.isArray(p.spaces) || !p.info) throw new Error('This project file is incomplete (no spaces or project info).');
  const spaces = p.spaces.map(checkSpace);
  const now = new Date().toISOString();
  return {
    format: 'hm-adjacency',
    version: 1,
    info: { name: String(p.info.name ?? 'Untitled project'), jobNumber: p.info.jobNumber, client: p.info.client },
    brief: p.brief,
    bb103: p.bb103,
    revit: p.revit,
    adjacencies: Array.isArray(p.adjacencies) ? p.adjacencies.filter(isAdjacency) : undefined,
    dismissedSuggestions: Array.isArray(p.dismissedSuggestions) ? p.dismissedSuggestions.filter((k) => typeof k === 'string') : undefined,
    presetsApplied: Array.isArray(p.presetsApplied) ? p.presetsApplied : undefined,
    bubbles: checkBubbles(p.bubbles),
    grossing: p.grossing && Number.isFinite(p.grossing.factor) ? { factor: p.grossing.factor, ...(p.grossing.preset ? { preset: String(p.grossing.preset) } : {}) } : undefined,
    options: checkOptions(p.options),
    activeOption: typeof p.activeOption === 'string' ? p.activeOption : undefined,
    axon: p.axon && typeof p.axon === 'object' ? checkAxon(p.axon) : undefined,
    styles: checkStyles(p.styles),
    underlays: checkUnderlays(p.underlays),
    palette: PALETTES.some((x) => x.id === p.palette) ? p.palette : undefined,
    departments: syncDepartments(checkDepartments(p.departments), spaces, paletteById(p.palette)),
    spaces,
    createdAt: p.createdAt ?? now,
    updatedAt: p.updatedAt ?? now,
  };
}

/** Departments with a usable key and colour; a damaged colour is dropped so the department gets a new one. */
function checkDepartments(raw: unknown): Department[] {
  if (!Array.isArray(raw)) return [];
  const out: Department[] = [];
  for (const d of raw as Partial<Department>[]) {
    if (!d || typeof d.key !== 'string' || typeof d.colour !== 'string') continue;
    // Kept as written when it's already #rrggbb, so opening and saving a project doesn't change it.
    const colour = /^#[0-9a-f]{6}$/i.test(d.colour) ? d.colour : normaliseHex(d.colour);
    if (colour) out.push({ key: d.key, colour });
  }
  return out;
}

const isEnd = (r: unknown) => typeof r === 'string' && /^[ds]:./.test(r);

/** Drops damaged matrix entries rather than refusing the whole project. */
function isAdjacency(e: Adjacency): boolean {
  return !!e && isEnd(e.a) && isEnd(e.b) && e.a !== e.b && ['E', 'D', 'A'].includes(e.rating);
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isRect = (r: { x?: unknown; y?: unknown; w?: unknown; h?: unknown }) => !!r && num(r.x) && num(r.y) && num(r.w) && num(r.h) && r.w > 0 && r.h > 0;

/**
 * Keeps what's usable of the saved design options. Anything damaged is dropped; the options are then made
 * consistent with the spaces (rooms put back on a level, blocks resized) when the project is opened.
 */
function checkOptions(raw: unknown): DesignOption[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: DesignOption[] = [];
  for (const o of raw as Partial<DesignOption>[]) {
    if (!o || typeof o.id !== 'string' || !Array.isArray(o.levels)) continue;
    const levels = o.levels.filter((l) => l && typeof l.id === 'string' && num(l.height) && l.height > 0)
      .map((l) => ({ id: l.id, name: String(l.name ?? l.id), height: l.height }));
    const stacking: DesignOption['stacking'] = {};
    for (const [sid, counts] of Object.entries(o.stacking ?? {})) {
      if (!counts || typeof counts !== 'object') continue;
      stacking[sid] = Object.fromEntries(Object.entries(counts).filter(([, n]) => num(n)));
    }
    const option: DesignOption = { id: o.id, name: String(o.name ?? `Option ${o.id}`), levels, stacking };
    if (o.spans && typeof o.spans === 'object') option.spans = Object.fromEntries(Object.entries(o.spans).filter(([, n]) => num(n)));
    if (o.footprints && typeof o.footprints === 'object') {
      option.footprints = Object.fromEntries(Object.entries(o.footprints)
        .filter(([, pts]) => Array.isArray(pts) && pts.every((p) => p && num(p.x) && num(p.y)))
        .map(([k, pts]) => [k, pts.map((p) => ({ x: p.x, y: p.y }))]));
    }
    if (Array.isArray(o.blocks)) {
      option.blocks = o.blocks.filter((b) => b && typeof b.dept === 'string' && typeof b.level === 'string' && isRect(b))
        .map((b) => ({ dept: b.dept, level: b.level, x: b.x, y: b.y, w: b.w, h: b.h, ...(b.placed ? { placed: true } : {}), ...(num(b.radius) && b.radius >= 0 ? { radius: b.radius } : {}), ...(num(b.storeys) && b.storeys >= 1 ? { storeys: Math.round(b.storeys) } : {}) }));
    }
    if (Array.isArray(o.openBlocks)) option.openBlocks = o.openBlocks.filter((k) => typeof k === 'string');
    if (Array.isArray(o.rooms)) {
      option.rooms = o.rooms.filter((r) => r && typeof r.space === 'string' && typeof r.level === 'string' && num(r.n) && isRect(r))
        .map((r) => ({ space: r.space, level: r.level, n: Math.round(r.n), ...(r.void ? { void: true } : {}), ...(r.free ? { free: true } : {}), x: r.x, y: r.y, w: r.w, h: r.h }));
    }
    if (o.hideRoomOutlines) option.hideRoomOutlines = true;
    if (Array.isArray(o.cores)) {
      option.cores = o.cores.filter((c) => c && typeof c.id === 'string' && (c.kind === 'stair' || c.kind === 'lift') && isRect(c))
        .map((c) => ({
          id: c.id, kind: c.kind, name: String(c.name ?? c.id), x: c.x, y: c.y, w: c.w, h: c.h,
          ...(num(c.radius) && c.radius > 0 ? { radius: c.radius } : {}),
          ...(num(c.landing) && c.landing > 0 ? { landing: c.landing } : {}),
          ...(c.flip ? { flip: true } : {}),
          ...(c.mirror ? { mirror: true } : {}),
        }));
    }
    if (num(o.grid) && o.grid > 0) option.grid = o.grid;
    if (num(o.cornerRadius) && o.cornerRadius > 0) option.cornerRadius = o.cornerRadius;
    out.push(option);
  }
  return out.length ? out : undefined;
}

function checkAxon(a: Partial<AxonSettings>): AxonSettings {
  return {
    corner: num(a.corner) ? ((Math.round(a.corner) % 4) + 4) % 4 : 0,
    ...(num(a.explode) && a.explode >= 0 ? { explode: a.explode } : {}),
    labels: a.labels !== false,
    projection: a.projection === 'planometric' ? 'planometric' : 'iso',
    show: a.show === 'bubbles' ? 'bubbles' : 'blocks',
    ...(a.labelAt && typeof a.labelAt === 'object' ? { labelAt: checkLabelAt(a.labelAt) } : {}),
    ...(a.leader === 'straight' || a.leader === 'elbow' ? { leader: a.leader } : {}),
    ...(a.leaderEnd && typeof a.leaderEnd === 'object' ? { leaderEnd: checkLabelAt(a.leaderEnd) } : {}),
    ...(a.leaderBend && typeof a.leaderBend === 'object' ? { leaderBend: checkLabelAt(a.leaderBend) } : {}),
  };
}

function checkLabelAt(raw: Record<string, unknown>): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = {};
  for (const [k, v] of Object.entries(raw)) if (Array.isArray(v) && v.length === 2 && num(v[0]) && num(v[1])) out[k] = [v[0], v[1]];
  return out;
}

/** Keeps what's usable of a saved bubble layout; a damaged position only means that bubble is placed afresh. */
function checkBubbles(b: BubbleLayout | undefined): BubbleLayout | undefined {
  if (!b || typeof b !== 'object') return undefined;
  const positions: BubbleLayout['positions'] = {};
  for (const [k, v] of Object.entries(b.positions ?? {})) {
    if (isEnd(k) && v && Number.isFinite(v.x) && Number.isFinite(v.y)) positions[k] = { x: v.x, y: v.y, ...(v.pinned ? { pinned: true } : {}) };
  }
  return {
    positions,
    expanded: Array.isArray(b.expanded) ? b.expanded.filter((k) => typeof k === 'string') : [],
    ...(typeof b.sig === 'string' ? { sig: b.sig } : {}),
  };
}

function checkSpace(s: Space, i: number): Space {
  const where = `space ${i + 1}`;
  if (!s || typeof s.id !== 'string' || !s.id) throw new Error(`The project file is damaged: ${where} has no ID.`);
  if (!['brief', 'manual', 'bb103', 'revit'].includes(s.source)) throw new Error(`The project file is damaged: ${s.id} has an unknown source.`);
  return {
    ...s,
    name: String(s.name ?? ''),
    facility: String(s.facility ?? ''),
    department: String(s.department ?? ''),
    lineType: LINE_TYPES.includes(s.lineType) ? s.lineType : 'Room',
    quantity: Number.isFinite(s.quantity) ? s.quantity : 1,
    areaEach: Number.isFinite(s.areaEach) ? s.areaEach : 0,
    status: s.status === 'existing' ? 'existing' : 'new',
    included: s.included !== false,
  };
}
