import type { Department } from './types';

/**
 * Department colour palettes. A palette colours every department in order; one department can then be given any
 * colour (from a palette or custom). Labels are dark text with a white halo, so they read on pale and dark colours
 * alike. Colours within each palette are kept clearly apart (palettes.test.ts measures it).
 */
export interface Palette {
  id: string;
  name: string;
  /** What it's good for, shown under its name. */
  note: string;
  colours: string[];
}

export const PALETTES: Palette[] = [
  {
    id: 'standard', name: 'Standard', note: 'Clear, even colours. The default.',
    colours: ['#4E95CF', '#E4572E', '#F2B134', '#6BAA4B', '#7B5EA7', '#E07BB0', '#2BA39B', '#B5452F', '#8C9A3C', '#3D5A80', '#D98E04', '#9C6644'],
  },
  {
    id: 'bright', name: 'Bright', note: 'Strong, saturated colours that stand well apart.',
    colours: ['#E6194B', '#3CB44B', '#FFE119', '#4363D8', '#F58231', '#911EB4', '#42D4F4', '#F032E6', '#BFEF45', '#469990', '#9A6324', '#800000'],
  },
  {
    id: 'soft', name: 'Soft', note: 'Pastels, for lighter diagrams in client workshops.',
    colours: ['#8DD3C7', '#F6E58D', '#BEBADA', '#FB8072', '#80B1D3', '#FDB462', '#B3DE69', '#FCCDE5', '#C9C9C9', '#BC80BD', '#CCEBC5', '#F7C6A3'],
  },
  {
    id: 'muted', name: 'Muted', note: 'Quieter tones (Paul Tol’s muted scheme).',
    colours: ['#CC6677', '#332288', '#DDCC77', '#117733', '#88CCEE', '#882255', '#44AA99', '#999933', '#AA4499', '#6699CC', '#DDDDDD'],
  },
  {
    id: 'colour-blind', name: 'Colour-blind safe', note: 'Okabe–Ito: told apart with the common kinds of colour blindness. 8 colours.',
    colours: ['#E69F00', '#56B4E9', '#009E73', '#F0E442', '#0072B2', '#D55E00', '#CC79A7', '#999999'],
  },
  {
    id: 'earth', name: 'Earth', note: 'Terracotta, ochre, olive, sage, slate and stone.',
    colours: ['#B5573A', '#D9A441', '#7A8B3E', '#A9BC8A', '#4F6F52', '#5B7A99', '#BFB49F', '#8B5E3C', '#3F7F7A', '#7D5A6E', '#E5CFA3', '#4A4E52'],
  },
  {
    id: 'warm', name: 'Warm', note: 'Reds, oranges, yellows and browns.',
    colours: ['#8E1B1B', '#D64933', '#F08A4B', '#F6C343', '#B5651D', '#E8A0A0', '#6B3A2A', '#C9A227', '#F4D8B0', '#A33B5C', '#D97706', '#7F6A3B'],
  },
  {
    id: 'cool', name: 'Cool', note: 'Blues, teals, greens and purples.',
    colours: ['#1F4E79', '#2E86C1', '#85C1E9', '#117A65', '#48C9B0', '#2E8B57', '#A3D9A5', '#5B2C6F', '#A569BD', '#3949AB', '#90A4AE', '#00ACC1'],
  },
  {
    id: 'greyscale', name: 'Greyscale', note: 'For printing in black and white, or grey everything and colour the departments you’re discussing. 6 greys.',
    colours: ['#262626', '#474747', '#696969', '#8C8C8C', '#ADADAD', '#CFCFCF'],
  },
];

export const DEFAULT_PALETTE = PALETTES[0];

export function paletteById(id: string | undefined): Palette {
  return PALETTES.find((p) => p.id === id) ?? DEFAULT_PALETTE;
}

/** "#abc", "abc", "#AABBCC" or "aabbcc" -> "#aabbcc"; anything else -> null. */
export function normaliseHex(text: string): string | null {
  const t = text.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(t)) return `#${[...t].map((c) => c + c).join('')}`.toLowerCase();
  if (/^[0-9a-f]{6}$/i.test(t)) return `#${t}`.toLowerCase();
  return null;
}

function mix(hex: string, towards: number, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.round(v + (towards - v) * f).toString(16).padStart(2, '0');
  return `#${c(n >> 16)}${c((n >> 8) & 255)}${c(n & 255)}`.toUpperCase();
}

/**
 * The colour for the i-th department. Past the end of the palette the colours come round again, lighter the
 * second time and darker the third, so more departments than colours stay told apart.
 */
export function colourAt(palette: Palette, i: number): string {
  const n = palette.colours.length;
  const base = palette.colours[i % n];
  const round = Math.floor(i / n) % 3;
  return round === 0 ? base : round === 1 ? mix(base, 255, 0.45) : mix(base, 0, 0.35);
}

/** The next palette colour not already used by a department (for a department that has just appeared). */
export function nextColour(palette: Palette, taken: Iterable<string>): string {
  const used = new Set([...taken].map((c) => c.toLowerCase()));
  const limit = palette.colours.length * 3;
  for (let i = 0; i < limit; i++) {
    const c = colourAt(palette, i);
    if (!used.has(c.toLowerCase())) return c;
  }
  return colourAt(palette, used.size);
}

/** Every department coloured from the palette, in the order they're listed. */
export function applyPalette(departments: Department[], palette: Palette): Department[] {
  return departments.map((d, i) => ({ ...d, colour: colourAt(palette, i) }));
}
