import { describe, expect, it } from 'vitest';
import { bb103Areas, diningArea, kitchenZone, NET_CATEGORIES, placesFromFE, suggestedGrossing } from './bb103';

const P = (o: Partial<{ nursery: number; primary: number; secondary: number; post16: number }>) =>
  ({ nursery: 0, primary: 0, secondary: 0, post16: 0, ...o });

// Worked checks from the research note (section 2.6), which match DfE's own coded values.
describe('bb103Areas', () => {
  it('2FE primary (420 places)', () => {
    const a = bb103Areas('primary', P({ primary: 420 }));
    expect(a.net.min).toBeCloseTo(1458);
    expect(a.gross.min).toBeCloseTo(2072);
    expect(a.net.max).toBeCloseTo(1577);
    expect(a.gross.max).toBeCloseTo(2290);
    // Category minima: 840, 226, 52, 114, 83, float 143 (total 1458).
    expect(NET_CATEGORIES.map((c) => Math.round(a.categories[c].min))).toEqual([840, 226, 52, 114, 83]);
    expect(a.floatMin).toBeCloseTo(143);
  });

  it('2FE primary with 52 nursery places', () => {
    const a = bb103Areas('primary', P({ primary: 420, nursery: 52 }));
    expect(a.net.min).toBeCloseTo(1608.8);
    expect(a.gross.min).toBeCloseTo(2285.2);
    expect(a.net.max).toBeCloseTo(1738.2);
    expect(a.gross.max).toBeCloseTo(2524);
  });

  it('5FE 11–16 (750 places)', () => {
    const a = bb103Areas('secondary', P({ secondary: 750 }));
    expect([a.net.min, a.gross.min, a.net.max, a.gross.max]).toEqual([4125, 5775, 4550, 6595]);
  });

  it('5FE with 188 post-16 places', () => {
    const a = bb103Areas('secondary', P({ secondary: 750, post16: 188 }));
    expect(a.net.min).toBeCloseTo(5315);
    expect(a.gross.min).toBeCloseTo(7441);
    expect(a.net.max).toBeCloseTo(5865.2);
    expect(a.gross.max).toBeCloseTo(8500.8);
  });

  it('category minima plus the float make the minimum net area', () => {
    for (const a of [bb103Areas('primary', P({ primary: 630, nursery: 52 })), bb103Areas('secondary', P({ secondary: 900, post16: 225 }))]) {
      const sum = NET_CATEGORIES.reduce((s, c) => s + a.categories[c].min, 0) + a.floatMin;
      expect(sum).toBeCloseTo(a.net.min);
    }
  });
});

describe('placesFromFE', () => {
  it('converts forms of entry as DfE models do', () => {
    expect(placesFromFE('primary', 2, true)).toEqual(P({ primary: 420, nursery: 52 }));
    expect(placesFromFE('primary', 1, true)).toEqual(P({ primary: 210, nursery: 26 }));
    expect(placesFromFE('secondary', 5, true)).toEqual(P({ secondary: 750, post16: 188 }));
    expect(placesFromFE('secondary', 6, true)).toEqual(P({ secondary: 900, post16: 225 }));
    expect(placesFromFE('secondary', 6, false)).toEqual(P({ secondary: 900 }));
    expect(placesFromFE('secondary', 3, true).post16).toBe(113);
    expect(placesFromFE('secondary', 7, true).post16).toBe(263);
  });
});

describe('kitchen, dining and grossing', () => {
  it('sizes the kitchen suite by catering type', () => {
    expect(kitchenZone('full', 1000)).toEqual({ min: 110, max: 145 });
    expect(kitchenZone('cook-chill', 1000)).toEqual({ min: 75, max: 145 });
  });
  it('sizes dining at 0.9 m² per cover', () => {
    expect(diningArea(900, 3)).toBeCloseTo(270);
    expect(diningArea(901, 3)).toBeCloseTo(270.9);
  });
  it('suggests 1.40 only for single-storey cook-chill primaries', () => {
    expect(suggestedGrossing('primary', true, 'cook-chill')).toBe(1.4);
    expect(suggestedGrossing('primary', true, 'full')).toBe(1.45);
    expect(suggestedGrossing('secondary', true, 'cook-chill')).toBe(1.45);
  });
});
