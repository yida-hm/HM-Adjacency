import { createContext, useContext, useMemo, useState } from 'react';
import { applyPalette, colourAt, normaliseHex, paletteById, PALETTES } from '../model/palettes';
import { departmentTotals, splitDeptKey } from '../model/project';
import type { Project } from '../model/types';

/** Opens the Colours dialog from any stage, optionally on one department. Provided by App. */
export const ColoursContext = createContext<(focus?: string) => void>(() => {});
export const useOpenColours = () => useContext(ColoursContext);

/** A toolbar button that opens the Colours dialog. */
export function ColoursButton() {
  const open = useOpenColours();
  return <button className="btn small" onClick={() => open()} title="Department colours: a preset palette or your own">Colours</button>;
}

interface Props {
  project: Project;
  focus?: string;
  onCancel: () => void;
  onApply: (colours: Record<string, string>, palette: string) => void;
}

/**
 * Department colours: choose a preset palette for every department, then change any single department to another
 * palette colour or a custom one. Nothing changes until Apply.
 */
export function ColoursDialog({ project, focus, onCancel, onApply }: Props) {
  const totals = useMemo(() => departmentTotals(project), [project]);
  const [palette, setPalette] = useState(paletteById(project.palette).id);
  const [draft, setDraft] = useState<Record<string, string>>(() => Object.fromEntries(project.departments.map((d) => [d.key, d.colour])));
  const [sel, setSel] = useState(focus && draft[focus] ? focus : totals[0]?.key);
  const [hex, setHex] = useState(sel ? draft[sel] : '');

  const pal = paletteById(palette);
  const choose = (key: string) => { setSel(key); setHex(draft[key]); };
  const setColour = (key: string, colour: string) => { setDraft((d) => ({ ...d, [key]: colour })); setHex(colour); };
  function pickPalette(id: string) {
    const p = paletteById(id);
    setPalette(id);
    const next = Object.fromEntries(applyPalette(totals.map((t) => ({ key: t.key, colour: draft[t.key] })), p).map((d) => [d.key, d.colour]));
    setDraft((d) => ({ ...d, ...next }));
    if (sel) setHex(next[sel] ?? draft[sel]);
  }
  const same = sel ? totals.filter((t) => t.key !== sel && draft[t.key]?.toLowerCase() === draft[sel]?.toLowerCase()) : [];
  const typed = normaliseHex(hex);
  const totalArea = totals.reduce((a, t) => a + t.area, 0) || 1;
  const name = (key: string) => splitDeptKey(key)[1];
  // Lighter and darker versions of the palette, as used when there are more departments than colours.
  const extra = [1, 2].map((round) => pal.colours.map((_, i) => colourAt(pal, i + round * pal.colours.length)));

  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="dialog wide" role="dialog" aria-labelledby="col-title" onKeyDown={(e) => { if (e.key === 'Escape') onCancel(); }}>
        <header>
          <h2 id="col-title">Department colours</h2>
          <p>Choose a palette for every department, then change any one department below. Used in every stage and in downloads.</p>
        </header>
        <div className="content colours">
          <div>
            <h4>Palettes</h4>
            <div className="pals" role="radiogroup" aria-label="Palette">
              {PALETTES.map((p) => (
                <button key={p.id} role="radio" aria-checked={p.id === palette} className={`pal${p.id === palette ? ' on' : ''}`} onClick={() => pickPalette(p.id)}>
                  <span className="strip">{p.colours.map((c) => <i key={c} style={{ background: c }} />)}</span>
                  <b>{p.name}</b>
                  <small>{p.note}</small>
                </button>
              ))}
            </div>
          </div>

          <div>
            <h4>Preview</h4>
            <div className="cbar" aria-hidden>
              {totals.map((t) => <i key={t.key} title={name(t.key)} style={{ background: draft[t.key], width: `${Math.max(1.5, (t.area / totalArea) * 100)}%` }} />)}
            </div>

            <div className="cgrid">
              <div>
                <h4>Departments</h4>
                <ul className="cdepts">
                  {totals.map((t) => {
                    const [facility, dept] = splitDeptKey(t.key);
                    return (
                      <li key={t.key}>
                        <button className={t.key === sel ? 'on' : ''} onClick={() => choose(t.key)} aria-pressed={t.key === sel}>
                          <span className="chip" style={{ background: draft[t.key] }} />
                          <span className="k">{dept}{facility && <small> · {facility}</small>}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {sel && (
                <div className="cpick">
                  <div className="pick-title"><span className="chip big" style={{ background: draft[sel] }} /><b>{name(sel)}</b></div>
                  <h4>{pal.name}</h4>
                  <div className="swatches">
                    {pal.colours.map((c) => <SwatchButton key={c} colour={c} on={draft[sel]} onPick={(v) => setColour(sel, v)} />)}
                  </div>
                  <div className="swatches lighter">
                    {extra.flat().map((c) => <SwatchButton key={c} colour={c} on={draft[sel]} onPick={(v) => setColour(sel, v)} />)}
                  </div>
                  <h4>Custom</h4>
                  <div className="custom">
                    <label className="swatch big" style={{ background: draft[sel] }} title="Pick any colour">
                      <input type="color" value={normaliseHex(draft[sel]) ?? '#999999'} onChange={(e) => setColour(sel, e.target.value.toUpperCase())} aria-label={`Custom colour for ${name(sel)}`} />
                    </label>
                    <input className="hex" value={hex} spellCheck={false} aria-label="Hex colour"
                      onChange={(e) => { setHex(e.target.value); const v = normaliseHex(e.target.value); if (v) setDraft((d) => ({ ...d, [sel]: v.toUpperCase() })); }} />
                    {!typed && <span className="warn-text">Type a colour like #4E95CF</span>}
                  </div>
                  {same.length > 0 && <p className="small-note warn-text">Same colour as {same.map((t) => name(t.key)).join(', ')}.</p>}
                </div>
              )}
            </div>
          </div>
        </div>
        <footer>
          <button className="btn quiet" onClick={onCancel}>Cancel</button>
          <button className="btn primary" onClick={() => onApply(draft, palette)}>Apply</button>
        </footer>
      </div>
    </div>
  );
}

function SwatchButton({ colour, on, onPick }: { colour: string; on: string | undefined; onPick: (c: string) => void }) {
  const active = on?.toLowerCase() === colour.toLowerCase();
  return <button className={`sw${active ? ' on' : ''}`} style={{ background: colour }} title={colour} aria-label={colour} aria-pressed={active} onClick={() => onPick(colour)} />;
}
