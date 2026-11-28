import type { BriefImport } from '../io/hmBrief';
import { touch } from './project';
import { mergeSpaces, type MergeReport } from './sourceMerge';
import type { Project, Space } from './types';

export type { FieldChange, MergeReport } from './sourceMerge';

/** Fields the HM Brief owns; a new revision overwrites them. */
const BRIEF_FIELDS = [
  'name', 'facility', 'department', 'lineType', 'quantity', 'areaEach', 'status',
  'clientRef', 'partOf', 'maxArea', 'areaNote', 'preferredLevel', 'existingRoom', 'clientAdjacencies',
] as const satisfies readonly (keyof Space)[];

/**
 * Brings a (new revision of an) HM Brief into the project. Spaces are matched by Brief ID.
 * Spaces from other sources are left alone. Brief spaces no longer in the brief are flagged, not deleted.
 */
export function mergeBrief(project: Project, brief: BriefImport, now = new Date()): { project: Project; report: MergeReport } {
  const { spaces, ...counts } = mergeSpaces(project.spaces, 'brief', brief.spaces, BRIEF_FIELDS);
  const report: MergeReport = {
    kind: 'brief',
    fileName: brief.fileName,
    label: brief.revision,
    previousLabel: project.brief?.revision,
    ...counts,
    skipped: brief.skipped,
    warnings: [],
  };

  const info = { ...project.info };
  if (brief.info.name && (!info.name || info.name === 'Untitled project')) info.name = brief.info.name;
  if (brief.info.jobNumber) info.jobNumber = brief.info.jobNumber;
  if (brief.info.client) info.client = brief.info.client;

  const merged = touch({
    ...project,
    info,
    spaces,
    brief: { fileName: brief.fileName, revision: brief.revision, importedAt: now.toISOString() },
  }, now);
  return { project: merged, report };
}

/** "B02" vs "B01": positive when a is newer. Unknown revisions compare as equal. */
export function compareRevisions(a?: string, b?: string): number {
  const n = (r?: string) => (r && /^B(\d+)$/i.test(r) ? Number(r.slice(1)) : undefined);
  const x = n(a), y = n(b);
  return x === undefined || y === undefined ? 0 : x - y;
}
