/**
 * Reads the lines of a DXF drawing (AutoCAD or a Revit "Export → CAD formats → DXF") for an underlay: LINE,
 * LWPOLYLINE and POLYLINE (arcs from bulges included), ARC, CIRCLE, ELLIPSE, SPLINE (through its points), and
 * INSERTs of blocks, nested, with their position, scale, rotation and arrays. Text, hatches and dimensions are left
 * out. Everything is read in the browser; nothing is sent anywhere.
 */

export interface DxfLines {
  /** Segments as x1, y1, x2, y2, … in drawing units. */
  lines: number[];
  /** Layer of each segment, an index into `layers`. */
  layerOf: number[];
  layers: string[];
  /** Metres per drawing unit, from $INSUNITS, or undefined when the drawing doesn't say. */
  unitsToMetres?: number;
  /** The drawing stopped being read at the segment limit. */
  truncated: boolean;
}

const MAX_SEGMENTS = 400_000;
const UNITS: Record<number, number> = { 1: 0.0254, 2: 0.3048, 4: 0.001, 5: 0.01, 6: 1, 14: 0.1 };

type Pair = [number, string];
type Entity = { type: string; pairs: Pair[] };
type Xf = [number, number, number, number, number, number]; // a b c d e f: x' = a x + c y + e, y' = b x + d y + f

const apply = (m: Xf, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const mul = (m: Xf, n: Xf): Xf => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const ID: Xf = [1, 0, 0, 1, 0, 0];

function pairsOf(text: string): Pair[] {
  const rows = text.split(/\r?\n/);
  const out: Pair[] = [];
  for (let i = 0; i + 1 < rows.length; i += 2) {
    const code = parseInt(rows[i].trim(), 10);
    if (Number.isNaN(code)) { i -= 1; continue; } // stray line: realign
    out.push([code, rows[i + 1].trim()]);
  }
  return out;
}

/** Splits a run of pairs into entities (each starts at a code 0). */
function entitiesOf(pairs: Pair[], from: number, to: number): Entity[] {
  const out: Entity[] = [];
  let cur: Entity | null = null;
  for (let i = from; i < to; i++) {
    const [c, v] = pairs[i];
    if (c === 0) { cur = { type: v, pairs: [] }; out.push(cur); } else cur?.pairs.push([c, v]);
  }
  return out;
}

const num = (e: Entity, code: number, dflt = 0) => { const p = e.pairs.find((x) => x[0] === code); return p ? Number(p[1]) || 0 : dflt; };
const str = (e: Entity, code: number) => e.pairs.find((x) => x[0] === code)?.[1] ?? '';
const all = (e: Entity, code: number) => e.pairs.filter((x) => x[0] === code).map((x) => Number(x[1]) || 0);

export function readDxf(text: string): DxfLines {
  if (!/^\s*0\s*\r?\n\s*SECTION/i.test(text.slice(0, 200))) {
    throw new Error(/^AC10\d\d/.test(text.slice(0, 6))
      ? 'That is a DWG file. Save it as DXF first (in AutoCAD: Save As → DXF; in Revit: Export → CAD formats → DXF).'
      : "That doesn't look like a DXF drawing (an ASCII DXF starts with a SECTION).");
  }
  const pairs = pairsOf(text);
  const sections = new Map<string, [number, number]>();
  for (let i = 0; i < pairs.length; i++) {
    if (pairs[i][0] === 0 && pairs[i][1] === 'SECTION' && pairs[i + 1]?.[0] === 2) {
      const name = pairs[i + 1][1];
      let j = i + 2;
      while (j < pairs.length && !(pairs[j][0] === 0 && pairs[j][1] === 'ENDSEC')) j++;
      sections.set(name, [i + 2, j]);
      i = j;
    }
  }

  let unitsToMetres: number | undefined;
  const header = sections.get('HEADER');
  if (header) {
    for (let i = header[0]; i < header[1]; i++) {
      if (pairs[i][0] === 9 && pairs[i][1] === '$INSUNITS') { unitsToMetres = UNITS[Number(pairs[i + 1]?.[1])]; break; }
    }
  }

  // Blocks: name → base point and entities.
  const blocks = new Map<string, { bx: number; by: number; ents: Entity[] }>();
  const bsec = sections.get('BLOCKS');
  if (bsec) {
    const ents = entitiesOf(pairs, bsec[0], bsec[1]);
    let cur: { name: string; bx: number; by: number; ents: Entity[] } | null = null;
    for (const e of ents) {
      if (e.type === 'BLOCK') cur = { name: str(e, 2), bx: num(e, 10), by: num(e, 20), ents: [] };
      else if (e.type === 'ENDBLK') { if (cur) blocks.set(cur.name, cur); cur = null; } else cur?.ents.push(e);
    }
  }

  const layers: string[] = [];
  const layerIndex = new Map<string, number>();
  const lines: number[] = [];
  const layerOf: number[] = [];
  let truncated = false;
  const layerId = (name: string) => {
    let i = layerIndex.get(name);
    if (i === undefined) { i = layers.length; layers.push(name); layerIndex.set(name, i); }
    return i;
  };
  const seg = (m: Xf, layer: number, x1: number, y1: number, x2: number, y2: number) => {
    if (lines.length / 4 >= MAX_SEGMENTS) { truncated = true; return; }
    const [a, b] = apply(m, x1, y1), [c, d] = apply(m, x2, y2);
    if (![a, b, c, d].every(Number.isFinite)) return;
    lines.push(a, b, c, d);
    layerOf.push(layer);
  };
  const poly = (m: Xf, layer: number, pts: [number, number][], closed: boolean) => {
    for (let i = 0; i + 1 < pts.length; i++) seg(m, layer, ...pts[i], ...pts[i + 1]);
    if (closed && pts.length > 2) seg(m, layer, ...pts[pts.length - 1], ...pts[0]);
  };
  const arcPts = (cx: number, cy: number, r: number, a0: number, a1: number): [number, number][] => {
    let sweep = a1 - a0;
    if (sweep <= 0) sweep += Math.PI * 2;
    const n = Math.max(4, Math.ceil(sweep / (Math.PI / 18)));
    return Array.from({ length: n + 1 }, (_, i) => { const t = a0 + (sweep * i) / n; return [cx + r * Math.cos(t), cy + r * Math.sin(t)]; });
  };
  /** Points from p to q along a bulge (tan of a quarter of the arc's angle; 0 is straight). */
  const bulgePts = (p: [number, number], q: [number, number], bulge: number): [number, number][] => {
    if (Math.abs(bulge) < 1e-9) return [p, q];
    const theta = 4 * Math.atan(bulge);
    const chord = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const r = chord / (2 * Math.sin(Math.abs(theta) / 2));
    const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
    const h = r * Math.cos(theta / 2) * Math.sign(bulge);
    const ux = (q[0] - p[0]) / chord, uy = (q[1] - p[1]) / chord;
    const cx = mx - uy * h, cy = my + ux * h;
    const a0 = Math.atan2(p[1] - cy, p[0] - cx);
    const n = Math.max(2, Math.ceil(Math.abs(theta) / (Math.PI / 18)));
    return Array.from({ length: n + 1 }, (_, i) => { const t = a0 + (theta * i) / n; return [cx + r * Math.cos(t), cy + r * Math.sin(t)]; });
  };

  const draw = (ents: Entity[], m: Xf, parentLayer: string, depth: number) => {
    for (let k = 0; k < ents.length && !truncated; k++) {
      const e = ents[k];
      const own = str(e, 8);
      const layerName = own === '0' || own === '' ? parentLayer : own;
      const layer = layerId(layerName);
      switch (e.type) {
        case 'LINE': seg(m, layer, num(e, 10), num(e, 20), num(e, 11), num(e, 21)); break;
        case 'LWPOLYLINE': {
          // vertices in order: 10, 20, then an optional 42 bulge for the segment that starts there
          const vs: { x: number; y: number; b: number }[] = [];
          for (const [c, v] of e.pairs) {
            if (c === 10) vs.push({ x: Number(v) || 0, y: 0, b: 0 });
            else if (c === 20 && vs.length) vs[vs.length - 1].y = Number(v) || 0;
            else if (c === 42 && vs.length) vs[vs.length - 1].b = Number(v) || 0;
          }
          const closed = (num(e, 70) & 1) === 1;
          const pts: [number, number][] = [];
          for (let i = 0; i < vs.length; i++) {
            const nxt = vs[i + 1] ?? (closed ? vs[0] : undefined);
            if (!nxt) { pts.push([vs[i].x, vs[i].y]); break; }
            const piece = bulgePts([vs[i].x, vs[i].y], [nxt.x, nxt.y], vs[i].b);
            pts.push(...piece.slice(0, -1));
            if (i === vs.length - 1) pts.push(piece[piece.length - 1]);
          }
          poly(m, layer, pts, false);
          break;
        }
        case 'POLYLINE': {
          const closed = (num(e, 70) & 1) === 1;
          const vs: { x: number; y: number; b: number }[] = [];
          while (ents[k + 1]?.type === 'VERTEX') { k++; vs.push({ x: num(ents[k], 10), y: num(ents[k], 20), b: num(ents[k], 42) }); }
          if (ents[k + 1]?.type === 'SEQEND') k++;
          const pts: [number, number][] = [];
          for (let i = 0; i < vs.length; i++) {
            const nxt = vs[i + 1] ?? (closed ? vs[0] : undefined);
            if (!nxt) { pts.push([vs[i].x, vs[i].y]); break; }
            const piece = bulgePts([vs[i].x, vs[i].y], [nxt.x, nxt.y], vs[i].b);
            pts.push(...piece.slice(0, -1));
            if (i === vs.length - 1) pts.push(piece[piece.length - 1]);
          }
          poly(m, layer, pts, false);
          break;
        }
        case 'ARC': {
          const r = num(e, 40);
          poly(m, layer, arcPts(num(e, 10), num(e, 20), r, (num(e, 50) * Math.PI) / 180, (num(e, 51) * Math.PI) / 180), false);
          break;
        }
        case 'CIRCLE': poly(m, layer, arcPts(num(e, 10), num(e, 20), num(e, 40), 0, Math.PI * 2), false); break;
        case 'ELLIPSE': {
          const cx = num(e, 10), cy = num(e, 20), ax = num(e, 11), ay = num(e, 21), ratio = num(e, 40, 1);
          const t0 = num(e, 41, 0);
          let t1 = num(e, 42, Math.PI * 2);
          if (t1 <= t0) t1 += Math.PI * 2;
          const n = Math.max(8, Math.ceil((t1 - t0) / (Math.PI / 18)));
          const pts: [number, number][] = [];
          for (let i = 0; i <= n; i++) {
            const t = t0 + ((t1 - t0) * i) / n;
            pts.push([cx + ax * Math.cos(t) - ay * ratio * Math.sin(t), cy + ay * Math.cos(t) + ax * ratio * Math.sin(t)]);
          }
          poly(m, layer, pts, false);
          break;
        }
        case 'SPLINE': {
          // through its fit points when it has them, else its control points: close enough for an underlay
          const fx = all(e, 11), fy = all(e, 21);
          const cx = all(e, 10), cy = all(e, 20);
          const xs = fx.length > 1 ? fx : cx, ys = fx.length > 1 ? fy : cy;
          poly(m, layer, xs.map((x, i) => [x, ys[i] ?? 0]), (num(e, 70) & 1) === 1);
          break;
        }
        case 'INSERT': {
          const b = blocks.get(str(e, 2));
          if (!b || depth > 8) break;
          const sx = num(e, 41, 1), sy = num(e, 42, 1), rot = (num(e, 50) * Math.PI) / 180;
          const cols = Math.max(1, num(e, 70, 1)), rows = Math.max(1, num(e, 71, 1));
          const dc = num(e, 44), dr = num(e, 45);
          const cos = Math.cos(rot), sin = Math.sin(rot);
          for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
              // block point → minus base → scale → rotate → array offset (rotated) → insertion point
              const ox = c * dc, oy = r * dr;
              const tx = num(e, 10) + cos * ox - sin * oy, ty = num(e, 20) + sin * ox + cos * oy;
              const local: Xf = [cos * sx, sin * sx, -sin * sy, cos * sy, tx, ty];
              const base: Xf = [1, 0, 0, 1, -b.bx, -b.by];
              draw(b.ents, mul(m, mul(local, base)), layerName, depth + 1);
            }
          }
          break;
        }
        default: break;
      }
    }
  };

  const esec = sections.get('ENTITIES');
  if (!esec) throw new Error('That DXF has no ENTITIES section, so there are no lines to show.');
  draw(entitiesOf(pairs, esec[0], esec[1]), ID, '0', 0);
  if (!lines.length) throw new Error('No lines were found in that DXF (text, hatches and dimensions are left out).');
  return { lines, layerOf, layers, unitsToMetres, truncated };
}

/** The extents of a set of segments. */
export function linesBounds(lines: number[]): { x: number; y: number; w: number; h: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < lines.length; i += 2) {
    const x = lines[i], y = lines[i + 1];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return Number.isFinite(x0) ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: 0, y: 0, w: 0, h: 0 };
}
