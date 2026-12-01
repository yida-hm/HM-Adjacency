# HM Adjacency

A browser tool for early design (RIBA Stages 1–2). It takes a school's spaces, then builds an adjacency matrix,
a bubble diagram, a stacking diagram, a department block plan and an exploded axon. A button in Revit's
Accommodation panel then places the block plan as Areas.

Everything runs in the browser. Files you open stay on your computer, and everything the tool makes is a
download. The design decisions are in [docs/design-decisions.md](docs/design-decisions.md), and the DfE
research behind the BB103 generator and default adjacencies is in [docs/research](docs/research).

## Status

The stages are built in order, each one fully before the next.

| Stage | State |
|---|---|
| **1. Spaces** | **Built.** HM Brief import (with re-import of new revisions), typed-in spaces, the BB103 generator, rooms from Revit (re-import of newer exports; the HML Tools button's file or a room schedule exported as .csv/.txt), department colours, save/open and browser autosave. The Revit half, the *Rooms to Adjacency* button, is being built in HML-Tools. |
| **2. Matrix** | **Built.** Half-matrix with departments expanding to spaces, four ratings, space-level links rolled up onto collapsed departments (Avoid kept visible, disagreements outlined), suggestions from the brief's adjacency text, DfE-based draft presets for primary and secondary, practice presets opened from a file, and saving a matrix as a preset. |
| **3. Bubbles** | **Built.** To-scale force layout of department bubbles that open into their spaces, Essential pulling and Avoid pushing, drag to pin, broken rules flagged red or amber and listed, zoom and pan, SVG and PNG downloads. The layout is saved in the project file. |
| **4. Stacking** | **Built.** Design options A, B, C…; levels with floor-to-floor heights; departments dragged between floors, space lines moved or split; double-height spaces leaving a void; net-to-gross factor with presets; Essential pairs between floors listed. |
| **5. Block plan** | **Built.** One block per department per level, sized from the stacking; footprint typed or drawn; drag, stretch (keeping area), snap; stair and lift cores; fit, overlaps and adjacency rules; SVG and PNG. |
| **6. Axon** | **Built.** Exploded isometric or planometric from four corners, labels on leaders, level tags, assembled model, legend; a 3D bubble view; SVG and PNG. |
| **7. Revit** | **Built in HML-Tools, waiting for a test in Revit.** *Rooms to Adjacency* on branch `rooms-to-adjacency`; *Blocks from Adjacency* on `blocks-from-adjacency`, cut from it (both checked out, not merged). The blocks button reads [docs/formats/blocks-for-revit.md](docs/formats/blocks-for-revit.md) and needs a "Department" area scheme in the model. |

## Running it on this PC

Node.js is a portable copy in `%LOCALAPPDATA%\Programs\nodejs`, on the user PATH. Open a new terminal after
it was installed so the PATH change applies.

```powershell
npm install
npm run dev        # http://localhost:5178
npm test           # unit tests (Vitest)
npm run build      # production build into dist/
npm run build:locked  # the build behind the trial password, as published (see Hosting)
```

**`node_modules` lives outside OneDrive.** In this folder `node_modules` is a junction to
`%LOCALAPPDATA%\HM-Adjacency\node_modules`, so OneDrive doesn't sync thousands of package files. On another PC,
create the junction before `npm install`:

```powershell
New-Item -ItemType Directory -Force "$env:LOCALAPPDATA\HM-Adjacency\node_modules"
New-Item -ItemType Junction -Path node_modules -Target "$env:LOCALAPPDATA\HM-Adjacency\node_modules"
```

To remove the junction, use `cmd /c rmdir node_modules`. That removes only the link.

## How the code is laid out

```
src/model/       the project model: spaces, departments, totals (no browser code; unit-tested)
  types.ts       Space, Department, Project
  project.ts     departments, totals, IDs, which spaces can be edited
  palettes.ts    department colour palettes (preset and custom colours)
  sourceMerge.ts re-importing a source: match by ID, report what changed, flag what's gone
  briefMerge.ts  bringing in a (new revision of an) HM Brief, matched by Brief ID
  revitMerge.ts  bringing in a (newer) Revit rooms export, matched by Revit UniqueId
  adjacency.ts   the matrix: ratings, roll-up onto departments, the rating between two spaces
  bubbles.ts     the bubble diagram: bubbles and links from the matrix, the force layout, rule checks
  options.ts     design options and levels; keeps options consistent with the spaces after every change
  stacking.ts    which level each room is on, net and gross per level, Essential pairs between floors
  blockplan.ts   department blocks, footprints, cores, snapping, stretching, fit and rules
  axon.ts        the exploded axon and 3D bubble view: projection, faces in drawing order
  rooms.ts       departments opened into rooms on the block plan: laying rooms out, keeping them in step
  styles.ts      how the bubbles, axon and footprint are drawn (outline, opacity, text size, rounded outlines)
  underlay.ts    placing an underlay (scale, turn, two-point scale) and the lines blocks snap to
  suggestions.ts suggested links from the brief's adjacency wording
  preset.ts      presets: matching departments, applying, saving a matrix as a preset
  bb103.ts       BB103 area formulas (category zones, net, gross, kitchen, dining, forms of entry)
  generator.ts   the BB103 generator: DfE model room list + BB103 targets -> spaces
src/data/
  dfeModels.json DfE 2026 model room schedules (OGL v3), made by tools/extract_dfe_models.py
  presets/       DfE-based draft adjacency presets, made by tools/make_dfe_presets.py
src/io/          files in and out
  hmBrief.ts     reads an HM Brief .xlsx (template v1.1, Schedule + Info sheets) with SheetJS
  revitRooms.ts  reads a Revit rooms export (docs/formats/revit-rooms.md)
  revitSchedule.ts reads a room schedule exported from Revit as .csv/.txt (docs/formats/revit-schedule.md)
  projectFile.ts the project file (save/open; also what the Revit button will read)
  browserFiles.ts downloads and the file picker
  dxf.ts         reads the lines of a DXF drawing for an underlay
  underlayImport.ts brings a DXF, PDF page (pdf.js) or picture in as an underlay, reading a PDF's scale off its page
  underlayStore.ts keeps the autosave's underlays in IndexedDB
src/state/       the open project, autosaved to the browser on every change
src/ui/          the screens
docs/            design decisions, research notes, file formats (docs/formats)
test-data/       made-up sample files for tests
tools/           scripts that build the bundled data
```

## The BB103 generator

For primary (optionally with nursery) and secondary (optionally with sixth form) schools in England.

- **Inputs:** forms of entry or pupil places, single storey, catering type, lunch sittings.
- **Areas:** BB103 category ranges from the formulas in `bb103.ts`. Tested against DfE's own worked values
  (research note section 2.6).
- **Rooms:** the room list of DfE's 2026 model for the nearest size of school. Teaching rooms are scaled when
  the school isn't a model size. The kitchen is sized by catering type, and the secondary dining room by lunch
  sittings.
- **Unallocated lines:** optional, one per category, to bring each up to the middle of its BB103 range.
- **Non-net rooms:** toilets, changing, kitchens and reception are kept, tagged Non-net, so they appear in the
  diagrams. Circulation, plant, partitions, stairs and lifts are left out; the grossing factor covers them.
- **Grossing:** the suggested factor (1.45, or 1.40 for single-storey cook-chill primaries) is saved with the
  project for the stacking stage.

To refresh the DfE data from a newer workbook (gov.uk, "Design standards: employer's requirements", Schedule of
spaces):

```powershell
python -I tools/extract_dfe_models.py <Schedule_of_Spaces.xlsx> src/data/dfeModels.json
```

## The matrix

- **Help**: *How to use* (toolbar) opens a short guide with a worked example; an empty matrix shows a
  getting-started card; pointing at a diamond names the pair and its rating above the matrix.
- **Ratings** (Q5): Essential, Desirable, Avoid; no entry means no requirement. Click a cell to cycle; shift-click
  or right-click goes back.
- **Pairs** (Q17): department ↔ department, space ↔ space, space ↔ department. Click a department to show its spaces.
  When a department is collapsed, its spaces' links show on its row as outlined letters (strongest positive), with a
  red corner if one of them is Avoid. A space-level rating that disagrees with its departments' rating is outlined
  in orange.
- **The rating between two spaces** (for the stacking stage's checks): their own pair, then space ↔ department, then
  their departments.
- **Suggestions from the brief**: a clause in a space's Adjacencies text that names another space or department
  (plurals and acronyms such as "HE" allowed) becomes a suggested space-level link, rated from its wording
  (research note 4.2). Accept or dismiss each; dismissals are remembered. Only text that names something becomes a
  suggestion: on a worked secondary-school brief, 3 of 48 texts do (most say "within the X department").
- **Presets**: see [docs/formats/preset.md](docs/formats/preset.md). The DfE drafts are our translation of DfE wording
  (DfE publishes no matrix); cells with basis I are inference and need an architect's review.
- Ratings that refer to a department or space no longer in the project are counted on the matrix screen and can
  be removed there.

## The bubble diagram

- **To scale** (Q6): a bubble's area is its net area, and positions are in metres; the scale bar shows the scale.
  A space line with a quantity ("Classroom ×8") is one bubble of the line's total area.
- **Two levels** (Q4): one bubble per department. Double-click a department to open it into its spaces, drawn as a
  cluster inside a tinted outline; double-click a space or the outline to close it. *Show all spaces* and
  *Departments only* open or close them all.
- **Links**: each matrix entry is drawn between whatever is on show at its two ends, so a space-level link joins
  the department bubbles while they're closed and the spaces once they're open. Where several entries land on one
  pair, a positive rating beats Avoid, as in the matrix. Essential is a solid navy line, Desirable dashed blue;
  Avoid lines are drawn only when broken, unless *Show every Avoid pair* is ticked. *Lines over the bubbles* (on by
  default, remembered in the browser) draws the lines on top with a thin white edge, the names on top of them;
  untick it to put the lines underneath.
- **Layout** (Q13): d3-force. Essential pulls the closest pair of bubbles to 1 m apart, Desirable more gently to
  3 m, Avoid pushes out to 12 m, and bubbles don't overlap. An opened department moves as one. Dragging a bubble
  pins it; *Unpin all* lets them go, *Shake* runs the layout again from where things are, and *Start again* lays
  it out from scratch. The first layout of a project is the same every time.
- **Rules** (Q13), measured edge to edge between the closest pair of bubbles: an Essential pair more than **3 m**
  apart is red, an Avoid pair less than **6 m** apart is amber. Broken rules are listed in the side panel; there's
  no score and no optimiser. A force layout can't always meet every rule (a department that must avoid seven
  others, say); the list shows what's left to sort by hand.
- **Saved** in the project file (`bubbles`), with a fingerprint of the bubbles and links: when the matrix or the
  spaces change, the layout settles again from where it was when you next open the tab.
- **Style** (toolbar): the bubbles' outline (white, dark, a darker shade of each colour, or none) and its width,
  fill opacity, text size, line weight, areas under the names on or off, and the download background (white or
  none, for placing over other artwork). Saved with the project; *Back to the defaults* resets it.
- **Downloads**: SVG and PNG (twice screen resolution) of the current view, with the project name as a title. See
  [Downloads and Illustrator](#downloads-and-illustrator).

## Options and stacking

- **Options** (Q35): A, B, C… each have their own levels, stacking, block plan and axon; spaces, matrix and bubbles
  are shared. *New* starts from the brief, *Duplicate* branches from the option on screen.
- **Levels** (Q28): from the Revit model's levels when rooms came from Revit, otherwise enough for the brief's
  preferred levels (at least two; one for a single-storey BB103 school). Floor-to-floor 4.5 m ground, 4.2 m above
  by default. Removing a level moves its rooms down.
- **Stacking** (Q33): rooms start on their preferred level (existing Revit rooms on their own level), otherwise the
  bottom one. Drag a department to another floor to move all its rooms there; click it to move or split single
  space lines ("12 of 24 here").
- **Double-height spaces** (Q28): a space line can rise through several storeys, leaving a void above. The void is
  part of the department's block upstairs but not floor area. The axon draws the block that tall and cuts a
  department's all-void block out of the slab above (see [The axon](#the-axon)).
- **Net to gross** (Q34, Q42): one factor per project, 1.45 by default or the BB103 generator's suggestion, with
  presets (BB103 minimum primary 1.42 / secondary 1.40, 2026 DfE models 1.50). Non-net rooms from the generator
  (toilets, kitchens) are inside the allowance: the factor is spread over all rooms so the gross is still net ×
  factor.
- **Essential across floors** (Q10): Essential pairs with no floor in common are listed; each needs a stair or lift
  beside it.

## The block plan

- **Blocks** (Q26): one per department per level, its area that department's rooms (and voids) on that level
  grossed up. They follow the stacking: when the area changes a block keeps its proportions and centre.
- **Tray**: blocks not yet placed wait east of the footprint and are drawn faint; drag them in. *Back to the tray*
  takes one out again. When a waiting block changes shape, the tray is laid out again so none overlap.
- **Moving and stretching** (Q27): drag to move; the four edge handles stretch a block keeping its area. A moved
  block's sides snap to the edges of other placed blocks, cores and the footprint's corners within 10 pixels,
  otherwise to the grid (0.5 m by default). When stretching, either the edge being dragged or the side that follows
  it (the south side for an east or west handle, the east side for a north or south one) snaps, whichever is
  nearer, so a block can be stretched until its other side lines up with its neighbour. Pink dashed guides show the
  edges it's lined up with while dragging.
- **Align** (toolbar): tidies the placed blocks on the level shown. Working out from the south-west, each block is
  moved (never reshaped) so its sides sit on the nearest edge of the footprint, a core or a block already tidied,
  when one is within 1.5 m, which also closes small gaps. It prefers a position that clears an overlap, and skips a
  move that would overlap another block or leave the footprint. No auto-arrange beyond that.
- **Selected panel**: clicking a block, room (or several), core, the footprint or an underlay opens its settings in a
  panel over the right of the plan (× or Esc closes it). Clicking an empty part of the footprint picks the
  footprint; clicking the same place again picks the underlay under it (and an underlay outside the footprint is
  picked straight away), outlined in pink.
- **Shape**: a block's proportions can be changed before it's placed too. In the tray it has east and south handles
  (its north-west corner stays put). The Selected card takes a typed width or depth, applied as it's typed (the other
  follows, keeping the area), has proportion buttons (1:1, 4:3, 3:2, 2:1, 3:1, long side to short, the way the block
  runs now) and *Turn 90°*. A placed block reshapes about its centre.
- **Rounded corners**: *Corners* (toolbar) sets a radius for every block of the option; a block's own radius (Selected
  card) overrides it, and *Use … m on every block* makes it the plan's radius and clears the others. Drawn in the
  plan, the axon and downloads; areas, fit and rules still use the full rectangle, and the Revit button makes
  rectangles.
- **Axon height**: a block stands as tall as the tallest space in it on that level (*Height* in the Stacking tab);
  the Selected card's *Axon height* overrides it (*Auto*, 1 storey, 2 storeys…).
- **Rooms**: a department's Selected card has *Open into n rooms*. Its block is replaced on the plan by its rooms,
  one rectangle per room on that level (a line of 4 classrooms is 4 rooms), at each room's **net** area, laid out
  inside the block the first time. What's left of the block's grossed-up area is the department's circulation.
  Rooms move, stretch (keeping their area), type a size and snap like blocks; drag the dashed outline round them
  to move them all. *Room outlines* in the toolbar turns the dashed outline off (it then shows only while the
  department is selected, and isn't in the downloads). The void over a double-height room below is a hatched room.
  - **Several rooms**: shift-click (or Ctrl-click) rooms to select several; the card's *Every Classroom (12)* and
    *All of Teaching* select a whole space line or department. Size, proportion and *Turn 90°* then apply to all of
    them, and dragging one moves them all.
  - **Off the schedule**: untick *Keep the schedule's area* and a room's width and depth are set freely (dragging a
    side moves just that side), so it can be bigger or smaller than the client's schedule, a derogation. The card
    shows the difference, and the level card lists every room off the schedule. Tick it again to go back to the
    schedule's area. The stacking, blocks and gross areas still use the schedule. *Show as one block* closes the
  department again, centring the block on its rooms; the rooms keep their places for next time. Rooms follow the
  stacking (a room moved to another floor leaves). An opened department is checked room by room (outside the
  footprint, overlaps) and measured for adjacency from its nearest room. The axon draws its rooms as separate
  blocks with one label for the department. The Revit button doesn't place rooms yet (it still makes the
  department's Area), see [docs/formats/blocks-for-revit.md](docs/formats/blocks-for-revit.md).
- **Underlay**: *Bring in a drawing…* on the Underlay card. A **DXF** (from AutoCAD, or Revit's *Export → CAD
  formats → DXF*) comes in as lines, with its layers (lines, polylines with arcs, circles, ellipses, splines, and
  nested blocks; text, hatches and dimensions are left out). Blocks, rooms and cores **snap** to its line ends and
  its level and upright lines. A **PDF** page (pdf.js, drawn as a picture up to 4000 pixels across), **PNG** or
  **JPG** comes in as a picture to trace over, without snapping. **DWG** can't be read in a browser: save it as DXF.
  It's read on the computer; nothing is uploaded.
  - Scale: a DXF's units come from the file ($INSUNITS) or a guess, and can be changed (mm, cm, m, inches, feet); a
    PDF has *Drawn at 1:*, read from the title block when it says so ("1:100 @ A1", converted to the page's size,
    so an A1 drawing saved as A3 is 1:200; or "Scale 1:200"), else 1:100; the card shows the page size. Any
    underlay can be set by *Scale from two points* (click two points, which snap to line ends, then type the real
    distance), the surest way for a PDF.
  - Place: centred on the footprint when brought in; *Move it by dragging*, *Turn 90°* or a typed rotation.
  - Show: per level (*Hide on…*, *Also show on…*), opacity, under the blocks (default) or *Draw it over the
    blocks*, and a DXF's layers on or off.
  - Saved in the project file (so a colleague opening it gets the underlay) and kept in this browser between
    visits (in IndexedDB, as localStorage is too small for a drawing). Not in the SVG and PNG downloads.
- **Footprint** (Q27): a rectangle typed in, or an outline drawn corner by corner, per level or copied to every
  level. A first footprint is sized for the largest level. For a site outline, trace it over an underlay.
- **Footprint look** (Footprint card, *Look*): corner radius, line (solid, dashed or none), weight and colour, and
  fill. The radius and the slabs' opacity (or hiding them) are used in the axon too. Drawing only: areas use the
  outline as drawn corner by corner.
- **Reshaping the footprint**: click it (or *Reshape on the plan*) to show its corners. Drag a corner to move it;
  drag a side to move it in or out square to itself (the sides next to it stretch); click the + on a side to add a
  corner there, or drag the + to pull one out; double-click a corner to remove it. Corners snap to the grid and line
  up with the other corners, so an L or a notch keeps square corners. An outline that would cross itself, or lose its
  area, is put back. Changes are for the level shown; *Copy to every level* repeats it.
- **Cores** (Q34): stairs (6.6 × 3.0 m) and lifts (2.5 × 2.5 m), the same on every level, counted in gross. The
  level's fit is footprint against blocks + cores. Either can have rounded corners (Selected card), and *Use … m on
  every stair and lift* gives them all the same radius.
- **Stairs** are drawn as a dog-leg: two flights side by side along the long side, a floor landing at one end and a
  half landing at the other, the treads of both flights, the well between them and a walking line with an arrow up
  the first flight. It's parametric: on each level the risers come from that level's floor-to-floor height (no more
  than 170 mm each, split between the two flights) and the going is what the length leaves between the landings
  (landings as deep as a flight is wide, unless set). The Selected card shows risers, flights, riser × going and
  warns when the goings drop under 280 mm; *Fit to floor height* sets the length for 280 mm goings, *Turn 90°*,
  *Swap ends* (where the half landing is) and *Swap flights* (which flight goes up). Figures to check against
  Approved Document K, not a design.
- **Checks**: blocks outside the footprint or overlapping; adjacency lines and the bubble rules between placed
  blocks (Essential over 3 m apart red, Avoid under 6 m amber); for each Essential pair between floors, whether a
  core is within 10 m of both. The level below shows as dashed outlines.

## The axon

- **Exploded axon** (Q30) of the option's block plan: grey slabs from the footprints, department blocks with darker
  side faces, white cores, dashed alignment lines between levels, labels on leaders, level tags (height, gross),
  the assembled model beside it and a legend. Only placed blocks are drawn.
- **View**: isometric or planometric (plan undistorted), from any of the four corners; the gap between levels is
  about 60% of a level's drawn depth unless set, so a big footprint doesn't hide the floor below. The *Explode*
  slider runs from 0 to two and a half times that automatic gap (a gap saved larger is drawn at that limit), and
  the drawing is fitted to the page again as it moves.
- **Heights**: a block rises through as many storeys as its tallest space (*Height* in the Stacking tab), unless the
  block plan's *Axon height* says otherwise. In the assembled model it's one tall block. Exploded, each storey is
  drawn on its own floor: one storey on the floor it starts on, and the storeys above as see-through volumes with
  dashed edges in the void on the floors above. A block on an upper floor that is all void is cut out of that
  floor's slab rather than drawn as a block.
- **Labels and leaders**: drag a label anywhere (either side of the drawing), drag the dot at a leader's end to
  move where it points, and with *Bend* leaders drag the square to move the bend (as Revit's leaders with an
  elbow). While dragging, a label lines up with the other labels and with its own leader's end or bend, a bend
  lines up with its label and end, and an end goes back to the block's middle when near, so leaders run level or
  upright (pink guides show it). Leaders can be *Straight*, *Shoulder* (a short level piece at the label, the
  default) or *Bend*. Everything stays put when zooming or changing the explode gap; turning the model or changing
  the projection starts afresh. *Put the moved labels back* resets them.
- **Style** (toolbar): block edges (white, dark, a darker shade of each colour, or none) and width, block opacity,
  text size, leader weight, areas in the labels, the download background, and the floor slabs shown or hidden and
  their opacity. Saved with the project.
- **3D bubbles** (Q29): a disc per department per level it's on, sized to its area there, at its place in the
  bubble diagram.
- **Downloads** (Q31): SVG and PNG of the view; no 3D model export.

## Downloads and Illustrator

For Illustrator (or InDesign, Affinity), use **SVG**: open it with *File → Open* (not *Place*) and everything comes in
as editable vector paths and live text, at the size it was on screen. PNG is a picture at twice screen
resolution, for slides and emails.

- Each drawing is grouped by what it is, and the groups are named, so they show as named groups in the Layers
  panel: bubbles (*Department-outlines*, *Bubbles*, *Adjacency-lines*, *Bubble-labels*), block plan (*Footprint*,
  *Level-below*, *Blocks*, *Cores*, *Adjacency-lines*), axon (*Levels* with a group per level, *Level-tags*,
  *Labels*, *Assembled*, *Legend*).
- Labels with a white halo come in as two pieces of text, the halo behind (Illustrator doesn't read the setting
  the browser uses for halos, which would cover the letters).
- On-screen extras (handles, the grid, guides, tooltips) are left out.
- The text is set in HK Grotesk Pro. If Illustrator reports a missing font, *Type → Resolve Missing Fonts* (or
  *Find Font*) swaps it.

## Department colours

*Colours* (on the Spaces page's Departments card, and in the Bubbles, Stacking, Block plan and Axon toolbars) opens
one dialog for every stage and download:

- **Palettes**: Standard (the default), Bright, Soft (pastels), Muted, Colour-blind safe (Okabe–Ito), Earth, Warm,
  Cool and Greyscale. Choosing one recolours every department in order; with more departments than colours they
  come round again lighter, then darker. Colours within a palette are kept clearly apart (tested).
- **One department**: pick another colour of the palette, a lighter or darker one, or any colour (colour picker or a
  typed hex code). A department sharing its colour with another is pointed out.
- Nothing changes until *Apply*. The palette is saved with the project, so departments added later take its colours.
- Labels are dark with a white halo, so they read on pale and dark colours alike. Greyscale with one or two
  departments picked out in colour is useful for talking a client through one part of the brief.

## Light and dark

The round button in the top bar sets the look: *Match this computer* (the default, which follows the computer's own
light or dark setting and changes with it), *Light* or *Dark*.

- It's each person's choice, kept in their browser ([src/ui/theme.ts](src/ui/theme.ts)), not saved in the project file.
- In dark, the drawings (bubbles, block plan, axon) stay on a white sheet, because their colours are drawn in and that
  is how they download. Downloads look the same in either theme.
- The colours are CSS variables in [src/styles.css](src/styles.css): `:root` for light, `:root[data-theme="dark"]`
  for dark. A new colour in the stylesheet needs a value in both. The trial sign-in page follows the same choice.
- The interface uses the green scheme of the alternative HM logo (dark teal `#0D5C58`, green `#018961`, sage
  `#92BCA8`, peach `#F2BD9B`; the Site Visit app uses the blue one). Buttons and links use the green a shade darker
  (`#017A56`) so white and small text read clearly. The adjacency ratings stay navy, sky blue and red, so the
  matrix matches the drawings and their downloads.

## The project file

`<Project name> - HM Adjacency.json`, `format: "hm-adjacency"`, version 1:

```
info         { name, jobNumber?, client? }
brief?       { fileName, revision?, importedAt }     the HM Brief it was built from
departments  [ { key, colour } ]                      key = "Facility › Department" when the brief has facilities
palette?     "standard" | "bright" | "soft" | …        the palette last applied; new departments take colours from it
spaces       [ { id, source, name, facility, department, lineType, quantity, areaEach, status, included,
                 clientRef?, partOf?, maxArea?, areaNote?, preferredLevel?, existingRoom?,
                 clientAdjacencies?, missingFromBrief? } ]
adjacencies? [ { a, b, rating: "E"|"D"|"A", source: "user"|"preset"|"brief", note? } ]
                                                      a, b = "d:<department key>" or "s:<space id>", a < b
bubbles?     { positions: { "<d:… or s:…>": { x, y, pinned? } }, expanded: [department key], sig? }
                                                      bubble centres in metres; sig = fingerprint of bubbles and links
grossing?    { factor, preset? }
options?     [ { id, name, levels: [ { id, name, height } ],          levels bottom to top, heights in metres
                 stacking: { <space id>: { <level id>: rooms } }, spans?: { <space id>: storeys },
                 footprints?: { <level id>: [ { x, y } ] },
                 blocks?: [ { dept, level, x, y, w, h, placed?, radius?, storeys? } ],
                 openBlocks?: [ "<level id>|<department key>" ],
                 rooms?: [ { space, level, n, void?, free?, x, y, w, h } ],   rooms of opened departments, net area
                                                       (free: sized freely, its area may differ from the schedule)
                 hideRoomOutlines?: true,               no dashed outline round opened departments
                 cores?: [ { id, kind: "stair"|"lift", name, x, y, w, h, radius?, landing?, flip?, mirror? } ],
                 grid?, cornerRadius? } ]
                                                      plan metres, x east, y north; (x, y) = south-west corner
activeOption?, axon?: { corner, explode?, labels, projection: "iso"|"planometric", show: "blocks"|"bubbles",
                        labelAt?, leaderEnd?, leaderBend?: { "<option>|<show>|<projection>|<corner>|<level>|<department>": [dx, dy] },
                        leader?: "straight"|"elbow" }
styles?      { bubbles?, axon?: { outline?, outlineWidth?, opacity?, textScale?, lineScale?, areas?, background? },
               footprint?: { radius?, line?, weight?, colour?, fill?, axon?: "show"|"hide", axonOpacity? } }
underlays?   [ { id, name, kind: "dxf"|"image", lines?, layerOf?, layers?, hiddenLayers?, image?, px?,
                 scale, x, y, rotation, opacity, levels, snap, onTop?, unlocked?, paperScale? } ]   on one line, last
dismissedSuggestions?, presetsApplied?, bb103?, revit?
```

- `source` is one of `brief`, `manual`, `bb103` or `revit`. The tool never edits the name or area of a brief
  space: change the brief and bring in the new revision.
- `id` is the Brief ID for brief spaces, `M-001`… for spaces typed in, and the Revit UniqueId for Revit rooms.
- What the Revit button reads is set out in [docs/formats/blocks-for-revit.md](docs/formats/blocks-for-revit.md),
  with a made-up example in `test-data/sample-project-blocks.json`.
- Room and Group lines count towards totals by default. Component, Allowance and External lines are brought in
  but left out, as in the Accommodation panel's *Rooms from SoA*.

## Hosting

The app is on GitHub Pages at <https://yida-hm.github.io/HM-Adjacency/>, published from the public
`yida-hm/HM-Adjacency` repo by [.github/workflows/pages.yml](.github/workflows/pages.yml) on every push to `main`.
A public repo means the app's code and anything bundled with it can be seen by anyone, so the practice's
adjacency preset stays out of the bundle (it's opened as a file). Check with IT before office-wide use.

### Trial password

While the tool is on trial, the published site opens only with a shared password.

- **How it works.** `npm run build:locked` builds the app as one JS file and one CSS file, with the fonts and
  images inside them. [scripts/password-gate.mjs](scripts/password-gate.mjs) then encrypts both into
  `app-<hash>.bin` (AES-GCM, with a key made from the password by PBKDF2) and turns `index.html` into a sign-in
  page. Without the password, the site has nothing to read or run.
- **What it doesn't do.** It doesn't hide the code: the repo is public, so anyone can build the app from it. It
  doesn't tell people apart either, because everyone shares one password. Both need different hosting.
- **Setting or changing the password.** The password is the `SITE_PASSWORD` repository secret: on GitHub,
  Settings → Secrets and variables → Actions. Or from a terminal (it asks for the password without showing it):

  ```powershell
  & "$env:LOCALAPPDATA\Programs\gh\bin\gh.exe" secret set SITE_PASSWORD -R yida-hm/HM-Adjacency
  ```

  Then publish again: push to `main`, or Actions → *Publish to GitHub Pages* → *Run workflow*. Without the
  secret, the build stops and nothing is published.
- **Signing in.** Colleagues who tick *Remember me on this computer* stay signed in through later updates,
  until the password changes. Adding `?signout` to the address (`…/HM-Adjacency/?signout`) forgets it.
  Autosave and project files work as before, and nothing anyone enters is sent anywhere.
- **Trying the locked site on this PC:**

  ```powershell
  $env:SITE_PASSWORD = "a test password"; npm run build:locked; npm run preview
  ```

- **Removing it.** In the workflow, change `npm run build:locked` back to `npm run build` and delete its `env` lines.
