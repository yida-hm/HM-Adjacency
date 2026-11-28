/**
 * BB103 "Area guidelines for mainstream schools" (DfE, June 2014) area formulas.
 * Every area is `base + rate × places`, with a minimum and a maximum per category (a "zone").
 * Sources and page references: docs/research/dfe-school-areas-and-adjacencies.md, sections 2.4–2.7.
 */

export interface Places {
  /** Nursery (3–4 year old) places. */
  nursery: number;
  /** Reception–Year 6 places. */
  primary: number;
  /** Years 7–11 places. */
  secondary: number;
  /** Post-16 places. */
  post16: number;
}

export const NET_CATEGORIES = [
  'Basic teaching',
  'Halls and dining',
  'Learning resources',
  'Staff and administration',
  'Storage',
] as const;
export type NetCategory = (typeof NET_CATEGORIES)[number];

export interface Zone { min: number; max: number }

export interface Bb103Areas {
  categories: Record<NetCategory, Zone>;
  /** BB103's "float": net area not tied to a category (minimum only; BB103 gives no maximum). */
  floatMin: number;
  net: Zone;
  gross: Zone;
}

type Line = [base: number, rate: number];
const at = ([b, r]: Line, n: number) => b + r * n;
const zone = (min: Line, max: Line, n: number): Zone => ({ min: at(min, n), max: at(max, n) });

/** Primary, [S1] Fig. 3 p. 9 and Annex A p. 43. Nursery places: 2.3 m² basic teaching each, no hall/dining/PE. */
function primary(np: number, nn: number): Bb103Areas {
  const n = np + nn;
  return {
    categories: {
      'Basic teaching': { min: 2.0 * np + 2.3 * nn, max: 30 + 2.2 * np + 2.3 * nn },
      'Halls and dining': zone([100, 0.3], [125, 0.35], np),
      'Learning resources': zone([10, 0.1], [30, 0.2], n),
      'Staff and administration': zone([30, 0.2], [50, 0.3], n),
      Storage: zone([20, 0.15], [40, 0.25], n),
    },
    floatMin: at([80, 0.15], n),
    net: zone([240, 2.9], [275, 3.1], n),
    gross: zone([350, 4.1], [400, 4.5], n),
  };
}

/** Secondary 11–16, [S1] Fig. 4 p. 10. */
function secondary(ns: number): Bb103Areas {
  return {
    categories: {
      'Basic teaching': zone([0, 2.9], [150, 3.3], ns),
      'Halls and dining': zone([300, 0.6], [600, 0.7], ns),
      'Learning resources': zone([75, 0.15], [125, 0.25], ns),
      'Staff and administration': zone([100, 0.2], [175, 0.35], ns),
      Storage: zone([125, 0.25], [200, 0.4], ns),
    },
    floatMin: at([150, 0.4], ns),
    net: zone([750, 4.5], [875, 4.9], ns),
    gross: zone([1050, 6.3], [1270, 7.1], ns),
  };
}

/** Post-16 increment, added to the 11–16 figures, [S1] Fig. 5 p. 11. */
function post16(n6: number): Bb103Areas {
  return {
    categories: {
      'Basic teaching': zone([0, 3.2], [150, 3.5], n6),
      'Halls and dining': zone([75, 0.6], [125, 0.8], n6),
      'Learning resources': zone([50, 0.4], [75, 0.5], n6),
      'Staff and administration': zone([0, 0.2], [25, 0.3], n6),
      Storage: zone([25, 0.3], [50, 0.4], n6),
    },
    floatMin: at([100, 0.3], n6),
    net: zone([250, 5], [300, 5.4], n6),
    gross: zone([350, 7], [430, 7.85], n6),
  };
}

function add(a: Bb103Areas, b: Bb103Areas): Bb103Areas {
  const sum = (x: Zone, y: Zone): Zone => ({ min: x.min + y.min, max: x.max + y.max });
  const categories = {} as Record<NetCategory, Zone>;
  for (const c of NET_CATEGORIES) categories[c] = sum(a.categories[c], b.categories[c]);
  return { categories, floatMin: a.floatMin + b.floatMin, net: sum(a.net, b.net), gross: sum(a.gross, b.gross) };
}

export type Phase = 'primary' | 'secondary';

/** BB103 zones for a primary school (with optional nursery) or a secondary school (with optional post-16). */
export function bb103Areas(phase: Phase, p: Places): Bb103Areas {
  if (phase === 'primary') return primary(p.primary, p.nursery);
  const s = secondary(p.secondary);
  return p.post16 > 0 ? add(s, post16(p.post16)) : s;
}

export const mid = (z: Zone) => (z.min + z.max) / 2;

/**
 * Kitchen suite, [S1] Fig. 14 p. 24: maximum 45 + 0.1N; minimum 30 + 0.08N for a full-service kitchen,
 * 15 + 0.06N for cook-chill and similar. N = pupils dining on site.
 */
export function kitchenZone(catering: 'full' | 'cook-chill', diners: number): Zone {
  const min = catering === 'full' ? 30 + 0.08 * diners : 15 + 0.06 * diners;
  return { min, max: 45 + 0.1 * diners };
}

/** Dining, [S1] pp. 23–24: 0.9 m² per cover; covers = pupils eating on site ÷ sittings. */
export function diningArea(diners: number, sittings: number): number {
  return 0.9 * Math.ceil(diners / Math.max(1, sittings));
}

/**
 * Forms of entry to places, as DfE's 2026 models do ([S6] D_DataModels rows 3–19):
 * 30 per class per year group; 7 year groups primary (R–Y6), 5 secondary (Y7–11);
 * nursery 26 places up to 1.5FE and 52 from 2FE; post-16 is Y12 + Y13 at FE × 30 × 0.625 each, rounded as a
 * total (3FE 113, 5FE 188, 6FE 225, 7FE 263, matching the DfE models).
 */
export function placesFromFE(phase: Phase, fe: number, withNurseryOrPost16: boolean): Places {
  if (phase === 'primary') {
    return { nursery: withNurseryOrPost16 ? (fe >= 2 ? 52 : 26) : 0, primary: Math.round(fe * 210), secondary: 0, post16: 0 };
  }
  return { nursery: 0, primary: 0, secondary: Math.round(fe * 150), post16: withNurseryOrPost16 ? Math.round(fe * 30 * 0.625 * 2) : 0 };
}

/**
 * Default net-to-gross factor (research note section 3.3): 1.45 for both phases, the BB103 upper bound for new build.
 * BB103 allows 1.40 for a single-storey primary school without a full-service kitchen ([S1] p. 6).
 */
export function suggestedGrossing(phase: Phase, singleStorey: boolean, catering: 'full' | 'cook-chill'): number {
  return phase === 'primary' && singleStorey && catering === 'cook-chill' ? 1.4 : 1.45;
}
