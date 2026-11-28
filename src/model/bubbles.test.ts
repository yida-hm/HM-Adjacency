import { describe, expect, it } from 'vitest';
import { parseProject, serializeProject } from '../io/projectFile';
import { deptRef, setRating, spaceRef } from './adjacency';
import { AVOID_MIN_GAP, buildGraph, checkLinks, ESSENTIAL_MAX_GAP, freshLayout, needsSettle, radiusFor, runLayout, setOpen, snapshot } from './bubbles';
import { createProject, touch } from './project';
import type { Adjacency, BubbleLayout, EndRef, Project, Rating, Space } from './types';

const sp = (id: string, department: string, areaEach: number, quantity = 1, extra: Partial<Space> = {}): Space => ({
  id, source: 'manual', name: id, facility: '', department, lineType: 'Room', quantity, areaEach, status: 'new', included: true, ...extra,
});

function school(ratings: [EndRef, EndRef, Rating][] = [], bubbles?: BubbleLayout): Project {
  const spaces = [
    sp('K1', 'Kitchen', 120), sp('K2', 'Kitchen', 30),
    sp('D1', 'Dining', 300),
    sp('C1', 'Classrooms', 60, 8), sp('C2', 'Classrooms', 20),
    sp('M1', 'Music', 90), sp('M2', 'Music', 15, 2),
    sp('L1', 'Library', 150),
    sp('X', 'Library', 50, 1, { included: false }),
  ];
  let adjacencies: Adjacency[] = [];
  for (const [a, b, r] of ratings) adjacencies = setRating(adjacencies, a, b, r);
  return touch({ ...createProject('T'), spaces, adjacencies, bubbles });
}
const d = deptRef;
const s = spaceRef;

describe('buildGraph', () => {
  it('draws one bubble per department, its area the counted net area', () => {
    const g = buildGraph(school());
    expect(g.nodes.map((n) => n.id)).toEqual(['d:Kitchen', 'd:Dining', 'd:Classrooms', 'd:Music', 'd:Library']);
    const lib = g.nodes.find((n) => n.id === 'd:Library')!;
    expect(lib.area).toBe(150); // the excluded line is not counted
    expect(lib.r).toBeCloseTo(Math.sqrt(150 / Math.PI));
    expect(g.nodes.find((n) => n.id === 'd:Classrooms')!.area).toBe(500);
  });

  it('rolls space-level ratings onto department bubbles; a positive rating beats Avoid', () => {
    const g = buildGraph(school([[d('Kitchen'), d('Classrooms'), 'A'], [s('K2'), s('C2'), 'E']]));
    expect(g.links).toHaveLength(1);
    expect(g.links[0]).toMatchObject({ key: 'd:Classrooms|d:Kitchen', rating: 'E', mixed: true });
    expect(g.links[0].entries).toHaveLength(2);
  });

  it('opens a department into its spaces, keeping their own links apart from the department link', () => {
    const p = school([[d('Kitchen'), d('Dining'), 'E'], [s('K1'), d('Dining'), 'E'], [s('K2'), d('Kitchen'), 'D']],
      { positions: {}, expanded: ['Kitchen'] });
    const g = buildGraph(p);
    expect(g.nodes.map((n) => n.id)).toEqual(['s:K1', 's:K2', 'd:Dining', 'd:Classrooms', 'd:Music', 'd:Library']);
    expect(g.shapes.get(d('Kitchen'))).toMatchObject({ group: true, area: 150 });
    // K2 ↔ its own department makes no link
    expect(g.links.map((l) => l.key).sort()).toEqual(['d:Dining|d:Kitchen', 'd:Dining|s:K1']);
  });
});

describe('layout and rules', () => {
  const ratings: [EndRef, EndRef, Rating][] = [
    [d('Kitchen'), d('Dining'), 'E'], [d('Classrooms'), d('Library'), 'E'],
    [d('Music'), d('Library'), 'A'], [d('Music'), d('Classrooms'), 'A'], [d('Dining'), d('Classrooms'), 'D'],
  ];

  it('brings Essential pairs together and keeps Avoid pairs apart, without overlaps', () => {
    // Start with every rule broken: kitchen far from dining, music touching the library.
    const positions = {
      'd:Kitchen': { x: -150, y: 0 }, 'd:Dining': { x: 150, y: 0 }, 'd:Classrooms': { x: 0, y: 80 },
      'd:Library': { x: 0, y: 0 }, 'd:Music': { x: 14, y: 0 },
    };
    const g = runLayout(buildGraph(school(ratings, { positions, expanded: [] })));
    const checks = checkLinks(g);
    expect(checks.filter((c) => c.link.rating === 'E').map((c) => c.status)).toEqual(['ok', 'ok']);
    expect(checks.filter((c) => c.link.rating === 'A').map((c) => c.status)).toEqual(['ok', 'ok']);
    for (const c of checks.filter((x) => x.link.rating === 'E')) expect(c.gap).toBeLessThanOrEqual(ESSENTIAL_MAX_GAP);
    for (const c of checks.filter((x) => x.link.rating === 'A')) expect(c.gap).toBeGreaterThanOrEqual(AVOID_MIN_GAP);
    for (const a of g.nodes) for (const b of g.nodes) {
      if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r).toBeGreaterThan(-0.5);
    }
  });

  it('lays out an opened department as one cluster, its spaces touching', () => {
    const g = runLayout(buildGraph(school(ratings, { positions: {}, expanded: ['Classrooms', 'Music'] })));
    const checks = checkLinks(g);
    expect(checks.filter((c) => c.status !== 'ok' && c.status !== 'n/a')).toEqual([]);
    const [c1, c2] = ['s:C1', 's:C2'].map((id) => g.nodes.find((n) => n.id === id)!);
    expect(Math.hypot(c1.x - c2.x, c1.y - c2.y) - c1.r - c2.r).toBeLessThan(ESSENTIAL_MAX_GAP);
  });

  it('brings small linked rooms together inside an opened department, past the big rooms (a secondary science cluster)', () => {
    const spaces = [
      sp('LAB1', 'Science', 72, 5), sp('LAB2', 'Science', 72, 3), sp('WET', 'Science', 38), sp('CHEM', 'Science', 12),
      sp('TECH', 'Science', 50), sp('STORE', 'Science', 10), sp('C1', 'Classrooms', 60, 8),
    ];
    let adjacencies: Adjacency[] = [];
    for (const [a, b] of [['WET', 'TECH'], ['CHEM', 'TECH']]) adjacencies = setRating(adjacencies, s(a), s(b), 'E');
    const p = touch({ ...createProject('T'), spaces, adjacencies, bubbles: { positions: {}, expanded: ['Science'] } });
    const g = freshLayout(p);
    expect(checkLinks(g).map((c) => c.status)).toEqual(['ok', 'ok']);
  });

  it('flags Essential pairs too far apart (red) and Avoid pairs too close (amber), edge to edge', () => {
    const rk = radiusFor(150), rd = radiusFor(300), rm = radiusFor(120), rl = radiusFor(150);
    const positions = {
      'd:Kitchen': { x: 0, y: 0 }, 'd:Dining': { x: rk + rd + 10, y: 0 },
      'd:Music': { x: 0, y: 200 }, 'd:Library': { x: rm + rl + 2, y: 200 },
      'd:Classrooms': { x: 0, y: -300 },
    };
    const checks = checkLinks(buildGraph(school(ratings, { positions, expanded: [] })));
    const kd = checks.find((c) => c.link.key === 'd:Dining|d:Kitchen')!;
    expect(kd.status).toBe('too-far');
    expect(kd.gap).toBeCloseTo(10);
    const ml = checks.find((c) => c.link.key === 'd:Library|d:Music')!;
    expect(ml.status).toBe('too-close');
    expect(ml.gap).toBeCloseTo(2);
    expect(checks.find((c) => c.link.rating === 'D')!.status).toBe('n/a');
  });

  it('measures an opened department by its closest space, leaving out pairs a more specific rating speaks for', () => {
    const r1 = radiusFor(120), r2 = radiusFor(30), rm = radiusFor(120);
    const x2 = r1 + r2 + 1;
    const positions = {
      's:K1': { x: 0, y: 0 }, 's:K2': { x: x2, y: 0 }, 'd:Music': { x: x2 + r2 + rm + 1, y: 0 },
      'd:Dining': { x: 0, y: 300 }, 'd:Classrooms': { x: 0, y: -300 }, 'd:Library': { x: 300, y: 300 },
    };
    // The departments are Avoid, but K2 is Essential to Music: K2 touching Music doesn't break the Avoid.
    const p = school([[d('Kitchen'), d('Music'), 'A'], [s('K2'), d('Music'), 'E']], { positions, expanded: ['Kitchen'] });
    const checks = checkLinks(buildGraph(p));
    expect(checks.find((c) => c.link.key === 'd:Kitchen|d:Music')).toMatchObject({ status: 'ok' });
    expect(checks.find((c) => c.link.key === 'd:Kitchen|d:Music')!.from.id).toBe('s:K1');
    expect(checks.find((c) => c.link.key === 'd:Music|s:K2')).toMatchObject({ status: 'ok' });
  });
});

describe('saving the layout', () => {
  it('keeps positions of hidden spaces, drops removed ones, and closes a department where its spaces were', () => {
    const p = school([], {
      positions: { 's:K1': { x: 0, y: 0 }, 's:K2': { x: 10, y: 0, pinned: true }, 's:GONE': { x: 1, y: 1 }, 'd:Old': { x: 0, y: 0 } },
      expanded: ['Kitchen', 'Old'],
    });
    const g = buildGraph(p);
    const saved = snapshot(p, g);
    expect(saved.positions['s:GONE']).toBeUndefined();
    expect(saved.positions['d:Old']).toBeUndefined();
    expect(saved.expanded).toEqual(['Kitchen']);
    expect(saved.positions['s:K2']).toEqual({ x: 10, y: 0, pinned: true });
    expect(saved.positions['d:Kitchen']).toEqual({ x: 2, y: 0 }); // area-weighted: (0×120 + 10×30) / 150
    const closed = setOpen(p, g, []);
    expect(closed.expanded).toEqual([]);
    expect(closed.positions['s:K1']).toEqual({ x: 0, y: 0 });
  });

  it('opens a department with its spaces where they last were, moved to where its bubble is now', () => {
    const p = school([], { positions: { 'd:Kitchen': { x: 50, y: 50 }, 's:K1': { x: 0, y: 0 }, 's:K2': { x: 10, y: 0 } }, expanded: [] });
    const opened = setOpen(p, buildGraph(p), ['Kitchen']);
    expect(opened.expanded).toEqual(['Kitchen']);
    expect(opened.positions['s:K1']).toEqual({ x: 48, y: 50 });
    expect(opened.positions['s:K2']).toEqual({ x: 58, y: 50 });
  });

  it('settles again when the matrix changes; pinned bubbles stay put', () => {
    const p = school([[d('Kitchen'), d('Dining'), 'E']]);
    const layout = snapshot(p, runLayout(buildGraph(p)));
    expect(needsSettle(buildGraph(p, layout), layout)).toBe(false);
    const changed = school([[d('Kitchen'), d('Dining'), 'E'], [d('Music'), d('Library'), 'A']]);
    expect(needsSettle(buildGraph(changed, layout), layout)).toBe(true);
    layout.positions['d:Music'] = { x: 300, y: 300, pinned: true };
    const g = runLayout(buildGraph(changed, layout));
    expect(g.nodes.find((n) => n.id === 'd:Music')).toMatchObject({ x: 300, y: 300 });
  });

  it('gives the same first layout every time', () => {
    const a = runLayout(buildGraph(school([[d('Kitchen'), d('Dining'), 'E']]))).nodes.map((n) => [n.x, n.y]);
    const b = runLayout(buildGraph(school([[d('Kitchen'), d('Dining'), 'E']]))).nodes.map((n) => [n.x, n.y]);
    expect(a).toEqual(b);
  });

  it('round-trips through the project file, dropping damaged positions', () => {
    const p = school([], { positions: { 'd:Kitchen': { x: 1.5, y: -2, pinned: true }, 'd:Music': { x: 'a' as unknown as number, y: 0 } }, expanded: ['Music', 3 as unknown as string], sig: 'abc' });
    const back = parseProject(serializeProject(p));
    expect(back.bubbles).toEqual({ positions: { 'd:Kitchen': { x: 1.5, y: -2, pinned: true } }, expanded: ['Music'], sig: 'abc' });
  });
});
