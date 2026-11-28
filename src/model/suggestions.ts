import { deptRef, findRating, spaceRef } from './adjacency';
import { deptKey, splitDeptKey } from './project';
import type { EndRef, Project, Rating, Space } from './types';

/**
 * Suggestions from the client's adjacency wording (the HM Brief's Adjacencies column), for the user to accept or
 * dismiss (Q19, Q22). A clause that names another space or department becomes a suggested space-level link.
 * Wording → rating follows the research note, section 4.2.
 */

export interface Suggestion {
  /** Stable key, used to remember dismissals. */
  key: string;
  from: Space;
  target: EndRef;
  targetLabel: string;
  rating: Rating;
  /** The clause of the client's text it came from. */
  clause: string;
}

const AVOID = /\b(away from|separated? from|separate to|not (be )?(near|next to|adjacent|directly)|avoid|remote from|distance from|acoustic(ally)? (separat|buffer|isolat)|no direct)/i;
const ESSENTIAL = /\b(direct(ly)? (access|off|from|linked|connected|adjacent|next)|adjacent|adjoining|immediately|next to|accessed (only )?(from|off|via)|access(ed)? (off|from|to)|opens? (on)?to|off the|within|connected|link(ed)? (to|with)|en.?suite|attached|part of|shared with|serv(es|ing))\b/i;
const DESIRABLE = /\b(close|near|nearby|easy|easily|accessible|proximity|convenient|co.?located|same (floor|level)|good access|reasonable access)\b/i;

export function ratingFromWording(clause: string): Rating {
  if (AVOID.test(clause)) return 'A';
  if (ESSENTIAL.test(clause)) return 'E';
  if (DESIRABLE.test(clause)) return 'D';
  return 'D';
}

/** Lower case, "&" as "and", punctuation as spaces, plurals as singulars. */
export function normalise(s: string): string {
  const words = s.toLowerCase().replace(/&/g, ' and ').replace(/'s/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ');
  // Plurals match singulars: "Technicians Base" names the "Technician Base".
  return ` ${words.map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)).join(' ')} `;
}

/** Words that are too generic to identify a space on their own. */
const GENERIC = new Set(['room', 'area', 'space', 'store', 'office', 'department']);

interface Target { ref: EndRef; label: string; dept: string; norm: string; acronym?: string }

function targets(project: Project): Target[] {
  const out: Target[] = [];
  for (const d of project.departments) {
    const name = splitDeptKey(d.key)[1];
    const words = name.split(/[^A-Za-z]+/).filter((w) => w && !/^(and|of|the|&)$/i.test(w));
    out.push({
      ref: deptRef(d.key), label: name, dept: d.key, norm: normalise(name),
      acronym: words.length >= 2 ? words.map((w) => w[0]).join('').toUpperCase() : undefined,
    });
  }
  for (const s of project.spaces) {
    if (!s.included) continue;
    out.push({ ref: spaceRef(s.id), label: s.name, dept: deptKey(s), norm: normalise(s.name) });
  }
  return out.filter((t) => t.norm.trim().length >= 3 && !GENERIC.has(t.norm.trim()));
}

export function suggestFromBrief(project: Project): Suggestion[] {
  const all = targets(project);
  const dismissed = new Set(project.dismissedSuggestions ?? []);
  const out: Suggestion[] = [];
  const seen = new Set<string>();

  for (const s of project.spaces) {
    const text = s.clientAdjacencies?.trim();
    if (!text || !s.included) continue;
    const own = deptKey(s);
    for (const clause of text.split(/[.;\n,]+|\s+\band\b\s+/).map((c) => c.trim()).filter(Boolean)) {
      const norm = normalise(clause);
      // Every target named in the clause; acronyms (HE, CDT) must be written in capitals.
      let hits = all.filter((t) => t.ref !== spaceRef(s.id) && (norm.includes(t.norm) || (t.acronym && new RegExp(`\\b${t.acronym}\\b`).test(clause))));
      // Keep the longest name where one contains another ("Food Prep Room" over "Prep Room").
      hits = hits.filter((t) => !hits.some((o) => o !== t && o.norm.length > t.norm.length && o.norm.includes(t.norm)));
      // A space name used by several spaces: prefer the one in the same department, otherwise it's ambiguous.
      const byName = new Map<string, Target[]>();
      for (const t of hits) byName.set(t.norm + (t.ref.startsWith('d:') ? 'd' : 's'), [...(byName.get(t.norm + (t.ref.startsWith('d:') ? 'd' : 's')) ?? []), t]);
      const chosen: Target[] = [];
      for (const group of byName.values()) {
        if (group.length === 1) { chosen.push(group[0]); continue; }
        const local = group.filter((t) => t.dept === own);
        if (local.length === 1) chosen.push(local[0]);
      }
      for (const t of chosen) {
        if (t.ref === deptRef(own)) continue; // "within the department" names its own department
        const key = `${s.id}|${t.ref}`;
        if (seen.has(key) || dismissed.has(key)) continue;
        if (findRating(project.adjacencies, spaceRef(s.id), t.ref)) continue;
        seen.add(key);
        out.push({ key, from: s, target: t.ref, targetLabel: t.label, rating: ratingFromWording(clause), clause });
      }
    }
  }
  return out;
}
