import type { Space } from '../model/types';

/** A Revit rooms export (format `hm-adjacency-rooms` v1, docs/formats/revit-rooms.md), read into spaces. */
export interface RevitImport {
  fileName: string;
  model: { id: string; title: string; projectNumber?: string; projectName?: string };
  phase: string;
  exportedAt: string;
  levels: { id: string; name: string; elevation: number }[];
  spaces: Space[];
  skipped: { reason: string }[];
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : v === undefined || v === null ? '' : String(v).trim());

/** Reads a rooms export. Throws with a readable message when the file isn't one. */
export function readRevitRooms(json: string, fileName: string): RevitImport {
  let data: Record<string, unknown>;
  try { data = JSON.parse(json); } catch { throw new Error(`"${fileName}" isn't valid JSON, so it isn't a Revit rooms export.`); }
  if (data?.format === 'hm-adjacency') throw new Error(`"${fileName}" is an HM Adjacency project, not a rooms export. Use Open… instead.`);
  if (data?.format !== 'hm-adjacency-rooms') throw new Error(`"${fileName}" isn't a Revit rooms export (made by the Rooms to Adjacency button).`);
  if (data.version !== 1) throw new Error(`"${fileName}" was made by a newer Rooms to Adjacency button (file version ${String(data.version)}).`);

  const model = (data.model ?? {}) as Record<string, unknown>;
  if (!str(model.id)) throw new Error(`"${fileName}" is incomplete: it doesn't say which model it came from.`);
  const levels = (Array.isArray(data.levels) ? data.levels : []).map((l: Record<string, unknown>) => ({
    id: str(l.id), name: str(l.name), elevation: Number(l.elevation) || 0,
  }));
  const levelName = new Map(levels.map((l) => [l.id, l.name]));
  const phase = str(data.phase);

  const spaces: Space[] = [];
  const skipped: RevitImport['skipped'] = [];
  const seen = new Set<string>();
  const rooms = Array.isArray(data.rooms) ? data.rooms : [];
  rooms.forEach((r: Record<string, unknown>, i: number) => {
    const id = str(r.id);
    const label = [str(r.number), str(r.name)].filter(Boolean).join(' ') || `room ${i + 1}`;
    const area = Number(r.area);
    if (!id) { skipped.push({ reason: `${label} has no ID` }); return; }
    if (seen.has(id)) { skipped.push({ reason: `${label} appears twice; the first one was used` }); return; }
    if (!Number.isFinite(area) || area <= 0) { skipped.push({ reason: `${label} has no area` }); return; }
    seen.add(id);
    const space: Space = {
      id,
      source: 'revit',
      name: str(r.name) || str(r.number) || 'Room',
      facility: '',
      department: str(r.department),
      lineType: 'Room',
      quantity: 1,
      areaEach: Math.round(area * 100) / 100,
      status: 'existing',
      included: true,
    };
    if (str(r.number)) space.roomNumber = str(r.number);
    const level = str(r.level) || levelName.get(str(r.levelId)) || '';
    if (level) space.level = level;
    if (str(r.briefId)) space.linkedBriefId = str(r.briefId);
    spaces.push(space);
  });

  return {
    fileName,
    model: { id: str(model.id), title: str(model.title), projectNumber: str(model.projectNumber) || undefined, projectName: str(model.projectName) || undefined },
    phase,
    exportedAt: str(data.exportedAt),
    levels,
    spaces,
    skipped,
  };
}
