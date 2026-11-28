import * as XLSX from 'xlsx';
import { LINE_TYPES, type LineType, type ProjectInfo, type Space } from '../model/types';

/** What an HM Brief file (template v1.1) gives us. */
export interface BriefImport {
  fileName: string;
  revision?: string;
  info: ProjectInfo;
  /** Brief lines as spaces (source 'brief'). Lines marked Removed are left out. */
  spaces: Space[];
  /** Lines that couldn't be read, with the reason, for the import report. */
  skipped: { row: number; reason: string }[];
}

type Cell = string | number | boolean | Date | null | undefined;

const text = (v: Cell): string => (v === null || v === undefined ? '' : String(v).trim());

function num(v: Cell): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const t = text(v).replace(/m²|m2|,/gi, '').trim();
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}

/** "5621-HM-Brief-B01.xlsx" -> "B01". */
export function revisionFromFileName(fileName: string): string | undefined {
  const m = /HM-Brief-(B\d+)/i.exec(fileName);
  return m ? m[1].toUpperCase() : undefined;
}

function rowsOf(wb: XLSX.WorkBook, sheet: string): Cell[][] | undefined {
  const ws = wb.Sheets[sheet];
  if (!ws) return undefined;
  return XLSX.utils.sheet_to_json<Cell[]>(ws, { header: 1, raw: true, defval: null, blankrows: true });
}

/** Header names -> column index, from the first row (within the first 10) that has a "Brief ID" cell. */
function findHeader(rows: Cell[][]): { row: number; cols: Map<string, number> } | undefined {
  for (let r = 0; r < Math.min(rows.length, 10); r++) {
    const row = rows[r] ?? [];
    if (row.some((c) => text(c).toLowerCase() === 'brief id')) {
      const cols = new Map<string, number>();
      row.forEach((c, i) => {
        const h = text(c).toLowerCase().replace(/\s*\(.*\)\s*$/, ''); // "Area Each (m²)" -> "area each"
        if (h && !cols.has(h)) cols.set(h, i);
      });
      return { row: r, cols };
    }
  }
  return undefined;
}

function readInfo(wb: XLSX.WorkBook): ProjectInfo & { revision?: string } {
  const rows = rowsOf(wb, 'Info') ?? [];
  const fields = new Map<string, string>();
  for (const row of rows) {
    const k = text(row[0]).toLowerCase();
    if (k && text(row[1])) fields.set(k, text(row[1]));
  }
  const find = (re: RegExp) => [...fields.entries()].find(([k]) => re.test(k))?.[1];
  return {
    name: find(/^project name$/) ?? '',
    jobNumber: find(/job number/),
    client: find(/^client$/),
    revision: find(/revision/),
  };
}

/** Reads an HM Brief workbook. Throws with a readable message if it isn't one. */
export function readHmBrief(data: ArrayBuffer, fileName: string): BriefImport {
  const wb = XLSX.read(data, { type: 'array' });
  const rows = rowsOf(wb, 'Schedule');
  if (!rows) throw new Error(`"${fileName}" has no Schedule sheet, so it isn't an HM Brief file.`);
  const header = findHeader(rows);
  if (!header) throw new Error(`The Schedule sheet in "${fileName}" has no "Brief ID" column.`);

  const col = (name: string) => header.cols.get(name);
  const get = (row: Cell[], name: string): Cell => {
    const i = col(name);
    return i === undefined ? undefined : row[i];
  };
  for (const required of ['brief id', 'room name', 'area each']) {
    if (col(required) === undefined) throw new Error(`The Schedule sheet in "${fileName}" has no "${required}" column.`);
  }

  const spaces: Space[] = [];
  const skipped: BriefImport['skipped'] = [];
  const seen = new Set<string>();
  for (let r = header.row + 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const id = text(get(row, 'brief id'));
    const name = text(get(row, 'room name'));
    if (!id && !name) continue; // blank or formula-only row
    const excelRow = r + 1;
    if (text(get(row, 'change')).toLowerCase() === 'removed') continue;
    if (!id) { skipped.push({ row: excelRow, reason: `"${name}" has no Brief ID` }); continue; }
    if (seen.has(id)) { skipped.push({ row: excelRow, reason: `${id} appears twice; the first one was used` }); continue; }

    const lt = text(get(row, 'line type')) || 'Room';
    const lineType = LINE_TYPES.find((t) => t.toLowerCase() === lt.toLowerCase());
    if (!lineType) { skipped.push({ row: excelRow, reason: `${id} has an unknown line type "${lt}"` }); continue; }

    const existingRoom = text(get(row, 'existing room'));
    const space: Space = {
      id,
      source: 'brief',
      name: name || id,
      facility: text(get(row, 'facility')),
      department: text(get(row, 'department')),
      lineType,
      quantity: num(get(row, 'quantity')) ?? 1,
      areaEach: num(get(row, 'area each')) ?? 0,
      status: existingRoom ? 'existing' : 'new',
      included: isIncludedByDefault(lineType),
    };
    const opt = (key: keyof Space, value: string | number | undefined) => {
      if (value !== undefined && value !== '') (space as unknown as Record<string, unknown>)[key] = value;
    };
    opt('clientRef', text(get(row, 'client ref')));
    opt('partOf', text(get(row, 'part of')));
    opt('maxArea', num(get(row, 'max area')));
    opt('areaNote', text(get(row, 'area note')));
    opt('preferredLevel', text(get(row, 'preferred level')));
    opt('existingRoom', existingRoom);
    opt('clientAdjacencies', text(get(row, 'adjacencies')));
    seen.add(id);
    spaces.push(space);
  }

  const { revision: infoRevision, ...info } = readInfo(wb);
  return { fileName, revision: revisionFromFileName(fileName) ?? infoRevision, info, spaces, skipped };
}

/** As the Accommodation panel's Rooms from SoA: Room and Group lines are in by default. */
export function isIncludedByDefault(lineType: LineType): boolean {
  return lineType === 'Room' || lineType === 'Group';
}
