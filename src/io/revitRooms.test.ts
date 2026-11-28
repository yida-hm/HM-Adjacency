import { describe, expect, it } from 'vitest';
import sampleJson from '../../test-data/sample-rooms-export.json';
import { readRevitRooms } from './revitRooms';

const sample = JSON.stringify(sampleJson);
const withRooms = (rooms: unknown[]) => JSON.stringify({ ...JSON.parse(sample), rooms });

describe('readRevitRooms', () => {
  it('reads the sample export in docs/formats/revit-rooms.md form', () => {
    const r = readRevitRooms(sample, 'rooms.json');
    expect(r.model).toMatchObject({ title: 'Sample Primary - Existing', projectNumber: '0000' });
    expect(r.phase).toBe('Existing');
    expect(r.levels.map((l) => l.name)).toEqual(['Ground Floor', 'First Floor']);
    expect(r.spaces).toHaveLength(7);
    expect(r.spaces[0]).toEqual({
      id: 'room-0001', source: 'revit', name: 'Classroom', facility: '', department: 'Infants', lineType: 'Room',
      quantity: 1, areaEach: 55.24, status: 'existing', included: true, roomNumber: 'G.01', level: 'Ground Floor',
    });
    expect(r.spaces[2].linkedBriefId).toBe('BR-0031');
    expect(r.spaces[4].department).toBe('');
  });

  it('skips rooms without an ID or area, and duplicates', () => {
    const r = readRevitRooms(withRooms([
      { id: 'a', number: '1', name: 'A', area: 10, level: 'L0' },
      { id: '', number: '2', name: 'B', area: 10 },
      { id: 'c', number: '3', name: 'C', area: 0 },
      { id: 'a', number: '1', name: 'A again', area: 10 },
    ]), 'rooms.json');
    expect(r.spaces.map((s) => s.id)).toEqual(['a']);
    expect(r.skipped.map((s) => s.reason)).toEqual(['2 B has no ID', '3 C has no area', '1 A again appears twice; the first one was used']);
  });

  it('takes the level name from levelId when the room has none', () => {
    const r = readRevitRooms(withRooms([{ id: 'a', name: 'A', area: 10, levelId: 'lvl-0000-first' }]), 'rooms.json');
    expect(r.spaces[0].level).toBe('First Floor');
  });

  it('refuses other files with a pointer to the right command', () => {
    expect(() => readRevitRooms('{"format":"hm-adjacency","version":1}', 'p.json')).toThrow(/Use Open/);
    expect(() => readRevitRooms('{"format":"hm-sitepack"}', 'x.json')).toThrow(/isn't a Revit rooms export/);
    expect(() => readRevitRooms('nope', 'x.json')).toThrow(/isn't valid JSON/);
    expect(() => readRevitRooms(JSON.stringify({ ...JSON.parse(sample), version: 2 }), 'x.json')).toThrow(/newer/);
  });
});
