import type { RevitImport } from '../io/revitRooms';
import { touch } from './project';
import { mergeSpaces, type MergeReport } from './sourceMerge';
import type { Project, Space } from './types';

/** Fields a Revit export owns; a newer export overwrites them. */
const REVIT_FIELDS = ['name', 'department', 'areaEach', 'roomNumber', 'level', 'linkedBriefId'] as const satisfies readonly (keyof Space)[];

/** "27 Nov 2026 17:05, phase Existing". */
export function exportLabel(exportedAt: string, phase: string): string {
  const d = new Date(exportedAt);
  const when = Number.isNaN(d.getTime()) ? exportedAt : d.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
  return phase ? `${when}, phase ${phase}` : when;
}

/**
 * Brings a Revit rooms export into the project. Rooms are matched by Revit UniqueId. Rooms no longer in the
 * export are flagged, not deleted. Spaces from other sources are left alone.
 */
export function mergeRevit(project: Project, rooms: RevitImport, now = new Date()): { project: Project; report: MergeReport } {
  const { spaces, ...counts } = mergeSpaces(project.spaces, 'revit', rooms.spaces, REVIT_FIELDS);
  const prev = project.revit;
  const warnings: string[] = [];
  if (prev && prev.modelId !== rooms.model.id) {
    warnings.push(`This export is from a different model (${rooms.model.title || 'untitled'}) than the last one (${prev.modelTitle || 'untitled'}), so its rooms don't match the ones already here.`);
  }
  if (prev && prev.phase && rooms.phase && prev.phase !== rooms.phase) {
    warnings.push(`This export is from phase ${rooms.phase}; the last one was from phase ${prev.phase}.`);
  }
  const report: MergeReport = {
    kind: 'revit',
    fileName: rooms.fileName,
    label: exportLabel(rooms.exportedAt, rooms.phase),
    previousLabel: prev ? exportLabel(prev.exportedAt, prev.phase) : undefined,
    ...counts,
    skipped: rooms.skipped,
    warnings,
  };

  const info = { ...project.info };
  if (!info.name || info.name === 'Untitled project') info.name = rooms.model.projectName || rooms.model.title || info.name;
  if (!info.jobNumber && rooms.model.projectNumber) info.jobNumber = rooms.model.projectNumber;

  const merged = touch({
    ...project,
    info,
    spaces,
    revit: {
      fileName: rooms.fileName, modelId: rooms.model.id, modelTitle: rooms.model.title, phase: rooms.phase,
      exportedAt: rooms.exportedAt, importedAt: now.toISOString(), levels: rooms.levels,
    },
  }, now);
  return { project: merged, report };
}
