import { describe, expect, it } from 'vitest';
import {
  departmentPair, deptRef, effectiveRating, findRating, isSelfPair, nextRating, orphanedAdjacencies, setRating, spaceRef,
} from './adjacency';
import { createProject, touch } from './project';
import type { Project, Space } from './types';

const space = (id: string, department: string): Space => ({
  id, source: 'manual', name: id, facility: '', department, lineType: 'Room', quantity: 1, areaEach: 50, status: 'new', included: true,
});

function school(): Project {
  return touch({
    ...createProject('Test'),
    spaces: [space('hall', 'Halls'), space('stage', 'Halls'), space('kitchen', 'Dining'), space('dining', 'Dining'), space('music', 'Music'), space('lib', 'Library')],
  });
}

describe('setRating / findRating', () => {
  it('stores one entry per pair whichever way round it is set', () => {
    let adjs = setRating([], deptRef('Halls'), deptRef('Dining'), 'E');
    adjs = setRating(adjs, deptRef('Dining'), deptRef('Halls'), 'D');
    expect(adjs).toHaveLength(1);
    expect(findRating(adjs, deptRef('Halls'), deptRef('Dining'))?.rating).toBe('D');
    expect(setRating(adjs, deptRef('Halls'), deptRef('Dining'), null)).toHaveLength(0);
  });
  it('ignores a pair with itself', () => {
    expect(setRating([], deptRef('Halls'), deptRef('Halls'), 'E')).toEqual([]);
  });
});

describe('nextRating', () => {
  it('cycles blank → E → D → A → blank, and backwards', () => {
    expect([nextRating(undefined), nextRating('E'), nextRating('D'), nextRating('A')]).toEqual(['E', 'D', 'A', null]);
    expect(nextRating(undefined, true)).toBe('A');
    expect(nextRating('E', true)).toBe(null);
  });
});

describe('departmentPair', () => {
  it('rolls space-level links up onto the departments, keeping Avoid separate', () => {
    const p = school();
    p.adjacencies = setRating(p.adjacencies, spaceRef('hall'), spaceRef('kitchen'), 'E');
    p.adjacencies = setRating(p.adjacencies, spaceRef('stage'), deptRef('Dining'), 'A');
    const pair = departmentPair(p, 'Halls', 'Dining');
    expect(pair.explicit).toBeUndefined();
    expect(pair.rolledUp).toBe('E');
    expect(pair.avoid).toBe(true);
    expect(pair.links).toHaveLength(2);
  });

  it('flags space-level links that disagree with the department rating', () => {
    const p = school();
    p.adjacencies = setRating(p.adjacencies, deptRef('Music'), deptRef('Library'), 'A');
    p.adjacencies = setRating(p.adjacencies, spaceRef('music'), spaceRef('lib'), 'D');
    const pair = departmentPair(p, 'Library', 'Music');
    expect(pair.explicit?.rating).toBe('A');
    expect(pair.conflicts.map((e) => e.rating)).toEqual(['D']);
  });
});

describe('effectiveRating', () => {
  it('uses the most specific rating: space pair, then space ↔ department, then departments', () => {
    const p = school();
    const [hall, stage, kitchen, dining] = p.spaces;
    p.adjacencies = setRating(p.adjacencies, deptRef('Halls'), deptRef('Dining'), 'D');
    expect(effectiveRating(p, hall, dining).rating).toBe('D');
    p.adjacencies = setRating(p.adjacencies, spaceRef('stage'), deptRef('Dining'), 'A');
    expect(effectiveRating(p, stage, kitchen).rating).toBe('A');
    p.adjacencies = setRating(p.adjacencies, spaceRef('hall'), spaceRef('kitchen'), 'E');
    expect(effectiveRating(p, kitchen, hall).rating).toBe('E');
    // Spaces in the same department have no department-level rating.
    expect(effectiveRating(p, hall, stage).rating).toBeUndefined();
  });
});

describe('orphans and self pairs', () => {
  it('finds entries whose department or space is gone', () => {
    const p = school();
    p.adjacencies = setRating(setRating([], deptRef('Halls'), deptRef('Gone'), 'E'), spaceRef('hall'), spaceRef('deleted'), 'D');
    p.adjacencies = setRating(p.adjacencies, deptRef('Halls'), deptRef('Dining'), 'E');
    expect(orphanedAdjacencies(p)).toHaveLength(2);
  });
  it('treats a department and its own space as a self pair', () => {
    const p = school();
    expect(isSelfPair(p, deptRef('Halls'), spaceRef('stage'))).toBe(true);
    expect(isSelfPair(p, deptRef('Dining'), spaceRef('stage'))).toBe(false);
  });
});
