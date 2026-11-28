import { useEffect, useMemo, useRef, useState, type Dispatch, type PointerEvent as RPointerEvent } from 'react';
import { ColoursButton } from './ColoursDialog';
import { endLabel } from '../model/adjacency';
import { activeOption, addLevel, removeLevel, updateLevel, withOption } from '../model/options';
import { deptKey, splitDeptKey } from '../model/project';
import {
  essentialsBetweenFloors, GROSSING_PRESETS, moveRooms, setRoomCount, setSpan, summarise, type DeptOnLevel, type LevelArea,
} from '../model/stacking';
import type { DesignOption, Project } from '../model/types';
import type { Action } from '../state/store';
import { OptionBar, useActiveOption } from './OptionBar';

/**
 * Stacking (stage 4, Q28, Q33, Q34, Q10): floors as bars, departments as segments sized by area. Drag a department to
 * another floor to move all its rooms there; select it to move or split single space lines.
 */

const m2 = (n: number) => `${Math.round(n).toLocaleString('en-GB')} m²`;
type Drag = { kind: 'dept' | 'line'; ids: string[]; from: string; label: string; sx: number; sy: number; moved: boolean };

export function StackingView({ project, dispatch }: { project: Project; dispatch: Dispatch<Action> }) {
  const option = useActiveOption(project, dispatch);
  const summary = useMemo(() => (option ? summarise(project, option) : undefined), [project, option]);
  const floorLinks = useMemo(() => (option ? essentialsBetweenFloors(project, option) : []), [project, option]);
  const [sel, setSel] = useState<{ dept: string; level: string } | null>(null);
  const [drag, setDrag] = useState<(Drag & { x: number; y: number; over?: string }) | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const colour = useMemo(() => new Map(project.departments.map((d) => [d.key, d.colour])), [project.departments]);

  const edit = (fn: (o: DesignOption) => DesignOption) =>
    dispatch({ type: 'update', recipe: (p) => { const o = activeOption(p); return o ? withOption(p, fn(o)) : p; } });

  // Dragging a department segment or a space line onto another floor.
  useEffect(() => {
    const levelAt = (x: number, y: number) => (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>('[data-level]')?.dataset.level;
    const move = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4) return;
      d.moved = true;
      setDrag({ ...d, x: e.clientX, y: e.clientY, over: levelAt(e.clientX, e.clientY) });
    };
    const up = (e: PointerEvent) => {
      const d = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      if (!d) return;
      if (!d.moved) { if (d.kind === 'dept') setSel({ dept: d.ids[0], level: d.from }); return; }
      const to = levelAt(e.clientX, e.clientY);
      if (!to || to === d.from) return;
      const ids = d.kind === 'dept'
        ? project.spaces.filter((s) => s.included && deptKey(s) === d.ids[0]).map((s) => s.id)
        : d.ids;
      edit((o) => moveRooms(o, ids, d.from, to));
      if (d.kind === 'dept') setSel({ dept: d.ids[0], level: to });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  });

  if (!option || !summary) return <div className="main"><p className="tip">Setting up Option A…</p></div>;

  const startDrag = (e: RPointerEvent, d: Omit<Drag, 'sx' | 'sy' | 'moved'>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    dragRef.current = { ...d, sx: e.clientX, sy: e.clientY, moved: false };
  };
  const widest = Math.max(1, ...summary.levels.map((l) => l.net + l.nonNet + l.void));
  const selRow = sel && summary.levels.find((l) => l.level.id === sel.level);
  const selDept = selRow?.depts.find((d) => d.dept === sel!.dept);
  const levelName = (id: string) => option.levels.find((l) => l.id === id)?.name ?? id;

  return (
    <div className="body">
      <aside className="side">
        <div className="card">
          <h3>Areas</h3>
          <div className="stat"><span>Net</span><b>{m2(summary.net)}</b></div>
          {summary.nonNet > 0 && <div className="stat"><span>Non-net rooms (in the allowance)</span><b>{m2(summary.nonNet)}</b></div>}
          <div className="stat"><span>Gross (net × {summary.factor.toFixed(2)})</span><b>{m2(summary.gross)}</b></div>
          <table className="cats levels-table">
            <thead><tr><th>Level</th><th className="num">Net</th><th className="num">Gross</th></tr></thead>
            <tbody>
              {[...summary.levels].reverse().map((l) => (
                <tr key={l.level.id}><td>{l.level.name}</td><td className="num">{m2(l.net + l.nonNet)}</td><td className="num">{m2(l.gross)}</td></tr>
              ))}
            </tbody>
          </table>
          <p className="small-note">Cores are added in the block plan.</p>
        </div>
        <GrossingCard project={project} dispatch={dispatch} />
        <div className="card">
          <h3>Essential across floors{floorLinks.length ? ` (${floorLinks.length})` : ''}</h3>
          {floorLinks.length === 0 ? (
            <p className="small-note" style={{ margin: 0 }}>Every Essential pair shares a floor.</p>
          ) : (
            <>
              <ul className="rules">
                {floorLinks.map((f) => (
                  <li key={`${f.entry.a}|${f.entry.b}`}><button disabled>
                    <i style={{ background: '#C62828' }} />
                    <span><b>{endLabel(project, f.entry.a).replace(/^.* › /, '')}</b> ↔ <b>{endLabel(project, f.entry.b).replace(/^.* › /, '')}</b>
                      <small>{f.a.map(levelName).join(', ')} / {f.b.map(levelName).join(', ')}</small></span>
                  </button></li>
                ))}
              </ul>
              <p className="small-note">Each needs a stair or lift beside it (Q10).</p>
            </>
          )}
        </div>
        {selDept && selRow ? (
          <SelectedCard
            option={option} row={selRow} dept={selDept} colour={colour.get(selDept.dept) ?? '#999'}
            onCount={(s, n) => edit((o) => setRoomCount(o, s, selRow.level.id, n))}
            onMove={(ids, to) => edit((o) => moveRooms(o, ids, selRow.level.id, to))}
            onSpan={(id, n) => edit((o) => setSpan(o, id, n))}
            onDrag={(e, ids, label) => startDrag(e, { kind: 'line', ids, from: selRow.level.id, label })}
          />
        ) : (
          <div className="card"><h3>Selected</h3><p className="small-note" style={{ margin: 0 }}>Click a department on a floor to see its rooms there, split them across floors, or make a hall rise through two floors.</p></div>
        )}
      </aside>
      <section className="main">
        <div className="toolbar">
          <h2>Stacking</h2>
          <OptionBar project={project} dispatch={dispatch} />
          <span className="sep" />
          <button className="btn small" onClick={() => edit(addLevel)}>Add a level</button>
          <ColoursButton />
        </div>
        <div className="stack-diagram">
          {[...summary.levels].reverse().map((row) => (
            <FloorRow
              key={row.level.id} row={row} widest={widest} colour={colour} selected={sel}
              canRemove={option.levels.length > 1} over={drag?.over === row.level.id && drag.from !== row.level.id}
              onRename={(name) => edit((o) => updateLevel(o, row.level.id, { name }))}
              onHeight={(height) => edit((o) => updateLevel(o, row.level.id, { height }))}
              onRemove={() => {
                if (window.confirm(`Remove ${row.level.name}? Its rooms move to the level ${row.index > 0 ? 'below' : 'above'}.`)) edit((o) => removeLevel(o, row.level.id));
              }}
              onDeptDown={(e, d) => startDrag(e, { kind: 'dept', ids: [d.dept], from: row.level.id, label: splitDeptKey(d.dept)[1] })}
            />
          ))}
        </div>
        <p className="small-note">
          Drag a department to another floor to move all its rooms there. Click one to move or split single space lines. Hatched: a
          void over a double-height space below. Bar lengths are to the same scale on every floor.
        </p>
      </section>
      {drag && (
        <div className="drag-ghost" style={{ left: drag.x + 12, top: drag.y + 8 }}>
          {drag.label}{drag.over && drag.over !== drag.from ? ` → ${levelName(drag.over)}` : ''}
        </div>
      )}
    </div>
  );
}

function FloorRow({ row, widest, colour, selected, canRemove, over, onRename, onHeight, onRemove, onDeptDown }: {
  row: LevelArea; widest: number; colour: Map<string, string>; selected: { dept: string; level: string } | null;
  canRemove: boolean; over: boolean;
  onRename: (name: string) => void; onHeight: (h: number) => void; onRemove: () => void;
  onDeptDown: (e: RPointerEvent, d: DeptOnLevel) => void;
}) {
  return (
    <div className={`floor${over ? ' over' : ''}`} data-level={row.level.id}>
      <div className="floor-head">
        <input className="lvl-name" value={row.level.name} aria-label="Level name" onChange={(e) => onRename(e.target.value)} />
        <label className="lvl-h" title="Floor-to-floor height">
          <input type="number" min={2} max={20} step={0.05} value={row.level.height}
            onChange={(e) => { const v = Number(e.target.value); if (v >= 2 && v <= 20) onHeight(v); }} /> m
        </label>
        <small>{m2(row.net + row.nonNet)} net · {m2(row.gross)} gross</small>
        {canRemove && <button className="lvl-x" onClick={onRemove} aria-label={`Remove ${row.level.name}`} title="Remove this level">×</button>}
      </div>
      <div className="floor-bar" style={{ height: Math.max(44, row.level.height * 12) }}>
        {row.depts.length === 0 && <span className="floor-empty">Empty: drag a department here</span>}
        {row.depts.map((d) => {
          const area = d.net + d.nonNet;
          const sel = selected?.dept === d.dept && selected.level === row.level.id;
          const name = splitDeptKey(d.dept)[1];
          return [
            area > 0 && (
              <div key={d.dept} className={`fseg${sel ? ' sel' : ''}`} style={{ width: `${(area / widest) * 100}%`, background: colour.get(d.dept) }}
                onPointerDown={(e) => onDeptDown(e, d)} title={`${name}: ${m2(area)} on ${row.level.name}. Drag to another floor, or click for its rooms.`}>
                <b>{name}</b><small>{m2(area)}</small>
              </div>
            ),
            d.void > 0 && (
              <div key={`${d.dept}-void`} className="fseg void" style={{ width: `${(d.void / widest) * 100}%`, color: colour.get(d.dept) }}
                title={`Void over ${d.voids.map((v) => v.space.name).join(', ')}: ${m2(d.void)}, not floor area`}>
                <small>void {m2(d.void)}</small>
              </div>
            ),
          ];
        })}
      </div>
    </div>
  );
}

function SelectedCard({ option, row, dept, colour, onCount, onMove, onSpan, onDrag }: {
  option: DesignOption; row: LevelArea; dept: DeptOnLevel; colour: string;
  onCount: (s: DeptOnLevel['rooms'][number]['space'], n: number) => void;
  onMove: (ids: string[], to: string) => void;
  onSpan: (id: string, n: number) => void;
  onDrag: (e: RPointerEvent, ids: string[], label: string) => void;
}) {
  const [facility, name] = splitDeptKey(dept.dept);
  const others = option.levels.filter((l) => l.id !== row.level.id);
  return (
    <div className="card">
      <h3>Selected</h3>
      <div className="pick-title"><span className="chip" style={{ background: colour }} /><b>{name}</b></div>
      <div className="stat"><span>On {row.level.name}</span><b>{m2(dept.net + dept.nonNet)}</b></div>
      {facility && <div className="stat"><span>Facility</span><b>{facility}</b></div>}
      {others.length > 0 && (
        <div className="acts">
          <select className="btn small" value="" onChange={(e) => e.target.value && onMove(dept.rooms.map((r) => r.space.id), e.target.value)} aria-label="Move the department">
            <option value="">Move all to…</option>
            {others.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </div>
      )}
      <ul className="lines">
        {dept.rooms.map(({ space, count }) => (
          <li key={space.id}>
            <span className="grip" onPointerDown={(e) => onDrag(e, [space.id], space.name)} title="Drag to another floor">⠿</span>
            <div className="ln">
              <b>{space.name}</b>
              <small>{space.areaEach.toLocaleString('en-GB')} m² each{space.preferredLevel ? ` · brief: ${space.preferredLevel}` : ''}{space.level ? ` · existing, ${space.level}` : ''}</small>
              <div className="ln-acts">
                {space.quantity > 1 && (
                  <label>
                    <input type="number" min={0} max={space.quantity} value={count} onChange={(e) => onCount(space, Number(e.target.value))} /> of {space.quantity} here
                  </label>
                )}
                {others.length > 0 && (
                  <select value="" onChange={(e) => e.target.value && onMove([space.id], e.target.value)} aria-label={`Move ${space.name}`}>
                    <option value="">Move to…</option>
                    {others.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                )}
                {option.levels.length > 1 && (
                  <select value={option.spans?.[space.id] ?? 1} onChange={(e) => onSpan(space.id, Number(e.target.value))} aria-label={`Height of ${space.name}`}
                    title="A hall, sports hall or atrium can rise through more than one floor, leaving a void above">
                    {option.levels.map((_, i) => <option key={i} value={i + 1}>{i === 0 ? 'One storey' : `${i + 1} storeys`}</option>)}
                  </select>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
      {dept.voids.length > 0 && <p className="small-note">Also a void here over {dept.voids.map((v) => v.space.name).join(', ')} below.</p>}
    </div>
  );
}

function GrossingCard({ project, dispatch }: { project: Project; dispatch: Dispatch<Action> }) {
  const factor = project.grossing?.factor ?? project.bb103?.grossingFactor ?? 1.45;
  const preset = project.grossing?.preset ?? (project.grossing ? 'custom' : project.bb103 ? 'bb103-generator' : 'default');
  const set = (f: number, p?: string) => dispatch({ type: 'update', recipe: (q) => ({ ...q, grossing: { factor: f, ...(p ? { preset: p } : {}) } }) });
  return (
    <div className="card">
      <h3>Net to gross</h3>
      <div className="grossing">
        <input type="number" min={1} max={3} step={0.01} value={factor} aria-label="Net-to-gross factor"
          onChange={(e) => { const v = Number(e.target.value); if (v >= 1 && v <= 3) set(v); }} />
        <select value={preset} onChange={(e) => { const p = GROSSING_PRESETS.find((x) => x.id === e.target.value); if (p) set(p.factor, p.id); }}>
          {GROSSING_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label} ({p.factor.toFixed(2)})</option>)}
          {preset === 'bb103-generator' && <option value="bb103-generator">BB103 generator's suggestion</option>}
          {preset === 'custom' && <option value="custom">Typed in</option>}
        </select>
      </div>
      <p className="small-note">One factor for the project, applied to net area. Non-net rooms from the BB103 generator (toilets, kitchens) are inside it.</p>
    </div>
  );
}
