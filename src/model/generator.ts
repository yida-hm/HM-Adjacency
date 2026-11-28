import dfe from '../data/dfeModels.json';
import {
  bb103Areas, diningArea, kitchenZone, mid, NET_CATEGORIES, suggestedGrossing,
  type NetCategory, type Phase, type Places, type Zone,
} from './bb103';
import type { Bb103Settings, Space } from './types';

/**
 * The BB103 generator (design decisions Q11, Q42): category areas from the BB103 formulas, aimed at the middle
 * of each range, with the room list borrowed from DfE's 2026 model schedule for the nearest size of school.
 */

interface DfeRoom { name: string; bb103: string; pb: string; title: string }
interface DfeModel { id: string; typology: string; fe: number; places: Places; rooms: [code: string, qty: number, area: number][] }
const ROOMS = dfe.rooms as Record<string, DfeRoom>;
const MODELS = dfe.models as DfeModel[];
export const DFE_SOURCE = dfe.source;
export const DFE_LICENCE = dfe.licence;

export interface GeneratorInputs {
  phase: Phase;
  places: Places;
  singleStorey: boolean;
  catering: 'full' | 'cook-chill';
  /** Lunch sittings (secondary dining room size). */
  sittings: number;
  /** Add an "unallocated" line per category to bring each up to the middle of its BB103 range. */
  fillToMid: boolean;
}

export interface CategoryRow {
  category: NetCategory;
  zone: Zone;
  target: number;
  /** Area of the generated rooms in this category. */
  rooms: number;
  /** Area of the "unallocated" line added to reach the target (0 if none). */
  balance: number;
}

export interface GeneratorResult {
  model: DfeModel;
  spaces: Space[];
  rows: CategoryRow[];
  net: Zone;
  gross: Zone;
  /** Net area of the generated net lines, balance included. */
  netTotal: number;
  /** Functional non-net rooms kept for the diagrams: toilets, changing, kitchens, reception. */
  nonNetTotal: number;
  grossingFactor: number;
  notes: string[];
}

function typology(i: GeneratorInputs): string {
  if (i.phase === 'primary') return i.places.nursery > 0 ? 'Primary and Nursery' : 'Primary';
  return i.places.post16 > 0 ? 'Secondary with Post-16' : 'Secondary';
}

/** The DfE model of the right typology whose main-phase places are nearest. */
export function nearestModel(i: GeneratorInputs): DfeModel {
  const typ = typology(i);
  const key = i.phase === 'primary' ? 'primary' : 'secondary';
  const candidates = MODELS.filter((m) => m.typology === typ);
  if (!candidates.length) throw new Error(`No DfE model for ${typ}.`);
  return candidates.reduce((best, m) =>
    Math.abs(m.places[key] - i.places[key]) < Math.abs(best.places[key] - i.places[key]) ? m : best);
}

/** Department names from DfE Pattern Book categories: "Primary classrooms (PRI)" -> "Primary classrooms". */
export function departmentFor(room: DfeRoom): string {
  if (room.pb.startsWith('Circulation') || room.pb.startsWith('Plant')) {
    return room.bb103 === 'Staff and administration' ? 'Staff offices' : 'General storage';
  }
  if (room.pb.startsWith('Personal care')) return 'Toilets and changing';
  return room.pb.replace(/\s*\([^)]*\)\s*$/, '');
}

/** Which places a basic-teaching room scales with, when the school is a different size from the DfE model. */
function scaleKey(room: DfeRoom, phase: Phase): keyof Places {
  if (room.pb.startsWith('Nursery')) return 'nursery';
  if (room.pb.startsWith('Sixth form')) return 'post16';
  return phase === 'primary' ? 'primary' : 'secondary';
}

export function generate(i: GeneratorInputs): GeneratorResult {
  const model = nearestModel(i);
  const areas = bb103Areas(i.phase, i.places);
  const diners = i.places.primary + i.places.secondary + i.places.post16;
  const notes: string[] = [];
  const mainKey = i.phase === 'primary' ? 'primary' : 'secondary';
  if (model.places[mainKey] !== i.places[mainKey]) {
    notes.push(`Room list from DfE's ${model.id.replace(/_/g, ' ')} model (${model.places[mainKey]} places). Teaching rooms are scaled to ${i.places[mainKey]} places; other rooms are as the model.`);
  } else {
    notes.push(`Room list from DfE's ${model.id.replace(/_/g, ' ')} model.`);
  }

  // Rooms from the model: scale teaching rooms, size kitchen and secondary dining, merge identical lines.
  type Line = { name: string; department: string; category: string; qty: number; area: number };
  const lines = new Map<string, Line>();
  for (const [code, qty0, area0] of model.rooms) {
    const room = ROOMS[code];
    let qty = qty0;
    let area = area0;
    if (room.bb103 === 'Basic teaching') {
      const k = scaleKey(room, i.phase);
      const ratio = model.places[k] > 0 ? i.places[k] / model.places[k] : 1;
      if (i.places[k] === 0) qty = 0;
      else if (ratio !== 1) qty = Math.max(1, Math.round(qty0 * ratio));
    }
    if (room.bb103 === 'Non-net' && /kitchen/i.test(room.name)) {
      area = Math.round(mid(kitchenZone(i.catering, diners)));
    }
    if (i.phase === 'secondary' && /^Secondary Dining$/i.test(room.name)) {
      area = Math.round(diningArea(i.places.secondary + i.places.post16, i.sittings));
    }
    if (qty <= 0) continue;
    const department = departmentFor(room);
    const key = `${department}|${room.name}|${area}`;
    const existing = lines.get(key);
    if (existing) existing.qty += qty;
    else lines.set(key, { name: room.name, department, category: room.bb103, qty, area });
  }
  notes.push(i.catering === 'full'
    ? `Kitchen sized for full-service catering: middle of ${Math.round(kitchenZone('full', diners).min)}–${Math.round(kitchenZone('full', diners).max)} m² (BB103 Fig. 14).`
    : `Kitchen sized for cook-chill catering: middle of ${Math.round(kitchenZone('cook-chill', diners).min)}–${Math.round(kitchenZone('cook-chill', diners).max)} m² (BB103 Fig. 14).`);
  if (i.phase === 'secondary') notes.push(`Secondary dining sized at 0.9 m² per cover for ${i.sittings} sittings (BB103 pp. 23–24).`);
  else notes.push('Primary dining is in the multi-purpose hall in the DfE models, so lunch sittings don\'t change the hall size.');

  const spaces: Space[] = [];
  let n = 0;
  const id = () => `BB-${String(++n).padStart(3, '0')}`;
  const ordered = [...lines.values()].sort((a, b) => order(a.category) - order(b.category) || a.department.localeCompare(b.department));
  for (const l of ordered) {
    spaces.push({
      id: id(), source: 'bb103', name: l.name, facility: '', department: l.department, lineType: 'Room',
      quantity: l.qty, areaEach: l.area, status: 'new', included: true, bb103Category: l.category,
    });
  }

  // Category totals against BB103, and "unallocated" lines up to the middle of each range.
  const rows: CategoryRow[] = NET_CATEGORIES.map((category) => {
    const zone = areas.categories[category];
    const rooms = spaces.filter((s) => s.bb103Category === category).reduce((a, s) => a + s.quantity * s.areaEach, 0);
    const target = mid(zone);
    // Small shortfalls (under 5 m² or 2 %) aren't worth a line of their own.
    const balance = i.fillToMid && target - rooms > Math.max(5, 0.02 * target) ? Math.round(target - rooms) : 0;
    return { category, zone, target, rooms, balance };
  });
  for (const r of rows) {
    if (r.balance > 0) {
      spaces.push({
        id: id(), source: 'bb103', name: `Unallocated ${r.category.toLowerCase()}`, facility: '', department: 'Unallocated',
        lineType: 'Allowance', quantity: 1, areaEach: r.balance, status: 'new', included: true, bb103Category: r.category,
        areaNote: `Brings ${r.category.toLowerCase()} up to the middle of its BB103 range (${Math.round(r.zone.min)}–${Math.round(r.zone.max)} m²).`,
      });
    }
  }

  const netTotal = spaces.filter((s) => s.bb103Category !== 'Non-net').reduce((a, s) => a + s.quantity * s.areaEach, 0);
  const nonNetTotal = spaces.filter((s) => s.bb103Category === 'Non-net').reduce((a, s) => a + s.quantity * s.areaEach, 0);
  if (netTotal > areas.net.max) notes.push(`Net area is above the BB103 maximum (${Math.round(areas.net.max)} m²).`);
  if (netTotal < areas.net.min) notes.push(`Net area is below the BB103 minimum (${Math.round(areas.net.min)} m²).`);
  if (nonNetTotal > 0) notes.push(`Toilets, changing, kitchen and reception (${Math.round(nonNetTotal)} m²) are listed so they appear in the diagrams. BB103 counts them as non-net.`);

  return {
    model, spaces, rows, net: areas.net, gross: areas.gross, netTotal, nonNetTotal,
    grossingFactor: suggestedGrossing(i.phase, i.singleStorey, i.catering), notes,
  };
}

function order(category: string): number {
  const i = (NET_CATEGORIES as readonly string[]).indexOf(category);
  return i < 0 ? NET_CATEGORIES.length : i;
}

export function settingsFor(i: GeneratorInputs, r: GeneratorResult, now = new Date()): Bb103Settings {
  return { ...i, modelId: r.model.id, grossingFactor: r.grossingFactor, generatedAt: now.toISOString() };
}
