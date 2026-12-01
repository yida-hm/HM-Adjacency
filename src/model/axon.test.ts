import { describe, expect, it } from 'vitest';
import sample from '../../test-data/sample-project-blocks.json';
import { parseProject } from '../io/projectFile';
import { blockStoreys, buildAxon, DEFAULT_AXON, depthOrder, explodeLimit, isVoidOnly, projector, spreadLabels } from './axon';
import { rectangle, syncBlocks } from './blockplan';
import { createOption } from './options';
import { createProject, touch } from './project';
import { moveRooms, setSpan, summarise } from './stacking';
import type { Space } from './types';

const project = parseProject(JSON.stringify(sample));
const option = project.options![0];

describe('projection', () => {
  it('turns the plan so the chosen corner faces the viewer', () => {
    const se = projector({ corner: 0, projection: 'iso' }, { x: 0, y: 0 });
    const [ex, ey] = se.at(10, 0, 0); // east
    expect(ex).toBeGreaterThan(0);
    expect(ey).toBeGreaterThan(0); // east comes towards the viewer: right and down
    const [nx, ny] = se.at(0, 10, 0); // north
    expect(nx).toBeGreaterThan(0);
    expect(ny).toBeLessThan(0); // north goes away: right and up
    const nw = projector({ corner: 2, projection: 'iso' }, { x: 0, y: 0 });
    expect(nw.at(10, 0, 0)).toEqual([-ex, -ey].map((v) => v + 0) as [number, number]);
    expect(se.at(0, 0, 4)[1]).toBe(-4); // heights are true and up the page
  });

  it('draws planometric with the plan undistorted', () => {
    const pl = projector({ corner: 0, projection: 'planometric' }, { x: 0, y: 0 });
    const [x, y] = pl.at(10, 0, 0);
    expect(Math.hypot(x, y)).toBeCloseTo(10);
  });

  it('orders boxes back to front', () => {
    const a = { id: 'a', p0: 0, p1: 1, q0: 0, q1: 1 }, b = { id: 'b', p0: 2, p1: 3, q0: 0, q1: 1 }, c = { id: 'c', p0: 0, p1: 3, q0: 2, q1: 3 };
    expect(depthOrder([c, b, a]).map((x) => x.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('buildAxon', () => {
  it('draws each level: slab, placed blocks and cores; tray blocks left out; levels exploded with guides', () => {
    const s = buildAxon(project, option, DEFAULT_AXON);
    expect(s.levels.map((l) => l.name)).toEqual(['Ground floor', 'First floor']);
    // ground: slab (2 visible sides + top) + 3 placed blocks and 2 cores, 3 faces each
    expect(s.levels[0].faces).toHaveLength(3 + 5 * 3);
    expect(s.levels[1].faces).toHaveLength(3 + 3 * 3);
    expect(s.levels[0].anchors.map((a) => a.dept)).toEqual(expect.arrayContaining(['Main school › Teaching', 'Main school › Hall and dining', 'Main school › Admin']));
    expect(s.levels[0].anchors).toHaveLength(3); // the nursery block is still in the tray
    expect(s.guides).toHaveLength(4);
    expect(s.depts).toEqual(['Main school › Teaching', 'Main school › Hall and dining', 'Main school › Admin']);
    expect(s.levels[1].sub).toBe('4.2 m · 300 m² gross'); // 5 classrooms × 40 m² × 1.5
  });

  it('pulls levels apart by about 60% of their drawn depth unless told otherwise', () => {
    expect(Math.abs(buildAxon(project, option, DEFAULT_AXON).explode - 19.5)).toBeLessThanOrEqual(0.5); // 40 × 25 m footprint at 30°: (40 + 25) × 0.5 × 0.6
    expect(buildAxon(project, option, { ...DEFAULT_AXON, explode: 8 }).explode).toBe(8);
  });

  it('closes the gap between levels for the assembled model', () => {
    const apart = buildAxon(project, option, { ...DEFAULT_AXON, explode: 8 });
    const together = buildAxon(project, option, DEFAULT_AXON, 0);
    expect(together.guides).toHaveLength(0);
    expect(apart.bounds.y1 - apart.bounds.y0).toBeGreaterThan(together.bounds.y1 - together.bounds.y0 + 7.9);
  });

  it('draws blocks with rounded corners as rounded prisms, with more faces and a curved top', () => {
    const square = buildAxon(project, option, DEFAULT_AXON).levels[0].faces.length;
    const round = buildAxon(project, { ...option, cornerRadius: 2 }, DEFAULT_AXON).levels[0];
    expect(round.faces.length).toBeGreaterThan(square);
    expect(Math.max(...round.faces.map((f) => f.points.length))).toBeGreaterThan(20); // a block's rounded top
    expect(round.anchors).toHaveLength(3);
  });

  it('draws department discs on each level for the 3D bubble view', () => {
    const s = buildAxon(project, option, { ...DEFAULT_AXON, show: 'bubbles' });
    expect(s.levels[0].anchors).toHaveLength(4); // every department on the level, placed or not
    expect(s.levels[0].faces).toHaveLength(8); // a side and a top per disc
    expect(s.guides).toHaveLength(0);
  });
});

it('spreads labels so they keep apart, in order', () => {
  const ys = spreadLabels([10, 12, 13, 50], 10);
  for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(10 - 1e-9);
});

describe('heights and the explode range', () => {
  const sp = (id: string, department: string, areaEach: number, quantity = 1): Space => ({
    id, source: 'brief', name: id, facility: '', department, lineType: 'Room', quantity, areaEach, status: 'new', included: true,
  });
  /** A hall rising through both floors, its void placed over it on the first floor. */
  function hallProject(storeys?: number) {
    const p = touch({ ...createProject('T'), grossing: { factor: 1 }, spaces: [sp('H', 'Hall', 200), sp('C', 'Class', 100)] });
    let o = setSpan(createOption(p), 'H', 2);
    o = moveRooms(o, ['C'], 'L1', 'L2');
    o = syncBlocks(p, { ...o, footprints: { L1: rectangle(30, 20), L2: rectangle(30, 20) } });
    o = { ...o, blocks: o.blocks!.map((b) => ({ ...b, x: b.dept === 'Class' ? 20 : 0, y: 0, placed: true, ...(storeys && b.dept === 'Hall' && b.level === 'L1' ? { storeys } : {}) })) };
    return { p, o };
  }

  it('stands a double-height block through both storeys and cuts its void out of the slab above', () => {
    const { p, o } = hallProject();
    // assembled: one block two storeys tall
    const together = buildAxon(p, o, DEFAULT_AXON, 0).levels[0].anchors.find((a) => a.dept === 'Hall')!;
    const flat = buildAxon(p, hallProject(1).o, DEFAULT_AXON, 0).levels[0].anchors.find((a) => a.dept === 'Hall')!;
    expect(flat.at[1] - together.at[1]).toBeCloseTo(o.levels[1].height, 6); // a storey taller
    // exploded: one storey on the ground floor, the upper storey see-through (dashed) on the first floor
    const s = buildAxon(p, o, DEFAULT_AXON);
    const hall = s.levels[0].anchors.find((a) => a.dept === 'Hall')!;
    const flatApart = buildAxon(p, hallProject(1).o, DEFAULT_AXON).levels[0].anchors.find((a) => a.dept === 'Hall')!;
    expect(hall.at[1]).toBeCloseTo(flatApart.at[1], 6);
    expect(s.levels[1].faces.filter((f) => f.dash && f.opacity === 0.35)).toHaveLength(3);
    expect(s.levels[0].faces.some((f) => f.dash)).toBe(false);
    expect(s.levels[1].anchors.map((a) => a.dept)).toEqual(['Class']); // the void isn't a block
    expect(s.levels[1].faces.some((f) => f.holes?.length === 1)).toBe(true);
    const summary = summarise(p, o);
    expect(blockStoreys(o, {}, summary.levels[0].depts.find((d) => d.dept === 'Hall'), 0)).toBe(2);
    expect(blockStoreys(o, { storeys: 5 }, undefined, 1)).toBe(1); // never past the top
    expect(isVoidOnly(summary.levels[1].depts.find((d) => d.dept === 'Hall'))).toBe(true);
  });

  it('keeps the explode gap within two and a half times the automatic one', () => {
    const auto = buildAxon(project, option, DEFAULT_AXON);
    expect(auto.maxExplode).toBe(explodeLimit(auto.autoExplode));
    expect(buildAxon(project, option, { ...DEFAULT_AXON, explode: 451 }).explode).toBe(auto.maxExplode);
  });
});
