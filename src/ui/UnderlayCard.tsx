import { useState, type Dispatch } from 'react';
import { pickFile } from '../io/browserFiles';
import { readUnderlay } from '../io/underlayImport';
import { pageMillimetres, rotateAbout, sheetName, toPlan } from '../model/underlay';
import type { Point, Project, Underlay } from '../model/types';
import type { Action } from '../state/store';

/** DXF drawing units, metres per unit. */
const UNITS: [string, number][] = [['mm', 0.001], ['cm', 0.01], ['m', 1], ['inches', 0.0254], ['feet', 0.3048]];

/**
 * The block plan's Underlay card: bring in a DXF, PDF or picture to trace over, and set how it's shown on this level
 * (opacity, snapping, over or under the blocks), its scale (units, 1:n, or two points), turn and place, and layers.
 */
export function UnderlayCard({ project, dispatch, level, target, calibrating, onCalibrate, onError, focus }: {
  project: Project; dispatch: Dispatch<Action>; level: { id: string; name: string }; target: Point;
  calibrating: string | null; onCalibrate: (id: string | null) => void; onError: (e: unknown) => void;
  /** Just this underlay (picked on the plan), without bringing another in. */
  focus?: string;
}) {
  const all = project.underlays ?? [];
  const here = all.filter((u) => u.levels.includes(level.id));
  const [pick, setPick] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** What was found out bringing the last drawing in (the scale read off a PDF's title block, say). */
  const [note, setNote] = useState<{ id: string; text: string } | null>(null);
  const u = all.find((x) => x.id === (focus ?? pick) && x.levels.includes(level.id)) ?? (focus ? undefined : here[0]);

  const save = (id: string, fn: (u: Underlay) => Underlay) =>
    dispatch({ type: 'update', recipe: (p) => ({ ...p, underlays: (p.underlays ?? []).map((x) => (x.id === id ? fn(x) : x)) }) });
  async function bringIn() {
    const file = await pickFile('.dxf,.pdf,.png,.jpg,.jpeg,.gif,.webp,.dwg');
    if (!file) return;
    setBusy(true);
    try {
      const { underlay: nu, note: n } = await readUnderlay(file, level.id, target, (pages) => {
        const t = window.prompt(`The PDF has ${pages} pages. Which page?`, '1');
        return t === null ? null : Number(t) || 1;
      });
      dispatch({ type: 'update', recipe: (p) => ({ ...p, underlays: [...(p.underlays ?? []), nu] }) });
      setPick(nu.id);
      setNote(n ? { id: nu.id, text: n } : null);
    } catch (e) { onError(e); } finally { setBusy(false); }
  }
  /** The middle of the drawing on the plan, to turn it about. */
  const middle = (x: Underlay): Point => {
    if (x.kind === 'image' && x.px) return toPlan(x, x.px[0] / 2, x.px[1] / 2);
    const l = x.lines ?? [];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < l.length; i += 2) { x0 = Math.min(x0, l[i]); x1 = Math.max(x1, l[i]); y0 = Math.min(y0, l[i + 1]); y1 = Math.max(y1, l[i + 1]); }
    return toPlan(x, (x0 + x1) / 2, (y0 + y1) / 2);
  };
  const others = all.filter((x) => !x.levels.includes(level.id));

  return (
    <div className="card">
      <h3>{focus ? 'Selected underlay' : 'Underlay'}</h3>
      {!focus && <>
      <div className="acts" style={{ marginTop: 0 }}>
        <button className="btn small" onClick={bringIn} disabled={busy}>{busy ? 'Reading…' : 'Bring in a drawing…'}</button>
      </div>
      {!all.length && <p className="small-note">A DXF (from AutoCAD, or Revit's Export → CAD formats → DXF) comes in as lines that blocks and rooms snap to. A PDF page, PNG or JPG comes in as a picture to trace over. DWG: save it as DXF first. Read on this computer; nothing is uploaded.</p>}
      {others.length > 0 && (
        <label className="stat radius-row"><span>Also show on {level.name}</span>
          <select value="" onChange={(e) => { const id = e.target.value; if (id) { save(id, (x) => ({ ...x, levels: [...x.levels, level.id] })); setPick(id); } }}>
            <option value="">Choose…</option>
            {others.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
      )}
      {here.length > 1 && (
        <div className="seg small" role="tablist" style={{ flexWrap: 'wrap' }}>
          {here.map((x) => <button key={x.id} className={x.id === u?.id ? 'on' : ''} onClick={() => setPick(x.id)} title={x.name}>{x.name.length > 16 ? `${x.name.slice(0, 15)}…` : x.name}</button>)}
        </div>
      )}
      </>}
      {u && (
        <>
          <div className="pick-title" style={{ marginTop: 6 }}><b title={u.name}>{u.name}</b></div>
          <label className="slider"><span>Opacity <b>{Math.round(u.opacity * 100)}%</b></span>
            <input type="range" min={0.05} max={1} step={0.05} value={u.opacity} onChange={(e) => save(u.id, (x) => ({ ...x, opacity: Number(e.target.value) }))} />
          </label>
          {u.kind === 'dxf' && <label className="check"><input type="checkbox" checked={u.snap} onChange={(e) => save(u.id, (x) => ({ ...x, snap: e.target.checked }))} /> Snap to its lines</label>}
          <label className="check"><input type="checkbox" checked={!!u.onTop} onChange={(e) => save(u.id, (x) => ({ ...x, onTop: e.target.checked || undefined }))} /> Draw it over the blocks</label>
          <label className="check"><input type="checkbox" checked={!!u.unlocked} onChange={(e) => save(u.id, (x) => ({ ...x, unlocked: e.target.checked || undefined }))} /> Move it by dragging</label>

          {u.kind === 'dxf' ? (
            <label className="stat radius-row"><span>Drawing units</span>
              <select value={UNITS.find(([, m]) => Math.abs(m - u.scale) / m < 1e-6)?.[1] ?? ''} onChange={(e) => {
                const m = Number(e.target.value); const c = middle(u);
                save(u.id, (x) => ({ ...x, scale: m, x: c.x + (x.x - c.x) * (m / x.scale), y: c.y + (x.y - c.y) * (m / x.scale) }));
              }}>
                {!UNITS.some(([, m]) => Math.abs(m - u.scale) / m < 1e-6) && <option value="">set from two points</option>}
                {UNITS.map(([l, m]) => <option key={l} value={m}>{l}</option>)}
              </select>
            </label>
          ) : u.paperScale ? (
            <label className="stat radius-row"><span>Drawn at 1 :</span>
              <input className="radius" type="number" min={1} step={1} value={u.paperScale} aria-label="Scale the PDF was drawn at"
                onChange={(e) => { const n = Number(e.target.value); if (n > 0) { const c = middle(u); save(u.id, (x) => { const f = n / (x.paperScale ?? n); return { ...x, paperScale: n, scale: x.scale * f, x: c.x + (x.x - c.x) * f, y: c.y + (x.y - c.y) * f }; }); } }} />
            </label>
          ) : null}
          {u.paperScale && (() => {
            const mm = pageMillimetres(u);
            if (!mm) return null;
            return <div className="stat"><span>Page</span><b>{sheetName(mm) ?? `${Math.round(mm[0])} × ${Math.round(mm[1])} mm`}</b></div>;
          })()}
          {note?.id === u.id && <p className="small-note">{note.text}</p>}
          {u.paperScale && note?.id !== u.id && <p className="small-note">1:n is the scale on this page's paper size: an A1 drawing at 1:100 saved as an A3 PDF is 1:200.</p>}
          <div className="acts">
            <button className={`btn small${calibrating === u.id ? ' primary' : ''}`} onClick={() => onCalibrate(calibrating === u.id ? null : u.id)}
              title="Click two points on the drawing a known distance apart, then type the distance">{calibrating === u.id ? 'Click two points…' : 'Scale from two points'}</button>
            <button className="btn small" onClick={() => save(u.id, (x) => rotateAbout(x, middle(x), 90))}>Turn 90°</button>
          </div>
          <label className="stat radius-row"><span>Rotation</span>
            <span><input className="radius" type="number" step={0.5} value={Math.round(u.rotation * 100) / 100} aria-label="Rotation, degrees anticlockwise"
              onChange={(e) => { const d = Number(e.target.value) || 0; save(u.id, (x) => rotateAbout(x, middle(x), d - x.rotation)); }} /> °</span>
          </label>
          {u.kind === 'dxf' && (u.layers?.length ?? 0) > 1 && (
            <details className="look"><summary>Layers ({u.layers!.length - (u.hiddenLayers?.length ?? 0)} of {u.layers!.length} shown)</summary>
              <div className="layer-list">
                {u.layers!.map((l) => (
                  <label key={l} className="check"><input type="checkbox" checked={!u.hiddenLayers?.includes(l)}
                    onChange={(e) => save(u.id, (x) => { const h = new Set(x.hiddenLayers ?? []); if (e.target.checked) h.delete(l); else h.add(l); return { ...x, hiddenLayers: [...h] }; })} /> {l}</label>
                ))}
              </div>
            </details>
          )}
          <div className="acts">
            <button className="btn small quiet" onClick={() => save(u.id, (x) => ({ ...x, levels: x.levels.filter((l) => l !== level.id) }))}>Hide on {level.name}</button>
            <button className="btn small quiet danger" onClick={() => {
              if (window.confirm(`Remove the underlay "${u.name}" from the project (every level)?`)) dispatch({ type: 'update', recipe: (p) => ({ ...p, underlays: (p.underlays ?? []).filter((x) => x.id !== u.id) }) });
            }}>Remove</button>
          </div>
          <p className="small-note">{focus ? 'Click the same place on the plan again to pick what\'s under it. ' : 'Click it on the plan to edit it in the panel there. '}Saved with the project file. Not in the SVG and PNG downloads.</p>
        </>
      )}
    </div>
  );
}
