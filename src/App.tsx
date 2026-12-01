import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import logo from './assets/brand/hm-logo.png';
import wordmark from './assets/brand/hm-wordmark.png';
import { download, pickFile } from './io/browserFiles';
import { parseProject, projectFileName, serializeProject } from './io/projectFile';
import { compareRevisions, mergeBrief, type MergeReport } from './model/briefMerge';
import { mergeRevit } from './model/revitMerge';
import { readRevitRooms } from './io/revitRooms';
import { readRevitSchedule } from './io/revitSchedule';
import type { GeneratorInputs, GeneratorResult } from './model/generator';
import { createProject, touch } from './model/project';
import { useProjectStore } from './state/store';
import { ImportReport } from './ui/ImportReport';
import type { Preset } from './model/preset';
import { PresetDialog, PresetsCard, SuggestionsCard } from './ui/MatrixTools';
import { AxonView } from './ui/AxonView';
import { BlockPlanView } from './ui/BlockPlanView';
import { BubblesView } from './ui/BubblesView';
import { ColoursContext, ColoursDialog } from './ui/ColoursDialog';
import { MatrixView } from './ui/MatrixView';
import { SpacesView } from './ui/SpacesView';
import { StackingView } from './ui/StackingView';
import { StartScreen } from './ui/StartScreen';
import { ThemeMenu } from './ui/ThemeMenu';

// The generator carries DfE's model room lists, so it's only loaded when opened.
const GeneratorDialog = lazy(() => import('./ui/GeneratorDialog').then((m) => ({ default: m.GeneratorDialog })));

/** The build order agreed in the design session (Q8, Q32). Later stages are switched on as they're built. */
const STAGES = [
  { id: 'spaces', label: 'Spaces', ready: true },
  { id: 'matrix', label: 'Matrix', ready: true },
  { id: 'bubbles', label: 'Bubbles', ready: true },
  { id: 'stacking', label: 'Stacking', ready: true },
  { id: 'blocks', label: 'Block plan', ready: true },
  { id: 'axon', label: 'Axon', ready: true },
] as const;

type Toast = { text: string; error?: boolean } | null;

export function App() {
  const { project, dispatch, unsaved, markDownloaded, resetDownloaded } = useProjectStore();
  const [stage, setStage] = useState<(typeof STAGES)[number]['id']>('spaces');
  const [report, setReport] = useState<MergeReport | null>(null);
  const [toast, setToast] = useState<Toast>(null);
  const [menu, setMenu] = useState(false);
  const [generator, setGenerator] = useState(false);
  const [preset, setPreset] = useState<Preset | null>(null);
  const [colours, setColours] = useState<{ focus?: string } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), toast.error ? 6000 : 3000);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menu]);

  // Warn before closing the tab with work that hasn't been downloaded (it is still autosaved in this browser).
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  const fail = (e: unknown) => setToast({ text: e instanceof Error ? e.message : String(e), error: true });

  async function importBrief() {
    setMenu(false);
    const file = await pickFile('.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    if (!file) return;
    try {
      // The Excel reader is large, so it's only loaded when a brief is brought in.
      const { readHmBrief } = await import('./io/hmBrief');
      const brief = readHmBrief(await file.arrayBuffer(), file.name);
      if (brief.spaces.length === 0) {
        setToast({ text: `"${file.name}" has no schedule lines (an RDS-only brief?), so there's nothing to bring in.`, error: true });
        return;
      }
      if (project.brief && compareRevisions(brief.revision, project.brief.revision) < 0
        && !window.confirm(`This project was built from ${project.brief.revision}, which is newer than ${brief.revision}. Bring in the older revision anyway?`)) return;
      const { project: next, report: r } = mergeBrief(project, brief);
      dispatch({ type: 'replace', project: next });
      setReport(r);
    } catch (e) { fail(e); }
  }

  async function importRevit() {
    setMenu(false);
    const file = await pickFile('.json,.csv,.txt,application/json,text/csv,text/plain');
    if (!file) return;
    try {
      // A rooms export (JSON) from the HML Tools button, or a room schedule exported from Revit as delimited text.
      const text = await file.text();
      const rooms = /^﻿?\s*\{/.test(text) ? readRevitRooms(text, file.name) : readRevitSchedule(text, file.name, new Date(file.lastModified));
      if (rooms.spaces.length === 0) {
        setToast({ text: `"${file.name}" has no rooms to bring in.`, error: true });
        return;
      }
      if (project.revit && rooms.exportedAt && rooms.exportedAt < project.revit.exportedAt
        && !window.confirm('This export is older than the one the project already has. Bring it in anyway?')) return;
      const { project: next, report: r } = mergeRevit(project, rooms);
      dispatch({ type: 'replace', project: next });
      setReport(r);
    } catch (e) { fail(e); }
  }

  async function openProject() {
    if (unsaved && !window.confirm('Open another project? Changes since your last download are only kept in this browser until you open something else.')) return;
    const file = await pickFile('.json,application/json');
    if (!file) return;
    try {
      const p = parseProject(await file.text());
      dispatch({ type: 'replace', project: p });
      resetDownloaded(p.updatedAt);
      setStage('spaces');
      setToast({ text: `Opened ${p.info.name}` });
    } catch (e) { fail(e); }
  }

  async function addGenerated(inputs: GeneratorInputs, result: GeneratorResult) {
    const { settingsFor } = await import('./model/generator');
    const kept = project.spaces.filter((s) => s.source !== 'bb103');
    const name = project.info.name === 'Untitled project' && kept.length === 0
      ? `${inputs.phase === 'primary' ? 'Primary' : 'Secondary'} school, ${inputs.phase === 'primary' ? inputs.places.primary : inputs.places.secondary} places (BB103)`
      : project.info.name;
    dispatch({
      type: 'replace',
      project: touch({ ...project, info: { ...project.info, name }, spaces: [...kept, ...result.spaces], bb103: settingsFor(inputs, result) }),
    });
    setGenerator(false);
    setToast({ text: `Added ${result.spaces.length} lines from the ${result.model.id.replace(/_/g, ' ')} model` });
  }

  function saveProject() {
    download(projectFileName(project), serializeProject(project));
    markDownloaded();
  }

  function newProject() {
    if (unsaved && !window.confirm('Start a new project? Changes since your last download will be lost.')) return;
    dispatch({ type: 'replace', project: createProject() });
    resetDownloaded(null);
    setStage('spaces');
  }

  const empty = project.spaces.length === 0;

  return (
    <ColoursContext.Provider value={(focus?: string) => setColours({ focus })}>
    <div className="app">
      <header className="bar">
        <img className="logo" src={logo} alt="Holmes Miller" />
        <img className="wordmark" src={wordmark} alt="" />
        <span className="tool">Adjacency</span>
        <input
          className="name" value={project.info.name} aria-label="Project name"
          onChange={(e) => dispatch({ type: 'rename', name: e.target.value })}
        />
        <span className="spacer" />
        {unsaved && <span className="unsaved" title="Autosaved in this browser. Download the project file to keep it.">Not downloaded yet</span>}
        <ThemeMenu />
        <button className="btn quiet" onClick={newProject}>New</button>
        <button className="btn quiet" onClick={openProject}>Open…</button>
        <button className="btn" onClick={saveProject} disabled={empty}>Save</button>
        <div className="menu" ref={menuRef}>
          <button className="btn primary" onClick={() => setMenu((m) => !m)} aria-expanded={menu}>Bring in spaces ▾</button>
          {menu && (
            <div className="menu-list" role="menu">
              <button role="menuitem" onClick={importBrief}><b>HM Brief…</b><small>An *HM-Brief-Bnn.xlsx file. Re-import a new revision at any time.</small></button>
              <button role="menuitem" onClick={() => { setMenu(false); dispatch({ type: 'addSpace', department: '' }); }}><b>Type spaces in</b><small>For Stages 0–1, before there's a brief.</small></button>
              <button role="menuitem" onClick={() => { setMenu(false); setGenerator(true); }}><b>Generate from BB103…</b><small>Areas from pupil numbers, rooms from DfE's 2026 models.</small></button>
              <button role="menuitem" onClick={importRevit}><b>Rooms from Revit…</b><small>A file from the Rooms to Adjacency button (Accommodation panel), or a room schedule exported from Revit (.csv or .txt). Rooms come in as Existing.</small></button>
            </div>
          )}
        </div>
      </header>

      <nav className="stages" aria-label="Stages">
        {STAGES.map((s, i) => (
          <button key={s.id} className={stage === s.id ? 'on' : ''} disabled={!s.ready || (s.id !== 'spaces' && empty)} onClick={() => setStage(s.id)} title={s.ready ? '' : 'Not built yet'}>
            <span className="n">{i + 1}</span>{s.label}
          </button>
        ))}
      </nav>

      {empty
        ? <div className="main"><StartScreen onBrief={importBrief} onManual={() => dispatch({ type: 'addSpace', department: '' })} onBb103={() => setGenerator(true)} onRevit={importRevit} onOpen={openProject} /></div>
        : stage === 'matrix'
          ? <MatrixView project={project} dispatch={dispatch} side={<><SuggestionsCard project={project} dispatch={dispatch} /><PresetsCard project={project} onOpen={setPreset} onError={fail} /></>} />
          : stage === 'bubbles'
            ? <BubblesView project={project} dispatch={dispatch} onError={fail} />
            : stage === 'stacking'
              ? <StackingView project={project} dispatch={dispatch} />
              : stage === 'blocks'
                ? <BlockPlanView project={project} dispatch={dispatch} onError={fail} />
                : stage === 'axon'
                  ? <AxonView project={project} dispatch={dispatch} onError={fail} />
                  : <SpacesView project={project} dispatch={dispatch} />}

      {report && <ImportReport report={report} onClose={() => setReport(null)} />}
      {preset && (
        <PresetDialog project={project} preset={preset} onCancel={() => setPreset(null)}
          onApply={(p, summary) => { dispatch({ type: 'replace', project: p }); setPreset(null); setToast({ text: summary }); }} />
      )}
      {generator && (
        <Suspense fallback={null}>
          <GeneratorDialog
            previous={project.bb103}
            existing={project.spaces.filter((s) => s.source === 'bb103').length}
            onCancel={() => setGenerator(false)}
            onAdd={addGenerated}
          />
        </Suspense>
      )}
      {colours && (
        <ColoursDialog project={project} focus={colours.focus} onCancel={() => setColours(null)}
          onApply={(c, palette) => { dispatch({ type: 'setColours', colours: c, palette }); setColours(null); setToast({ text: 'Department colours changed' }); }} />
      )}
      {toast && <div className={`toast${toast.error ? ' error' : ''}`} role="status">{toast.text}</div>}
    </div>
    </ColoursContext.Provider>
  );
}
