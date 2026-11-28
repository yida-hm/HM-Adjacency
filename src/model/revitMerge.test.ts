import { describe, expect, it } from 'vitest';
import sample from '../../test-data/sample-rooms-export.json';
import { parseProject, serializeProject } from '../io/projectFile';
import { readRevitRooms } from '../io/revitRooms';
import { createProject, newManualSpace } from './project';
import { mergeRevit } from './revitMerge';

const exportOf = (o: Record<string, unknown> = {}) => readRevitRooms(JSON.stringify({ ...sample, ...o }), 'rooms.json');

describe('mergeRevit', () => {
  it('brings rooms in as existing spaces and records the export', () => {
    const { project, report } = mergeRevit(createProject(), exportOf());
    expect(project.spaces).toHaveLength(7);
    expect(project.spaces.every((s) => s.source === 'revit' && s.status === 'existing')).toBe(true);
    expect(project.revit).toMatchObject({ modelTitle: 'Sample Primary - Existing', phase: 'Existing' });
    expect(project.revit?.levels).toHaveLength(2);
    expect(project.info).toMatchObject({ name: 'Sample Primary School (made-up test data)', jobNumber: '0000' });
    expect(report.kind).toBe('revit');
    expect(report.added).toHaveLength(7);
    expect(report.label).toMatch(/phase Existing/);
    // Unassigned department for the room with none.
    expect(project.departments.map((d) => d.key)).toContain('Unassigned');
  });

  it('updates changed rooms and flags rooms that left the model on re-export', () => {
    const first = mergeRevit(createProject(), exportOf()).project;
    const rooms = sample.rooms.slice(1).map((r: { id: string; area: number }) => (r.id === 'room-0003' ? { ...r, area: 150 } : r));
    const { project, report } = mergeRevit(first, exportOf({ rooms, exportedAt: '2026-11-28T09:00:00Z' }));
    expect(project.spaces.find((s) => s.id === 'room-0001')?.missingFromRevit).toBe(true);
    expect(report.missing.map((s) => s.id)).toEqual(['room-0001']);
    expect(report.changed).toEqual([expect.objectContaining({ changes: [{ field: 'areaEach', from: 142.5, to: 150 }] })]);
    expect(report.unchanged).toBe(5);
    expect(report.warnings).toEqual([]);
  });

  it('warns when the export is from a different model or phase', () => {
    const first = mergeRevit(createProject(), exportOf()).project;
    const { report } = mergeRevit(first, exportOf({ model: { ...sample.model, id: 'other', title: 'Other model' }, phase: 'New Construction' }));
    expect(report.warnings).toHaveLength(2);
    expect(report.warnings[0]).toMatch(/different model/);
  });

  it('leaves brief and typed-in spaces alone, and survives a save and reopen', () => {
    const p = createProject('Kept name');
    p.spaces = [newManualSpace([], 'Early years')];
    const { project } = mergeRevit(p, exportOf());
    expect(project.info.name).toBe('Kept name');
    expect(project.spaces[0].id).toBe('M-001');
    expect(parseProject(serializeProject(project))).toEqual(project);
  });
});
