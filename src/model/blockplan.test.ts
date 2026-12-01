import { describe, expect, it } from 'vitest';
import { deptRef, setRating } from './adjacency';
import {
  addCore, blockLinks, cornerRadius, coresForFloorLinks, levelFit, pointInPolygon, polygonArea, rectangle, rectInPolygon, roundedArea,
  roundedOutline, snapRect, stretchBlock, suggestedFootprint, syncBlocks,
  insertVertex, moveEdge, moveVertex, outlineCrosses, outlineProblem, overlapArea, proportionBlock, removeVertex, repackTray, reshapeBlock,
  tidyOutline, turnBlock,
  alignBlocks, alignedWith, fitStair, snapStretch, snapStretchFree, stairLayout, stairLines,
} from './blockplan';
import { parseProject, serializeProject } from '../io/projectFile';
import { createOption, normaliseOption } from './options';
import { createProject, touch } from './project';
import { moveRooms, setSpan } from './stacking';
import type { Block, DesignOption, Project, Space } from './types';

const sp = (id: string, department: string, areaEach: number, quantity = 1, extra: Partial<Space> = {}): Space => ({
  id, source: 'brief', name: id, facility: '', department, lineType: 'Room', quantity, areaEach, status: 'new', included: true, ...extra,
});
const L = [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 10 }, { x: 10, y: 10 }, { x: 10, y: 20 }, { x: 0, y: 20 }]; // an L, 300 m²

function school(): Project {
  return touch({
    ...createProject('T'), grossing: { factor: 1.5 },
    spaces: [sp('K', 'Kitchen', 100), sp('D', 'Dining', 200), sp('H', 'Hall', 300), sp('C', 'Classrooms', 50, 4)],
  });
}
const block = (o: DesignOption, dept: string, level = 'L1') => o.blocks!.find((b) => b.dept === dept && b.level === level)!;
const place = (o: DesignOption, dept: string, x: number, y: number, level = 'L1'): DesignOption =>
  ({ ...o, blocks: o.blocks!.map((b) => (b.dept === dept && b.level === level ? { ...b, x, y, placed: true } : b)) });

describe('geometry', () => {
  it('measures and tests outlines', () => {
    expect(polygonArea(L)).toBe(300);
    expect(pointInPolygon({ x: 5, y: 15 }, L)).toBe(true);
    expect(pointInPolygon({ x: 15, y: 15 }, L)).toBe(false);
    expect(rectInPolygon({ x: 0, y: 0, w: 20, h: 10 }, L)).toBe(true);
    expect(rectInPolygon({ x: 5, y: 5, w: 10, h: 10 }, L)).toBe(false); // crosses the inside corner
  });
});

describe('blocks', () => {
  it('makes one block per department per level, at its area grossed up, waiting in a tray east of the footprint', () => {
    const p = school();
    let o = createOption(p);
    o = normaliseOption(p, { ...o, footprints: { L1: rectangle(30, 20) } });
    expect(o.blocks!.map((b) => b.dept)).toEqual(['Kitchen', 'Dining', 'Hall', 'Classrooms']);
    const k = block(o, 'Kitchen');
    expect(k.w * k.h).toBeCloseTo(150, 1);
    expect(k.placed).toBeUndefined();
    expect(Math.min(...o.blocks!.map((b) => b.x))).toBeGreaterThanOrEqual(38); // tray starts 8 m east of the footprint
    for (const b of o.blocks!) expect(b.y + b.h).toBeLessThanOrEqual(20.001);
  });

  it('leaves the other blocks in the tray where they are when one is placed, and sends a block back to the tray', () => {
    const p = school();
    const o = normaliseOption(p, { ...createOption(p), footprints: { L1: rectangle(30, 20) } });
    const before = o.blocks!.filter((b) => b.dept !== 'Kitchen');
    const after = normaliseOption(p, place(o, 'Kitchen', 0, 0));
    expect(after.blocks!.filter((b) => b.dept !== 'Kitchen')).toEqual(before);
    const back = normaliseOption(p, { ...after, blocks: after.blocks!.map((b) => (b.dept === 'Kitchen' ? { ...b, placed: undefined } : b)) });
    expect(block(back, 'Kitchen').x).toBeGreaterThanOrEqual(38); // moved out of the footprint into the tray
  });

  it('keeps a placed block where it is and resizes it about its centre when its area changes', () => {
    const p = school();
    let o = place(createOption(p), 'Classrooms', 10, 10);
    o = { ...o, blocks: o.blocks!.map((b) => (b.dept === 'Classrooms' ? { ...b, w: 20, h: 15 } : b)) }; // 300 m², 4:3
    o = syncBlocks(p, moveRooms(o, ['C'], 'L1', 'L2'));
    expect(o.blocks!.some((b) => b.dept === 'Classrooms' && b.level === 'L1')).toBe(false);
    const p2 = touch({ ...p, spaces: p.spaces.map((s) => (s.id === 'C' ? { ...s, quantity: 6 } : s)) });
    let o2 = place(createOption(p2), 'Classrooms', 10, 10);
    o2 = { ...o2, blocks: o2.blocks!.map((b) => (b.dept === 'Classrooms' && b.level === 'L1' ? { ...b, w: 30, h: 15 } : b)) }; // 450, 2:1
    const resized = block(normaliseOption(p, o2), 'Classrooms'); // the brief is back to 4 rooms: 300 m²
    expect(resized.w * resized.h).toBeCloseTo(300, 1);
    expect(resized.w / resized.h).toBeCloseTo(2);
    expect(resized.x + resized.w / 2).toBeCloseTo(25);
    expect(resized.placed).toBe(true);
  });

  it('gives an upper level a block for the void over a double-height space below', () => {
    const p = school();
    const o = syncBlocks(p, setSpan(createOption(p), 'H', 2));
    const v = block(o, 'Hall', 'L2');
    expect(v.w * v.h).toBeCloseTo(450, 1);
  });

  it('stretches a block by one edge, keeping its area and the opposite sides fixed', () => {
    const b: Block = { dept: 'X', level: 'L1', x: 0, y: 0, w: 10, h: 10, placed: true };
    const wide = stretchBlock(b, 'e', 20);
    expect(wide).toMatchObject({ x: 0, w: 20, h: 5, y: 5 }); // north edge stays at 10
    const tall = stretchBlock(b, 's', -10);
    expect(tall).toMatchObject({ x: 0, h: 20, w: 5, y: -10 });
    expect(stretchBlock(b, 'w', 9.5).w).toBe(2); // no thinner than 2 m
  });

  it('snaps a moved block to a nearby edge, else to the grid', () => {
    const r = { x: 10.3, y: 4.9, w: 5, h: 5 };
    expect(snapRect(r, [15.6], [], 0.5, 0.5)).toMatchObject({ x: 10.6, y: 5 }); // right edge to 15.6, y to the grid
    expect(snapRect(r, [30], [], 0.5, 0.5)).toMatchObject({ x: 10.5 });
  });
});

describe('fit and rules', () => {
  function planned() {
    let p = school();
    p = { ...p, adjacencies: setRating(setRating([], deptRef('Kitchen'), deptRef('Dining'), 'E'), deptRef('Kitchen'), deptRef('Classrooms'), 'A') };
    let o = syncBlocks(p, { ...createOption(p), footprints: { L1: rectangle(40, 30) } });
    o = place(o, 'Kitchen', 0, 0);     // 150 m²
    o = place(o, 'Classrooms', 13, 0); // touching the kitchen if the kitchen is 12.25 wide... checked below by gap
    o = place(o, 'Dining', 0, 25);     // far from the kitchen
    return { p, o };
  }

  it('reports what fits, what sticks out, what overlaps and what is still in the tray', () => {
    const { o } = planned();
    const fit = levelFit(o, 'L1');
    expect(fit.footprint).toBe(1200);
    expect(fit.blocks).toBeCloseTo(1200, 0); // (100 + 200 + 300 + 200) net × 1.5
    expect(fit.unplaced).toEqual(['Hall']);
    expect(fit.outside).toEqual(['Dining']); // 25 + 17.3 > 30
    expect(fit.overlaps).toEqual([]);
  });

  it('flags Essential blocks apart and Avoid blocks close', () => {
    const { p, o } = planned();
    const links = blockLinks(p, o, 'L1');
    expect(links.find((l) => l.rating === 'E')).toMatchObject({ a: 'Dining', b: 'Kitchen', status: 'too-far' });
    expect(links.find((l) => l.rating === 'A')).toMatchObject({ a: 'Classrooms', b: 'Kitchen', status: 'too-close' });
  });

  it('adds cores at the middle of the footprint and finds one serving an Essential pair between floors', () => {
    let { p, o } = planned();
    o = syncBlocks(p, moveRooms(o, ['D'], 'L1', 'L2'));
    o = place(o, 'Dining', 0, 0, 'L2');
    o = addCore(o, 'stair');
    expect(o.cores![0]).toMatchObject({ id: 'C1', kind: 'stair', name: 'Stair 1', x: 16.5, y: 13.5 });
    o = { ...o, cores: o.cores!.map((c) => ({ ...c, x: 30, y: 25 })) };
    expect(coresForFloorLinks(p, o)[0].core).toBeUndefined(); // over 10 m from the kitchen
    o = { ...o, cores: o.cores!.map((c) => ({ ...c, x: 13, y: 0 })) };
    expect(coresForFloorLinks(p, o)[0].core?.id).toBe('C1');
  });

  it('suggests a footprint big enough for the largest level', () => {
    const { o } = planned();
    const fp = suggestedFootprint(o);
    expect(polygonArea(fp)).toBeGreaterThanOrEqual(levelFit(o, 'L1').needed);
  });
});

describe('the sample file the Revit button is tested with', () => {
  it('opens unchanged: its blocks match the stacking and grossing', async () => {
    const { parseProject } = await import('../io/projectFile');
    const { normaliseOptions } = await import('./options');
    const sample = (await import('../../test-data/sample-project-blocks.json')).default;
    const p = parseProject(JSON.stringify(sample));
    expect(normaliseOptions(p).options).toEqual(p.options);
    expect(p.options![0].blocks!.filter((b) => b.placed)).toHaveLength(4);
  });
});

describe('rounded corners', () => {
  const b = { x: 0, y: 0, w: 20, h: 10 };

  it("use the block's own radius, else the plan's, never more than half the shorter side", () => {
    expect(cornerRadius({}, b)).toBe(0);
    expect(cornerRadius({ cornerRadius: 2 }, b)).toBe(2);
    expect(cornerRadius({ cornerRadius: 2 }, { ...b, radius: 0 })).toBe(0);
    expect(cornerRadius({ cornerRadius: 2 }, { ...b, radius: 3 })).toBe(3);
    expect(cornerRadius({ cornerRadius: 50 }, b)).toBe(5);
  });

  it('draw an outline inside the rectangle whose area matches the rounded shape', () => {
    const pts = roundedOutline(b, 3);
    expect(pts).toHaveLength(4 * 7);
    for (const p of pts) {
      expect(p.x).toBeGreaterThanOrEqual(-1e-9); expect(p.x).toBeLessThanOrEqual(20 + 1e-9);
      expect(p.y).toBeGreaterThanOrEqual(-1e-9); expect(p.y).toBeLessThanOrEqual(10 + 1e-9);
    }
    expect(roundedArea(20, 10, 3)).toBeCloseTo(200 - (4 - Math.PI) * 9);
    expect(Math.abs(polygonArea(pts) - roundedArea(20, 10, 3))).toBeLessThan(0.5);
    expect(roundedOutline(b, 0)).toHaveLength(4);
  });

  it('are saved with the project and opened again; a negative radius is dropped', () => {
    const p = school();
    const o: DesignOption = { ...createOption(p), cornerRadius: 1.5 };
    const opt = normaliseOption(p, o);
    const blocks = (opt.blocks ?? []).map((x, i) => (i === 0 ? { ...x, radius: 4 } : i === 1 ? { ...x, radius: -1 } : x));
    const back = parseProject(serializeProject({ ...p, options: [{ ...opt, blocks }] })).options![0];
    expect(back.cornerRadius).toBe(1.5);
    expect(back.blocks![0].radius).toBe(4);
    expect(back.blocks![1].radius).toBeUndefined();
  });
});

describe('changing a block’s proportions', () => {
  const placed: Block = { dept: 'X', level: 'L1', x: 0, y: 0, w: 10, h: 10, placed: true };
  const waiting: Block = { dept: 'X', level: 'L1', x: 100, y: 50, w: 10, h: 10 };

  it('takes a typed width and lets the depth follow, keeping the area', () => {
    const b = reshapeBlock(placed, 20);
    expect(b).toMatchObject({ w: 20, h: 5, x: -5, y: 2.5 }); // about its centre
    expect(b.w * b.h).toBeCloseTo(100);
    expect(reshapeBlock(placed, 0.5).w).toBe(2); // no thinner than 2 m
  });

  it('keeps a block in the tray at its north-west corner, so it stays in its row', () => {
    const b = reshapeBlock(waiting, 20);
    expect(b).toMatchObject({ x: 100, w: 20, h: 5, y: 55 });
    expect(b.y + b.h).toBe(waiting.y + waiting.h);
    expect(b.placed).toBeUndefined();
  });

  it('sets a proportion the way the block runs, and turns it through 90°', () => {
    const wide = proportionBlock(placed, 2);
    expect(wide.w / wide.h).toBeCloseTo(2, 2);
    expect(wide.w * wide.h).toBeCloseTo(100, 1);
    const deep = proportionBlock({ ...placed, w: 5, h: 20 }, 3);
    expect(deep.h / deep.w).toBeCloseTo(3, 2);
    expect(turnBlock(wide)).toMatchObject({ w: wide.h, h: wide.w });
    expect(proportionBlock(wide, 1).w).toBeCloseTo(10, 2);
  });

  it('keeps its proportions when the stacking changes its area', () => {
    const p = school();
    const o = normaliseOption(p, { ...createOption(p), footprints: { L1: rectangle(30, 20) } });
    const wide = reshapeBlock(block(o, 'Kitchen'), 30);
    const reshaped = { ...o, blocks: o.blocks!.map((x) => (x.dept === 'Kitchen' ? wide : x)) };
    expect(block(syncBlocks(p, reshaped), 'Kitchen')).toMatchObject({ w: wide.w, h: wide.h }); // same area: kept as it is
    const k = block(normaliseOption({ ...p, grossing: { factor: 3 } }, reshaped), 'Kitchen');
    expect(k.w * k.h).toBeCloseTo(300, 0);
    expect(k.w / k.h).toBeCloseTo(wide.w / wide.h, 2); // twice the area, same proportion
  });
});

describe('reshaping a footprint', () => {
  const sq = rectangle(20, 10); // (0,0) (20,0) (20,10) (0,10)

  it('moves a corner', () => {
    expect(moveVertex(sq, 2, { x: 25, y: 10 })[2]).toEqual({ x: 25, y: 10 });
  });

  it('moves a side square to itself, so the sides either side stretch and stay square', () => {
    const out = moveEdge(sq, 1, { x: 5, y: 3 }); // the east side, pulled out by 5 m; the 3 m along it is ignored
    expect(out).toEqual([{ x: 0, y: 0 }, { x: 25, y: 0 }, { x: 25, y: 10 }, { x: 0, y: 10 }]);
    expect(polygonArea(out)).toBe(250);
    expect(moveEdge(sq, 2, { x: 0, y: -4 })[3]).toEqual({ x: 0, y: 6 }); // the north side, pulled in
  });

  it('adds a corner on a side and removes one, keeping at least three', () => {
    const more = insertVertex(sq, 0, { x: 10, y: 0 });
    expect(more).toHaveLength(5);
    expect(more[1]).toEqual({ x: 10, y: 0 });
    expect(polygonArea(more)).toBe(200);
    // An L from the rectangle: a corner added on the east side and one on the north, then the north-east corner moved in.
    let l = insertVertex(sq, 1, { x: 20, y: 5 });
    l = insertVertex(l, 3, { x: 10, y: 10 });
    l = moveVertex(l, 3, { x: 10, y: 5 });
    expect(l).toEqual([{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 5 }, { x: 10, y: 5 }, { x: 10, y: 10 }, { x: 0, y: 10 }]);
    expect(polygonArea(l)).toBe(150);
    expect(outlineProblem(l)).toBeNull();
    expect(removeVertex(sq, 1)).toHaveLength(3);
    expect(removeVertex(removeVertex(sq, 1), 0)).toHaveLength(3);
  });

  it('drops a corner dragged onto its neighbour, and refuses an outline that crosses itself', () => {
    expect(tidyOutline(moveVertex(sq, 1, { x: 0, y: 0 }))).toHaveLength(3);
    expect(outlineProblem(sq)).toBeNull();
    expect(outlineProblem(L)).toBeNull();
    expect(outlineCrosses([{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 10, y: 0 }, { x: 0, y: 10 }])).toBe(true); // a bow tie
    expect(outlineProblem(moveVertex(sq, 2, { x: 10, y: -5 }))).toMatch(/cross itself/);
    expect(outlineProblem([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }])).toMatch(/no area/);
  });
});

describe('the tray after a waiting block changes shape', () => {
  it('is laid out again so no waiting blocks overlap', () => {
    const p = school();
    const o = normaliseOption(p, { ...createOption(p), footprints: { L1: rectangle(30, 20) } });
    const tall = turnBlock(reshapeBlock(block(o, 'Hall'), 40)); // 450 m² as 11.25 wide × 40 deep
    const next = repackTray({ ...o, blocks: o.blocks!.map((b) => (b.dept === 'Hall' ? tall : b)) }, 'L1');
    const waiting = next.blocks!.filter((b) => b.level === 'L1' && !b.placed);
    for (let i = 0; i < waiting.length; i++) for (let j = i + 1; j < waiting.length; j++) expect(overlapArea(waiting[i], waiting[j])).toBe(0);
    expect(block(next, 'Hall')).toMatchObject({ w: tall.w, h: tall.h });
    for (const b of waiting) expect(b.x).toBeGreaterThanOrEqual(38); // still east of the footprint
  });
});

describe('snapping and lining up', () => {
  const b: Block = { dept: 'X', level: 'L1', x: 0, y: 0, w: 10, h: 10, placed: true };

  it('snaps a stretched edge, or the side that follows it, to the nearest other edge', () => {
    // dragging the east edge to 12.6 m: at 12.5 m wide the south side lands on a neighbour's edge at y = 2
    expect(snapStretch(b, 'e', 12.6, [], [2], 0.5, 0.5)).toMatchObject({ w: 12.5, h: 8, y: 2 });
    expect(snapStretch(b, 'e', 12.9, [13], [2], 0.5, 0.5)).toMatchObject({ w: 13 });
    // nothing near: the dragged edge goes to the grid
    expect(snapStretch(b, 'n', 12.2, [], [], 0.5, 0.1).h).toBe(12);
    expect(alignedWith({ x: 0, y: 2, w: 12.5, h: 8 }, [12.5, 40], [2])).toEqual({ xs: [12.5], ys: [2] });
  });

  it('moves one edge on its own for a freely sized room, snapping it', () => {
    expect(snapStretchFree(b, 'e', 12.9, [13], [], 0.5, 0.5)).toMatchObject({ x: 0, w: 13, h: 10 });
    expect(snapStretchFree(b, 'w', 2.2, [], [], 0.5, 0.1)).toMatchObject({ x: 2, w: 8, h: 10 });
    expect(snapStretchFree(b, 's', 20, [], [], 0.5, 0.1)).toMatchObject({ y: 8, h: 2 }); // never thinner than a block can be
  });

  it('lines placed blocks up with the footprint and each other, without reshaping or overlapping them', () => {
    const p = school();
    let o = normaliseOption(p, { ...createOption(p), footprints: { L1: rectangle(40, 30) } });
    o = place(o, 'Kitchen', 0.4, 0.3); // 150 m²
    const k = block(o, 'Kitchen');
    o = place(o, 'Dining', k.w + 0.4 + 0.6, 0.6); // a small gap east of the kitchen
    const { option: tidy, moved } = alignBlocks(o, 'L1');
    expect(moved).toBe(2);
    expect(block(tidy, 'Kitchen')).toMatchObject({ x: 0, y: 0, w: k.w, h: k.h });
    expect(block(tidy, 'Dining').x).toBeCloseTo(block(tidy, 'Kitchen').w, 3); // now touching
    expect(block(tidy, 'Dining').y).toBe(0);
    expect(alignBlocks(tidy, 'L1').moved).toBe(0);
  });
});

describe('dog-leg stairs', () => {
  const stair = { id: 'C1', kind: 'stair' as const, name: 'Stair 1', x: 0, y: 0, w: 6.6, h: 3 };

  it('works out risers and goings from the floor-to-floor height', () => {
    const s = stairLayout(stair, 4.5);
    expect(s).toMatchObject({ alongX: true, risers: 27, flights: [14, 13], flightWidth: 1.45, landing: 1.45, tooShort: false });
    expect(s.riser).toBeCloseTo(0.1667, 3);
    expect(s.going).toBeCloseTo((6.6 - 2.9) / 13, 6);
    expect(stairLayout({ ...stair, w: 3, h: 6.6 }, 4.5).alongX).toBe(false);
    expect(stairLayout(stair, 6).tooShort).toBe(true);
  });

  it('fits a stair to a floor height, keeping its centre', () => {
    const f = fitStair(stair, 6); // 36 risers, 17 treads a flight: 2 × 1.45 + 17 × 0.28 = 7.66
    expect(f.w).toBe(7.7);
    expect(f.x + f.w / 2).toBeCloseTo(3.3);
    expect(stairLayout(f, 6).tooShort).toBe(false);
  });

  it('draws both flights, the well and the landings, with the walking line ending at the half landing', () => {
    const s = stairLines(stair, 4.5);
    expect(s.lines).toHaveLength(2 + 2 + 12 * 2);
    expect(s.walk[1].x).toBeGreaterThan(6.6 - 1.45);
    const flipped = stairLines({ ...stair, flip: true }, 4.5);
    expect(flipped.walk[1].x).toBeLessThan(1.45);
    expect(s.label.x).toBeCloseTo(0.725);
  });
});

it('when lining up, clears an overlap rather than take a nearer edge that leaves it', () => {
  const p = school();
  let o = normaliseOption(p, { ...createOption(p), footprints: { L1: rectangle(40, 40) } });
  o = place(o, 'Kitchen', 0, 0);
  const k = block(o, 'Kitchen');
  o = place(o, 'Dining', 0, k.h - 0.6); // overlapping the kitchen by 0.6 m
  const d = block(o, 'Dining');
  // a lift whose top edge would line the dining block up 0.1 m away, still overlapping
  o = { ...o, cores: [{ id: 'C1', kind: 'lift', name: 'Lift', x: 30, y: k.h - 0.5 + d.h - 2.5, w: 2.5, h: 2.5 }] };
  const tidy = alignBlocks(o, 'L1').option;
  expect(block(tidy, 'Dining').y).toBeCloseTo(k.h, 3);
});
