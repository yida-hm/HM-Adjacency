import type { MergeReport } from '../model/sourceMerge';
import type { Space } from '../model/types';

const FIELD_LABELS: Record<string, string> = {
  name: 'name', facility: 'facility', department: 'department', lineType: 'line type', quantity: 'quantity',
  areaEach: 'area', status: 'new/existing', clientRef: 'client ref', partOf: 'part of', maxArea: 'max area',
  areaNote: 'area note', preferredLevel: 'preferred level', existingRoom: 'existing room', clientAdjacencies: 'adjacencies',
  roomNumber: 'number', level: 'level', linkedBriefId: 'brief ID',
};

const show = (v: unknown) => (v === undefined || v === '' ? '—' : String(v));

/** Brief lines are known by their Brief ID; Revit rooms by their room number (their ID is a long UniqueId). */
const ref = (s: Space) => (s.source === 'revit' ? s.roomNumber ?? 'Room' : s.id);

/** What a brief or Revit import changed, so a re-import never changes the project silently (Q18, Q37). */
export function ImportReport({ report, onClose }: { report: MergeReport; onClose: () => void }) {
  const brief = report.kind === 'brief';
  const label = report.label ?? (brief ? 'no revision in the file name' : 'no export date');
  const first = !report.previousLabel && report.changed.length === 0 && report.missing.length === 0 && report.unchanged === 0;
  const what = brief ? 'Brief' : 'Revit rooms';
  const source = brief ? 'the brief' : 'the export';
  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog" role="dialog" aria-labelledby="import-title">
        <header>
          <h2 id="import-title">{first ? `${what} brought in` : `${what} updated`}</h2>
          <p>{report.fileName} ({label}){report.previousLabel ? `, replacing ${report.previousLabel}` : ''}</p>
        </header>
        <div className="content">
          {report.warnings.map((w) => <p key={w} className="notice">{w}</p>)}
          <div className="counts">
            <span className="tag">{report.added.length} added</span>
            {!first && <span className="tag">{report.changed.length} changed</span>}
            {!first && <span className="tag grey">{report.unchanged} unchanged</span>}
            {report.missing.length > 0 && <span className="tag warn">{report.missing.length} no longer in {source}</span>}
            {report.skipped.length > 0 && <span className="tag warn">{report.skipped.length} not read</span>}
          </div>
          {first && brief && <p className="tip">Component, Allowance and External lines are brought in but left out of totals, as in Rooms from SoA. Tick them in the table to count them.</p>}
          {first && !brief && <p className="tip">Rooms come in as Existing spaces on their Revit level. Their names and areas belong to the model: change them in Revit and export again.</p>}
          {report.changed.length > 0 && (
            <>
              <h4>Changed</h4>
              <ul>
                {report.changed.map(({ space, changes }) => (
                  <li key={space.id}>
                    <b>{ref(space)}</b> {space.name}: {changes.map((c) => `${FIELD_LABELS[c.field]} ${show(c.from)} → ${show(c.to)}`).join('; ')}
                  </li>
                ))}
              </ul>
            </>
          )}
          {report.missing.length > 0 && (
            <>
              <h4>No longer in {source}</h4>
              <p style={{ margin: '0 0 4px', color: 'var(--mute)' }}>Kept and flagged in the table. Delete them there once you've checked.</p>
              <ul>{report.missing.map((s) => <li key={s.id}><b>{ref(s)}</b> {s.name}</li>)}</ul>
            </>
          )}
          {report.restored.length > 0 && (
            <>
              <h4>Back in {source}</h4>
              <ul>{report.restored.map((s) => <li key={s.id}><b>{ref(s)}</b> {s.name}</li>)}</ul>
            </>
          )}
          {!first && report.added.length > 0 && (
            <>
              <h4>Added</h4>
              <ul>{report.added.map((s) => <li key={s.id}><b>{ref(s)}</b> {s.name}</li>)}</ul>
            </>
          )}
          {report.skipped.length > 0 && (
            <>
              <h4>{brief ? 'Lines' : 'Rooms'} not read</h4>
              <ul>{report.skipped.map((s, i) => <li key={i}>{s.row ? `Row ${s.row}: ` : ''}{s.reason}</li>)}</ul>
            </>
          )}
        </div>
        <footer><button className="btn primary" onClick={onClose}>Done</button></footer>
      </div>
    </div>
  );
}
