import { describe, expect, it } from 'vitest';
import { buildAxon, DEFAULT_AXON } from './axon';
import { blockLinks, levelFit, rectangle, rectInPolygon } from './blockplan';
import { setRating, deptRef } from './adjacency';
import { createOption, normaliseOption } from './options';
import { createProject, touch } from './project';
import { closeRooms, moveRooms as moveDeptRooms, openRooms, packRooms, roomName, roomsOf } from './rooms';
import { moveRooms } from './stacking';
import type { DesignOption, Project, Space } from './types';

const sp = (id: string, department: string, areaEach: number, quantity = 1): Space => ({
  id, source: 'brief', name: id, facility: '', department, lineType: 'Room', quantity, areaEach, status: 'new', included: true,
});

function school(): { p: Project; o: DesignOption } {
  const p = touch({ ...createProject('T'), grossing: { factor: 1.5 }, spaces: [sp('Class', 'Teaching', 50, 4), sp('Store', 'Teaching', 10), sp('Office', 'Admin', 20, 2)] });
  let o = normaliseOption(p, { ...createOption(p), footprints: { L1: rectangle(60, 40), L2: rectangle(60, 40) } });
  o = { ...o, blocks: o.blocks!.map((b) => (b.dept === 'Teaching' ? { ...b, x: 0, y: 0, placed: true } : b.dept === 'Admin' ? { ...b, x: 40, y: 0, placed: true } : b)) };
  return { p, o };
}

describe('departments opened into rooms', () => {
  it('lays rooms out in rows across a rectangle from its north side, keeping each room\'s area', () => {
    const box = { x: 0, y: 0, w: 20, h: 15 };
    const areas = [50, 50, 50, 50, 10];
    const r = packRooms(box, areas);
    r.forEach((x, i) => expect(x.w * x.h).toBeCloseTo(areas[i], 2));
    for (const x of r) expect(rectInPolygon(x, rectangle(20, 15))).toBe(true);
    expect(Math.max(...r.map((x) => x.y + x.h))).toBeCloseTo(15, 3); // starts at the north side
  });

  it('opens a department into one room per room of its lines, inside its block, and closes it again', () => {
    const { p, o } = school();
    const open = openRooms(p, o, 'L1', 'Teaching');
    expect(open.openBlocks).toEqual(['L1|Teaching']);
    const rooms = roomsOf(p, open, 'L1', 'Teaching');
    expect(rooms).toHaveLength(5); // 4 classrooms and a store
    const block = open.blocks!.find((b) => b.dept === 'Teaching')!;
    for (const r of rooms) expect(rectInPolygon(r, [{ x: block.x, y: block.y }, { x: block.x + block.w, y: block.y }, { x: block.x + block.w, y: block.y + block.h }, { x: block.x, y: block.y + block.h }])).toBe(true);
    expect(rooms.reduce((s, r) => s + r.w * r.h, 0)).toBeCloseTo(210, 1); // net, not the grossed-up 315
    expect(roomName(p.spaces[0], rooms.find((r) => r.space === 'Class' && r.n === 2)!)).toBe('Class 3');

    // moving all the rooms takes the block with them; closing centres the block on the rooms and keeps them
    const moved = moveDeptRooms(p, open, 'L1', 'Teaching', 5, 2);
    const closed = closeRooms(p, moved, 'L1', 'Teaching');
    expect(closed.openBlocks).toBeUndefined();
    expect(closed.rooms).toHaveLength(5);
    expect(normaliseOption(p, closed).rooms).toHaveLength(5);
  });

  it('follows the stacking: a room moved to another floor leaves, and a reopened department gets its rooms back', () => {
    const { p, o } = school();
    const open = openRooms(p, o, 'L1', 'Teaching');
    const upstairs = normaliseOption(p, moveRooms(open, ['Store'], 'L1', 'L2'));
    expect(roomsOf(p, upstairs, 'L1', 'Teaching').map((r) => r.space)).toEqual(['Class', 'Class', 'Class', 'Class']);
  });

  it('checks an opened department room by room, and measures adjacency from its nearest room', () => {
    const { p, o } = school();
    let open = openRooms(p, o, 'L1', 'Teaching');
    const store = open.rooms!.find((r) => r.space === 'Store')!;
    open = { ...open, rooms: open.rooms!.map((r) => (r === store ? { ...r, x: 39, y: 0 } : r)) }; // over the admin block
    const fit = levelFit(open, 'L1', p);
    expect(fit.overlaps.flat()).toEqual(expect.arrayContaining(['Teaching › Store', 'Admin']));
    const rated = touch({ ...p, adjacencies: setRating(undefined, deptRef('Teaching'), deptRef('Admin'), 'E') });
    expect(blockLinks(rated, open, 'L1')[0].gap).toBe(0); // the store touches admin
  });

  it('draws an opened department\'s rooms in the axon, one box each, with one label', () => {
    const { p, o } = school();
    const shut = buildAxon(p, o, DEFAULT_AXON).levels[0];
    const open = buildAxon(p, openRooms(p, o, 'L1', 'Teaching'), DEFAULT_AXON).levels[0];
    expect(open.faces.length).toBe(shut.faces.length + 4 * 3); // five boxes instead of one
    expect(open.anchors.filter((a) => a.dept === 'Teaching')).toHaveLength(1);
  });
});
