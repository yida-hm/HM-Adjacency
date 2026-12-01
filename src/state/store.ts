import { useCallback, useEffect, useReducer, useRef } from 'react';
import { parseProject, serializeProject } from '../io/projectFile';
import { setRating } from '../model/adjacency';
import { normaliseOptions } from '../model/options';
import { createProject, newManualSpace, touch } from '../model/project';
import { loadUnderlays, saveUnderlays } from '../io/underlayStore';
import type { Adjacency, BubbleLayout, EndRef, Project, Rating, Space, Underlay } from '../model/types';

const AUTOSAVE_KEY = 'hm-adjacency:autosave';
const SAVED_KEY = 'hm-adjacency:last-download';

export type Action =
  | { type: 'replace'; project: Project }
  | { type: 'rename'; name: string }
  | { type: 'updateSpace'; id: string; patch: Partial<Space> }
  | { type: 'addSpace'; department: string; facility?: string }
  | { type: 'deleteSpace'; id: string }
  /** New colours for some or all departments, and the palette they came from (Colours dialog). */
  | { type: 'setColours'; colours: Record<string, string>; palette?: string }
  | { type: 'setRating'; a: EndRef; b: EndRef; rating: Rating | null; source?: Adjacency['source'] }
  | { type: 'removeAdjacencies'; entries: Adjacency[] }
  | { type: 'acceptSuggestions'; items: { a: EndRef; b: EndRef; rating: Rating; note: string }[] }
  | { type: 'dismissSuggestions'; keys: string[] }
  | { type: 'setBubbles'; bubbles: BubbleLayout }
  /** The autosaved underlays, read back from this browser after the page opens (not a change to the project). */
  | { type: 'restoreUnderlays'; underlays: Underlay[] }
  /** Any other change, as a function of the project (options, levels, grossing, blocks…). */
  | { type: 'update'; recipe: (project: Project) => Project };

/** Applies an action, then keeps the design options consistent with the spaces (stacking, blocks). */
export function reducer(project: Project, action: Action): Project {
  const next = apply(project, action);
  return next === project ? project : normaliseOptions(next);
}

function apply(project: Project, action: Action): Project {
  switch (action.type) {
    case 'replace':
      return action.project;
    case 'rename':
      return touch({ ...project, info: { ...project.info, name: action.name } });
    case 'updateSpace':
      return touch({ ...project, spaces: project.spaces.map((s) => (s.id === action.id ? { ...s, ...action.patch } : s)) });
    case 'addSpace':
      return touch({ ...project, spaces: [...project.spaces, newManualSpace(project.spaces, action.department, action.facility)] });
    case 'deleteSpace':
      return touch({ ...project, spaces: project.spaces.filter((s) => s.id !== action.id) });
    case 'setColours':
      return touch({
        ...project,
        ...(action.palette ? { palette: action.palette } : {}),
        departments: project.departments.map((d) => (action.colours[d.key] ? { ...d, colour: action.colours[d.key] } : d)),
      });
    case 'setRating':
      return touch({ ...project, adjacencies: setRating(project.adjacencies, action.a, action.b, action.rating, action.source ?? 'user') });
    case 'removeAdjacencies':
      return touch({ ...project, adjacencies: (project.adjacencies ?? []).filter((e) => !action.entries.includes(e)) });
    case 'acceptSuggestions': {
      let adjs = project.adjacencies;
      for (const i of action.items) adjs = setRating(adjs, i.a, i.b, i.rating, 'brief', i.note);
      return touch({ ...project, adjacencies: adjs });
    }
    case 'dismissSuggestions':
      return touch({ ...project, dismissedSuggestions: [...new Set([...(project.dismissedSuggestions ?? []), ...action.keys])] });
    case 'setBubbles':
      return touch({ ...project, bubbles: action.bubbles });
    case 'restoreUnderlays':
      return project.underlays?.length ? project : { ...project, underlays: action.underlays };
    case 'update':
      return touch(action.recipe(project));
  }
}

function loadAutosave(): Project {
  try {
    const json = localStorage.getItem(AUTOSAVE_KEY);
    if (json) return normaliseOptions(parseProject(json));
  } catch { /* a damaged autosave is ignored; the user still has their downloads */ }
  return createProject();
}

/**
 * The open project, autosaved to this browser on every change (Q37), plus a note of when it was last
 * downloaded so the bar can say "Unsaved changes".
 */
export function useProjectStore() {
  const [project, dispatch] = useReducer(reducer, undefined, loadAutosave);
  const savedAt = useRef<string | null>(localStorage.getItem(SAVED_KEY));
  const [, force] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    const t = window.setTimeout(() => {
      // The underlays go to IndexedDB (localStorage is too small for a drawing); the rest to localStorage.
      try { localStorage.setItem(AUTOSAVE_KEY, serializeProject({ ...project, underlays: undefined })); } catch { /* storage full: downloads still work */ }
    }, 300);
    return () => window.clearTimeout(t);
  }, [project]);

  const underlaysRead = useRef(false);
  useEffect(() => {
    loadUnderlays().then((u) => { underlaysRead.current = true; if (u?.length) dispatch({ type: 'restoreUnderlays', underlays: u }); });
  }, []);
  useEffect(() => {
    if (!underlaysRead.current) return; // don't wipe the stored ones before they've been read back
    const t = window.setTimeout(() => { void saveUnderlays(project.underlays); }, 500);
    return () => window.clearTimeout(t);
  }, [project.underlays]);

  const markDownloaded = useCallback(() => {
    savedAt.current = project.updatedAt;
    localStorage.setItem(SAVED_KEY, project.updatedAt);
    force();
  }, [project.updatedAt]);

  const resetDownloaded = useCallback((at: string | null) => {
    savedAt.current = at;
    if (at) localStorage.setItem(SAVED_KEY, at); else localStorage.removeItem(SAVED_KEY);
    force();
  }, []);

  const hasSpaces = project.spaces.length > 0;
  const unsaved = hasSpaces && savedAt.current !== project.updatedAt;
  return { project, dispatch, unsaved, markDownloaded, resetDownloaded };
}
