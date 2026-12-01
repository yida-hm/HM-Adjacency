# Revit room schedule (.csv or .txt)

Besides the *Rooms to Adjacency* button's file ([revit-rooms.md](revit-rooms.md)), *Bring in spaces → Rooms from
Revit* reads a room schedule exported straight from Revit, for a model where the HML Tools button isn't to hand.
Code: [src/io/revitSchedule.ts](../../src/io/revitSchedule.ts).

## Exporting it from Revit

1. Make a room schedule with at least **Name** and **Area**. **Number**, **Level** and **Department** are worth
   adding; **Count**, **BriefID** and a UniqueId column (from a shared parameter or add-in) are read if present.
2. Tick *Itemize every instance* (Schedule Properties → Sorting/Grouping) so there's one row per room.
3. With the schedule open: *File → Export → Reports → Schedule*. The defaults are fine: tab or comma delimited,
   `"` text qualifier, *Export column headers* ticked. Group headers, footers and blank lines can stay; they're
   skipped. Saving as .csv or .txt both work.

## How it's read

- The delimiter (tab, comma or semicolon) is worked out from the file. The title line Revit writes first becomes the
  export's name.
- The header row is the first one with a Name and an Area column. Column names are matched loosely ("Room Name",
  "Area (m²)", "Base Level"…).
- Areas may carry units ("55.24 m²") and thousands separators ("1,234.5"); a lone decimal comma ("12,5") is read too.
- Rows with no area ("Not Placed", "Not Enclosed", "Redundant Room") are listed as skipped. Group headers ("Ground
  Floor" alone), footers ("Ground Floor: 12") and "Grand total" rows are ignored.
- A row with a Count of more than one (a schedule that isn't itemized) becomes one line of that many rooms, sharing
  the row's area equally.
- Rooms come in as **Existing** spaces from Revit, like the button's rooms. Change a line to New in the Spaces table
  if the schedule is of new rooms.
- A schedule has no Revit IDs unless you add a UniqueId column, so rooms are matched from one schedule to the next by
  level and number (`RS:<level>:<number>`, or the name when there's no number). Renumbering a room makes it a new
  line, and the old one is flagged as no longer in the latest export (never deleted).
