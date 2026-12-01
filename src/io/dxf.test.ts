import { describe, expect, it } from 'vitest';
import { linesBounds, readDxf } from './dxf';
import { calibrate, centreOn, checkUnderlays, fromPlan, pageMillimetres, pdfMetresPerPixel, rotateAbout, scaleFromText, sheetName, snapLines, toPlan } from '../model/underlay';
import { parseProject, serializeProject } from './projectFile';
import { createProject } from '../model/project';
import type { Underlay } from '../model/types';

/** A DXF from group-code pairs. */
const dxf = (...sections: string[][]) => ['0', 'SECTION', ...sections.flat(), '0', 'EOF'].join('\r\n');
const header = (units: number) => ['2', 'HEADER', '9', '$INSUNITS', '70', String(units), '0', 'ENDSEC', '0', 'SECTION'];
const ent = (...items: string[][]) => ['2', 'ENTITIES', ...items.flat(), '0', 'ENDSEC'];
const line = (x1: number, y1: number, x2: number, y2: number, layer = 'A-WALL') => ['0', 'LINE', '8', layer, '10', String(x1), '20', String(y1), '11', String(x2), '21', String(y2)];

describe('reading a DXF', () => {
  it('reads lines with their layers and the drawing units', () => {
    const d = readDxf(dxf(header(4), ent(line(0, 0, 1000, 0), line(1000, 0, 1000, 500, 'A-DOOR'))));
    expect(d.lines).toEqual([0, 0, 1000, 0, 1000, 0, 1000, 500]);
    expect(d.layers).toEqual(['A-WALL', 'A-DOOR']);
    expect(d.layerOf).toEqual([0, 1]);
    expect(d.unitsToMetres).toBe(0.001);
  });

  it('reads a closed polyline, with an arc from a bulge', () => {
    // a 10 × 10 square whose top side is a half circle bulging up (bulge 1 = 180°)
    const lw = ['0', 'LWPOLYLINE', '8', 'X', '90', '4', '70', '1',
      '10', '0', '20', '0', '10', '10', '20', '0', '10', '10', '20', '10', '42', '1', '10', '0', '20', '10'];
    const d = readDxf(dxf(ent(lw)));
    const b = linesBounds(d.lines);
    expect(b.w).toBeCloseTo(10, 6);
    expect(b.y + b.h).toBeCloseTo(15, 1); // the arc rises 5 above the top side
    expect(d.lines.length / 4).toBeGreaterThan(10);
  });

  it('places blocks where they are inserted, scaled and turned, on the insert\'s layer', () => {
    const blocks = ['2', 'BLOCKS', '0', 'BLOCK', '2', 'DOOR', '10', '0', '20', '0', ...line(0, 0, 1, 0, '0'), '0', 'ENDBLK', '0', 'ENDSEC', '0', 'SECTION'];
    const insert = ['0', 'INSERT', '8', 'A-DOOR', '2', 'DOOR', '10', '5', '20', '5', '41', '2', '42', '2', '50', '90'];
    const d = readDxf(dxf(blocks, ent(insert)));
    const [x1, y1, x2, y2] = d.lines;
    expect([x1, y1]).toEqual([5, 5]);
    expect(x2).toBeCloseTo(5, 9);
    expect(y2).toBeCloseTo(7, 9); // 1 unit long, doubled, turned a quarter
    expect(d.layers).toEqual(['A-DOOR']);
  });

  it('says what to do with a DWG or a file that isn\'t a DXF', () => {
    expect(() => readDxf('AC1032 binary…')).toThrow(/DWG/);
    expect(() => readDxf('hello')).toThrow(/doesn't look like a DXF/);
  });
});

describe('placing an underlay', () => {
  const u: Underlay = { id: 'U1', name: 'plan.dxf', kind: 'dxf', lines: [0, 0, 10000, 0, 10000, 0, 10000, 5000], layerOf: [0, 0], layers: ['W'], scale: 0.001, x: 100, y: 50, rotation: 0, opacity: 0.6, levels: ['L1'], snap: true };

  it('turns drawing units into plan metres and back', () => {
    const r = { ...u, rotation: 90 };
    const p = toPlan(r, 10000, 0);
    expect(p.x).toBeCloseTo(100, 9);
    expect(p.y).toBeCloseTo(60, 9);
    const back = fromPlan(r, p);
    expect(back.x).toBeCloseTo(10000, 6);
    expect(back.y).toBeCloseTo(0, 6);
  });

  it('snaps to the placed lines\' ends', () => {
    expect(snapLines(u)).toEqual({ xs: [100, 110], ys: [50, 55] });
    expect(snapLines({ ...u, hiddenLayers: ['W'] })).toEqual({ xs: [], ys: [] });
  });

  it('sets the scale from two points, keeping the first where it is', () => {
    const a = toPlan(u, 0, 0), b = toPlan(u, 10000, 0); // 10 m apart now
    const c = calibrate(u, a, b, 20);
    expect(c.scale).toBeCloseTo(0.002, 9);
    expect(toPlan(c, 0, 0)).toEqual(a);
    expect(toPlan(c, 10000, 0).x).toBeCloseTo(120, 9);
  });

  it('turns about a point, centres on a target, and works out a PDF page\'s scale', () => {
    const t = rotateAbout(u, { x: 100, y: 50 }, 90);
    expect(t.rotation).toBe(90);
    expect(toPlan(t, 0, 0)).toEqual({ x: 100, y: 50 });
    const c = centreOn(u, linesBounds(u.lines!), { x: 0, y: 0 });
    expect(toPlan(c, 5000, 2500).x).toBeCloseTo(0, 9);
    // 1:100 at one pixel per point: a point is 1/72 inch on paper, 100 times that on the ground
    expect(pdfMetresPerPixel(100, 1)).toBeCloseTo(0.0352778, 6);
  });

  it('reads a PDF\'s scale from its title block, for the page it\'s on', () => {
    const a3: [number, number] = [420, 297], a1: [number, number] = [841, 594];
    expect(sheetName(a3)).toBe('A3 landscape');
    expect(sheetName([300, 400])).toBeUndefined();
    // an A1 drawing at 1:100 saved as A3 is 1:200 on the page
    expect(scaleFromText('Drawing title  Scale 1:100 @ A1  Rev P01', a3)?.paperScale).toBe(200);
    expect(scaleFromText('1 : 100 @ A1', a1)?.paperScale).toBe(100);
    expect(scaleFromText('SCALE 1:200 at A3', a3)?.paperScale).toBe(200);
    expect(scaleFromText('Scale 1:50', a3)?.paperScale).toBe(50);
    expect(scaleFromText('1:100 @ A1 and 1:500 @ A1', a3)).toBeUndefined(); // two scales: no guess
    expect(scaleFromText('Ground floor plan', a3)).toBeUndefined();
    // the page size back from a placed PDF page
    const mm = pageMillimetres({ px: [4000, 2829], paperScale: 200, scale: pdfMetresPerPixel(200, 4000 / (420 / 25.4 * 72)) })!;
    expect(mm[0]).toBeCloseTo(420, 1);
  });

  it('is saved in the project file, on one line, and read back', () => {
    const p = { ...createProject('T'), underlays: [u] };
    const text = serializeProject(p);
    expect(text.split('\n').filter((l) => l.includes('"underlays"'))).toHaveLength(1);
    expect(parseProject(text).underlays).toEqual([u]);
    expect(checkUnderlays([{ ...u, scale: -1 }])).toBeUndefined();
  });
});
