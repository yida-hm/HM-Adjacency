import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { readHmBrief, revisionFromFileName } from './hmBrief';

const HEADER = ['Brief ID', 'Line Type', 'Part Of', 'Facility', 'Department', 'Room Name', 'Client Ref', 'RDS Ref',
  'Quantity', 'Area Each (m²)', 'Max Area (m²)', 'Total Area (m²)', 'Area Note', 'Pupils', 'Staff', 'Access',
  'Preferred Level', 'Existing Room', 'Adjacencies', 'Change'];

/** A workbook laid out like HM Brief Template v1.1: title, guidance, header on row 3. */
function briefFile(lines: (string | number | null)[][], info: [string, string][] = [['Project name', 'Test School']]): ArrayBuffer {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Info'], ['Yellow = fill in'], ['Field', 'Value', 'Notes'], ...info]), 'Info');
  const schedule = [['Schedule'], ['One row per brief line.'], HEADER, ...lines];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(schedule), 'Schedule');
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
}

const row = (o: Record<string, string | number>) => HEADER.map((h) => o[h] ?? null);

describe('readHmBrief', () => {
  it('reads brief lines with their quantities, areas and departments', () => {
    const data = briefFile([
      row({ 'Brief ID': 'BR-0001', 'Line Type': 'Room', Department: 'Teaching', 'Room Name': 'Classroom', Quantity: 12, 'Area Each (m²)': 65, Adjacencies: 'Next to group room' }),
      row({ 'Brief ID': 'BR-0002', 'Line Type': 'Group', Department: 'Toilets', 'Room Name': 'Pupil WCs', 'Area Each (m²)': 90 }),
      row({ 'Brief ID': 'BR-0003', 'Line Type': 'Component', 'Part Of': 'BR-0002', Department: 'Toilets', 'Room Name': 'Accessible WC', 'Area Each (m²)': 5 }),
    ]);
    const brief = readHmBrief(data, '5621-HM-Brief-B02.xlsx');
    expect(brief.revision).toBe('B02');
    expect(brief.info.name).toBe('Test School');
    expect(brief.spaces).toHaveLength(3);
    expect(brief.spaces[0]).toMatchObject({ id: 'BR-0001', source: 'brief', name: 'Classroom', department: 'Teaching', quantity: 12, areaEach: 65, included: true, clientAdjacencies: 'Next to group room', status: 'new' });
    // Quantity defaults to 1; Component lines are left out of totals by default.
    expect(brief.spaces[1]).toMatchObject({ quantity: 1, included: true });
    expect(brief.spaces[2]).toMatchObject({ lineType: 'Component', partOf: 'BR-0002', included: false });
  });

  it('leaves out Removed lines and blank rows, and reports lines it cannot read', () => {
    const data = briefFile([
      row({ 'Brief ID': 'BR-0001', 'Room Name': 'Hall', 'Area Each (m²)': 180 }),
      row({}),
      row({ 'Brief ID': 'BR-0002', 'Room Name': 'Old store', 'Area Each (m²)': 10, Change: 'Removed' }),
      row({ 'Room Name': 'No id room', 'Area Each (m²)': 10 }),
      row({ 'Brief ID': 'BR-0001', 'Room Name': 'Hall again', 'Area Each (m²)': 10 }),
      row({ 'Brief ID': 'BR-0004', 'Line Type': 'Cupboard', 'Room Name': 'Odd', 'Area Each (m²)': 1 }),
    ]);
    const brief = readHmBrief(data, 'brief.xlsx');
    expect(brief.spaces.map((s) => s.id)).toEqual(['BR-0001']);
    expect(brief.skipped.map((s) => s.row)).toEqual([7, 8, 9]);
    expect(brief.revision).toBeUndefined();
  });

  it('marks lines with an Existing Room as existing', () => {
    const brief = readHmBrief(briefFile([row({ 'Brief ID': 'BR-0001', 'Room Name': 'Library', 'Area Each (m²)': 80, 'Existing Room': 'G.12' })]), 'b.xlsx');
    expect(brief.spaces[0]).toMatchObject({ status: 'existing', existingRoom: 'G.12' });
  });

  it('refuses a workbook that is not an HM Brief', () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['a', 'b']]), 'Sheet1');
    const data = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    expect(() => readHmBrief(data, 'other.xlsx')).toThrow(/no Schedule sheet/);
  });
});

describe('revisionFromFileName', () => {
  it('reads Bnn from the HM Brief file name', () => {
    expect(revisionFromFileName('XYZ-HM-Brief-B01.xlsx')).toBe('B01');
    expect(revisionFromFileName('schedule.xlsx')).toBeUndefined();
  });
});
