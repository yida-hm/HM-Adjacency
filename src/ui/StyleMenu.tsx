import { useEffect, useRef, useState, type Dispatch, type ReactNode } from 'react';
import { DEFAULT_FOOTPRINT, DEFAULT_STYLE, drawingStyle, footprintStyle } from '../model/styles';
import type { DrawingStyle, FootprintStyle, Project } from '../model/types';
import type { Action } from '../state/store';

/**
 * The Style button on the Bubbles and Axon toolbars: outline, opacity, text size, line weight, areas, the download
 * background, and for the axon the footprint slabs. Changes show straight away and are saved with the project.
 */
export function StyleMenu({ project, dispatch, kind }: { project: Project; dispatch: Dispatch<Action>; kind: 'bubbles' | 'axon' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  const s = drawingStyle(project.styles?.[kind], kind);
  const set = (patch: Partial<DrawingStyle>) => dispatch({
    type: 'update',
    recipe: (p) => ({ ...p, styles: { ...p.styles, [kind]: { ...p.styles?.[kind], ...patch } } }),
  });
  const reset = () => dispatch({
    type: 'update',
    recipe: (p) => { const { [kind]: _k, ...rest } = p.styles ?? {}; return { ...p, styles: rest }; },
  });

  return (
    <div className="menu" ref={ref}>
      <button className="btn small" onClick={() => setOpen((o) => !o)} aria-expanded={open} title="Outline, opacity, text size and background">Style</button>
      {open && (
        <div className="menu-list style-panel" role="dialog" aria-label={`${kind === 'bubbles' ? 'Bubble' : 'Axon'} style`}>
          <Row label={kind === 'bubbles' ? 'Bubble outline' : 'Block edges'}>
            <Seg value={s.outline} onChange={(v) => set({ outline: v })}
              options={[['white', 'White'], ['dark', 'Dark'], ['shade', 'Shade'], ['none', 'None']]} />
          </Row>
          <Slider label="Edge width" value={s.outlineWidth} min={0} max={4} step={0.1} show={(v) => `${v.toFixed(1)} px`} onChange={(v) => set({ outlineWidth: v })} disabled={s.outline === 'none'} />
          <Slider label="Fill opacity" value={s.opacity} min={0.15} max={1} step={0.05} show={pct} onChange={(v) => set({ opacity: v })} />
          <Slider label="Text size" value={s.textScale} min={0.5} max={2.5} step={0.05} show={pct} onChange={(v) => set({ textScale: v })} />
          <Slider label={kind === 'bubbles' ? 'Line weight' : 'Leader weight'} value={s.lineScale} min={0.25} max={4} step={0.05} show={pct} onChange={(v) => set({ lineScale: v })} />
          <label className="check"><input type="checkbox" checked={s.areas} onChange={(e) => set({ areas: e.target.checked })} /> {kind === 'bubbles' ? 'Areas under the names' : 'Areas in the labels'}</label>
          <Row label="Download background">
            <Seg value={s.background} onChange={(v) => set({ background: v })} options={[['white', 'White'], ['transparent', 'None']]} />
          </Row>
          {kind === 'axon' && <SlabRows project={project} dispatch={dispatch} />}
          <div className="acts" style={{ marginTop: 8 }}>
            <button className="btn small quiet" onClick={reset} disabled={!project.styles?.[kind]}>Back to the defaults</button>
          </div>
          <p className="small-note" style={{ margin: '6px 0 0' }}>Saved with the project; downloads look the same.{kind === 'bubbles' ? '' : ' Slab settings are shared with the block plan’s footprint style.'}</p>
        </div>
      )}
    </div>
  );
}

function SlabRows({ project, dispatch }: { project: Project; dispatch: Dispatch<Action> }) {
  const f = footprintStyle(project.styles?.footprint);
  const set = (patch: Partial<FootprintStyle>) => dispatch({ type: 'update', recipe: (p) => ({ ...p, styles: { ...p.styles, footprint: { ...p.styles?.footprint, ...patch } } }) });
  return (
    <>
      <Row label="Floor slabs">
        <Seg value={f.axon} onChange={(v) => set({ axon: v })} options={[['show', 'Show'], ['hide', 'Hide']]} />
      </Row>
      <Slider label="Slab opacity" value={f.axonOpacity} min={0.1} max={1} step={0.05} show={pct} onChange={(v) => set({ axonOpacity: v })} disabled={f.axon === 'hide'} />
    </>
  );
}

/** The footprint's look in the block plan (corner radius, line, fill), for the Footprint card. */
export function FootprintStyleRows({ project, dispatch }: { project: Project; dispatch: Dispatch<Action> }) {
  const f = footprintStyle(project.styles?.footprint);
  const set = (patch: Partial<FootprintStyle>) => dispatch({ type: 'update', recipe: (p) => ({ ...p, styles: { ...p.styles, footprint: { ...p.styles?.footprint, ...patch } } }) });
  return (
    <div className="style-rows">
      <label className="stat radius-row"><span>Corner radius</span>
        <span><input className="radius" type="number" min={0} step={0.5} value={f.radius || ''} placeholder="0" aria-label="Footprint corner radius, m"
          onChange={(e) => set({ radius: Math.max(0, Number(e.target.value) || 0) })} /> m</span>
      </label>
      <Row label="Line">
        <Seg value={f.line} onChange={(v) => set({ line: v })} options={[['solid', 'Solid'], ['dashed', 'Dashed'], ['none', 'None']]} />
      </Row>
      <Slider label="Line weight" value={f.weight} min={0.25} max={6} step={0.25} show={(v) => `${v} px`} onChange={(v) => set({ weight: v })} disabled={f.line === 'none'} />
      <label className="stat radius-row"><span>Line colour</span>
        <input type="color" value={f.colour} onChange={(e) => set({ colour: e.target.value })} aria-label="Footprint line colour" />
      </label>
      <Slider label="Fill" value={f.fill} min={0} max={1} step={0.05} show={pct} onChange={(v) => set({ fill: v })} />
      {project.styles?.footprint && (
        <button className="btn small quiet" onClick={() => dispatch({ type: 'update', recipe: (p) => { const { footprint: _f, ...rest } = p.styles ?? {}; return { ...p, styles: rest }; } })}>Default look</button>
      )}
    </div>
  );
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className="style-row"><span>{label}</span>{children}</div>;
}

function Seg<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="seg small" role="radiogroup">
      {options.map(([v, l]) => <button key={v} role="radio" aria-checked={v === value} className={v === value ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>)}
    </div>
  );
}

function Slider({ label, value, min, max, step, show, onChange, disabled }: {
  label: string; value: number; min: number; max: number; step: number; show: (v: number) => string; onChange: (v: number) => void; disabled?: boolean;
}) {
  return (
    <label className="slider">
      <span>{label} <b>{show(value)}</b></span>
      <input type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

export { DEFAULT_FOOTPRINT, DEFAULT_STYLE };
