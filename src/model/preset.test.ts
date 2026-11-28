import { describe, expect, it } from 'vitest';
import primaryJson from '../data/presets/dfe-primary-draft.json';
import secondaryJson from '../data/presets/dfe-secondary-draft.json';
import { deptRef, findRating, setRating } from './adjacency';
import { placesFromFE } from './bb103';
import { generate } from './generator';
import { applyPreset, matchDepartments, parsePreset, planPreset, presetFromProject } from './preset';
import { createProject, touch } from './project';
import type { Project, Space } from './types';

const primary = parsePreset(JSON.stringify(primaryJson));
const secondary = parsePreset(JSON.stringify(secondaryJson));

const space = (department: string, facility = ''): Space => ({
  id: department, source: 'brief', name: department, facility, department, lineType: 'Room', quantity: 1, areaEach: 10, status: 'new', included: true,
});
const projectWith = (depts: string[], facility = '') => touch({ ...createProject('T'), spaces: depts.map((d) => space(d, facility)) });

describe('matchDepartments', () => {
  it('maps a client brief\'s departments to the secondary preset', () => {
    const p = projectWith(['Non Practical', 'Home Economics', 'Science', 'Craft, Design & Technology', 'Art', 'Music', 'PE',
      'ASL - EP', 'Guidance', 'Staff Areas', 'Dining Social', 'Ancillary Areas'], 'Example Academy');
    const m = matchDepartments(secondary, p);
    const get = (d: string) => m[`Example Academy › ${d}`];
    expect(get('Non Practical')).toEqual(['GEN']);
    expect(get('Home Economics')).toEqual(['DT']);
    expect(get('Craft, Design & Technology')).toEqual(['DT']);
    expect(get('Art')).toEqual(['ART']);
    expect(get('PE')).toEqual(['PE']);
    expect(get('ASL - EP')).toEqual(['SES']);
    expect(get('Staff Areas')).toEqual(['STF']);
    expect(get('Dining Social')).toEqual(['DIN']);
    expect(get('Guidance')).toEqual([]);
    expect(get('Ancillary Areas')).toEqual([]);
  });

  it('maps the BB103 generator\'s departments, including ones that stand for two preset departments', () => {
    const g = generate({ phase: 'secondary', places: placesFromFE('secondary', 6, true), singleStorey: false, catering: 'full', sittings: 3, fillToMid: false });
    const p = touch({ ...createProject('T'), spaces: g.spaces });
    const m = matchDepartments(secondary, p);
    expect(m['Music and drama'].sort()).toEqual(['DRA', 'MUS']);
    expect(m['Design, art and technology'].sort()).toEqual(['ART', 'DT']);
    expect(m['Dining and kitchens'].sort()).toEqual(['DIN', 'KIT']);
    expect(m['Staff offices']).toEqual(['ENT']);
    expect(m['Staff social and workrooms']).toEqual(['STF']);
    expect(m['Secondary / FE classrooms']).toEqual(['GEN']);
    expect(m['Toilets and changing']).toEqual(['CHG']);
  });
});

describe('planPreset / applyPreset', () => {
  function primarySchool(): Project {
    return projectWith(['Entrance and administration', 'Nursery', 'Primary classrooms', 'Performance and assembly', 'Dining and kitchens', 'Library and LRC']);
  }

  it('rates mapped department pairs and keeps ratings the user already set', () => {
    const p = primarySchool();
    p.adjacencies = setRating([], deptRef('Performance and assembly'), deptRef('Dining and kitchens'), 'D');
    const plan = planPreset(primary, p, matchDepartments(primary, p));
    const { project, added, kept } = applyPreset(p, primary, plan);
    // HALL–KIT is Essential in the preset, but the user's Desirable stays.
    expect(findRating(project.adjacencies, deptRef('Performance and assembly'), deptRef('Dining and kitchens'))?.rating).toBe('D');
    expect(kept).toBe(1);
    expect(added).toBeGreaterThan(3);
    const ent = findRating(project.adjacencies, deptRef('Entrance and administration'), deptRef('Nursery'));
    expect(ent).toMatchObject({ rating: 'D', source: 'preset' });
    expect(ent?.note).toMatch(/DfE-based draft/);
    expect(project.presetsApplied?.[0].name).toBe(primary.name);
  });

  it('combines several preset pairs landing on one project pair: positive beats Avoid', () => {
    const p = primarySchool();
    // "Primary classrooms" stands for REC, KS1 and KS2; with the kitchen KS1/KS2 are Avoid, but nothing positive, so Avoid.
    const plan = planPreset(primary, p, matchDepartments(primary, p));
    const pk = plan.ratings.find((r) => [r.a, r.b].includes('Primary classrooms') && [r.a, r.b].includes('Dining and kitchens'));
    expect(pk?.rating).toBe('A');
    const ph = plan.ratings.find((r) => [r.a, r.b].includes('Primary classrooms') && [r.a, r.b].includes('Performance and assembly'));
    expect(ph?.rating).toBe('D');
  });

  it('replaces existing ratings only when asked', () => {
    const p = primarySchool();
    p.adjacencies = setRating([], deptRef('Performance and assembly'), deptRef('Dining and kitchens'), 'D');
    const plan = planPreset(primary, p, matchDepartments(primary, p));
    const { project, replaced } = applyPreset(p, primary, plan, true);
    expect(replaced).toBe(1);
    expect(findRating(project.adjacencies, deptRef('Performance and assembly'), deptRef('Dining and kitchens'))?.rating).toBe('E');
  });
});

describe('presetFromProject', () => {
  it('saves department-level ratings as a preset that round-trips', () => {
    const p = projectWith(['Hall', 'Kitchen'], 'School');
    p.adjacencies = setRating([], deptRef('School › Hall'), deptRef('School › Kitchen'), 'E');
    const preset = parsePreset(JSON.stringify(presetFromProject(p, 'Our schools')));
    expect(preset.adjacencies).toEqual([{ a: 'Hall', b: 'Kitchen', rating: 'E' }]);
    const again = planPreset(preset, projectWith(['Hall', 'Kitchen']), matchDepartments(preset, projectWith(['Hall', 'Kitchen'])));
    expect(again.ratings.map((r) => r.rating)).toEqual(['E']);
  });

  it('refuses files that are not presets', () => {
    expect(() => parsePreset('{"format":"hm-adjacency"}', 'x.json')).toThrow(/isn't an HM Adjacency preset/);
  });
});
