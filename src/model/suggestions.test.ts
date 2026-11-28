import { describe, expect, it } from 'vitest';
import { deptRef, setRating, spaceRef } from './adjacency';
import { createProject, touch } from './project';
import { ratingFromWording, suggestFromBrief } from './suggestions';
import type { Space } from './types';

const space = (id: string, name: string, department: string, clientAdjacencies?: string): Space => ({
  id, source: 'brief', name, facility: '', department, lineType: 'Room', quantity: 1, areaEach: 20, status: 'new', included: true,
  ...(clientAdjacencies ? { clientAdjacencies } : {}),
});

const project = (spaces: Space[]) => touch({ ...createProject('T'), spaces });

describe('ratingFromWording', () => {
  it('follows the research note mapping (section 4.2)', () => {
    expect(ratingFromWording('Direct access to the hall')).toBe('E');
    expect(ratingFromWording('Adjacent to Kitchen')).toBe('E');
    expect(ratingFromWording('Accessed from the Food Prep Room')).toBe('E');
    expect(ratingFromWording('Close to the library')).toBe('D');
    expect(ratingFromWording('Away from music')).toBe('A');
    expect(ratingFromWording('Hall')).toBe('D');
  });
});

describe('suggestFromBrief', () => {
  it('turns named spaces and departments into suggested links', () => {
    const p = project([
      space('BR-1', 'Teaching Kitchen', 'Home Economics', 'Within the HE department. Accessed from the Food Prep Room'),
      space('BR-2', 'Food Prep Room', 'Home Economics'),
      space('BR-3', 'Prep Room', 'Science'),
      space('BR-4', 'Dining Hall', 'Dining', 'Direct access to Kitchen, away from Music'),
      space('BR-5', 'Kitchen', 'Catering'),
      space('BR-6', 'Music Room', 'Music'),
    ]);
    const s = suggestFromBrief(p);
    const summary = s.map((x) => `${x.from.id}→${x.targetLabel}:${x.rating}`);
    // "Within the HE department" is its own department, so it isn't suggested; "Food Prep Room" beats "Prep Room".
    expect(summary).toEqual(['BR-1→Food Prep Room:E', 'BR-4→Kitchen:E', 'BR-4→Music:A']);
    expect(s[2].target).toBe(deptRef('Music'));
  });

  it('matches plurals and possessives ("Technicians Base" names the Technician Base)', () => {
    const p = project([space('BR-1', 'AH Lab Wet', 'Science', 'Adjacent to the Technicians Base'), space('BR-2', 'Technician Base', 'Science')]);
    expect(suggestFromBrief(p).map((x) => `${x.targetLabel}:${x.rating}`)).toEqual(['Technician Base:E']);
  });

  it('skips pairs already rated and suggestions the user dismissed', () => {
    const p = project([space('BR-1', 'Hall', 'Halls', 'Next to the Kitchen; close to the Library'), space('BR-2', 'Kitchen', 'Catering'), space('BR-3', 'Library', 'Learning')]);
    p.adjacencies = setRating([], spaceRef('BR-1'), spaceRef('BR-2'), 'D');
    p.dismissedSuggestions = ['BR-1|s:BR-3'];
    expect(suggestFromBrief(p)).toEqual([]);
  });

  it('leaves a name shared by several spaces alone unless one is in the same department', () => {
    const p = project([
      space('BR-1', 'Lab', 'Science', 'Next to the Store'),
      space('BR-2', 'Store', 'Science'),
      space('BR-3', 'Prep', 'Science', 'Next to the Chemical Store'),
      space('BR-4', 'Chemical Store', 'Science'),
      space('BR-5', 'Chemical Store', 'Art'),
    ]);
    // "Store" alone is too generic; "Chemical Store" exists twice, the Science one wins.
    expect(suggestFromBrief(p).map((x) => `${x.from.id}→${x.target}`)).toEqual(['BR-3→s:BR-4']);
  });
});
