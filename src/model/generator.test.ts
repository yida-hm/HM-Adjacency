import { describe, expect, it } from 'vitest';
import { bb103Areas, placesFromFE } from './bb103';
import { generate, nearestModel, type GeneratorInputs } from './generator';

const inputs = (o: Partial<GeneratorInputs> = {}): GeneratorInputs => ({
  phase: 'primary', places: placesFromFE('primary', 2, true), singleStorey: false, catering: 'full', sittings: 2, fillToMid: true, ...o,
});

describe('nearestModel', () => {
  it('picks the DfE model of the right typology and size', () => {
    expect(nearestModel(inputs()).id).toBe('2FE_Primary and Nursery');
    expect(nearestModel(inputs({ places: placesFromFE('primary', 2, false) })).id).toBe('2FE_Primary');
    expect(nearestModel(inputs({ phase: 'secondary', places: placesFromFE('secondary', 6, true) })).id).toBe('6FE_Secondary with Post-16');
    // DfE's 3FE and 4FE 11–16 models are empty in this version of the workbook, so 4FE falls back to 5FE.
    expect(nearestModel(inputs({ phase: 'secondary', places: placesFromFE('secondary', 4, false) })).id).toBe('5FE_Secondary');
  });
});

describe('generate', () => {
  it('fills every net category to the middle of its BB103 range', () => {
    const r = generate(inputs());
    for (const row of r.rows) {
      const total = r.spaces.filter((s) => s.bb103Category === row.category).reduce((a, s) => a + s.quantity * s.areaEach, 0);
      expect(total).toBeGreaterThanOrEqual(Math.min(row.rooms, row.target) - 1);
      if (row.balance > 0) expect(Math.abs(total - row.target)).toBeLessThanOrEqual(1);
    }
    const a = bb103Areas('primary', inputs().places);
    expect(r.netTotal).toBeGreaterThanOrEqual(a.net.min);
    expect(r.spaces.every((s) => s.source === 'bb103' && s.id.startsWith('BB-'))).toBe(true);
    expect(new Set(r.spaces.map((s) => s.id)).size).toBe(r.spaces.length);
  });

  it('leaves the balance lines out when asked', () => {
    const r = generate(inputs({ fillToMid: false }));
    expect(r.spaces.some((s) => s.department === 'Unallocated')).toBe(false);
    expect(r.rows.every((row) => row.balance === 0)).toBe(true);
  });

  it('scales classrooms to the number of places', () => {
    const classrooms = (fe: number) => generate(inputs({ places: placesFromFE('primary', fe, false) }))
      .spaces.filter((s) => s.department === 'Primary classrooms' && s.bb103Category === 'Basic teaching')
      .reduce((n, s) => n + s.quantity, 0);
    expect(classrooms(2)).toBeGreaterThan(classrooms(1));
    // 2.5FE has no DfE model: it is built from the nearest one and its classrooms scaled.
    expect(classrooms(2.5)).toBeGreaterThan(classrooms(2));
  });

  it('keeps toilets and kitchens for the diagrams, and leaves out circulation and plant', () => {
    const r = generate(inputs({ phase: 'secondary', places: placesFromFE('secondary', 6, true) }));
    const names = r.spaces.map((s) => s.name.toLowerCase());
    expect(names.some((n) => n.includes('kitchen'))).toBe(true);
    expect(r.spaces.some((s) => s.department === 'Toilets and changing')).toBe(true);
    expect(names.some((n) => /corridor|stair|lift|partition|service spine/.test(n))).toBe(false);
    expect(r.nonNetTotal).toBeGreaterThan(0);
  });

  it('sizes the secondary dining room by lunch sittings and the kitchen by catering', () => {
    const base = { phase: 'secondary' as const, places: placesFromFE('secondary', 6, true) };
    const dining = (sittings: number) => generate(inputs({ ...base, sittings })).spaces.find((s) => s.name === 'Secondary Dining')!.areaEach;
    expect(dining(2)).toBeGreaterThan(dining(3));
    const kitchen = (catering: 'full' | 'cook-chill') => generate(inputs({ ...base, catering })).spaces.find((s) => /kitchen$/i.test(s.name) && s.bb103Category === 'Non-net')!.areaEach;
    expect(kitchen('full')).toBeGreaterThan(kitchen('cook-chill'));
  });

  it('suggests a grossing factor', () => {
    expect(generate(inputs()).grossingFactor).toBe(1.45);
    expect(generate(inputs({ singleStorey: true, catering: 'cook-chill' })).grossingFactor).toBe(1.4);
  });
});
