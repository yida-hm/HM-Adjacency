import { describe, expect, it } from 'vitest';
import { parseProject, serializeProject } from '../io/projectFile';
import { reducer } from '../state/store';
import { deptRef, setRating, spaceRef } from './adjacency';
import { activeOption, addLevel, addOption, createOption, defaultLevels, levelIndexFromText, removeLevel, withOption } from './options';
import { createProject, touch } from './project';
import { essentialsBetweenFloors, moveRooms, setRoomCount, setSpan, summarise } from './stacking';
import type { Project, Space } from './types';

const sp = (id: string, department: string, areaEach: number, quantity = 1, extra: Partial<Space> = {}): Space => ({
  id, source: 'brief', name: id, facility: '', department, lineType: 'Room', quantity, areaEach, status: 'new', included: true, ...extra,
});
const project = (spaces: Space[], extra: Partial<Project> = {}) => touch({ ...createProject('T'), spaces, ...extra });

describe('levels', () => {
  it('reads level names from brief and Revit text', () => {
    expect(['Ground', 'GF', 'ground floor', 'Level 0', '00'].map(levelIndexFromText)).toEqual([0, 0, 0, 0, 0]);
    expect(['First Floor', '1st', 'Level 1', 'L1', '1'].map(levelIndexFromText)).toEqual([1, 1, 1, 1, 1]);
    expect(['Second floor', '2nd floor', 'Level 3'].map(levelIndexFromText)).toEqual([2, 2, 3]);
    expect([undefined, '', 'Any', 'TBC'].map(levelIndexFromText)).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('gives a new option enough floors for the brief, with the suggested heights', () => {
    expect(defaultLevels(project([sp('A', 'X', 10)]))).toEqual([
      { id: 'L1', name: 'Ground floor', height: 4.5 }, { id: 'L2', name: 'First floor', height: 4.2 },
    ]);
    expect(defaultLevels(project([sp('A', 'X', 10, 1, { preferredLevel: 'Second Floor' })])).map((l) => l.name))
      .toEqual(['Ground floor', 'First floor', 'Second floor']);
  });

  it("uses the Revit model's levels, from the lowest to the highest with rooms", () => {
    const p = project([sp('R1', 'X', 10, 1, { source: 'revit', level: 'Level 1' }), sp('R2', 'X', 10, 1, { source: 'revit', level: 'Level 0' })], {
      revit: { fileName: '', modelId: '', modelTitle: '', phase: '', exportedAt: '', importedAt: '', levels: [
        { id: 'a', name: 'Level 0', elevation: 0 }, { id: 'b', name: 'Level 1', elevation: 4500 }, { id: 'c', name: 'Roof', elevation: 8700 },
      ] },
    });
    expect(defaultLevels(p)).toEqual([{ id: 'L1', name: 'Level 0', height: 4.5 }, { id: 'L2', name: 'Level 1', height: 4.2 }]);
    const o = createOption(p);
    expect(o.stacking).toEqual({ R1: { L2: 1 }, R2: { L1: 1 } });
  });
});

describe('stacking', () => {
  const spaces = [
    sp('CL', 'Teaching', 60, 6, { preferredLevel: 'First' }), sp('HALL', 'Hall', 300), sp('WC', 'Toilets', 20, 2, { bb103Category: 'Non-net' }),
    sp('OUT', 'External', 500, 1, { included: false }),
  ];

  it('puts each line on its preferred level, or the bottom level, and leaves out lines not counted', () => {
    const o = createOption(project(spaces));
    expect(o.stacking).toEqual({ CL: { L2: 6 }, HALL: { L1: 1 }, WC: { L1: 2 } });
  });

  it('splits a line across levels and keeps its room count right', () => {
    const p = project(spaces);
    let o = createOption(p);
    o = setRoomCount(o, spaces[0], 'L1', 2);
    expect(o.stacking.CL).toEqual({ L1: 2, L2: 4 });
    o = setRoomCount(o, spaces[0], 'L2', 6);
    expect(o.stacking.CL).toEqual({ L2: 6 });
    o = setRoomCount(o, spaces[0], 'L2', 1);
    expect(o.stacking.CL).toEqual({ L2: 1, L1: 5 });
    o = moveRooms(o, ['CL', 'HALL'], 'L1', 'L2');
    expect(o.stacking.CL).toEqual({ L2: 6 });
    expect(o.stacking.HALL).toEqual({ L2: 1 });
  });

  it('sums net and gross per level; Non-net rooms sit inside the allowance, so gross stays net × factor', () => {
    const p = project(spaces, { grossing: { factor: 1.5 } });
    const s = summarise(p, setSpan(createOption(p), 'HALL', 2));
    expect(s.net).toBe(660);
    expect(s.nonNet).toBe(40);
    expect(s.gross).toBeCloseTo(990);
    expect(s.spread).toBeCloseTo(990 / 700);
    const [ground, first] = s.levels;
    expect(ground.net).toBe(300);
    expect(ground.depts.map((d) => d.dept)).toEqual(['Hall', 'Toilets']);
    expect(first.void).toBe(300); // the hall rises through the first floor
    expect(first.depts.find((d) => d.dept === 'Hall')).toMatchObject({ net: 0, void: 300 });
    expect(first.elevation).toBe(4.5);
  });

  it('flags Essential pairs with no level in common, which need a stair or lift beside them (Q10)', () => {
    let p = project(spaces);
    p = { ...p, adjacencies: setRating(setRating([], deptRef('Teaching'), deptRef('Hall'), 'E'), spaceRef('CL'), spaceRef('WC'), 'D') };
    const o = createOption(p);
    expect(essentialsBetweenFloors(p, o).map((f) => [f.entry.rating, f.a, f.b])).toEqual([['E', ['L1'], ['L2']]]); // stored Hall ↔ Teaching
    expect(essentialsBetweenFloors(p, setRoomCount(o, spaces[0], 'L1', 1))).toEqual([]);
  });
});

describe('options in the project', () => {
  it('keeps options consistent as the spaces change (through the store)', () => {
    let p = project([sp('A', 'X', 10, 3)]);
    p = reducer(p, { type: 'update', recipe: (q) => addOption(q) });
    expect(activeOption(p)!.stacking).toEqual({ A: { L1: 3 } });
    // the brief now has 5 of A and a new line B
    p = reducer(p, { type: 'replace', project: touch({ ...p, spaces: [sp('A', 'X', 10, 5), sp('B', 'Y', 10)] }) });
    expect(activeOption(p)!.stacking).toEqual({ A: { L1: 5 }, B: { L1: 1 } });
    p = reducer(p, { type: 'update', recipe: (q) => withOption(q, setRoomCount(activeOption(q)!, q.spaces[0], 'L2', 2)) });
    p = reducer(p, { type: 'replace', project: touch({ ...p, spaces: [sp('A', 'X', 10, 4)] }) });
    expect(activeOption(p)!.stacking).toEqual({ A: { L1: 3, L2: 1 } }); // 3 + 2 trimmed to 4 from the top level
  });

  it('adds and removes levels; rooms on a removed level move down', () => {
    const p = project([sp('A', 'X', 10, 2, { preferredLevel: 'First' })]);
    let o = addLevel(createOption(p));
    expect(o.levels.map((l) => [l.id, l.name, l.height])).toEqual([['L1', 'Ground floor', 4.5], ['L2', 'First floor', 4.2], ['L3', 'Second floor', 4.2]]);
    o = moveRooms(o, ['A'], 'L2', 'L3');
    o = removeLevel(o, 'L3');
    expect(o.stacking.A).toEqual({ L2: 2 });
  });

  it('duplicates an option and round-trips through the project file', () => {
    let p = reducer(project([sp('A', 'X', 10)]), { type: 'update', recipe: (q) => addOption(q) });
    p = reducer(p, { type: 'update', recipe: (q) => addOption(q, activeOption(q)) });
    expect(p.options!.map((o) => o.name)).toEqual(['Option A', 'Option B']);
    expect(p.activeOption).toBe('B');
    const back = parseProject(serializeProject({ ...p, grossing: { factor: 1.4, preset: 'bb103-secondary' } }));
    expect(back.options).toEqual(p.options);
    expect(back.activeOption).toBe('B');
    expect(back.grossing).toEqual({ factor: 1.4, preset: 'bb103-secondary' });
  });
});
