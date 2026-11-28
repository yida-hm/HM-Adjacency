import { useMemo, useState, type Dispatch } from 'react';
import { deptKey, departmentTotals, isEditable, lineArea, splitDeptKey as splitKey, totalNetArea } from '../model/project';
import { LINE_TYPES, type LineType, type Project, type Space } from '../model/types';
import type { Action } from '../state/store';
import { useOpenColours } from './ColoursDialog';

const m2 = (n: number) => n.toLocaleString('en-GB', { maximumFractionDigits: 1 });

const SOURCE_LABEL: Record<Space['source'], string> = { brief: 'Brief', manual: 'Typed', bb103: 'BB103', revit: 'Revit' };

interface Props {
  project: Project;
  dispatch: Dispatch<Action>;
}

export function SpacesView({ project, dispatch }: Props) {
  const openColours = useOpenColours();
  const [query, setQuery] = useState('');
  const [showOut, setShowOut] = useState(true);
  const totals = useMemo(() => departmentTotals(project), [project]);
  const net = totalNetArea(project);
  const included = project.spaces.filter((s) => s.included);
  const leftOut = project.spaces.length - included.length;
  const missing = project.spaces.filter((s) => s.missingFromBrief);
  const missingRevit = project.spaces.filter((s) => s.missingFromRevit);
  const maxDept = Math.max(1, ...totals.map((t) => t.area));
  const deptNames = useMemo(() => [...new Set(project.spaces.map((s) => s.department).filter(Boolean))].sort(), [project.spaces]);

  const q = query.trim().toLowerCase();
  const visible = (s: Space) =>
    (showOut || s.included) &&
    (!q || s.id.toLowerCase().includes(q) || s.name.toLowerCase().includes(q) || deptKey(s).toLowerCase().includes(q));

  const update = (id: string, patch: Partial<Space>) => dispatch({ type: 'updateSpace', id, patch });
  // The Department column is only useful where departments can be typed (spaces typed in or generated).
  const showDept = project.spaces.some(isEditable);
  const cols = showDept ? 11 : 10;

  return (
    <div className="body">
      <aside className="side">
        <div className="card">
          <h3>Net area counted</h3>
          <div className="big">{m2(net)} <small>m²</small></div>
          <div className="stat"><span>Lines counted</span><b>{included.length}</b></div>
          <div className="stat"><span>Rooms</span><b>{included.reduce((n, s) => n + s.quantity, 0)}</b></div>
          {leftOut > 0 && <div className="stat"><span>Lines left out</span><b>{leftOut}</b></div>}
        </div>

        <div className="card">
          <h3>Source</h3>
          {project.brief ? (
            <>
              <div className="stat"><span>Brief</span><b>{project.brief.revision ?? '—'}</b></div>
              <div style={{ fontSize: 12, color: 'var(--mute)', wordBreak: 'break-all' }}>{project.brief.fileName}</div>
              <div style={{ fontSize: 12, color: 'var(--mute)' }}>Brought in {new Date(project.brief.importedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</div>
            </>
          ) : !project.bb103 && !project.revit && <div style={{ color: 'var(--mute)' }}>No brief yet: spaces typed in.</div>}
          {project.revit && project.spaces.some((s) => s.source === 'revit') && (
            <div style={{ marginTop: project.brief ? 8 : 0 }}>
              <div className="stat"><span>Revit rooms</span><b>{project.revit.phase || '—'}</b></div>
              <div style={{ fontSize: 12, color: 'var(--mute)', wordBreak: 'break-word' }}>{project.revit.modelTitle}</div>
              <div style={{ fontSize: 12, color: 'var(--mute)' }}>
                Exported {new Date(project.revit.exportedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}
                {' · '}{project.revit.levels.length} level{project.revit.levels.length === 1 ? '' : 's'}
              </div>
            </div>
          )}
          {project.bb103 && project.spaces.some((s) => s.source === 'bb103') && (
            <div style={{ marginTop: project.brief ? 8 : 0 }}>
              <div className="stat"><span>BB103 generator</span><b>{project.bb103.phase === 'primary' ? 'Primary' : 'Secondary'}</b></div>
              <div style={{ fontSize: 12, color: 'var(--mute)' }}>
                {project.bb103.phase === 'primary'
                  ? `${project.bb103.places.primary} R–Y6${project.bb103.places.nursery ? ` + ${project.bb103.places.nursery} nursery` : ''} places`
                  : `${project.bb103.places.secondary} Y7–11${project.bb103.places.post16 ? ` + ${project.bb103.places.post16} post-16` : ''} places`}
                {' · '}rooms from DfE's {project.bb103.modelId.replace(/_/g, ' ')} model · grossing {project.bb103.grossingFactor.toFixed(2)}
              </div>
            </div>
          )}
          {project.info.jobNumber && <div className="stat" style={{ marginTop: 6 }}><span>Job</span><b>{project.info.jobNumber}</b></div>}
          {project.info.client && <div className="stat"><span>Client</span><b style={{ textAlign: 'right' }}>{project.info.client}</b></div>}
        </div>

        <div className="card">
          <div className="card-head"><h3>Departments</h3><button className="btn small quiet" onClick={() => openColours()}>Colours…</button></div>
          <ul className="depts">
            {totals.flatMap((d, i) => {
              // Briefs with several facilities: show each facility once as a heading, not on every line.
              const [facility, dept] = splitKey(d.key);
              const prevFacility = i > 0 ? splitKey(totals[i - 1].key)[0] : '';
              const items = [];
              if (facility && facility !== prevFacility) items.push(<li key={`f-${facility}`} className="fac">{facility}</li>);
              items.push(
                <li key={d.key} className={d.lines === 0 ? 'empty' : ''}>
                  <button className="swatch" style={{ background: d.colour }} title="Change colour" aria-label={`Colour for ${d.key}`} onClick={() => openColours(d.key)} />
                  <span className="k" title={d.key}>{dept}</span>
                  <span className="a">{m2(d.area)} m²</span>
                  <span className="share"><i style={{ width: `${(d.area / maxDept) * 100}%`, background: d.colour }} /></span>
                </li>,
              );
              return items;
            })}
          </ul>
        </div>
      </aside>

      <section className="main">
        {missing.length > 0 && (
          <div className="notice">
            {missing.length} line{missing.length > 1 ? 's are' : ' is'} no longer in the brief ({project.brief?.revision}). {missing.length > 1 ? "They're" : "It's"} kept and flagged below: delete {missing.length > 1 ? 'them' : 'it'} once you've checked.
          </div>
        )}
        {missingRevit.length > 0 && (
          <div className="notice">
            {missingRevit.length} room{missingRevit.length > 1 ? 's are' : ' is'} no longer in the latest Revit export. {missingRevit.length > 1 ? "They're" : "It's"} kept and flagged below: delete {missingRevit.length > 1 ? 'them' : 'it'} once you've checked.
          </div>
        )}
        <div className="toolbar">
          <h2>Spaces</h2>
          <input className="search" type="search" placeholder="Find a space, ID or department" value={query} onChange={(e) => setQuery(e.target.value)} />
          <label className="check"><input type="checkbox" checked={showOut} onChange={(e) => setShowOut(e.target.checked)} /> Show lines left out of totals</label>
          <span className="spacer" style={{ flex: 1 }} />
          <button className="btn" onClick={() => dispatch({ type: 'addSpace', department: '' })}>+ Add space</button>
        </div>

        <table className="spaces">
          <thead>
            <tr>
              <th>ID</th><th>Space</th>{showDept && <th>Department</th>}<th>Type</th>
              <th className="num">Qty</th><th className="num">Each m²</th><th className="num">Total m²</th>
              <th>Source</th><th>New / existing</th><th title="Counted in totals and diagrams">Count</th><th className="act" />
            </tr>
          </thead>
          <tbody>
            {project.departments.map((d) => {
              const rows = project.spaces.filter((s) => deptKey(s) === d.key && visible(s));
              if (rows.length === 0) return null;
              const t = totals.find((x) => x.key === d.key);
              const sample = rows[0];
              return [
                <tr key={`g-${d.key}`} className="group">
                  <td colSpan={cols}>
                    <span className="chip" style={{ background: d.colour }} />{d.key}
                    <span className="gt">{t?.lines ?? 0} lines counted · {m2(t?.area ?? 0)} m²</span>
                  </td>
                </tr>,
                ...rows.map((s) => <SpaceRow key={s.id} space={s} showDept={showDept} briefRev={project.brief?.revision} update={update} remove={() => dispatch({ type: 'deleteSpace', id: s.id })} />),
                <tr key={`a-${d.key}`} className="addrow">
                  <td colSpan={cols}>
                    <button className="btn quiet small" onClick={() => dispatch({ type: 'addSpace', department: sample.department, facility: sample.facility })}>+ Add space to {d.key}</button>
                  </td>
                </tr>,
              ];
            })}
          </tbody>
        </table>
        <datalist id="dept-names">{deptNames.map((d) => <option key={d} value={d} />)}</datalist>
      </section>
    </div>
  );
}

interface RowProps {
  space: Space;
  showDept: boolean;
  briefRev?: string;
  update: (id: string, patch: Partial<Space>) => void;
  remove: () => void;
}

function SpaceRow({ space: s, showDept, briefRev, update, remove }: RowProps) {
  const edit = isEditable(s);
  const num = (v: string) => (v === '' ? 0 : Math.max(0, Number(v)));
  const note = [s.level && `on ${s.level}`, s.linkedBriefId && `brief ${s.linkedBriefId}`, s.areaNote, s.partOf && `part of ${s.partOf}`, s.existingRoom && `existing: ${s.existingRoom}`, s.clientAdjacencies && `adjacencies: ${s.clientAdjacencies}`]
    .filter(Boolean).join(' · ');
  return (
    <tr className={s.included ? '' : 'out'}>
      <td className="id" title={s.source === 'revit' ? `Revit UniqueId ${s.id}` : undefined}>{s.source === 'revit' ? s.roomNumber ?? '—' : s.id}</td>
      <td className="nm">
        {edit ? <input type="text" value={s.name} onChange={(e) => update(s.id, { name: e.target.value })} aria-label="Space name" /> : s.name}
        {s.missingFromBrief && <> <span className="tag warn">Not in {briefRev ?? 'latest brief'}</span></>}
        {s.missingFromRevit && <> <span className="tag warn">Not in latest Revit export</span></>}
        {note && <span className="note" title={note}>{note}</span>}
      </td>
      {showDept && (
        <td>
          {edit ? <input type="text" list="dept-names" value={s.department} placeholder="Department" onChange={(e) => update(s.id, { department: e.target.value })} aria-label="Department" /> : null}
        </td>
      )}
      <td>
        {edit ? (
          <select value={s.lineType} onChange={(e) => update(s.id, { lineType: e.target.value as LineType })} aria-label="Line type">
            {LINE_TYPES.map((t) => <option key={t}>{t}</option>)}
          </select>
        ) : s.lineType}
      </td>
      <td className="num">{edit ? <input type="number" min={0} step={1} value={s.quantity} onChange={(e) => update(s.id, { quantity: Math.round(num(e.target.value)) })} aria-label="Quantity" /> : s.quantity}</td>
      <td className="num">{edit ? <input type="number" min={0} step={0.5} value={s.areaEach} onChange={(e) => update(s.id, { areaEach: num(e.target.value) })} aria-label="Area each" /> : m2(s.areaEach)}</td>
      <td className="num">{m2(lineArea(s))}</td>
      <td><span className={`tag${s.source === 'brief' ? '' : ' grey'}`}>{SOURCE_LABEL[s.source]}</span></td>
      <td>
        {edit ? (
          <select value={s.status} onChange={(e) => update(s.id, { status: e.target.value as Space['status'] })} aria-label="New or existing">
            <option value="new">New</option><option value="existing">Existing</option>
          </select>
        ) : (s.status === 'existing' ? 'Existing' : 'New')}
      </td>
      <td><input type="checkbox" checked={s.included} onChange={(e) => update(s.id, { included: e.target.checked })} aria-label="Count this line" /></td>
      <td className="act">
        {(edit || s.missingFromBrief || s.missingFromRevit) && <button className="btn quiet small danger" onClick={remove} title="Delete this line">Delete</button>}
      </td>
    </tr>
  );
}
