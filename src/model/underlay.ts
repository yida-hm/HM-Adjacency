import type { Point, Underlay } from './types';

/**
 * Underlays on the block plan: placing a drawing (scale, rotation, where its origin goes), the lines and corners
 * blocks snap to, and setting its scale from two points a known distance apart.
 */

/** A drawing point (units or pixels, y up) to plan metres. */
export function toPlan(u: Pick<Underlay, 'scale' | 'x' | 'y' | 'rotation'>, px: number, py: number): Point {
  const a = (u.rotation * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const x = px * u.scale, y = py * u.scale;
  return { x: u.x + c * x - s * y, y: u.y + s * x + c * y };
}

/** Plan metres back to a drawing point. */
export function fromPlan(u: Pick<Underlay, 'scale' | 'x' | 'y' | 'rotation'>, p: Point): Point {
  const a = (u.rotation * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const dx = p.x - u.x, dy = p.y - u.y;
  return { x: (c * dx + s * dy) / u.scale, y: (-s * dx + c * dy) / u.scale };
}

/** The SVG transform from drawing units (y up) to plan metres, for a group drawn in plan metres. */
export const planTransform = (u: Pick<Underlay, 'scale' | 'x' | 'y' | 'rotation'>) => `translate(${u.x} ${u.y}) rotate(${u.rotation}) scale(${u.scale})`;

/** The visible segments' path, in drawing units (built once per underlay and layer choice). */
export function linesPath(u: Underlay): string {
  const lines = u.lines ?? [];
  const hidden = new Set((u.hiddenLayers ?? []).map((n) => (u.layers ?? []).indexOf(n)));
  const parts: string[] = [];
  const r = (v: number) => Math.round(v * 1000) / 1000;
  for (let i = 0, k = 0; i < lines.length; i += 4, k++) {
    if (hidden.size && hidden.has(u.layerOf?.[k] ?? -1)) continue;
    parts.push(`M${r(lines[i])} ${r(lines[i + 1])}L${r(lines[i + 2])} ${r(lines[i + 3])}`);
  }
  return parts.join('');
}

/**
 * What blocks snap to on a DXF underlay, in plan metres: the x of every upright line and the y of every level one
 * (once the drawing is placed and turned), and every line end's x and y. At most `max` of each, to 1 mm.
 */
export function snapLines(u: Underlay, max = 20000): { xs: number[]; ys: number[] } {
  if (u.kind !== 'dxf' || !u.lines) return { xs: [], ys: [] };
  const lines = u.lines;
  const hidden = new Set((u.hiddenLayers ?? []).map((n) => (u.layers ?? []).indexOf(n)));
  const xs = new Set<number>(), ys = new Set<number>();
  const r = (v: number) => Math.round(v * 1000) / 1000;
  for (let i = 0, k = 0; i < lines.length && xs.size < max && ys.size < max; i += 4, k++) {
    if (hidden.size && hidden.has(u.layerOf?.[k] ?? -1)) continue;
    const a = toPlan(u, lines[i], lines[i + 1]), b = toPlan(u, lines[i + 2], lines[i + 3]);
    xs.add(r(a.x)); xs.add(r(b.x)); ys.add(r(a.y)); ys.add(r(b.y));
  }
  return { xs: [...xs], ys: [...ys] };
}

/**
 * The underlay rescaled so the drawing distance between two plan points becomes `metres`, keeping the first point
 * where it is.
 */
export function calibrate(u: Underlay, a: Point, b: Point, metres: number): Underlay {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  if (d < 1e-9 || !(metres > 0)) return u;
  const f = metres / d;
  // a stays put: x' = a + f (x - a)
  return { ...u, scale: u.scale * f, x: a.x + f * (u.x - a.x), y: a.y + f * (u.y - a.y) };
}

/** The underlay turned about a plan point. */
export function rotateAbout(u: Underlay, centre: Point, degrees: number): Underlay {
  const t = (degrees * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
  const dx = u.x - centre.x, dy = u.y - centre.y;
  return { ...u, rotation: u.rotation + degrees, x: centre.x + c * dx - s * dy, y: centre.y + s * dx + c * dy };
}

/** Where to put a new drawing so its middle is on the footprint's (or the origin). */
export function centreOn(u: Underlay, extent: { x: number; y: number; w: number; h: number }, target: Point): Underlay {
  const mid = toPlan({ ...u, x: 0, y: 0 }, extent.x + extent.w / 2, extent.y + extent.h / 2);
  return { ...u, x: target.x - mid.x, y: target.y - mid.y };
}

/** Metres per pixel for a PDF page rendered at `pxPerPoint`, drawn at 1:paperScale (a PDF point is 1/72 inch). */
export const pdfMetresPerPixel = (paperScale: number, pxPerPoint: number) => (0.0254 / 72) * paperScale / pxPerPoint;

const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);

/** Keeps what's usable of saved underlays. */
export function checkUnderlays(raw: unknown): Underlay[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: Underlay[] = [];
  for (const u of raw as Partial<Underlay>[]) {
    if (!u || typeof u.id !== 'string' || (u.kind !== 'dxf' && u.kind !== 'image')) continue;
    if (!num(u.scale) || !(u.scale! > 0) || !num(u.x) || !num(u.y)) continue;
    const base: Underlay = {
      id: u.id, name: String(u.name ?? 'Underlay'), kind: u.kind, scale: u.scale!, x: u.x!, y: u.y!,
      rotation: num(u.rotation) ? u.rotation! : 0, opacity: num(u.opacity) ? Math.min(1, Math.max(0.05, u.opacity!)) : 0.6,
      levels: Array.isArray(u.levels) ? u.levels.filter((l) => typeof l === 'string') : [], snap: u.snap !== false,
    };
    if (u.onTop) base.onTop = true;
    if (u.unlocked) base.unlocked = true;
    if (num(u.paperScale)) base.paperScale = u.paperScale;
    if (u.kind === 'dxf') {
      if (!Array.isArray(u.lines) || u.lines.length % 4 !== 0) continue;
      base.lines = u.lines.map(Number);
      base.layers = Array.isArray(u.layers) ? u.layers.map(String) : [];
      base.layerOf = Array.isArray(u.layerOf) ? u.layerOf.map(Number) : [];
      if (Array.isArray(u.hiddenLayers)) base.hiddenLayers = u.hiddenLayers.map(String);
    } else {
      if (typeof u.image !== 'string' || !u.image.startsWith('data:image/') || !Array.isArray(u.px)) continue;
      base.image = u.image;
      base.px = [Number(u.px[0]) || 1, Number(u.px[1]) || 1];
    }
    out.push(base);
  }
  return out.length ? out : undefined;
}
