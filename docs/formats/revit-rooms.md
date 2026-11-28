# Revit rooms file (`hm-adjacency-rooms`, version 1)

The file the *Rooms to Adjacency* button (Accommodation panel, HML Tools) writes and HM Adjacency reads via
*Bring in spaces → Rooms from Revit*. It is a snapshot of the placed rooms in one phase of one model, typically
a survey model of an existing building for a refurbishment or extension (design decisions Q12, Q41).

One JSON file, UTF-8. Suggested name: `<project number> Rooms for Adjacency <phase>.json`.

```json
{
  "format": "hm-adjacency-rooms",
  "version": 1,
  "exportedAt": "2026-11-27T17:05:00Z",
  "exportedBy": "yzhou",
  "model": {
    "id": "<ProjectInformation UniqueId>",
    "title": "5621 Cambusbarron PS - Existing",
    "projectNumber": "5621",
    "projectName": "Cambusbarron Primary School"
  },
  "phase": "Existing",
  "levels": [
    { "id": "<Level UniqueId>", "name": "Ground Floor", "elevation": 0 },
    { "id": "<Level UniqueId>", "name": "First Floor", "elevation": 3600 }
  ],
  "rooms": [
    {
      "id": "<Room UniqueId>",
      "number": "G.01",
      "name": "Classroom",
      "department": "Infants",
      "area": 55.24,
      "levelId": "<Level UniqueId>",
      "level": "Ground Floor",
      "briefId": "BR-0012"
    }
  ]
}
```

## Fields

| Field | Required | Notes |
|---|---|---|
| `format`, `version` | yes | Exactly `"hm-adjacency-rooms"` and `1`. |
| `exportedAt` | yes | ISO 8601, UTC. HM Adjacency compares it with the previous import. |
| `exportedBy` | no | Windows user name. |
| `model.id` | yes | `ProjectInformation.UniqueId`. A re-import from a different model is warned about. |
| `model.title` | yes | `Document.Title`. |
| `model.projectNumber`, `model.projectName` | no | Project Information. |
| `phase` | yes | Name of the phase the rooms were taken from (the user picks it; the last phase by default). |
| `levels[]` | yes | Every level that an exported room is on. `elevation` in mm, `Level.Elevation` × 304.8, rounded. |
| `rooms[].id` | yes | `Room.UniqueId`. HM Adjacency keys the space on this, so re-exports update the same spaces. |
| `rooms[].number`, `.name` | yes | Room Number and Name. Empty string if blank. |
| `rooms[].department` | yes | Built-in Department (`ROOM_DEPARTMENT`). Empty string if blank; HM Adjacency shows it as Unassigned. |
| `rooms[].area` | yes | m², `Room.Area` × 0.09290304, rounded to 2 decimals. |
| `rooms[].levelId`, `.level` | yes | The room's level UniqueId and name. |
| `rooms[].briefId` | no | The `BriefID` parameter, when the room is linked to an HM Brief line. Omit when empty. |

## Which rooms

- Placed rooms only (`Location` is not null) with `Area` > 0. Unplaced, not-enclosed and redundant rooms are
  left out.
- Rooms in the host model only, not in linked models.
- Rooms whose phase is the chosen phase.

## How HM Adjacency uses it

- Each room becomes a space with source `revit`, status Existing, quantity 1, area = `area`, and its level
  recorded (existing rooms stay on their level when stacking).
- Bringing in a newer export updates spaces matched by `id`, lists what changed, and flags rooms no longer in
  the export (they are kept until the user deletes them).
