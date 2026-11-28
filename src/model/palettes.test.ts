import { describe, expect, it } from 'vitest';
import { parseProject, serializeProject } from '../io/projectFile';
import { reducer } from '../state/store';
import { applyPalette, colourAt, nextColour, normaliseHex, paletteById, PALETTES } from './palettes';
import { createProject, syncDepartments, touch } from './project';
import type { Space } from './types';

/** CIE L*a*b* from #rrggbb (D65), for measuring how far apart two colours look. */
function lab(hex: string): [number, number, number] {
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047), y = f(r * 0.2126 + g * 0.7152 + b * 0.0722);
  const z = f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const deltaE = (a: string, b: string) => { const p = lab(a), q = lab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };

const space = (department: string, id: string) => ({ id, source: 'manual', name: 'Room', facility: '', department, lineType: 'Room', quantity: 1, areaEach: 10, status: 'new', included: true }) as Space;

describe('palettes', () => {
  it('cover a range: at least eight, each with six or more valid colours', () => {
    expect(PALETTES.length).toBeGreaterThanOrEqual(8);
    expect(new Set(PALETTES.map((p) => p.id)).size).toBe(PALETTES.length);
    for (const p of PALETTES) {
      expect(p.colours.length, p.id).toBeGreaterThanOrEqual(6);
      for (const c of p.colours) expect(c, p.id).toMatch(/^#[0-9A-F]{6}$/);
    }
  });

  it('keep every colour in a palette clearly apart from the others', () => {
    for (const p of PALETTES) {
      for (let i = 0; i < p.colours.length; i++) {
        for (let j = i + 1; j < p.colours.length; j++) {
          expect(deltaE(p.colours[i], p.colours[j]), `${p.id}: ${p.colours[i]} / ${p.colours[j]}`).toBeGreaterThan(12);
        }
      }
    }
  });

  it('keep away from white, so blocks and bubbles show on the white page', () => {
    for (const p of PALETTES) for (const c of p.colours) expect(lab(c)[0], `${p.id} ${c}`).toBeLessThan(93);
  });
});

describe('colourAt and applyPalette', () => {
  it('colour departments in order, coming round lighter then darker when there are more departments than colours', () => {
    const p = paletteById('colour-blind');
    expect(colourAt(p, 0)).toBe('#E69F00');
    expect(colourAt(p, 7)).toBe('#999999');
    const second = colourAt(p, 8), third = colourAt(p, 16);
    expect(lab(second)[0]).toBeGreaterThan(lab('#E69F00')[0]);
    expect(lab(third)[0]).toBeLessThan(lab('#E69F00')[0]);
    const all = Array.from({ length: 24 }, (_, i) => colourAt(p, i));
    expect(new Set(all).size).toBe(24);
  });

  it('recolours every department and keeps their order and keys', () => {
    const depts = [{ key: 'A', colour: '#000000' }, { key: 'B', colour: '#000000' }];
    expect(applyPalette(depts, paletteById('earth'))).toEqual([{ key: 'A', colour: '#B5573A' }, { key: 'B', colour: '#D9A441' }]);
  });

  it('gives a new department the next colour not in use', () => {
    const p = paletteById('standard');
    expect(nextColour(p, ['#4e95cf', '#F2B134'])).toBe('#E4572E');
  });
});

it('reads hex colours typed by hand', () => {
  expect(normaliseHex('#AbC')).toBe('#aabbcc');
  expect(normaliseHex(' 4e95cf ')).toBe('#4e95cf');
  expect(normaliseHex('#4e95cg')).toBeNull();
  expect(normaliseHex('blue')).toBeNull();
});

describe('in a project', () => {
  it('new departments take their colour from the project palette', () => {
    const out = syncDepartments([], [space('Art', '1'), space('Music', '2')], paletteById('greyscale'));
    expect(out.map((d) => d.colour)).toEqual(['#262626', '#474747']);
    const p = touch({ ...createProject(), palette: 'soft', spaces: [space('Art', '1')] });
    expect(p.departments[0].colour).toBe('#8DD3C7');
  });

  it('applying colours from the dialog changes only the departments given and remembers the palette', () => {
    let p = touch({ ...createProject(), spaces: [space('Art', '1'), space('Music', '2')] });
    p = reducer(p, { type: 'setColours', colours: { Music: '#123456' }, palette: 'warm' });
    expect(p.departments.map((d) => d.colour)).toEqual(['#4E95CF', '#123456']);
    expect(p.palette).toBe('warm');
    p = reducer({ ...p, spaces: [...p.spaces, space('Drama', '3')] }, { type: 'rename', name: 'x' });
    expect(p.departments[2].colour).toBe('#8E1B1B'); // the warm palette's first colour, not yet used
  });

  it('saves the palette in the project file and opens it again; an unknown palette or damaged colour is dropped', () => {
    const p = touch({ ...createProject(), palette: 'cool', spaces: [space('Art', '1')] });
    expect(parseProject(serializeProject(p)).palette).toBe('cool');
    const odd = JSON.parse(serializeProject(p));
    odd.palette = 'neon';
    odd.departments = [{ key: 'Art', colour: 'not a colour' }];
    const back = parseProject(JSON.stringify(odd));
    expect(back.palette).toBeUndefined();
    expect(back.departments[0].colour).toBe('#4E95CF');
  });
});
