import { forceCollide, forceSimulation, forceX, forceY, type Force, type Simulation, type SimulationNodeDatum } from 'd3-force';
import { deptRef, isDeptRef, ordered, refId, spaceIndex, spaceRef } from './adjacency';
import { deptKey, lineArea, splitDeptKey } from './project';
import type { Adjacency, BubbleLayout, EndRef, Project, Rating, Space } from './types';

/**
 * The bubble diagram (stage 3, design decisions Q4, Q6, Q13).
 * Bubbles are to scale: a bubble's area is its net area and positions are in metres. Department bubbles open up
 * into their spaces. Essential links pull bubbles together, Avoid links push them apart, and a dragged bubble is
 * pinned. Broken rules are shown (red, amber), never scored or optimised.
 */

/** An Essential pair further apart than this, edge to edge in metres, is drawn red. */
export const ESSENTIAL_MAX_GAP = 3;
/** An Avoid pair closer than this, edge to edge in metres, is drawn amber. */
export const AVOID_MIN_GAP = 6;

/** Collision padding on each bubble: bubbles that touch sit 1 m apart. */
const PAD = 0.5;
/** The gap each rating pulls towards (for Avoid, pushes out to). */
const TARGET_GAP: Record<Rating, number> = { E: 1, D: 3, A: 12 };
const STRENGTH: Record<Rating, number> = { E: 1, D: 0.15, A: 1.5 };
/** Space between an opened department's spaces and the outline drawn round them. */
export const HULL_PAD = 1.5;

/** Radius of a bubble of this area (m²), in metres. */
export const radiusFor = (area: number) => Math.sqrt(Math.max(area, 1) / Math.PI);

export interface BubbleNode extends SimulationNodeDatum {
  /** "d:<department>" for a department bubble, "s:<space id>" for a space of an opened department. */
  id: EndRef;
  kind: 'dept' | 'space';
  dept: string;
  label: string;
  facility: string;
  area: number;
  r: number;
  colour: string;
  existing: boolean;
  pinned: boolean;
  x: number;
  y: number;
}

/** What a link joins: a department bubble, an opened department (all its spaces), or one space. */
export interface Shape {
  id: EndRef;
  nodes: BubbleNode[];
  /** An opened department. */
  group: boolean;
  area: number;
}

export interface BubbleLink {
  /** "a|b", the two shape ids in stored order. */
  key: string;
  a: EndRef;
  b: EndRef;
  rating: Rating;
  /** The matrix entries behind the link. */
  entries: Adjacency[];
  /** Some entries are Avoid and some positive. The positive one wins, as in the matrix roll-up. */
  mixed: boolean;
}

export interface BubbleGraph {
  nodes: BubbleNode[];
  shapes: Map<EndRef, Shape>;
  links: BubbleLink[];
  /** Bubbles that had no saved position. */
  unplaced: number;
  /** Fingerprint of the bubbles and links (see BubbleLayout.sig). */
  sig: string;
}

export function spaceLabel(s: Space): string {
  return `${s.source === 'revit' && s.roomNumber ? `${s.roomNumber} ` : ''}${s.name || 'Unnamed space'}${s.quantity > 1 ? ` ×${s.quantity}` : ''}`;
}

/**
 * The bubbles and links for a project: one bubble per department, or one per space line for opened departments.
 * Positions come from the saved layout; bubbles without one are placed in a sunflower pattern for the
 * simulation to sort out.
 */
export function buildGraph(project: Project, layout = project.bubbles): BubbleGraph {
  const open = new Set(layout?.expanded ?? []);
  const saved = layout?.positions ?? {};
  const nodes: BubbleNode[] = [];
  const shapes = new Map<EndRef, Shape>();
  const depts: { shape: Shape; anchor?: { x: number; y: number } }[] = [];

  for (const d of project.departments) {
    const members = project.spaces.filter((s) => s.included && deptKey(s) === d.key);
    if (!members.length) continue;
    const [facility, name] = splitDeptKey(d.key);
    const dref = deptRef(d.key);
    const area = members.reduce((a, s) => a + lineArea(s), 0);
    if (open.has(d.key)) {
      const group: BubbleNode[] = members.map((s) => node(spaceRef(s.id), 'space', d.key, spaceLabel(s), facility, lineArea(s), d.colour, s.status === 'existing', saved));
      const shape: Shape = { id: dref, nodes: group, group: true, area };
      shapes.set(dref, shape);
      for (const n of group) shapes.set(n.id, { id: n.id, nodes: [n], group: false, area: n.area });
      nodes.push(...group);
      const placed = group.filter((n) => !Number.isNaN(n.x));
      depts.push({ shape, anchor: placed.length ? centre(placed) : saved[dref] });
    } else {
      const n = node(dref, 'dept', d.key, name, facility, area, d.colour, members.every((s) => s.status === 'existing'), saved);
      const shape: Shape = { id: dref, nodes: [n], group: false, area };
      shapes.set(dref, shape);
      nodes.push(n);
      depts.push({ shape, anchor: Number.isNaN(n.x) ? undefined : { x: n.x, y: n.y } });
    }
  }

  const unplaced = nodes.filter((n) => Number.isNaN(n.x)).length;
  // Departments opened for the first time: none of their spaces has a position yet.
  const fresh = depts.filter((d) => d.shape.group && d.shape.nodes.every((n) => Number.isNaN(n.x))).map((d) => d.shape);
  seed(depts);

  const spaces = spaceIndex(project);
  const resolve = (r: EndRef): EndRef | undefined => {
    if (isDeptRef(r)) return shapes.has(r) ? r : undefined;
    if (shapes.has(r)) return r;
    const s = spaces.get(refId(r));
    return s?.included && shapes.has(deptRef(deptKey(s))) ? deptRef(deptKey(s)) : undefined;
  };
  const byPair = new Map<string, BubbleLink>();
  for (const e of project.adjacencies ?? []) {
    const a = resolve(e.a), b = resolve(e.b);
    if (!a || !b || a === b) continue;
    const sa = shapes.get(a)!, sb = shapes.get(b)!;
    if (sa.nodes.some((n) => sb.nodes.includes(n))) continue; // a space and its own opened department
    const [x, y] = ordered(a, b);
    const key = `${x}|${y}`;
    const link = byPair.get(key) ?? { key, a: x, b: y, rating: e.rating, entries: [], mixed: false };
    link.entries.push(e);
    byPair.set(key, link);
  }
  const links = [...byPair.values()];
  for (const l of links) {
    const rs = l.entries.map((e) => e.rating);
    l.rating = rs.includes('E') ? 'E' : rs.includes('D') ? 'D' : 'A';
    l.mixed = rs.includes('A') && l.rating !== 'A';
  }

  // Arrange a freshly opened department's spaces among themselves first, so the whole diagram's layout only has to
  // place the cluster. Done together, small linked rooms can end up stuck either side of a big one.
  for (const g of fresh) arrangeGroup(g, shapes, links);

  const sig = hash([
    ...nodes.map((n) => `${n.id}:${Math.round(n.area)}`).sort(),
    ...links.map((l) => `${l.key}:${l.rating}`).sort(),
  ].join('\n'));
  return { nodes, shapes, links, unplaced, sig };
}

function arrangeGroup(group: Shape, shapes: Map<EndRef, Shape>, links: BubbleLink[]) {
  const ids = new Set<EndRef>(group.nodes.map((n) => n.id));
  const sub: BubbleGraph = {
    nodes: group.nodes,
    shapes: new Map([[group.id, group], ...group.nodes.map((n): [EndRef, Shape] => [n.id, shapes.get(n.id)!])]),
    links: links.filter((l) => ids.has(l.a) && ids.has(l.b)),
    unplaced: 0,
    sig: '',
  };
  createSimulation(sub, centre(group.nodes)).alpha(1).tick(200);
}

function node(
  id: EndRef, kind: BubbleNode['kind'], dept: string, label: string, facility: string, area: number, colour: string,
  existing: boolean, saved: BubbleLayout['positions'],
): BubbleNode {
  const p = saved[id];
  const ok = p && Number.isFinite(p.x) && Number.isFinite(p.y);
  return {
    id, kind, dept, label, facility, area, r: radiusFor(area), colour, existing,
    pinned: !!(ok && p.pinned), x: ok ? p.x : NaN, y: ok ? p.y : NaN,
  };
}

/** Places bubbles that have no position: departments round the ones already placed, spaces round their department. */
function seed(depts: { shape: Shape; anchor?: { x: number; y: number } }[]) {
  const placed = depts.filter((d) => d.anchor);
  const middle = placed.length ? centre(placed.map((d) => ({ ...d.anchor!, area: d.shape.area }))) : { x: 0, y: 0 };
  const loose = depts.filter((d) => !d.anchor).sort((a, b) => b.shape.area - a.shape.area);
  const meanR = depts.reduce((a, d) => a + radiusFor(d.shape.area), 0) / Math.max(1, depts.length);
  loose.forEach((d, i) => { d.anchor = sunflower(middle, placed.length + i, meanR * 1.6); });

  for (const d of depts) {
    const missing = d.shape.nodes.filter((n) => Number.isNaN(n.x)).sort((a, b) => b.area - a.area);
    if (!missing.length) continue;
    const done = d.shape.nodes.length - missing.length;
    const r = d.shape.nodes.reduce((a, n) => a + n.r, 0) / d.shape.nodes.length;
    missing.forEach((n, i) => {
      const p = d.shape.group ? sunflower(d.anchor!, done + i, r * 1.4) : d.anchor!;
      n.x = p.x; n.y = p.y;
    });
  }
}

function sunflower(c: { x: number; y: number }, i: number, spacing: number) {
  const a = i * 2.399963229728653;
  const d = spacing * Math.sqrt(i + 0.5);
  return { x: c.x + d * Math.cos(a), y: c.y + d * Math.sin(a) };
}

/** Area-weighted centre. */
function centre(items: { x: number; y: number; area: number }[]) {
  let x = 0, y = 0, w = 0;
  for (const n of items) { const a = Math.max(n.area, 1); x += n.x * a; y += n.y * a; w += a; }
  return { x: x / w, y: y / w };
}

/** The circle drawn round a shape: the bubble itself, or the outline round an opened department's spaces. */
export function outline(shape: Shape): { x: number; y: number; r: number } {
  if (!shape.group) { const n = shape.nodes[0]; return { x: n.x, y: n.y, r: n.r }; }
  const c = centre(shape.nodes);
  let r = 0;
  for (const n of shape.nodes) r = Math.max(r, Math.hypot(n.x - c.x, n.y - c.y) + n.r);
  return { ...c, r: r + HULL_PAD };
}

function nudge(shape: Shape, dx: number, dy: number) {
  for (const n of shape.nodes) { n.vx = (n.vx ?? 0) + dx; n.vy = (n.vy ?? 0) + dy; }
}

/**
 * Pulls (or pushes) two shapes until the closest pair of bubbles on the two sides is the given gap apart, edge to
 * edge: d3's link force, but between shapes, so an opened department moves as one. Positions are taken one step
 * ahead (position + velocity), as d3 does. The smaller shape moves more.
 */
function between(s: Shape, t: Shape, gap: number, strength: number, pushOnly: boolean, random: () => number) {
  let best = { g: Infinity, dx: 0, dy: 0, d: 0 };
  for (const m of s.nodes) {
    for (const n of t.nodes) {
      const dx = n.x + (n.vx ?? 0) - m.x - (m.vx ?? 0), dy = n.y + (n.vy ?? 0) - m.y - (m.vy ?? 0);
      const d = Math.hypot(dx, dy);
      if (d - m.r - n.r < best.g) best = { g: d - m.r - n.r, dx, dy, d };
    }
  }
  let { dx, dy, d } = best;
  if (d < 1e-6) { dx = (random() - 0.5) * 1e-3; dy = (random() - 0.5) * 1e-3; d = Math.hypot(dx, dy); }
  if (pushOnly && best.g >= gap) return;
  const k = ((best.g - gap) / d) * strength;
  dx *= k; dy *= k;
  const bias = s.area / (s.area + t.area);
  nudge(t, -dx * bias, -dy * bias);
  nudge(s, dx * (1 - bias), dy * (1 - bias));
}

function linkForce(graph: BubbleGraph): Force<BubbleNode, undefined> {
  const items = graph.links.map((l) => ({ l, s: graph.shapes.get(l.a)!, t: graph.shapes.get(l.b)! }));
  const degree = new Map<EndRef, number>();
  for (const { l } of items) for (const k of [l.a, l.b]) degree.set(k, (degree.get(k) ?? 0) + 1);
  let random = Math.random;
  const force: Force<BubbleNode, undefined> = (alpha) => {
    for (const { l, s, t } of items) {
      const strength = (alpha * STRENGTH[l.rating]) / Math.min(degree.get(l.a)!, degree.get(l.b)!);
      between(s, t, TARGET_GAP[l.rating], strength, l.rating === 'A', random);
    }
  };
  force.initialize = (_nodes, r) => { random = r; };
  return force;
}

/** Keeps an opened department's spaces together as one cluster. */
function groupForce(graph: BubbleGraph): Force<BubbleNode, undefined> {
  const groups = [...graph.shapes.values()].filter((s) => s.group);
  return (alpha) => {
    for (const g of groups) {
      const c = centre(g.nodes);
      for (const n of g.nodes) { n.vx = (n.vx ?? 0) + (c.x - n.x) * alpha * 0.1; n.vy = (n.vy ?? 0) + (c.y - n.y) * alpha * 0.1; }
    }
  };
}

/** The simulation for a graph, stopped: call restart() to animate or tick(n) to run it straight through. */
export function createSimulation(graph: BubbleGraph, middle = { x: 0, y: 0 }): Simulation<BubbleNode, undefined> {
  for (const n of graph.nodes) {
    n.fx = n.pinned ? n.x : null;
    n.fy = n.pinned ? n.y : null;
  }
  const collide = forceCollide<BubbleNode>((n) => n.r + PAD).iterations(2);
  return forceSimulation<BubbleNode>(graph.nodes)
    .stop()
    .randomSource(seeded(7))
    .velocityDecay(0.4)
    // Bubbles start soft, so linked bubbles can pass each other while the links sort out the arrangement, and firm
    // up as the layout comes to rest. Without this, two small rooms can stay stuck either side of a big one.
    .force('soften', (alpha: number) => { collide.strength(0.8 * Math.min(1, Math.max(0.1, (0.7 - alpha) / 0.5))); })
    .force('collide', collide)
    .force('x', forceX<BubbleNode>(middle.x).strength(0.015))
    .force('y', forceY<BubbleNode>(middle.y).strength(0.015))
    .force('links', linkForce(graph))
    .force('groups', groupForce(graph));
}

/** Runs the layout to rest without animating, for a first layout. */
export function runLayout(graph: BubbleGraph, ticks = 300): BubbleGraph {
  createSimulation(graph).alpha(1).tick(ticks);
  return graph;
}

/**
 * A layout from scratch, the way a user would build it: departments first, then the opened departments' spaces
 * arranged round where their department landed. Laying everything out at once lets clusters pull through each
 * other and can leave linked rooms stuck apart.
 */
export function freshLayout(project: Project, expanded = project.bubbles?.expanded ?? []): BubbleGraph {
  const closed = runLayout(buildGraph(project, { positions: {}, expanded: [] }));
  if (!expanded.length) return closed;
  const positions = snapshot(project, closed, { positions: {}, expanded: [] }).positions;
  const g = buildGraph(project, { positions, expanded });
  createSimulation(g).alpha(0.5).tick(300);
  return g;
}

/** The saved layout no longer fits the bubbles and links (new bubbles, or the matrix changed). */
export function needsSettle(graph: BubbleGraph, layout: BubbleLayout | undefined): boolean {
  return graph.unplaced > 0 || layout?.sig !== graph.sig;
}

export type RuleStatus = 'ok' | 'too-far' | 'too-close' | 'n/a';

export interface LinkCheck {
  link: BubbleLink;
  /** Essential too far apart (red), Avoid too close (amber); Desirable is never flagged (Q13). */
  status: RuleStatus;
  /** Edge-to-edge gap in metres between the closest pair of bubbles the rule applies to. */
  gap: number;
  from: BubbleNode;
  to: BubbleNode;
}

/**
 * Checks each link against its rule, measuring between the closest pair of bubbles on its two sides. Pairs that a
 * more specific link of the other kind speaks for are left out: two departments may be Avoid while one room in
 * each is Essential to the other.
 */
export function checkLinks(graph: BubbleGraph): LinkCheck[] {
  const sides = (l: BubbleLink) => [graph.shapes.get(l.a)!.nodes, graph.shapes.get(l.b)!.nodes];
  const size = (l: BubbleLink) => { const [a, b] = sides(l); return a.length * b.length; };
  return graph.links.map((l) => {
    const [s, t] = sides(l);
    const positive = l.rating !== 'A';
    const overrides = graph.links.filter((o) => o !== l && (o.rating !== 'A') !== positive && size(o) < size(l)).map(sides);
    let best: { gap: number; from: BubbleNode; to: BubbleNode } | undefined;
    let any: typeof best;
    for (const m of s) {
      for (const n of t) {
        const gap = Math.hypot(n.x - m.x, n.y - m.y) - m.r - n.r;
        if (!any || gap < any.gap) any = { gap, from: m, to: n };
        if (overrides.some(([a, b]) => (a.includes(m) && b.includes(n)) || (a.includes(n) && b.includes(m)))) continue;
        if (!best || gap < best.gap) best = { gap, from: m, to: n };
      }
    }
    if (!best) return { link: l, status: 'n/a', ...any! };
    const status: RuleStatus = l.rating === 'E' ? (best.gap > ESSENTIAL_MAX_GAP ? 'too-far' : 'ok')
      : l.rating === 'A' ? (best.gap < AVOID_MIN_GAP ? 'too-close' : 'ok') : 'n/a';
    return { link: l, status, ...best };
  });
}

const round = (v: number) => Math.round(v * 100) / 100;

/**
 * The layout with the bubbles where they are now. Positions of bubbles not on show (the spaces of a closed
 * department) are kept; positions of departments and spaces no longer in the project are dropped. An opened
 * department's own position follows its spaces, so it closes where it is.
 */
export function snapshot(project: Project, graph: BubbleGraph, layout = project.bubbles): BubbleLayout {
  const depts = new Set(project.departments.map((d) => d.key));
  const valid = new Set<string>([...[...depts].map(deptRef), ...project.spaces.map((s) => spaceRef(s.id))]);
  const positions: BubbleLayout['positions'] = {};
  for (const [k, v] of Object.entries(layout?.positions ?? {})) if (valid.has(k)) positions[k] = v;
  for (const n of graph.nodes) positions[n.id] = { x: round(n.x), y: round(n.y), ...(n.pinned ? { pinned: true } : {}) };
  for (const s of graph.shapes.values()) {
    if (!s.group) continue;
    const c = centre(s.nodes);
    positions[s.id] = { x: round(c.x), y: round(c.y), ...(positions[s.id]?.pinned ? { pinned: true } : {}) };
  }
  return { positions, expanded: (layout?.expanded ?? []).filter((k) => depts.has(k)), sig: graph.sig };
}

/**
 * Opens and closes departments (Q4), keeping the diagram where it is: an opened department's spaces go back to
 * where they last were, moved to where the department bubble now is.
 */
export function setOpen(project: Project, graph: BubbleGraph, keys: string[]): BubbleLayout {
  const layout = snapshot(project, graph);
  const was = new Set(layout.expanded);
  const positions = { ...layout.positions };
  for (const key of keys) {
    if (was.has(key)) continue;
    const at = positions[deptRef(key)];
    const members = project.spaces
      .filter((s) => s.included && deptKey(s) === key && positions[spaceRef(s.id)])
      .map((s) => ({ ref: spaceRef(s.id), ...positions[spaceRef(s.id)], area: lineArea(s) }));
    if (!at || !members.length) continue;
    const c = centre(members);
    for (const m of members) positions[m.ref] = { ...positions[m.ref], x: round(m.x + at.x - c.x), y: round(m.y + at.y - c.y) };
  }
  return { ...layout, positions, expanded: [...new Set(keys)] };
}

/** Department keys of the departments on show (with counted spaces). */
export function shownDepartments(project: Project): string[] {
  return project.departments.filter((d) => project.spaces.some((s) => s.included && deptKey(s) === d.key)).map((d) => d.key);
}

/** A seeded random source, so the same project always gives the same first layout. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}

/** FNV-1a, as a short hex fingerprint. */
function hash(text: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}
