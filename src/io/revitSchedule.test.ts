import { describe, expect, it } from 'vitest';
import { parseArea, parseDelimited, readRevitSchedule, SCHEDULE_MODEL } from './revitSchedule';

// What Revit writes by default (Export → Reports → Schedule): tab separated, quoted, a title line, the headers,
// a blank line, and with grouping on, group headers and footers.
const TAB = [
  '"Room Schedule"',
  '"Number"\t"Name"\t"Level"\t"Department"\t"Area"',
  '""\t""\t""\t""\t""',
  '"Ground Floor"\t""\t""\t""\t""',
  '"G.01"\t"Classroom"\t"Ground Floor"\t"Infants"\t"55.24 m²"',
  '"G.02"\t"Classroom"\t"Ground Floor"\t"Infants"\t"55 m²"',
  '"G.03"\t"Store"\t"Ground Floor"\t""\t"Not Enclosed"',
  '"Ground Floor: 3"\t""\t""\t""\t"110.24 m²"',
  '"1.01"\t"Hall, main"\t"First Floor"\t"Shared"\t"1,234.5 m²"',
  '"Grand total: 4"\t""\t""\t""\t""',
].join('\r\n');

describe('reading a Revit room schedule', () => {
  it('reads a tab-separated export with its title, grouping and totals', () => {
    const r = readRevitSchedule(TAB, 'Room Schedule.txt', new Date('2026-12-01T10:00:00Z'));
    expect(r.model).toEqual({ id: SCHEDULE_MODEL, title: 'Room Schedule' });
    expect(r.exportedAt).toBe('2026-12-01T10:00:00.000Z');
    expect(r.spaces.map((s) => [s.roomNumber, s.name, s.level, s.department, s.areaEach])).toEqual([
      ['G.01', 'Classroom', 'Ground Floor', 'Infants', 55.24],
      ['G.02', 'Classroom', 'Ground Floor', 'Infants', 55],
      ['1.01', 'Hall, main', 'First Floor', 'Shared', 1234.5],
    ]);
    expect(r.spaces.every((s) => s.source === 'revit' && s.status === 'existing' && s.quantity === 1)).toBe(true);
    expect(r.skipped).toEqual([{ reason: 'G.03 Store is not enclosed' }]);
    expect(r.levels.map((l) => l.name)).toEqual(['Ground Floor', 'First Floor']);
  });

  it('reads a comma-separated file, and matches rooms by level and number from one export to the next', () => {
    const csv = 'Name,Number,Level,Area\nOffice,2.01,Level 2,12.5\nOffice,2.02,Level 2,"12,5 m2"\n';
    const r = readRevitSchedule(csv, 'rooms.csv');
    expect(r.spaces.map((s) => s.id)).toEqual(['RS:Level 2:2.01', 'RS:Level 2:2.02']);
    expect(r.spaces[1].areaEach).toBe(12.5); // a decimal comma
    expect(r.model.title).toBe('rooms');
  });

  it('uses a UniqueId, BriefID and Count when the schedule has them', () => {
    const csv = 'Name,Area,Count,BriefID,UniqueId\nWC,9.6 m²,3,BR-0007,abc-1\nWC,4,1,,abc-1\n';
    const [wc, again] = readRevitSchedule(csv, 'x.csv').spaces;
    expect(wc).toMatchObject({ id: 'abc-1', quantity: 3, areaEach: 3.2, linkedBriefId: 'BR-0007' });
    expect(again.id).toBe('abc-1#2');
  });

  it('says what it needs when the columns are not there', () => {
    expect(() => readRevitSchedule('Number,Level\n1,G\n', 'bad.csv')).toThrow(/Name and an Area column/);
    expect(() => readRevitSchedule('{"format":"hm-adjacency-rooms"}', 'x.txt')).toThrow(/JSON/);
  });

  it('splits quoted cells and reads areas', () => {
    expect(parseDelimited('a,"b, c","say ""hi"""\n1,2,3', ',')).toEqual([['a', 'b, c', 'say "hi"'], ['1', '2', '3']]);
    expect(parseArea('65.24 m²')).toBe(65.24);
    expect(parseArea('1,234 m²')).toBe(1234);
    expect(parseArea('Not Placed')).toBeUndefined();
  });
});
