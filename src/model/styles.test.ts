import { describe, expect, it } from 'vitest';
import { bounds, polygonArea, rectangle } from './blockplan';
import { checkStyles, drawingStyle, filletOutline, outlineColour } from './styles';

describe('drawing styles', () => {
  it('rounds a footprint\'s corners, inside corners too, within the outline\'s extent', () => {
    const sq = rectangle(20, 10);
    const r = filletOutline(sq, 2, 6);
    expect(r).toHaveLength(4 * 7);
    expect(bounds(r)).toEqual({ x: 0, y: 0, w: 20, h: 10 });
    expect(Math.abs(polygonArea(r) - (200 - (4 - Math.PI) * 4))).toBeLessThan(0.2); // six straight pieces a corner
    const L = [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 10 }, { x: 10, y: 10 }, { x: 10, y: 20 }, { x: 0, y: 20 }];
    const rl = filletOutline(L, 3);
    expect(polygonArea(rl)).toBeGreaterThan(polygonArea(L) - 4 * 9); // corners shaved, the inside one filled
    expect(filletOutline(sq, 0)).toBe(sq);
    expect(filletOutline(sq, 50).length).toBe(28); // a radius too big for the sides is kept to half of each
  });

  it('fills in defaults, keeps what\'s usable of saved styles, and colours edges', () => {
    expect(drawingStyle(undefined).areas).toBe(true);
    expect(drawingStyle(undefined, 'axon').areas).toBe(false);
    expect(checkStyles({ bubbles: { opacity: 5, outline: 'neon', textScale: 1.5 }, footprint: { radius: 3, line: 'dashed', colour: 'red' } }))
      .toEqual({ bubbles: { opacity: 1, textScale: 1.5 }, footprint: { radius: 3, line: 'dashed' } });
    expect(checkStyles({})).toBeUndefined();
    expect(outlineColour(drawingStyle({ outline: 'shade' }), '#ffffff')).toBe('#9e9e9e');
  });
});
