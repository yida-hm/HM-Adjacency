import { useEffect, type Dispatch } from 'react';
import { activeOption, addOption, deleteOption } from '../model/options';
import type { DesignOption, Project } from '../model/types';
import type { Action } from '../state/store';

/** The option the stacking, block plan and axon screens show; creates Option A the first time one is opened. */
export function useActiveOption(project: Project, dispatch: Dispatch<Action>): DesignOption | undefined {
  useEffect(() => {
    if (!project.options?.length) dispatch({ type: 'update', recipe: (p) => (p.options?.length ? p : addOption(p)) });
  }, [project.options?.length, dispatch]);
  return activeOption(project);
}

/** Options A, B, C… (Q35), shared by stacking, block plan and axon. */
export function OptionBar({ project, dispatch }: { project: Project; dispatch: Dispatch<Action> }) {
  const option = activeOption(project);
  if (!option) return null;
  const all = project.options ?? [];
  function rename() {
    const name = window.prompt('Name for this option', option!.name)?.trim();
    if (name) dispatch({ type: 'update', recipe: (p) => ({ ...p, options: (p.options ?? []).map((o) => (o.id === option!.id ? { ...o, name } : o)) }) });
  }
  function remove() {
    if (window.confirm(`Delete ${option!.name}? Its stacking, block plan and axon go with it.`)) dispatch({ type: 'update', recipe: (p) => deleteOption(p, option!.id) });
  }
  return (
    <span className="optbar">
      <select value={option.id} aria-label="Design option" onChange={(e) => dispatch({ type: 'update', recipe: (p) => ({ ...p, activeOption: e.target.value }) })}>
        {all.map((o: DesignOption) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
      <button className="btn small quiet" onClick={() => dispatch({ type: 'update', recipe: (p) => addOption(p) })} title="A new option, stacked from the brief's preferred levels">New</button>
      <button className="btn small quiet" onClick={() => dispatch({ type: 'update', recipe: (p) => addOption(p, activeOption(p)) })} title="A copy of this option to branch from">Duplicate</button>
      <button className="btn small quiet" onClick={rename}>Rename</button>
      <button className="btn small quiet" onClick={remove} disabled={all.length < 2}>Delete</button>
    </span>
  );
}
