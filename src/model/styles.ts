import type { DrawingStyle, DrawingStyles, FootprintStyle, Point } from './types';

/**
 * How the drawings look: one style for the bubbles, one for the axon, and the footprint (block plan and the axon's
 * slabs). Saved in the project file, so everyone opening it sees the same drawing. Drawing only: no area changes.
 */

export const DEFAULT_STYLE: Required<DrawingStyle> = {
  outline: 'white', outlineWidth: 1.2, opacity: 0.9, textScale: 1, lineScale: 1, areas: true, background: 'white',
};

export const DEFAULT_FOOTPRINT: Required<Omit<FootprintStyle, 'colour'>> & { colour: string } = {
  radius: 0, line: 'solid', weight: 1.5, colour: '#3c4650', fill: 1, axon: 'show', axonOpacity: 1,
};

/** A drawing's style with its defaults filled in. The axon's labels show no areas unless asked. */
export const drawingStyle = (s?: DrawingStyle, kind: 'bubbles' | 'axon' = 'bubbles'): Required<DrawingStyle> =>
  ({ ...DEFAULT_STYLE, ...(kind === 'axon' ? { areas: false } : {}), ...s });
export const footprintStyle = (s?: FootprintStyle) => ({ ...DEFAULT_FOOTPRINT, ...s });

/** The edge colour for a fill, by the outline setting. */
export function outlineColour(style: Required<DrawingStyle>, fill: string): string {
  if (style.outline === 'dark') return '#10263d';
  if (style.outline === 'shade') return shadeHex(fill, 0.62);
  return '#ffffff';
}

/** A darker #rrggbb. */
export function shadeHex(hex: string, f: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.round(Math.max(0, Math.min(255, v * f))).toString(16).padStart(2, '0');
  return `#${c(n >> 16)}${c((n >> 8) & 255)}${c(n & 255)}`;
}

const num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined);
const pick = <T extends string>(v: unknown, list: readonly T[]) => (list.includes(v as T) ? (v as T) : undefined);
const clean = <T extends object>(o: T): T | undefined => {
  const out = Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
  return Object.keys(out).length ? out : undefined;
};

function checkDrawing(raw: unknown): DrawingStyle | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  return clean<DrawingStyle>({
    outline: pick(r.outline, ['white', 'dark', 'shade', 'none'] as const),
    outlineWidth: num(r.outlineWidth, 0, 6),
    opacity: num(r.opacity, 0.15, 1),
    textScale: num(r.textScale, 0.5, 2.5),
    lineScale: num(r.lineScale, 0.25, 4),
    areas: typeof r.areas === 'boolean' ? r.areas : undefined,
    background: pick(r.background, ['white', 'transparent'] as const),
  });
}

function checkFootprint(raw: unknown): FootprintStyle | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  return clean<FootprintStyle>({
    radius: num(r.radius, 0, 100),
    line: pick(r.line, ['solid', 'dashed', 'none'] as const),
    weight: num(r.weight, 0.25, 8),
    colour: typeof r.colour === 'string' && /^#[0-9a-f]{6}$/i.test(r.colour) ? r.colour : undefined,
    fill: num(r.fill, 0, 1),
    axon: pick(r.axon, ['show', 'hide'] as const),
    axonOpacity: num(r.axonOpacity, 0.1, 1),
  });
}

/** Keeps what's usable of saved styles. */
export function checkStyles(raw: unknown): DrawingStyles | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  return clean<DrawingStyles>({ bubbles: checkDrawing(r.bubbles), axon: checkDrawing(r.axon), footprint: checkFootprint(r.footprint) });
}

/**
 * An outline with its corners rounded to radius r (each corner's radius kept within half of each side next to it),
 * `seg` straight pieces per corner. Works on inside corners too. Drawing only.
 */
export function filletOutline(pts: Point[], r: number, seg = 6): Point[] {
  if (r <= 0 || pts.length < 3) return pts;
  const out: Point[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[(i - 1 + n) % n], c = pts[i], q = pts[(i + 1) % n];
    const a = { x: p.x - c.x, y: p.y - c.y }, b = { x: q.x - c.x, y: q.y - c.y };
    const la = Math.hypot(a.x, a.y), lb = Math.hypot(b.x, b.y);
    if (la < 1e-9 || lb < 1e-9) { out.push(c); continue; }
    const ua = { x: a.x / la, y: a.y / la }, ub = { x: b.x / lb, y: b.y / lb };
    const cos = Math.max(-1, Math.min(1, ua.x * ub.x + ua.y * ub.y));
    const angle = Math.acos(cos); // between the two sides
    if (angle < 1e-3 || Math.PI - angle < 1e-3) { out.push(c); continue; } // straight on, or folded back
    // distance along each side to where the arc starts, kept within half of each side
    let t = r / Math.tan(angle / 2);
    t = Math.min(t, la / 2, lb / 2);
    const rr = t * Math.tan(angle / 2);
    const s = { x: c.x + ua.x * t, y: c.y + ua.y * t }, e = { x: c.x + ub.x * t, y: c.y + ub.y * t };
    const bis = { x: ua.x + ub.x, y: ua.y + ub.y };
    const bl = Math.hypot(bis.x, bis.y);
    const d = rr / Math.sin(angle / 2);
    const o = { x: c.x + (bis.x / bl) * d, y: c.y + (bis.y / bl) * d };
    const a0 = Math.atan2(s.y - o.y, s.x - o.x), a1 = Math.atan2(e.y - o.y, e.x - o.x);
    let sweep = a1 - a0;
    while (sweep > Math.PI) sweep -= 2 * Math.PI;
    while (sweep < -Math.PI) sweep += 2 * Math.PI;
    for (let k = 0; k <= seg; k++) {
      const ang = a0 + (sweep * k) / seg;
      out.push({ x: o.x + rr * Math.cos(ang), y: o.y + rr * Math.sin(ang) });
    }
  }
  return out;
}
