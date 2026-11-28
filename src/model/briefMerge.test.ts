import { describe, expect, it } from 'vitest';
import type { BriefImport } from '../io/hmBrief';
import { compareRevisions, mergeBrief } from './briefMerge';
import { createProject, newManualSpace } from './project';
import type { Space } from './types';

const space = (id: string, over: Partial<Space> = {}): Space => ({
  id, source: 'brief', name: id, facility: '', department: 'Teaching', lineType: 'Room',
  quantity: 1, areaEach: 50, status: 'new', included: true, ...over,
});

const brief = (spaces: Space[], revision = 'B01'): BriefImport => ({
  fileName: `X-HM-Brief-${revision}.xlsx`, revision, info: { name: 'Test School' }, spaces, skipped: [],
});

describe('mergeBrief', () => {
  it('adds every line of a first import and takes the project name from the brief', () => {
    const { project, report } = mergeBrief(createProject(), brief([space('BR-0001'), space('BR-0002')]));
    expect(project.spaces.map((s) => s.id)).toEqual(['BR-0001', 'BR-0002']);
    expect(project.info.name).toBe('Test School');
    expect(project.brief?.revision).toBe('B01');
    expect(project.departments.map((d) => d.key)).toEqual(['Teaching']);
    expect(report.added).toHaveLength(2);
  });

  it('updates changed lines, flags lines that left the brief, and keeps the user\'s included choice', () => {
    const first = mergeBrief(createProject(), brief([space('BR-0001'), space('BR-0002'), space('BR-0003')])).project;
    first.spaces[0] = { ...first.spaces[0], included: false };
    const { project, report } = mergeBrief(first, brief([space('BR-0001', { areaEach: 60 }), space('BR-0003'), space('BR-0004')], 'B02'));

    expect(project.spaces.map((s) => s.id)).toEqual(['BR-0001', 'BR-0002', 'BR-0003', 'BR-0004']);
    expect(project.spaces[0]).toMatchObject({ areaEach: 60, included: false });
    expect(project.spaces[1].missingFromBrief).toBe(true);
    expect(report.previousLabel).toBe('B01');
    expect(report.changed).toEqual([expect.objectContaining({ changes: [{ field: 'areaEach', from: 50, to: 60 }] })]);
    expect(report.missing.map((s) => s.id)).toEqual(['BR-0002']);
    expect(report.added.map((s) => s.id)).toEqual(['BR-0004']);
    expect(report.unchanged).toBe(1);
  });

  it('clears the flag when a missing line comes back', () => {
    const p1 = mergeBrief(createProject(), brief([space('BR-0001')])).project;
    const p2 = mergeBrief(p1, brief([], 'B02')).project;
    const { project, report } = mergeBrief(p2, brief([space('BR-0001')], 'B03'));
    expect(project.spaces[0].missingFromBrief).toBeUndefined();
    expect(report.restored.map((s) => s.id)).toEqual(['BR-0001']);
    expect(report.missing).toHaveLength(0);
  });

  it('leaves spaces from other sources alone', () => {
    const p = createProject();
    p.spaces = [newManualSpace([], 'Early years')];
    const { project } = mergeBrief(p, brief([space('BR-0001')]));
    expect(project.spaces.map((s) => s.id)).toEqual(['M-001', 'BR-0001']);
  });
});

describe('compareRevisions', () => {
  it('orders Bnn revisions', () => {
    expect(compareRevisions('B02', 'B01')).toBeGreaterThan(0);
    expect(compareRevisions('B01', 'B03')).toBeLessThan(0);
    expect(compareRevisions(undefined, 'B01')).toBe(0);
  });
});
