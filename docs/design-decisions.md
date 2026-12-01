# HM Adjacency – design decisions

Agreed in the design interview on 27 Nov 2026 (questions Q1–Q42). This is the record to build from. When a
decision changes, change it here and say why.

## What it is

- A browser app for architects at RIBA Stages 1–2, presentable enough to screen-share in a client workshop (Q1).
- A general tool with school presets; school knowledge lives in presets (data), not code (Q3).
- TypeScript, React, Vite, d3-force (Q15). Works offline after the first load (Q25).
- Hosted on GitHub Pages from a public repo `HM-Adjacency`, built by a GitHub Action on push to `main` (Q14, Q16,
  Q25). Styled like the Site Visit app. For the office trial the published site is locked behind one shared
  password; the app is encrypted, but the code stays public (README, *Trial password*).
- Data never leaves the machine: files are opened locally and everything produced is a download (Q24).
- The Revit side is new pyRevit buttons in the Accommodation panel in HML-Tools, not the Revit MCP (Q23, Q41).
- **Build order, one stage fully at a time (Q8, Q32):** inputs → matrix → bubbles → stacking → block plan → axon → Revit.

## Spaces (stage 1)

- The HM Brief owns the spaces, keyed by Brief ID. The tool owns only adjacencies, layout and stacking (Q21).
- Four inputs (Q7, Q21):
  - an HM Brief xlsx (client spreadsheets go through the Copilot conversion first, as today);
  - spaces typed in, for Stages 0–1 before a brief exists, downloadable as a new HM Brief;
  - a BB103 generator for primary and secondary (Q11, Q42, below);
  - a Revit snapshot of existing rooms, via a *Rooms to Adjacency* button that exports JSON (Q12, Q41). IDs are
    the Revit UniqueId; status Existing.
- Every space records its source and status (existing kept / new). Re-imports match by stable ID, flag
  differences, and never silently overwrite (Q18).

### BB103 generator (Q11, Q42)

- Inputs: forms of entry or places by phase (nursery, Reception–Year 6, Years 7–11, post-16); school type;
  single-storey or not; catering type; lunch sittings.
- Output: BB103 category areas aimed at the middle of each range, with room lists borrowed from DfE's 2026 model
  schedule for the nearest size of school. Formulas and sources: [research note](research/dfe-school-areas-and-adjacencies.md).
- England only (BB103). The research found no Scottish equivalent.

## Matrix (stage 2)

- Classic half-matrix; departments by default, expand to rooms; click cycles the rating (Q36).
- Four ratings, one relationship type: Essential, Desirable, blank, Avoid (Q5).
- Links can be department ↔ department, room ↔ room, room ↔ department. Collapsed departments show the strongest
  rolled-up rating; Avoid is drawn separately; a room-level rating overrides the department rating and is flagged (Q17).
- Stored in the project file only (Q22). Seeded from the client's free-text Adjacencies column (suggestions to
  confirm) and a practice preset (Q19, Q22).
- The practice preset is drafted from the DfE research (there is no past matrix to start from, Q39). It is a JSON
  file kept on OneDrive and opened like a project file, not bundled in the public app (Q24).

## Bubbles (stage 3)

- Two levels: department bubbles that open to show rooms (Q4). Bubble area is to scale (Q6).
- Force-directed: Essential pulls together, Avoid pushes apart. Drag and pin. Broken rules shown red (Essential
  too far) or amber (Avoid too close). No score or optimiser (Q13).

## Stacking (stage 4)

- Rooms are assigned to levels. Dragging a department moves all its rooms; dragging a room splits the department (Q33).
- Floor-to-floor height per level; suggested defaults 4.5 m ground, 4.2 m above, to be confirmed (Q28).
- Spaces can span several levels (halls, sports halls, atria), leaving a void above; area counted once (Q28).
- Net vs gross: a net-to-gross factor per project, default **1.45**, with presets "BB103 minimum" (primary 1.42,
  secondary 1.40) and "2026 DfE models" (1.50) (Q34, Q42).
- Essential links between floors are flagged as needing a stair or lift next to them (Q10).

## Block plan (stage 5)

- One block per department per floor (Q26).
- Footprint drawn as a polygon or typed as a rectangle; site outline import later (Q27).
- Blocks keep their area when stretched, snap to a grid and each other, and show adjacency lines. No auto-arrange (Q27).
- Stair and lift cores are explicit blocks, counted in gross (Q34).

## Options

- Named options (A, B, C…) for stacking, block plan and axon; spaces, matrix and bubbles are shared. Duplicate
  an option to branch from it (Q35).

## Axon (stage 6)

- Exploded isometric, planometric as an option (Q30). Style: exploded levels with dashed alignment lines,
  department colours, darker side faces, white cores, grey slabs, labels on leaders per level, assembled model
  below, legend. Controls: view from 4 corners, explode distance, labels on/off.
- A 3D bubble view (discs) comes as a by-product of the same renderer (Q29).
- Outputs: interactive view, SVG and PNG downloads; no 3D model export (Q31).

## Revit (stage 7)

- *Blocks from Adjacency* in the Accommodation panel reads the project file (Q23, Q26, Q38):
  - you pick a point; the block plan lands there with no rotation;
  - levels are matched by name, or created from the floor heights;
  - blocks become Areas on a "Department" area plan; rooms stay unplaced (Rooms from SoA is unchanged);
  - re-running updates Areas matched by department and level, adds new ones, lists removed ones.
- *Rooms to Adjacency* exports placed rooms (name, number, department, area, level, UniqueId) as JSON (Q41).

## Saving (Q37)

- One project JSON file: what you save and reopen, and what the Revit button reads.
- It records the HM Brief file and revision it was built from, and warns when an older revision is brought in.
- The browser autosaves between downloads.

## Still open

- Checking public hosting with IT before office-wide use.
- Floor-to-floor defaults to be confirmed against the office standard.
- The inferred cells of the draft adjacency matrices need an architect's review.
- Bubble rule distances: an Essential pair is flagged when more than 3 m apart edge to edge, an Avoid pair when less
  than 6 m apart. Chosen during the build (stage 3); to be confirmed in use. The block plan uses the same distances.
- Chosen during the build of stages 4–6, to be confirmed:
  - Gross: department blocks are net × factor, and stair and lift cores are added on top (gross = blocks + cores).
    If the factor already covers stairs and lifts, cores should come out of the blocks instead.
  - Default core sizes: stair 6.6 × 3.0 m, lift 2.5 × 2.5 m.
  - A core "serves" an Essential pair between floors when it's within 10 m of both departments' blocks.
  - A double-height space's void is part of the department's block on the level above (footprint), not floor area.
  - Block plan snap grid 0.5 m by default; blocks no thinner than 2 m when stretched.
  - Axon: block height is the floor-to-floor height less a 0.3 m slab; the gap between exploded levels defaults to
    about 60% of a level's drawn depth.
  - Rooms with no preferred level start on the bottom level; a new option has at least two levels.
