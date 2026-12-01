import { useEffect, useRef, useState, type KeyboardEvent as RKeyboardEvent } from 'react';
import { proportionRoom, sizeRoom, turnRoom, withFree } from '../model/rooms';
import { splitDeptKey } from '../model/project';
import type { RoomBlock } from '../model/types';

const m2 = (n: number) => `${Math.round(n).toLocaleString('en-GB')} m²`;

/** A selected room: the room, its name and department, and the schedule's area for it. */
export interface PickedRoom { r: RoomBlock; name: string; dept: string; schedule: number }

/** Long side to short side. */
const PROPORTIONS: [string, number][] = [['1:1', 1], ['4:3', 4 / 3], ['3:2', 1.5], ['2:1', 2], ['3:1', 3]];
const dims = (n: number) => String(Math.round(n * 10) / 10);
const same = (vals: number[]) => vals.length > 0 && vals.every((v) => Math.abs(v - vals[0]) < 0.005);
const signed = (n: number) => `${n > 0 ? '+' : '−'}${(Math.round(Math.abs(n) * 10) / 10).toLocaleString('en-GB')} m²`;

/**
 * The Selected card for one room or several (shift-click to add rooms; or select every room like this one). Width,
 * depth, proportion and a quarter turn apply to all of them. A room keeps the schedule's area unless that's
 * unticked: then its width and depth are set freely and the difference shows as a derogation.
 */
export function RoomsCard({ rooms, level, colour, onRooms, select, onSelect, onCloseRooms }: {
  rooms: PickedRoom[]; level: string; colour: Map<string, string>;
  onRooms: (list: RoomBlock[]) => void;
  /** Ways to widen the selection: a label and the room keys it selects. */
  select: { label: string; keys: string[]; title?: string }[];
  onSelect: (keys: string[]) => void;
  onCloseRooms: (dept: string) => void;
}) {
  const one = rooms.length === 1 ? rooms[0] : undefined;
  const editable = rooms.filter((x) => !x.r.void);
  const total = rooms.reduce((s, x) => s + x.r.w * x.r.h, 0);
  const off = editable.filter((x) => x.r.free && Math.abs(x.r.w * x.r.h - x.schedule) > 0.05);
  const freeCount = editable.filter((x) => x.r.free).length;
  const lockBox = useRef<HTMLInputElement>(null);
  useEffect(() => { if (lockBox.current) lockBox.current.indeterminate = freeCount > 0 && freeCount < editable.length; });

  const names = new Map<string, number>();
  for (const x of rooms) { const base = x.name.replace(/ \d+( \(void\))?$/, '$1'); names.set(base, (names.get(base) ?? 0) + 1); }
  const depts = [...new Set(rooms.map((x) => x.dept))];

  return (
    <div className="card">
      <h3>Selected</h3>
      {one ? (
        <>
          <div className="pick-title"><span className="chip" style={{ background: colour.get(one.dept) }} /><b>{one.name}</b></div>
          <div className="stat"><span>{splitDeptKey(one.dept)[1]}, {level}</span><b>{m2(total)}</b></div>
        </>
      ) : (
        <>
          <div className="pick-title">
            {depts.slice(0, 4).map((d) => <span key={d} className="chip" style={{ background: colour.get(d) }} />)}
            <b>{rooms.length} rooms</b>
          </div>
          <p className="small-note" style={{ marginTop: 0 }}>{[...names].map(([n, c]) => (c > 1 ? `${n} × ${c}` : n)).join(', ')}</p>
          <div className="stat"><span>Together, on {level}</span><b>{m2(total)}</b></div>
        </>
      )}
      {one?.r.void && <p className="small-note">The void over a double-height room below: cut out of this floor's slab in the axon.</p>}
      {editable.length > 0 && (
        <>
          <RoomsShape rooms={editable.map((x) => x.r)} onRooms={onRooms} />
          <label className="check" title="Untick to set the width and depth freely, when the design's room differs from the client's schedule">
            <input ref={lockBox} type="checkbox" checked={freeCount === 0}
              onChange={(e) => onRooms(editable.map((x) => withFree(x.r, !e.target.checked)))} /> Keep the schedule's area
          </label>
          {one && !one.r.void && (
            one.r.free
              ? <div className="stat"><span>Schedule {m2(one.schedule)}</span><b className={off.length ? 'bad' : ''}>{off.length ? signed(one.r.w * one.r.h - one.schedule) : 'same'}</b></div>
              : null
          )}
          {!one && off.length > 0 && (
            <div className="stat"><span>{off.length} off the schedule</span><b className="bad">{signed(off.reduce((s, x) => s + x.r.w * x.r.h - x.schedule, 0))}</b></div>
          )}
          {freeCount > 0 && <p className="small-note">Sized freely: the width and depth don't follow each other, so the area can differ from the schedule (a derogation to agree with the client). Tick the box to put {freeCount === 1 && one ? 'it' : 'them'} back to the schedule's area.</p>}
        </>
      )}
      {select.length > 0 && (
        <div className="acts">
          {select.map((s) => <button key={s.label} className="btn small" title={s.title} onClick={() => onSelect(s.keys)}>{s.label}</button>)}
        </div>
      )}
      {one && <div className="acts"><button className="btn small quiet" onClick={() => onCloseRooms(one.dept)}>Show the department as one block</button></div>}
      <p className="small-note">
        {one ? 'Shift-click other rooms to change several at once. ' : 'Drag one to move them all; shift-click a room to add it or take it out. '}
        Rooms are at their net area; the rest of the department's area is its circulation. They snap to each other, the blocks, cores, footprint and underlay.
      </p>
    </div>
  );
}

/** Width and depth (typed live), proportion and a quarter turn, for every room given. */
function RoomsShape({ rooms, onRooms }: { rooms: RoomBlock[]; onRooms: (list: RoomBlock[]) => void }) {
  const id = rooms.map((r) => `${r.level}|${r.space}|${r.n}`).join(',');
  const wNow = same(rooms.map((r) => r.w)) ? dims(rooms[0].w) : '';
  const hNow = same(rooms.map((r) => r.h)) ? dims(rooms[0].h) : '';
  const [w, setW] = useState(wNow);
  const [d, setD] = useState(hNow);
  /** The field being typed in keeps what's typed; the other one follows the rooms as they change. */
  const [typing, setTyping] = useState<'w' | 'd' | null>(null);
  useEffect(() => {
    if (typing !== 'w') setW(wNow);
    if (typing !== 'd') setD(hNow);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, wNow, hNow]);
  const ratios = rooms.map((r) => Math.max(r.w, r.h) / Math.min(r.w, r.h));
  const live = (t: string, which: 'w' | 'h') => {
    (which === 'w' ? setW : setD)(t);
    const n = Number(t);
    if (n >= 1 && rooms.some((r) => Math.abs(r[which] - n) > 0.005)) onRooms(rooms.map((r) => sizeRoom(r, { [which]: n })));
  };
  const done = () => { setTyping(null); setW(wNow); setD(hNow); };
  const onEnter = (e: RKeyboardEvent) => { if (e.key === 'Enter') done(); };
  const free = rooms.every((r) => r.free), locked = rooms.every((r) => !r.free);
  const tip = (other: string) => (free ? 'Sized freely: only this side changes.' : locked ? `The ${other} follows, keeping the area.` : `Rooms keeping the schedule's area: the ${other} follows.`);
  return (
    <>
      <div className="stat shape-row"><span title="Width east–west × depth north–south">Size</span>
        <span>
          <input type="number" min={1} step={0.5} value={w} placeholder={wNow ? undefined : 'mixed'} aria-label="Width, east–west, m" title={`East–west. ${tip('depth')}`}
            onFocus={() => setTyping('w')} onChange={(e) => live(e.target.value, 'w')} onBlur={done} onKeyDown={onEnter} />
          {' × '}
          <input type="number" min={1} step={0.5} value={d} placeholder={hNow ? undefined : 'mixed'} aria-label="Depth, north–south, m" title={`North–south. ${tip('width')}`}
            onFocus={() => setTyping('d')} onChange={(e) => live(e.target.value, 'h')} onBlur={done} onKeyDown={onEnter} /> m
        </span>
      </div>
      <div className="stat"><span>Proportion</span><b>{same(ratios) ? `1 : ${(Math.round(ratios[0] * 100) / 100).toLocaleString('en-GB')}` : 'mixed'}</b></div>
      <div className="shape-acts">
        <div className="seg small" role="group" aria-label="Proportion, long side to short side">
          {PROPORTIONS.map(([label, r]) => (
            <button key={label} className={ratios.every((x) => Math.abs(x - r) / r < 0.02) ? 'on' : ''} onClick={() => onRooms(rooms.map((x) => proportionRoom(x, r)))}
              title={r === 1 ? 'Square, keeping each room\'s area' : `Long side ${label.replace(':', ' to ')} short side, keeping each room's area and the way it runs`}>{label}</button>
          ))}
        </div>
        <button className="btn small" onClick={() => onRooms(rooms.map(turnRoom))} disabled={ratios.every((x) => x < 1.01)} title="Swap the width and depth">Turn 90°</button>
      </div>
    </>
  );
}
