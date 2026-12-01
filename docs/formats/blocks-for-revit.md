# What *Blocks from Adjacency* reads (project file, version 1)

The Revit button in HML-Tools (Accommodation panel) reads the HM Adjacency project file, `<Project> - HM
Adjacency.json` (`format: "hm-adjacency"`, `version: 1`), and places one design option's block plan as Areas
(design decisions Q23, Q26, Q38). It reads only the parts below; everything else in the file can be ignored.
A made-up example: [test-data/sample-project-blocks.json](../../test-data/sample-project-blocks.json).

```jsonc
{
  "format": "hm-adjacency",
  "version": 1,
  "info": { "name": "Sample School", "jobNumber": "HM00000" },
  "departments": [ { "key": "Main school › Teaching", "colour": "#4E95CF" } ],
  "activeOption": "A",
  "options": [
    {
      "id": "A",
      "name": "Option A",
      "levels": [                                   // bottom to top
        { "id": "L1", "name": "Ground floor", "height": 4.5 },
        { "id": "L2", "name": "First floor", "height": 4.2 }
      ],
      "footprints": { "L1": [ { "x": 0, "y": 0 }, { "x": 60, "y": 0 }, { "x": 60, "y": 40 }, { "x": 0, "y": 40 } ] },
      "blocks": [
        { "dept": "Main school › Teaching", "level": "L1", "x": 0, "y": 0, "w": 30, "h": 20, "placed": true }
      ],
      "cores": [ { "id": "C1", "kind": "stair", "name": "Stair 1", "x": 30, "y": 20, "w": 6.6, "h": 3 } ]
    }
  ]
}
```

## Units and coordinates

- Metres throughout. x runs east, y runs north (up the page), as in Revit's plan.
- A block or core is an axis-aligned rectangle: `(x, y)` is its south-west corner, `w` its east–west size, `h` its
  north–south size. Its area is `w × h` m². No rotation.
- The origin is wherever the user drew from (by default the footprint's south-west corner). The button asks for a
  point and puts the origin there, with no rotation (Q38).

## Options and levels

- `options[]` are design options A, B, C… (Q35). Use `activeOption` unless the user picks another; ask when there
  is more than one.
- `levels[]` are bottom to top. `height` is floor-to-floor in metres. A level's elevation is the sum of the heights
  below it, the bottom level at 0 (relative to whatever Revit level the bottom one is matched to).
- Levels are matched to Revit levels by name (ignoring case and surrounding spaces); missing ones are created from
  the heights (Q38).

## Blocks

- One block per department per level (Q26). `dept` is the department key: `"Facility › Department"` (with the
  character U+203A and a space either side) when the brief has facilities, otherwise just the department name.
  The Area's name is the department part.
- A block may have `radius` and an option `cornerRadius` (rounded corners, metres). They are drawing only: make
  the Area a rectangle and ignore them.
- Only blocks with `"placed": true` are on the plan. Blocks without it are still in the tray beside the footprint:
  skip them and say which.
- A block's area already includes its share of circulation and walls (net × the net-to-gross factor), and any void
  over a double-height space below. It is not a room: rooms stay unplaced (*Rooms from SoA* is unchanged).
- `departments[].colour` is the department's colour in the app (`#RRGGBB`), if the button wants to colour a
  colour-fill legend to match.

## Rooms (new, not read by the button yet)

- An option may open departments into their rooms: `openBlocks` lists `"<level id>|<department key>"`, and `rooms[]`
  holds `{ space, level, n, void?, x, y, w, h }`, room `n` (from 0) of space line `space` on that level, a rectangle in
  the same plan metres at the room's net area. `void: true` is the void over a double-height room below.
  `free: true` means the designer sized it freely, so `w × h` may differ from the schedule's area (a derogation).
- The department's block is still there, at its grossed-up area, so a button that only reads blocks keeps working.
  Placing the opened rooms as Revit rooms (matched by space and `n`) would be a change to *Blocks from Adjacency*.

## Cores

- `cores[]` (stairs and lifts) are on every level, the same rectangle on each (Q34). `kind` is `stair` or `lift`.

## Footprints

- `footprints` maps a level ID to its outline (a polygon, corners in order). Optional; the button may draw it as
  detail or ignore it.

## Re-running

Areas are matched by department and level: matched ones are updated (moved, resized), new ones added, and ones
whose department is no longer on that level are listed rather than deleted (Q38).
