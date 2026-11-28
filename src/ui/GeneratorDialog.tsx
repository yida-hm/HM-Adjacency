import { useMemo, useState } from 'react';
import { placesFromFE, type Phase, type Places } from '../model/bb103';
import { DFE_LICENCE, generate, type GeneratorInputs, type GeneratorResult } from '../model/generator';
import type { Bb103Settings } from '../model/types';

const m2 = (n: number) => Math.round(n).toLocaleString('en-GB');

interface Props {
  previous?: Bb103Settings;
  /** How many generated spaces the project already has; they are replaced. */
  existing: number;
  onCancel: () => void;
  onAdd: (inputs: GeneratorInputs, result: GeneratorResult) => void;
}

/** BB103 generator: pupil numbers in, a schedule of spaces out (Q11, Q42). */
export function GeneratorDialog({ previous, existing, onCancel, onAdd }: Props) {
  const [phase, setPhase] = useState<Phase>(previous?.phase ?? 'primary');
  const [byFE, setByFE] = useState(!previous);
  const [fe, setFE] = useState(2);
  const [extra, setExtra] = useState(previous ? (previous.phase === 'primary' ? previous.places.nursery > 0 : previous.places.post16 > 0) : true);
  const [places, setPlaces] = useState<Places>(previous?.places ?? placesFromFE('primary', 2, true));
  const [singleStorey, setSingleStorey] = useState(previous?.singleStorey ?? false);
  const [catering, setCatering] = useState<'full' | 'cook-chill'>(previous?.catering ?? 'full');
  const [sittings, setSittings] = useState(previous?.sittings ?? 2);
  const [fillToMid, setFillToMid] = useState(previous?.fillToMid ?? true);

  const effectivePlaces = byFE ? placesFromFE(phase, fe, extra) : clean(phase, places);
  const inputs: GeneratorInputs = { phase, places: effectivePlaces, singleStorey, catering, sittings, fillToMid };
  const mainPlaces = phase === 'primary' ? effectivePlaces.primary : effectivePlaces.secondary;
  const { result, error } = useMemo(() => {
    if (mainPlaces <= 0) return { result: null, error: 'Enter the number of places.' };
    try { return { result: generate(inputs), error: null }; } catch (e) { return { result: null, error: (e as Error).message }; }
  }, [JSON.stringify(inputs)]); // inputs is rebuilt every render; its JSON is the real dependency

  const setPlace = (k: keyof Places, v: string) => setPlaces((p) => ({ ...p, [k]: Math.max(0, Math.round(Number(v) || 0)) }));
  const switchPhase = (p: Phase) => { setPhase(p); if (!byFE) setPlaces(placesFromFE(p, fe, extra)); };

  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="dialog wide" role="dialog" aria-labelledby="gen-title">
        <header>
          <h2 id="gen-title">Generate spaces from BB103</h2>
          <p>Areas from the BB103 formulas (England, mainstream schools), aimed at the middle of each range. Rooms from DfE's 2026 model schedule for the nearest size of school.</p>
        </header>
        <div className="content gen">
          <div className="form">
            <fieldset>
              <legend>School</legend>
              <div className="seg" role="radiogroup" aria-label="Phase">
                <button className={phase === 'primary' ? 'on' : ''} onClick={() => switchPhase('primary')}>Primary</button>
                <button className={phase === 'secondary' ? 'on' : ''} onClick={() => switchPhase('secondary')}>Secondary</button>
              </div>
              <div className="seg small" role="radiogroup" aria-label="Size by">
                <button className={byFE ? 'on' : ''} onClick={() => setByFE(true)}>Forms of entry</button>
                <button className={!byFE ? 'on' : ''} onClick={() => { setPlaces(placesFromFE(phase, fe, extra)); setByFE(false); }}>Places</button>
              </div>
              {byFE ? (
                <>
                  <label className="row">Forms of entry
                    <input type="number" min={0.5} max={15} step={0.5} value={fe} onChange={(e) => setFE(Math.max(0.5, Number(e.target.value) || 0.5))} />
                  </label>
                  <label className="row check"><input type="checkbox" checked={extra} onChange={(e) => setExtra(e.target.checked)} /> {phase === 'primary' ? 'With nursery' : 'With sixth form'}</label>
                  <p className="hint">
                    {phase === 'primary'
                      ? `${effectivePlaces.primary} Reception–Year 6 places${effectivePlaces.nursery ? `, ${effectivePlaces.nursery} nursery places` : ''}`
                      : `${effectivePlaces.secondary} Year 7–11 places${effectivePlaces.post16 ? `, ${effectivePlaces.post16} post-16 places` : ''}`}
                  </p>
                </>
              ) : phase === 'primary' ? (
                <>
                  <label className="row">Reception–Year 6 places<input type="number" min={0} value={places.primary} onChange={(e) => setPlace('primary', e.target.value)} /></label>
                  <label className="row">Nursery places<input type="number" min={0} value={places.nursery} onChange={(e) => setPlace('nursery', e.target.value)} /></label>
                </>
              ) : (
                <>
                  <label className="row">Year 7–11 places<input type="number" min={0} value={places.secondary} onChange={(e) => setPlace('secondary', e.target.value)} /></label>
                  <label className="row">Post-16 places<input type="number" min={0} value={places.post16} onChange={(e) => setPlace('post16', e.target.value)} /></label>
                </>
              )}
            </fieldset>
            <fieldset>
              <legend>Building</legend>
              <label className="row check"><input type="checkbox" checked={singleStorey} onChange={(e) => setSingleStorey(e.target.checked)} /> Single storey</label>
              <label className="row">Catering
                <select value={catering} onChange={(e) => setCatering(e.target.value as 'full' | 'cook-chill')}>
                  <option value="full">Full-service kitchen</option>
                  <option value="cook-chill">Cook-chill / regeneration</option>
                </select>
              </label>
              <label className="row">Lunch sittings
                <select value={sittings} onChange={(e) => setSittings(Number(e.target.value))}>
                  {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
            </fieldset>
            <label className="row check"><input type="checkbox" checked={fillToMid} onChange={(e) => setFillToMid(e.target.checked)} /> Add "unallocated" area to bring each category to the middle of its range</label>
          </div>

          <div className="preview">
            {error && <p className="notice">{error}</p>}
            {result && (
              <>
                <table className="cats">
                  <thead><tr><th>BB103 category</th><th className="num">Range m²</th><th className="num">Rooms</th><th className="num">Unallocated</th></tr></thead>
                  <tbody>
                    {result.rows.map((r) => (
                      <tr key={r.category}>
                        <td>{r.category}</td>
                        <td className="num">{m2(r.zone.min)}–{m2(r.zone.max)}</td>
                        <td className={`num${r.rooms > r.zone.max ? ' over' : ''}`}>{m2(r.rooms)}</td>
                        <td className="num">{r.balance ? m2(r.balance) : '—'}</td>
                      </tr>
                    ))}
                    <tr className="total">
                      <td>Net</td>
                      <td className="num">{m2(result.net.min)}–{m2(result.net.max)}</td>
                      <td className="num" colSpan={2}>{m2(result.netTotal)}</td>
                    </tr>
                    <tr>
                      <td>Toilets, changing, kitchen, reception</td>
                      <td className="num muted">non-net</td>
                      <td className="num" colSpan={2}>{m2(result.nonNetTotal)}</td>
                    </tr>
                    <tr>
                      <td>Gross (BB103)</td>
                      <td className="num">{m2(result.gross.min)}–{m2(result.gross.max)}</td>
                      <td className="num muted" colSpan={2}>grossing {result.grossingFactor.toFixed(2)}</td>
                    </tr>
                  </tbody>
                </table>
                <ul className="notes">{result.notes.map((n) => <li key={n}>{n}</li>)}</ul>
                <p className="licence">{DFE_LICENCE}</p>
              </>
            )}
          </div>
        </div>
        <footer>
          {existing > 0 && <span className="warn-text">Replaces the {existing} generated lines already in the project, including any edits to them.</span>}
          <button className="btn quiet" onClick={onCancel}>Cancel</button>
          <button className="btn primary" disabled={!result} onClick={() => result && onAdd(inputs, result)}>
            {result ? `Add ${result.spaces.length} lines` : 'Add'}
          </button>
        </footer>
      </div>
    </div>
  );
}

/** Only the places that belong to the phase count. */
function clean(phase: Phase, p: Places): Places {
  return phase === 'primary'
    ? { nursery: p.nursery, primary: p.primary, secondary: 0, post16: 0 }
    : { nursery: 0, primary: 0, secondary: p.secondary, post16: p.post16 };
}
