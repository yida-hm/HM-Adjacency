import { describe, expect, it } from 'vitest';
import { createProject, newManualSpace, touch } from '../model/project';
import { parseProject, projectFileName, serializeProject } from './projectFile';

describe('project file', () => {
  it('round-trips a project', () => {
    const p = touch({ ...createProject('Riverside Primary'), spaces: [newManualSpace([], 'Early years')] });
    const back = parseProject(serializeProject(p));
    expect(back).toEqual(p);
  });

  it('names the download after the project', () => {
    expect(projectFileName(createProject('St Mary\'s / Phase 2'))).toBe('St Mary\'s - Phase 2 - HM Adjacency.json');
  });

  it('refuses files that are not HM Adjacency projects', () => {
    expect(() => parseProject('not json')).toThrow(/isn't valid JSON/);
    expect(() => parseProject('{"format":"hm-sitepack"}')).toThrow(/isn't an HM Adjacency project/);
    expect(() => parseProject('{"format":"hm-adjacency","version":2}')).toThrow(/newer version/);
  });
});
