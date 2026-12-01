import type { Space } from '../model/types';
import type { RevitImport } from './revitRooms';

/**
 * A room schedule exported from Revit (View tab → Export → Reports → Schedule), read into spaces like a rooms
 * export (docs/formats/revit-schedule.md). Comma, tab or semicolon separated, with or without quotes; the title line,
 * group headers, footers, totals and blank lines Revit can add are skipped. It needs a Name and an Area column;
 * Number, Level, Department, Count, BriefID and a UniqueId column are used when they're there.
 */

/** The model id schedules are recorded under, so a later schedule is matched to the rooms from an earlier one. */
export const SCHEDULE_MODEL = 'revit-schedule';

/** Splits delimited text into rows of cells, honouring double quotes ("" inside quotes is a quote). */
export function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += ch;
    } else if (ch === '"' && cell.trim() === '') { quoted = true; cell = ''; }
    else if (ch === delimiter) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((c) => c.trim()));
}

/** The delimiter used most on the first lines: tab, comma or semicolon. */
function sniff(text: string): string {
  const head = text.split(/\r?\n/).slice(0, 12).join('\n');
  const count = (d: string) => head.split(d).length - 1;
  return ['\t', ',', ';'].sort((a, b) => count(b) - count(a))[0];
}

/**
 * A number from a schedule cell: "65.24 m²", "1,234.5 m2", "65,24" (a decimal comma). Empty when there's none.
 */
export function parseArea(cell: string): number | undefined {
  const m = cell.replace(/\s/g, '').match(/-?[\d.,]+/);
  if (!m) return undefined;
  let s = m[0];
  if (s.includes('.') && s.includes(',')) s = s.replace(/,/g, '');
  else if (s.includes(',')) s = /^-?\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

const COLUMNS: Record<string, RegExp> = {
  name: /^(room )?name$/i,
  number: /^(room )?(number|no\.?|#)$/i,
  level: /^(base )?level$|^(room )?level$/i,
  area: /^(room )?area$|^area \(m²\)$|^area \(m2\)$/i,
  department: /^department$/i,
  count: /^count$/i,
  briefId: /^brief ?id$/i,
  uniqueId: /^unique ?id$|^guid$|^ifcguid$/i,
};

/** Reads a schedule export. Throws with a readable message when the file isn't a usable room schedule. */
export function readRevitSchedule(text: string, fileName: string, modified?: Date): RevitImport {
  const clean = text.replace(/^﻿/, '');
  if (/^\s*[{[]/.test(clean)) throw new Error(`"${fileName}" is JSON, not a schedule export.`);
  const rows = parseDelimited(clean, sniff(clean));

  // The header row: the first of the opening rows with a Name and an Area column.
  const at = rows.slice(0, 15).findIndex((r) => r.some((c) => COLUMNS.name.test(c)) && r.some((c) => COLUMNS.area.test(c) || /area/i.test(c)));
  if (at < 0) {
    throw new Error(`"${fileName}" doesn't look like a room schedule: it needs a Name and an Area column. In Revit, export the schedule with "Export column headers" ticked.`);
  }
  const header = rows[at];
  const col: Record<string, number> = {};
  for (const [key, re] of Object.entries(COLUMNS)) col[key] = header.findIndex((c) => re.test(c));
  if (col.area < 0) col.area = header.findIndex((c) => /area/i.test(c));
  const title = at > 0 ? rows.slice(0, at).map((r) => r.filter(Boolean).join(' ')).find(Boolean) ?? '' : '';
  const get = (r: string[], key: string) => (col[key] >= 0 ? (r[col[key]] ?? '').trim() : '');

  const spaces: Space[] = [];
  const skipped: RevitImport['skipped'] = [];
  const ids = new Map<string, number>();
  const levels: string[] = [];
  rows.slice(at + 1).forEach((r, i) => {
    if (r.every((c) => !c)) return; // blank line
    const name = get(r, 'name'), number = get(r, 'number');
    const areaText = get(r, 'area');
    // Group headers ("Ground Floor" alone), footers ("Ground Floor: 12", perhaps with a total area) and the grand
    // total aren't rooms.
    if (/^grand total/i.test(r[0] ?? '')) return;
    if (!name && (!areaText || /:\s*\d+$/.test(r[0] ?? '') || !number)) return;
    const label = [number, name].filter(Boolean).join(' ') || `row ${at + i + 2}`;
    const area = parseArea(areaText);
    if (area === undefined || area <= 0) {
      skipped.push({ reason: /not placed|not enclosed|redundant/i.test(areaText) ? `${label} is ${areaText.toLowerCase()}` : `${label} has no area` });
      return;
    }
    const count = Math.max(1, Math.round(parseArea(get(r, 'count')) ?? 1));
    const level = get(r, 'level');
    if (level && !levels.includes(level)) levels.push(level);
    // Rooms are matched from one schedule to the next by UniqueId when it's exported, else by level and number.
    let id = get(r, 'uniqueId') || `RS:${level}:${number || name}`;
    const seen = ids.get(id) ?? 0;
    ids.set(id, seen + 1);
    if (seen) id = `${id}#${seen + 1}`;
    const space: Space = {
      id,
      source: 'revit',
      name: name || number,
      facility: '',
      department: get(r, 'department'),
      lineType: 'Room',
      quantity: count,
      // A row standing for several rooms (Itemize every instance off) has their total area.
      areaEach: Math.round((area / count) * 100) / 100,
      status: 'existing',
      included: true,
    };
    if (number) space.roomNumber = number;
    if (level) space.level = level;
    if (get(r, 'briefId')) space.linkedBriefId = get(r, 'briefId');
    spaces.push(space);
  });

  return {
    fileName,
    model: { id: SCHEDULE_MODEL, title: title || fileName.replace(/\.[^.]+$/, '') },
    phase: '',
    exportedAt: (modified ?? new Date()).toISOString(),
    levels: levels.map((name) => ({ id: name, name, elevation: 0 })),
    spaces,
    skipped,
  };
}
