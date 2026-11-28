import { useMemo, useState, type Dispatch } from 'react';
import primaryJson from '../data/presets/dfe-primary-draft.json';
import secondaryJson from '../data/presets/dfe-secondary-draft.json';
import { download, pickFile } from '../io/browserFiles';
import { RATING_LABEL, spaceRef } from '../model/adjacency';
import { applyPreset, matchDepartments, parsePreset, planPreset, presetFromProject, type Preset, type PresetMapping } from '../model/preset';
import { deptKey, splitDeptKey } from '../model/project';
import { suggestFromBrief } from '../model/suggestions';
import type { Project } from '../model/types';
import type { Action } from '../state/store';

const BUILT_IN: Preset[] = [parsePreset(JSON.stringify(primaryJson)), parsePreset(JSON.stringify(secondaryJson))];

/** Suggested links from the client's adjacency wording, to accept or dismiss (Q19, Q22). */
export function SuggestionsCard({ project, dispatch }: { project: Project; dispatch: Dispatch<Action> }) {
  const list = useMemo(() => suggestFromBrief(project), [project]);
  const withText = project.spaces.some((s) => s.clientAdjacencies);
  if (!withText) return null;
  const accept = (items: typeof list) => dispatch({
    type: 'acceptSuggestions',
    items: items.map((s) => ({ a: spaceRef(s.from.id), b: s.target, rating: s.rating, note: `Brief: "${s.clause}"` })),
  });
  return (
    <div className="card">
      <h3>From the brief's adjacency text</h3>
      {list.length === 0 ? (
        <p className="small-note" style={{ margin: 0 }}>No suggestions left. Only wording that names another space or department becomes a suggestion; the rest is in each space's note on the Spaces tab.</p>
      ) : (
        <>
          <ul className="suggest">
            {list.map((s) => (
              <li key={s.key}>
                <div><b>{s.from.name}</b> <span className={`key r${s.rating}`}>{s.rating}</span> <b>{s.targetLabel}</b></div>
                <small>"{s.clause}" → {RATING_LABEL[s.rating]}</small>
                <div className="acts">
                  <button className="btn small" onClick={() => accept([s])}>Accept</button>
                  <button className="btn small quiet" onClick={() => dispatch({ type: 'dismissSuggestions', keys: [s.key] })}>Dismiss</button>
                </div>
              </li>
            ))}
          </ul>
          {list.length > 1 && <button className="btn small" onClick={() => accept(list)}>Accept all {list.length}</button>}
        </>
      )}
    </div>
  );
}

/** Built-in DfE-based drafts, a practice preset opened from a file, and saving the matrix as a preset. */
export function PresetsCard({ project, onOpen, onError }: { project: Project; onOpen: (p: Preset) => void; onError: (e: unknown) => void }) {
  async function openFile() {
    const file = await pickFile('.json,application/json');
    if (!file) return;
    try { onOpen(parsePreset(await file.text(), `"${file.name}"`)); } catch (e) { onError(e); }
  }
  function save() {
    const name = window.prompt('Name for the preset', `${project.info.name} adjacencies`);
    if (!name) return;
    const preset = presetFromProject(project, name);
    if (!preset.adjacencies.length) { onError(new Error('The matrix has no department-level ratings to save.')); return; }
    download(`${name.replace(/[\\/:*?"<>|]+/g, '-')} - HM Adjacency preset.json`, JSON.stringify(preset, null, 1));
  }
  return (
    <div className="card">
      <h3>Presets</h3>
      <div className="stack">
        {BUILT_IN.map((p) => <button key={p.name} className="btn small" onClick={() => onOpen(p)}>{p.name.replace('Schools: ', 'DfE draft: ').replace(' (DfE-based draft)', '')}</button>)}
        <button className="btn small" onClick={openFile}>Open a preset file…</button>
        <button className="btn small quiet" onClick={save}>Save this matrix as a preset…</button>
      </div>
      <p className="small-note">The DfE drafts translate DfE wording into ratings; DfE publishes no matrix, and some cells are our inference, so check them. Keep your practice preset as a file on OneDrive.</p>
    </div>
  );
}

/** Match the preset's departments to the project's, preview, then apply (Q19). */
export function PresetDialog({ project, preset, onCancel, onApply }: {
  project: Project; preset: Preset; onCancel: () => void; onApply: (p: Project, summary: string) => void;
}) {
  const [mapping, setMapping] = useState<PresetMapping>(() => matchDepartments(preset, project));
  const [replace, setReplace] = useState(false);
  const plan = useMemo(() => planPreset(preset, project, mapping), [preset, project, mapping]);
  const existing = plan.ratings.filter((r) => r.existing).length;
  const depts = project.departments.filter((d) => project.spaces.some((s) => s.included && deptKey(s) === d.key));
  const name = (code: string) => preset.departments.find((d) => d.code === code)?.name ?? code;

  function apply() {
    const r = applyPreset(project, preset, plan, replace);
    onApply(r.project, `${preset.name}: ${r.added} ratings added${r.replaced ? `, ${r.replaced} replaced` : ''}${r.kept ? `, ${r.kept} already set kept` : ''}.`);
  }

  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="dialog wide" role="dialog" aria-labelledby="preset-title">
        <header>
          <h2 id="preset-title">Apply preset: {preset.name}</h2>
          <p>Check which preset department each of your departments stands for. Ratings go onto department pairs.{preset.status === 'draft' ? ' This preset is a draft.' : ''}</p>
        </header>
        <div className="content">
          <table className="cats map">
            <thead><tr><th>Your department</th><th>Preset departments</th></tr></thead>
            <tbody>
              {depts.map((d) => {
                const [facility, dn] = splitDeptKey(d.key);
                const codes = mapping[d.key] ?? [];
                return (
                  <tr key={d.key}>
                    <td><span className="chip" style={{ background: d.colour }} />{dn}{facility && <small className="muted"> · {facility}</small>}</td>
                    <td>
                      {codes.map((c) => (
                        <span key={c} className="tag mapchip">{name(c)}
                          <button aria-label={`Remove ${name(c)}`} onClick={() => setMapping((m) => ({ ...m, [d.key]: codes.filter((x) => x !== c) }))}>×</button>
                        </span>
                      ))}
                      <select value="" onChange={(e) => e.target.value && setMapping((m) => ({ ...m, [d.key]: [...codes, e.target.value] }))} aria-label={`Add a preset department for ${dn}`}>
                        <option value="">{codes.length ? '+ add' : 'not in the preset'}</option>
                        {preset.departments.filter((p) => !codes.includes(p.code)).map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <footer>
          <span className="foot-note">
            {plan.ratings.length} department pair{plan.ratings.length === 1 ? '' : 's'} rated by the preset
            {existing > 0 && <> · <label className="check"><input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} /> replace the {existing} you've already rated</label></>}
          </span>
          <button className="btn quiet" onClick={onCancel}>Cancel</button>
          <button className="btn primary" disabled={!plan.ratings.length} onClick={apply}>Apply {replace ? plan.ratings.length : plan.ratings.length - existing} ratings</button>
        </footer>
      </div>
    </div>
  );
}
