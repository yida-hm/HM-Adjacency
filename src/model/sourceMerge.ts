import type { Space } from './types';

/** Where an import came from: an HM Brief file or a Revit rooms export. Both are re-imported the same way. */
export type MergeKind = 'brief' | 'revit';

export interface FieldChange {
  field: keyof Space;
  from: unknown;
  to: unknown;
}

export interface MergeReport {
  kind: MergeKind;
  fileName: string;
  /** Brief revision (B02) or the Revit export's date and phase. */
  label?: string;
  previousLabel?: string;
  added: Space[];
  changed: { space: Space; changes: FieldChange[] }[];
  /** In the project but not in this file: flagged, never deleted. */
  missing: Space[];
  /** Were missing before and are back. */
  restored: Space[];
  unchanged: number;
  skipped: { row?: number; reason: string }[];
  /** Things the user should know, e.g. "this export is from a different model". */
  warnings: string[];
}

const MISSING_FLAG = { brief: 'missingFromBrief', revit: 'missingFromRevit' } as const;

/**
 * Re-import of one source: spaces of that source are matched by ID. The fields the source owns are overwritten
 * and listed when they change; "included" stays the user's choice. Spaces no longer in the source are flagged,
 * never deleted. Spaces from other sources are left alone.
 */
export function mergeSpaces(
  existing: Space[],
  kind: MergeKind,
  incomingSpaces: Space[],
  fields: readonly (keyof Space)[],
): Pick<MergeReport, 'added' | 'changed' | 'missing' | 'restored' | 'unchanged'> & { spaces: Space[] } {
  const flag = MISSING_FLAG[kind];
  const incoming = new Map(incomingSpaces.map((s) => [s.id, s]));
  const out = { spaces: [] as Space[], added: [] as Space[], changed: [] as MergeReport['changed'], missing: [] as Space[], restored: [] as Space[], unchanged: 0 };

  for (const s of existing) {
    if (s.source !== kind) { out.spaces.push(s); continue; }
    const next = incoming.get(s.id);
    if (!next) {
      if (!s[flag]) out.missing.push(s);
      out.spaces.push({ ...s, [flag]: true });
      continue;
    }
    incoming.delete(s.id);
    const changes: FieldChange[] = [];
    for (const f of fields) {
      if ((s[f] ?? '') !== (next[f] ?? '')) changes.push({ field: f, from: s[f], to: next[f] });
    }
    const merged: Space = { ...next, included: s.included };
    if (s[flag]) out.restored.push(merged);
    if (changes.length) out.changed.push({ space: merged, changes });
    else if (!s[flag]) out.unchanged++;
    out.spaces.push(merged);
  }
  // New spaces, in the source's order.
  for (const s of incomingSpaces) {
    if (incoming.has(s.id)) { out.spaces.push(s); out.added.push(s); }
  }
  return out;
}
