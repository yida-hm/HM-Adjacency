/** Where a space came from. The HM Brief owns 'brief' spaces; the tool never edits their name or area. */
export type SpaceSource = 'brief' | 'manual' | 'bb103' | 'revit';

/** Existing (kept) or new-build. */
export type SpaceStatus = 'new' | 'existing';

/** HM Brief line types (HM Brief template v1.1, Lists sheet). */
export type LineType = 'Room' | 'Group' | 'Component' | 'Allowance' | 'External';

export const LINE_TYPES: LineType[] = ['Room', 'Group', 'Component', 'Allowance', 'External'];

/**
 * One space line: one HM Brief line ("Classroom x 12 @ 65 m²" is one space with quantity 12),
 * a space typed in by hand, a BB103-generated line, or a room read from a Revit model.
 */
export interface Space {
  /** Stable ID: the Brief ID (BR-0001), M-001 for manual spaces, BB-… for BB103 lines, the Revit UniqueId for Revit rooms. */
  id: string;
  source: SpaceSource;
  name: string;
  /** Facility, for briefs with several (Primary, Nursery, Community hub…). Blank when there's only one. */
  facility: string;
  department: string;
  lineType: LineType;
  quantity: number;
  /** Net area of one room, m². */
  areaEach: number;
  status: SpaceStatus;
  /** Counted in totals and shown in the diagrams. Room and Group lines are included by default. */
  included: boolean;
  /** From the brief, kept for reference. */
  clientRef?: string;
  partOf?: string;
  maxArea?: number;
  areaNote?: string;
  preferredLevel?: string;
  existingRoom?: string;
  /** The client's adjacency wording (free text), used later to suggest matrix entries. */
  clientAdjacencies?: string;
  /** Set when a brief space is no longer in the latest brief revision. Never deleted automatically. */
  missingFromBrief?: boolean;
  /** BB103 area category (Basic teaching… or Non-net), for generated spaces. */
  bb103Category?: string;
  /** Revit rooms: the room number and the level the room is on (an existing room stays on its level). */
  roomNumber?: string;
  level?: string;
  /** Revit rooms linked to an HM Brief line (their BriefID parameter). */
  linkedBriefId?: string;
  /** Set when a Revit room is no longer in the latest export. Never deleted automatically. */
  missingFromRevit?: boolean;
}

/** Adjacency ratings (Q5): Essential, Desirable, Avoid. No entry = no requirement. */
export type Rating = 'E' | 'D' | 'A';

/** One end of an adjacency: a department ("d:" + department key) or a space ("s:" + space ID). */
export type EndRef = `d:${string}` | `s:${string}`;

/** A rated pair (Q17): department ↔ department, space ↔ space, or space ↔ department. Stored with a < b. */
export interface Adjacency {
  a: EndRef;
  b: EndRef;
  rating: Rating;
  /** Who set it: the user, a preset, or a suggestion from the brief's adjacency text the user accepted. */
  source: 'user' | 'preset' | 'brief';
  note?: string;
}

/** The Revit rooms export the Revit spaces came from (docs/formats/revit-rooms.md). */
export interface RevitRef {
  fileName: string;
  modelId: string;
  modelTitle: string;
  phase: string;
  exportedAt: string;
  importedAt: string;
  levels: { id: string; name: string; elevation: number }[];
}

/** What the BB103 generator was last run with, so it can be re-run and the stacking stage can use the grossing factor. */
export interface Bb103Settings {
  phase: 'primary' | 'secondary';
  places: { nursery: number; primary: number; secondary: number; post16: number };
  singleStorey: boolean;
  catering: 'full' | 'cook-chill';
  sittings: number;
  fillToMid: boolean;
  /** The DfE 2026 model the room list was borrowed from, e.g. "2FE_Primary and Nursery". */
  modelId: string;
  /** Suggested net-to-gross factor for the stacking stage. */
  grossingFactor: number;
  generatedAt: string;
}

export interface Department {
  /** Department key: "Facility › Department" when the brief has facilities, else the department name. */
  key: string;
  colour: string;
}

export interface BriefRef {
  fileName: string;
  revision?: string;
  importedAt: string;
}

/**
 * The bubble diagram's layout (stage 3), shared by all options (Q35). Positions are bubble centres in metres,
 * since the bubbles are drawn to scale (Q6).
 */
export interface BubbleLayout {
  /** By department ("d:…") or space ("s:…") reference. A dragged bubble is pinned (Q13). */
  positions: Record<string, { x: number; y: number; pinned?: boolean }>;
  /** Departments opened up to show their spaces (Q4). */
  expanded: string[];
  /** Fingerprint of the bubbles and links the layout was settled for. When it changes, the layout settles again. */
  sig?: string;
}

/** A floor of a design option, bottom to top. Floor-to-floor height in metres (Q28). */
export interface Level {
  id: string;
  name: string;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

/**
 * A department block on one level of the block plan (Q26, Q27): a rectangle in metres, x east and y north, (x, y)
 * its south-west corner. Its area follows the department's area on that level; stretching it keeps the area.
 */
export interface Block {
  dept: string;
  level: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Moved onto the plan by the user. Blocks not yet placed wait in a tray beside the footprint. */
  placed?: boolean;
  /** Corner radius, metres, for this block only; not set: the plan's. Drawing only: areas are of the rectangle. */
  radius?: number;
  /**
   * How many storeys the block rises through in the axon (a sports hall, an atrium). Not set: as tall as the
   * tallest space in it on this level (the height set in the Stacking tab).
   */
  storeys?: number;
}

/**
 * A stair or lift core: the same rectangle on every level, counted in gross (Q34). A stair is drawn as a dog-leg:
 * two flights side by side along its long side, a floor landing at one end and a half landing at the other, with
 * its risers worked out from each level's floor-to-floor height.
 */
export interface Core {
  id: string;
  kind: 'stair' | 'lift';
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Corner radius, metres (not set: square corners). Drawing only. */
  radius?: number;
  /** Stairs: depth of each landing, metres. Not set: the width of a flight. */
  landing?: number;
  /** Stairs: the half landing at the west (or south) end instead of the east (or north). */
  flip?: boolean;
  /** Stairs: the other flight is the one going up. */
  mirror?: boolean;
}

/**
 * One room of a department opened into its rooms on the block plan: room `n` (from 0) of a space line on a level,
 * a rectangle at the room's net area (the rest of the department's grossed-up area is its circulation). A `void`
 * room is the void over a double-height room below.
 */
export interface RoomBlock {
  space: string;
  level: string;
  n: number;
  void?: boolean;
  /**
   * Its width and depth are set freely, so its area can differ from the schedule (a derogation agreed with the
   * client). Not set: the room keeps the schedule's area as it is reshaped.
   */
  free?: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A design option (Q35): its own stacking, block plan and axon. Spaces, matrix and bubbles are shared. */
export interface DesignOption {
  id: string;
  name: string;
  /** Bottom to top. */
  levels: Level[];
  /** Where each counted space line's rooms are: space ID → level ID → number of rooms (Q33). */
  stacking: Record<string, Record<string, number>>;
  /** Space lines rising through more than one level (halls, atria), leaving a void above: space ID → levels (Q28). */
  spans?: Record<string, number>;
  /** Block plan footprint outline per level ID (Q27). */
  footprints?: Record<string, Point[]>;
  blocks?: Block[];
  /** Departments shown as their rooms, "levelId|department". */
  openBlocks?: string[];
  /** Rooms of departments opened on the block plan (kept, with their places, when the department is closed again). */
  rooms?: RoomBlock[];
  /** Block plan: no dashed outline round a department opened into rooms (shown only while it's selected). */
  hideRoomOutlines?: boolean;
  cores?: Core[];
  /** Block plan snap grid, metres. */
  grid?: number;
  /** Corner radius of the department blocks, metres (0 or not set: square corners). Drawing only. */
  cornerRadius?: number;
}

/** Net-to-gross factor (Q34, Q42). */
export interface Grossing {
  factor: number;
  /** Which preset it came from, if any. */
  preset?: string;
}

/** How the axon is drawn (Q29, Q30). */
export interface AxonSettings {
  /** Which corner it's seen from, 0–3. */
  corner: number;
  /** Gap between exploded levels, metres. Not set: about 60% of a level's drawn depth, so levels don't hide each other. */
  explode?: number;
  labels: boolean;
  projection: 'iso' | 'planometric';
  show: 'blocks' | 'bubbles';
  /**
   * Labels moved by hand: where each sits from the end of its leader, in drawing units, by
   * "option|show|projection|corner|level|department". Turning the model or changing the drawing starts afresh.
   */
  labelAt?: Record<string, [number, number]>;
  /** Leaders: a straight line, a short shoulder at the label then straight (default), or with a bend (elbow). */
  leader?: 'straight' | 'shoulder' | 'elbow';
  /** Leader ends moved off the block's top centre, and bends moved, by the same keys and units as labelAt. */
  leaderEnd?: Record<string, [number, number]>;
  leaderBend?: Record<string, [number, number]>;
}

/**
 * A drawing brought in to trace over on the block plan: the lines of a DXF, or a picture (a PDF page, PNG or JPG).
 * Placed in plan metres by a scale, a rotation and where its origin goes; shown on the levels it's set for.
 */
export interface Underlay {
  id: string;
  /** The file it came from. */
  name: string;
  kind: 'dxf' | 'image';
  /** DXF: segments x1, y1, x2, y2, … in drawing units, and each segment's layer. */
  lines?: number[];
  layerOf?: number[];
  layers?: string[];
  hiddenLayers?: string[];
  /** A picture: a data URL and its size in pixels. */
  image?: string;
  px?: [number, number];
  /** Metres per drawing unit (DXF) or per pixel (a picture). */
  scale: number;
  /** Where the drawing's origin (a picture: its bottom-left corner) goes on the plan, metres. */
  x: number;
  y: number;
  /** Degrees, anticlockwise. */
  rotation: number;
  opacity: number;
  /** Level IDs it's shown on. */
  levels: string[];
  /** Blocks, rooms and cores snap to its lines (DXF). */
  snap: boolean;
  /** Drawn over the blocks rather than under them. */
  onTop?: boolean;
  /** Can be dragged to move it. */
  unlocked?: boolean;
  /** A PDF page: the scale it was drawn at (1:n), when known. */
  paperScale?: number;
}

/** How a drawing looks (bubbles or axon). Every field optional: not set means the default. */
export interface DrawingStyle {
  /** Edge round each bubble or block: white (default), dark, a darker shade of its colour, or none. */
  outline?: 'white' | 'dark' | 'shade' | 'none';
  /** Edge width, pixels on screen. */
  outlineWidth?: number;
  /** Fill opacity of bubbles or blocks, 0.15–1. */
  opacity?: number;
  /** Text size as a multiple of the default. */
  textScale?: number;
  /** Line weight of adjacency lines and leaders, as a multiple of the default. */
  lineScale?: number;
  /** Areas under the names. */
  areas?: boolean;
  /** Downloads on a white sheet, or with no background (for placing over other artwork). */
  background?: 'white' | 'transparent';
}

/** How the footprint is drawn in the block plan and as the axon's slabs. Drawing only: areas use the outline. */
export interface FootprintStyle {
  /** Corner radius, metres. */
  radius?: number;
  line?: 'solid' | 'dashed' | 'none';
  /** Line weight, pixels. */
  weight?: number;
  colour?: string;
  /** Fill opacity in the block plan, 0–1. */
  fill?: number;
  /** The slabs in the axon: shown (default) or left out. */
  axon?: 'show' | 'hide';
  /** Slab opacity in the axon, 0.1–1. */
  axonOpacity?: number;
}

export interface DrawingStyles {
  bubbles?: DrawingStyle;
  axon?: DrawingStyle;
  footprint?: FootprintStyle;
}

export interface ProjectInfo {
  name: string;
  jobNumber?: string;
  client?: string;
}

export interface Project {
  format: 'hm-adjacency';
  version: 1;
  info: ProjectInfo;
  brief?: BriefRef;
  bb103?: Bb103Settings;
  revit?: RevitRef;
  departments: Department[];
  /** The adjacency matrix: one entry per rated pair (stage 2). */
  adjacencies?: Adjacency[];
  /** Suggestions from the brief's adjacency text that the user dismissed (suggestion keys). */
  dismissedSuggestions?: string[];
  /** Presets applied to the matrix, most recent last. */
  presetsApplied?: { name: string; appliedAt: string }[];
  /** The bubble diagram (stage 3). */
  bubbles?: BubbleLayout;
  /** The department colour palette last applied (palettes.ts); new departments take their colour from it. */
  palette?: string;
  /** Net-to-gross factor; when not set, the BB103 generator's suggestion or 1.45. */
  grossing?: Grossing;
  /** Design options A, B, C… for stacking, block plan and axon (stages 4–6). */
  options?: DesignOption[];
  activeOption?: string;
  axon?: AxonSettings;
  /** How the bubbles, axon and footprint are drawn (outline, opacity, text size, background…). */
  styles?: DrawingStyles;
  /** Drawings to trace over on the block plan (DXF lines, or pictures of PDFs and images). */
  underlays?: Underlay[];
  spaces: Space[];
  createdAt: string;
  updatedAt: string;
}
