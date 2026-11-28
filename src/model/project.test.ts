import { describe, expect, it } from 'vitest';
import { deptKey, nextId, syncDepartments } from './project';
import type { Space } from './types';

const s = (facility: string, department: string) => ({ facility, department });

describe('deptKey', () => {
  it('keeps slashes in department names and puts the facility first', () => {
    expect(deptKey(s('', 'Secondary / FE classrooms'))).toBe('Secondary / FE classrooms');
    expect(deptKey(s('Example Academy', 'Science'))).toBe('Example Academy › Science');
    expect(deptKey(s('', '  '))).toBe('Unassigned');
  });
});

describe('syncDepartments', () => {
  it('keeps existing colours, colours new departments and drops unused ones', () => {
    const spaces = [s('', 'Science'), s('', 'Art')] as Space[];
    const out = syncDepartments([{ key: 'Science', colour: '#123456' }, { key: 'Gone', colour: '#4E95CF' }], spaces);
    expect(out.map((d) => d.key)).toEqual(['Science', 'Art']);
    expect(out[0].colour).toBe('#123456');
    expect(out[1].colour).toMatch(/^#[0-9A-F]{6}$/i);
  });
});

describe('nextId', () => {
  it('continues after the highest ID with the prefix', () => {
    expect(nextId([{ id: 'M-001' }, { id: 'M-007' }, { id: 'BR-0009' }] as Space[], 'M')).toBe('M-008');
  });
});
