# Adjacency preset (`hm-adjacency-preset`, version 1)

Department-level default ratings for the matrix (design decisions Q19, Q24). Two DfE-based drafts ship with the
app (`src/data/presets/`, made by `tools/make_dfe_presets.py`). A practice's own preset is a file like this kept on
OneDrive and opened with *Presets → Open a preset file…*; it is never bundled into the public app. *Save this matrix
as a preset…* writes one from a project's department ratings, as a starting point.

```json
{
  "format": "hm-adjacency-preset",
  "version": 1,
  "name": "Schools: secondary (DfE-based draft)",
  "status": "draft",
  "source": "Where the ratings come from",
  "basisKey": { "P": "DfE 2026 Pattern Book", "I": "our inference, no DfE statement" },
  "departments": [
    { "code": "DIN", "name": "Dining", "aliases": ["dining", "dining social", "canteen"] },
    { "code": "KIT", "name": "Kitchen and servery", "aliases": ["kitchen", "servery", "catering"] }
  ],
  "adjacencies": [
    { "a": "DIN", "b": "KIT", "rating": "E", "basis": "P", "note": "optional" }
  ]
}
```

| Field | Notes |
|---|---|
| `status` | `draft` or `reviewed`. Drafts say so when applied. |
| `departments[].code` | Any short ID, unique in the file. `adjacencies` refer to these. |
| `departments[].name`, `aliases` | Used to match the project's departments. Matching ignores case, punctuation and plurals, and needs whole words: alias `art` matches "Art" and "Design, art and technology" but not "Craft, Design & Technology". Where two aliases overlap ("staff" and "staff office"), the longer one wins. |
| `adjacencies[].rating` | `E` Essential, `D` Desirable, `A` Avoid. Pairs with no requirement are left out. |
| `adjacencies[].basis` | Optional key into `basisKey`, shown in the rating's note in the matrix. |

## Applying a preset

1. The app suggests which preset departments each project department stands for; the user corrects the mapping.
   One project department can stand for several ("Music and drama" is Music and Drama), and several project
   departments for one ("Non Practical" and "Secondary / FE classrooms" are both General teaching).
2. Each preset pair becomes a rating between the mapped project departments. Where several preset pairs land on
   the same project pair, a positive rating beats Avoid and Essential beats Desirable.
3. Pairs the user has already rated are kept, unless they tick *replace*. Applied ratings are marked "from a
   preset", with the preset name and basis in their note.
