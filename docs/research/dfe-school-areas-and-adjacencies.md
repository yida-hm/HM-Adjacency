# DfE school areas (BB103), net-to-gross, and adjacency requirements

Research notes for HM Adjacency. They cover three features: the schedule-of-accommodation generator, the default grossing factor, and the default adjacency matrix.

- **Researched:** 2026-11-27
- **Scope:** England only. These are Department for Education (DfE) publications for mainstream schools. Special schools and alternative provision follow BB104, which this note does not cover.
- **Source policy:** Primary sources only (gov.uk / DfE PDFs and spreadsheets). One superseded DfE document was read from an archive copy (see [S11]); it is marked wherever it is used.
- **Conventions:**
  - Unlabelled statements report what the cited source says.
  - Anything we derived ourselves is labelled **Inference:**.
  - Source IDs such as [S1] are listed in section 6.
  - Page numbers are printed page numbers. For [S1], [S4], [S10] and [S11] these match the PDF page index.
  - "PB" means the 2026 DfE Pattern Book [S4].
- **Licence:** The quotations are Crown copyright and are reproduced under the Open Government Licence (v2.0 for BB103, v3.0 for the 2026 documents). Contains public sector information licensed under the Open Government Licence v3.0.

---

## 1. Summary (short answers)

| Question | Answer |
|---|---|
| Current area guidance | **BB103 "Area guidelines for mainstream schools", June 2014** [S1]. It is still the guidance gov.uk publishes ([S2], page published 20 July 2018), and no newer edition was found. DfE's January 2026 Employer's Requirements workbook still uses the BB103/BB104 formulas as its minimum and maximum area checks ([S6] sheet `D_DataModels` rows 108–153). |
| Structure of the formulas | Every BB103 formula has the form **`area = base + rate × places`**. The base and rate are set per **phase** (primary, 11–16 and post-16) and per **area category**. Each category has a minimum and a maximum (a "zone"). [S1] pp. 7–11 and Annex A p. 43 |
| Inputs | Places by phase: nursery (3–4) places, Reception–Year 6 places, Year 7–11 places and post-16 places. Also needed: school type (primary, middle, secondary or all-age); single-storey or not; catering type (full kitchen or cook-chill); and lunch sittings. Places means planned places, not number on roll [S1] p. 4. |
| Minimum net / gross | Primary: **net 240 + 2.9N**, **gross 350 + 4.1N**. 11–16: **net 750 + 4.5N**, **gross 1050 + 6.3N**. Post-16 adds **net 250 + 5N₆**, **gross 350 + 7N₆**. [S1] Annex A p. 43 |
| Maximum net / gross | Primary: **net 275 + 3.1N**, **gross 400 + 4.5N**. 11–16: **net 875 + 4.9N**, **gross 1270 + 7.1N**. Post-16 adds **net 300 + 5.4N₆**, **gross 430 + 7.85N₆**. [S1] Annex A p. 43 |
| Net categories | Basic teaching; halls, dining and PE; learning resources; staff and administration; storage; plus a "float". [S1] p. 6, Fig. 2 p. 7 |
| Non-net categories | Toilets and personal care; kitchen facilities; circulation, plant and internal walls. [S1] p. 6 and p. 31 |
| Net-to-gross ratio (BB103) | New buildings: gross is **142–145 % of net for primary** and **140–145 % for secondary**. Existing buildings: up to 150 %. Single-storey cook-chill primary: 140 %. [S1] p. 6 |
| Recommended default grossing factor | **Inference:** use **1.45 for both phases**. This is the BB103 upper bound for new build. DfE's own 2026 model schedules come out higher, at about 1.45–1.61 (median about 1.51) [S6]. Offer two presets: "BB103 minimum" (primary 1.42, secondary 1.40) and "2026 DfE models" (1.50). See section 3. |
| Does DfE publish an adjacency matrix? | **No.** None of these contains an adjacency matrix: BB103 [S1], the 2026 Pattern Book [S4], the 2026 Technical Manual [S5], or the superseded 2020 Generic Design Brief [S11]. |
| What DfE does publish | The 2026 Pattern Book has an **"Adjacencies" list** for every space category and for most individual spaces and clusters, over 200 in total [S4] §§3.1–3.22. BB103 and the 2020 GDB also contain individual adjacency sentences. The 2026 Project Brief template leaves project-specific adjacencies to the brief [S7]. Section 4 turns these statements into rating suggestions and draft default matrices. |

---

## 2. BB103 net and gross area

### 2.1 Edition, status and companion tools

- **Edition used:** "Area guidelines for mainstream schools, Building Bulletin 103, June 2014" (45 pp.) [S1].
  - It "supersedes the area guidelines in Building Bulletins (BB) 98 and 99" ([S1] p. 2).
  - It is non-statutory: the guidelines "will not necessarily have to be met in every case and should always be applied flexibly" ([S1] p. 2).
- **Where it is published:** the gov.uk publication page "Area guidelines and net capacity" (page published 20 July 2018; no change history) lists the same PDF [S2].
- **Funding use:** The companion HTML notes say the minimum gross area "is used to calculate funding for many new or replacement school projects" ([S3]).
- **Newer version?** None found. Checked 2026-11-27.
  - The January 2026 DfE Schedule of Spaces workbook [S6] has a column headed `BB103/BB104 Category`.
  - Its sheet `D_DataModels`, rows 108–153 ("Minimum Building Area (BB103/BB104)" and "Maximum Building Area (BB103/BB104)"), implements exactly the formulas in 2.4.
- **Companion spreadsheet (legacy):** BB103 refers to a "Schedule of Accommodation (SoA) tool" ([S1] p. 3 and p. 42).
  - The old gov.uk page for it (`/government/publications/mainstream-schools-schedule-of-accommodation-tools`) now redirects to **"Design standards: employer's requirements"** (published 11 February 2026) [S8]. The redirect was observed 2026-11-27.
  - That page no longer lists a mainstream SoA tool. The legacy tool's values survive as hard-coded "SOA 8.3" rows in [S6] `D_DataModels` rows 121–130 and 144–153.
  - **Inference:** "8.3" is the version number of the legacy SoA tool.
- **Companion spreadsheet (current):** "Schedule of spaces", ER-DFE-XX-XX-L-X-0412, revision C01, dated 2026-01-26 [S6]. It holds model schedules of rooms for standard typologies (0.5–5FE primary, 3–15FE secondary, with or without nursery or post-16).
  - DfE warns that the model "is not dynamically linked to pupil numbers and will not generate more or less space if pupil numbers are manually adjusted" ([S6] sheet `01_Instructions`, ID 002).
  - **Inference:** our generator should therefore compute areas from the BB103 formulas. It can borrow room lists and sizes from the DfE models (2.10).

### 2.2 Definitions

| Term | Definition (source) |
|---|---|
| Net area | "the usable area and comprises basic teaching area; halls, dining and PE spaces; learning resource areas; staff and administration; and storage" ([S1] p. 6). It "includes everything except corridors, toilets and showers, boiler and plant rooms, school kitchens, and the area occupied by internal walls" ([S1] p. 7). |
| Non-net area | "supports the functioning of the building, and includes toilets and personal care, kitchen facilities, circulation, plant and internal walls" ([S1] p. 6). |
| Gross area | "The gross area, or gross internal floor area, of the building(s) is the total of the net and non-net area" ([S1] p. 6). The 2026 Technical Manual glossary uses the same definition (GIA/GIFA measured to the internal face of external walls, including internal walls) and adds that, as defined in BB103, the minimum gross area includes plant rooms, the server room, hub rooms and vertical ducts but excludes external ventilation plant, chimneys and sprinkler tanks ([S5] Annex A, PDF p. 541). |
| Supplementary area | Net and non-net area "used for non-school or support functions such as specially resourced special needs facilities" ([S1] p. 6). It needs its own funding stream ([S1] p. 33). Examples are listed in Figure 18 ([S1] p. 34). |
| Float | "The difference between the sum of the recommended minimum area of each category of space and the overall recommended total net area" ([S1] glossary p. 42). |
| Zone | Each category has a zone. "The top of each zone is the recommended maximum area for the category, and the bottom is the recommended minimum area" ([S1] p. 7). |

Two rules from [S1] p. 8 that matter for a generator:

- The minimum overall net area is larger than the sum of the category minima. Categories should therefore "average around the middle of the recommended range".
- "it is unlikely that all categories of space will be able to be at the top of each zone".

**Inference:** a generator that sums the category maxima will overshoot the maximum net area. The DfE workbook shows this as a negative "Float (Max)" (for example −84 m² for 2FE primary, [S6] `D_DataModels` row 137).

### 2.3 Inputs

| Input | Symbol used here | Notes / source |
|---|---|---|
| Reception–Year 6 places | `Np` | "number of places planned rather than the number on the school roll" ([S1] p. 4) |
| Nursery (3–4 year old) places | `Nn` | Basic teaching only: "nursery places for 3 to 4 year olds should have 2.3m² basic teaching but do not need hall, dining and PE area" ([S1] Annex A footnote, p. 43). EYFS minimum: the overall area of basic teaching plus learning resources must be 2.3 m² per place for 3–4 year olds and 2.5 m² per place for 2–3 year olds ([S1] p. 16). |
| Year 7–11 places | `Ns` | [S1] Fig. 4 and Annex A |
| Post-16 places | `N6` | [S1] Fig. 5 and Annex A |
| School type | — | Primary, middle, secondary or all-age. Each has its own base areas ([S1] Annex A, and p. 5 for all-age). |
| Storeys | — | Circulation minimum is 20 % of net in single-storey primary schools, against 22.5 % otherwise ([S1] p. 33). |
| Catering type | — | Full-service kitchen or cook-chill ([S1] p. 6, Fig. 14 p. 24, p. 33). |
| Lunch sittings / lunch length | — | Sets the dining area ([S1] pp. 23–24, Fig. 14). |
| Pupils with SEN or disabilities | — | "The recommended maximum net area may be needed where there are a very high proportion of pupils with SEN or disabilities" ([S1] p. 7). |
| Existing buildings | — | Allow a "fit factor" of 10–15 %, and up to 25 % in listed buildings ([S1] pp. 4–5). When places are added, only the per-place area is needed ([S1] p. 4). |

DfE's 2026 models convert forms of entry (FE) to places like this ([S6] `D_DataModels` rows 3–19):

- 30 per class per year group, so 210 per primary FE (Reception–Year 6) and 150 per secondary FE (Years 7–11).
- Nursery standard size 26. The models mostly use 26 places at 1FE and 52 at 2FE or more.
- Post-16: each of Years 12 and 13 is `FE × 30 × 0.625`, rounded. For example, 5FE gives 94 + 94 = 188 places, and 6FE gives 225.

### 2.4 Whole-school formulas: BB103 Annex A, as published ([S1] p. 43)

All values are in m².

| Row | Base: all primary | Base: middle schools | Base: secondary and all-age up to 750, up to 16 | Base: same, with 16+ | Per place: all primary | Per place: Key Stage 3/4 | Per place: post-16 |
|---|---|---|---|---|---|---|---|
| 1. Basic teaching | – | – | – | – | 2* | 2.9 | 3.2 |
| 2. Halls, dining and PE | 100 | 200 | 300 | 375 | 0.3* | 0.6 | 0.6 |
| 3. Learning resources | 10 | 50 | 75 | 125 | 0.1 | 0.15 | 0.4 |
| 4. Staff and admin. | 30 | 75 | 100 | 100 | 0.2 | 0.2 | 0.2 |
| 5. Storage | 20 | 75 | 125 | 150 | 0.15 | 0.25 | 0.3 |
| Float | 80 | 100 | 150 | 250 | 0.15 | 0.4 | 0.3 |
| **Minimum net area** | 240 | 500 | 750 | 1000 | 2.9 | 4.5 | 5 |
| Non-net area | 110 | 200 | 300 | 400 | 1.2 | 1.8 | 2 |
| **Minimum gross area** | 350 | 700 | 1050 | 1400 | 4.1 | 6.3 | 7 |
| **Maximum net area** | 275 | 575 | 875 | 1175 | 3.1 | 4.9 | 5.4 |
| **Maximum gross area** | 400 | 835 | 1270 | 1700 | 4.5 | 7.1 | 7.85 |

Annex A notes ([S1] p. 43):

- (*) Nursery places: 2.3 m² basic teaching and no hall, dining or PE area.
- All-age schools above 750 places, or with more than about 300 places aged 11–16, use the total of the primary and secondary base areas.
- Split sites may need up to 75 m² of extra gross area.

**Inference:** the sums check. Primary: 0 + 100 + 10 + 30 + 20 + 80 = 240 and 2 + 0.3 + 0.1 + 0.2 + 0.15 + 0.15 = 2.9. 11–16: 750 and 4.5. With 16+: 1000, with a post-16 rate of 5.0. So the "with 16+" column is the whole 11–18 school base: the 11–16 base plus the post-16 base.

### 2.5 Category formulas with minimum and maximum (ready to code)

Sources:

- The minima come from Annex A ([S1] p. 43).
- The maxima appear only in the graphs in Figures 3, 4 and 5 ([S1] pp. 9–11). We read the labels from the rendered figures.
- Every value below matches the formulas DfE coded in [S6] `D_DataModels` rows 109–143 (checked cell by cell for the columns `2FE_Primary`, `2FE_Primary and Nursery`, `5FE_Secondary` and `5FE_Secondary with Post-16`).

**Primary** ([S1] Fig. 3, p. 9). Here `N = Np`. Nursery places are handled as in the right-hand column, following [S6].

| Category (BB103 zone) | Minimum | Maximum | Nursery place handling ([S6] D_DataModels) |
|---|---|---|---|
| Basic teaching (m) | `2.0·Np` | `30 + 2.2·Np` | add `2.3·Nn` to both minimum and maximum |
| Halls, dining & PE (p) | `100 + 0.3·Np` | `125 + 0.35·Np` | nursery coefficient 0 |
| Learning resources (t–s) | `10 + 0.1·N` | `30 + 0.2·N` | `N = Np + Nn` |
| Staff & administration (r–q) | `30 + 0.2·N` | `50 + 0.3·N` | `N = Np + Nn` |
| Storage (s–r) | `20 + 0.15·N` | `40 + 0.25·N` | `N = Np + Nn` |
| Sum of minima | `160 + 2.75·Np` (Fig. 3) | — | — |
| Float | `80 + 0.15·N` | not defined | `N = Np + Nn` |
| **Net (n)** | `240 + 2.9·N` | `275 + 3.1·N` | `N = Np + Nn` |
| Non-net | `110 + 1.2·N` | Inference: `125 + 1.4·N` (max gross − max net) | `N = Np + Nn` |
| **Gross** | `350 + 4.1·N` | `400 + 4.5·N` | `N = Np + Nn` |

**Secondary, 11–16** ([S1] Fig. 4, p. 10). Here `N = Ns`.

| Category (zone) | Minimum | Maximum |
|---|---|---|
| Basic teaching (M) | `2.9·N` | `150 + 3.3·N` |
| Halls, dining & PE (P) | `300 + 0.6·N` | `600 + 0.7·N` |
| Learning resources (T–S) | `75 + 0.15·N` | `125 + 0.25·N` |
| Staff & administration (S–R) | `100 + 0.2·N` | `175 + 0.35·N` |
| Storage (R–Q) | `125 + 0.25·N` | `200 + 0.4·N` |
| Sum of minima | `600 + 4.1·N` | — |
| Float | `150 + 0.4·N` | not defined |
| **Net (N)** | `750 + 4.5·N` | `875 + 4.9·N` |
| Non-net | `300 + 1.8·N` | Inference: `395 + 2.2·N` |
| **Gross** | `1050 + 6.3·N` (shown as 140 % of minimum net) | `1270 + 7.1·N` (shown as 145 % of maximum net) |

**Post-16 increment** ([S1] Fig. 5, p. 11). Here `N = N6`. Add these to the 11–16 figures.

| Category (zone) | Minimum | Maximum |
|---|---|---|
| Basic teaching (MM) | `3.2·N6` | `150 + 3.5·N6` |
| Halls, dining & PE (PP) | `75 + 0.6·N6` | `125 + 0.8·N6` |
| Learning resources (RR) | `50 + 0.4·N6` | `75 + 0.5·N6` |
| Staff & administration (TT) | `0.2·N6` | `25 + 0.3·N6` |
| Storage (SS) | `25 + 0.3·N6` | `50 + 0.4·N6` |
| Sum of minima | `150 + 4.7·N6` | — |
| Float | `100 + 0.3·N6` | not defined |
| **Net (NN)** | `250 + 5·N6` | `300 + 5.4·N6` |
| Non-net | `100 + 2·N6` | Inference: `130 + 2.45·N6` |
| **Gross** | `350 + 7·N6` (140 % of minimum net) | `430 + 7.85·N6` (145 % of maximum net) |

**Middle schools:** use the "middle schools" base column of Annex A with the per-place rates for primary and secondary places ([S1] p. 5 and p. 43). BB103 says the extra specialist teaching facilities typical of middle schools "are not covered in this guidance", but its recommendations for the other categories still apply ([S1] p. 5).

### 2.6 Worked checks against DfE's coded values

**Inference:** these are our calculations. Each matches the value cached in [S6] `D_DataModels`.

| Case | Min net | Min gross | Max net | Max gross |
|---|---|---|---|---|
| 2FE primary, `Np` = 420 | 1458 | 2072 | 1577 | 2290 |
| 2FE primary + 52 nursery (`Np` 420, `Nn` 52) | 1608.8 | 2285.2 | 1738.2 | 2524 |
| 5FE 11–16, `Ns` = 750 | 4125 | 5775 | 4550 | 6595 |
| 5FE + post-16 (`Ns` 750, `N6` 188) | 5315 | 7441 | 5865.2 | 8500.8 |

Category minima for 2FE primary: basic teaching 840; halls 226; learning resources 52; staff and administration 114; storage 83; float 143 (total 1458).

### 2.7 Non-net breakdown ([S1] pp. 31–33)

| Non-net component | BB103 rule |
|---|---|
| Circulation | "at least 22.5% of the total net area of primary schools (or 20% in single-storey schools) and 25% of the total net area of secondary schools" (p. 33). Corridors leading to more than one or two teaching rooms: ≥1.8 m clear, or 2.55 m with lockers. Short corridors: ≥1.2 m. A 1.2 m strip is discounted from net area where a route passes through a space (p. 33). |
| Plant | "An area equivalent to 1.5% to 3.5% of the total net area" for boiler rooms, server room, hub rooms and vertical ducts. More area is needed if ventilation plant, chimneys or sprinkler tanks sit inside the gross area (p. 33). |
| Internal walls | "at least 4% of the net area, and up to 6%" (p. 33). |
| Pupil toilets | About 1 per 20 pupils, and 1 per 10 full-time-equivalent pupils aged 2–4 (p. 31). |
| Staff toilets | At least 1, plus 1 per 25 full-time-equivalent staff, excluding catering staff (pp. 31–32). |
| Changing | Changing rooms with showers for Year 7 and above, near indoor and outdoor sports provision (p. 32). Changing for half a year group. Showers: about 1 per 7 pupils changing (p. 32). |
| Hygiene room | 9 m² primary and 12 m² secondary (p. 32). |
| Kitchen | Figure 14 (p. 24): kitchen suite maximum `45 + 0.1N`; minimum for full service `30 + 0.08N`; minimum for cook-chill etc. `15 + 0.06N`. In the text: "the minimum size for a full service kitchen is 30m² + 0.08m² for every pupil dining on site" (p. 33). |

**Inference:** BB103's fixed percentages add up to 28–32 % of net for primary (circulation 22.5 % + plant 1.5–3.5 % + walls 4–6 %) and 30.5–34.5 % for secondary. Toilets, changing and kitchen take the total to the 40–45 % in 3.1.

### 2.8 Space-level rules for the room generator (BB103)

**Basic teaching room zones, by group size G** ([S1] Fig. 6, p. 13; read from the rendered figure). Each zone runs from its lower to its upper line:

- A: `2+1.1G` to `2+1.6G`
- B: to `4+1.7G`
- C: to `5+1.9G`
- D: to `6+2.1G`
- E: to `8+2.5G`
- F: to `10+2.9G`
- G: to `16+3.3G`
- H: to `22+3.7G`
- I: to `28+4.2G`
- J: to `38+4.7G`

Check against p. 16: zone C gives 55–62 m² for 30 pupils, zone D 62–69 m², zone B 50–55 m². Figure 15 (p. 26) uses the same lines for small spaces (G ≤ 6), adds an upper line `10 + 4.0G` for zone K (general office), and draws zone E's upper line at `4 + 3.7G`.

**Primary room sizes used in the SoA tool** ([S1] Fig. 7, p. 14):

| Room | Size |
|---|---|
| Nursery playroom | 55 m² for 26 (zone D) |
| Reception classroom | 62 m² for 30 (D) |
| Infant classroom (extensive) | 62 m² for 30 (D) |
| Junior classroom | 55 m² for 30 (C) |
| Classbase with or without sink | 50 m² for 30 (B) |
| Shared teaching area | varies |
| ICT-rich practical room | 62 m² for 30 |
| Food bay | 13 m² for 4 |
| Food / science / DT area | 34 m² for 15, or 62 m² for 30 |
| Large group room | 27 m² for 15 |

**Secondary room sizes used in the SoA tool** ([S1] Fig. 11, p. 18):

| Room | Size |
|---|---|
| Seminar room | 41 m² for 22 (C) |
| General classroom | 55 m² for 30 (C) |
| Extensive classroom / ICT-rich classroom / ICT-rich learning area / ICT and business studies room | 62 m² for 30 (D) |
| General art | 83 m² for 30 (F) |
| 3D art | 97 m² for 30 (G) |
| 3D art (textiles) | 104 m² for 32 (G) |
| Hair and beauty | 69 m² for 16 (H) |
| Graphic products / constructional textiles / electronics | 83 m² for 25 (G) |
| Food studio | 69 m² for 24 (F) |
| Food room | 104 m² for 24 if one room, 97 m² if two (H) |
| Resistant materials workshop | 104 m² for 24 if one room, 97 m² if two (H) |
| Resistant materials workshop with heat bay | 111 m² for 24 (I) |
| Construction workshop | 97 m² for 16 (J) |
| Music classroom | 62 m² for 30 (D) |
| Extensive music classroom | 69 m² for 30 (E) |
| Music recital / drama studio | 83 m² for 30 (F) |
| Drama studio | 90 m² for 30 (F) |
| Science studio | 69 m² for 30 (E) |
| General laboratory | 83 m² for 30 (F) |
| Specialist laboratory | 90 m² for 30 (F) |

**Small spaces** ([S1] Fig. 16 and Fig. 17, p. 27):

| Room | Size |
|---|---|
| Music practice room | 8 m² for 3 |
| Extensive practice room (drums) | 16 m² for up to 7 |
| Recording control room | 8 m² for 3 |
| Recording studio | 9 m² for 4 |
| Lighting / audio control room | 6 m² for 2 |
| Kiln room | 4 m² |
| Darkroom | 9 m² for 4 |
| Interview room | 6 m² for 3 |
| Sick bay | 4 m² |
| Sick room | 6 m² |
| Head's office | 16 m² |
| Office | 7 m² for 1, 9 m² for 2 |
| Office / meeting room | 13 m² for 2 + 3 |
| Office / pastoral room | 12 m² for 1 + 3 |
| General office, staff rooms, conference room | varies |

**Category rules** (all from [S1]):

| Category | Rule | Page |
|---|---|---|
| Basic teaching (primary) | One classroom or classbase per class, usually 30 pupils. A cooker in a food bay of at least 4 m². Classrooms in suites, "normally for each Key Stage". | pp. 15–16 |
| Halls (primary) | Main hall at least 120 m² (infants) or 140 m² (juniors). Studio of at least 45 m² if more than 300 places. Additional small hall of at least 80 m² if more than 600 places. Primary assembly zone: `15 + 0.25N` to `25 + 0.33N`. | p. 21, Fig. 12 |
| Halls (secondary) | Sports hall designed to critical minimum dimensions "for three or four badminton courts in schools with more than 600 places". Figure 13 shows the 600-place school with a three-court hall. Typically 18 m × 28 m (3 courts) or 18 m × 33 m (4 courts), 7.5 m high. One activity or dance studio of at least 120 m² (two above 1500 places). Assembly for 2 year groups: `15 + 0.2N`. Exams for 1 year group: `15 + 0.35N`. | pp. 22–23, Fig. 13 |
| Dining | 0.9 m² per cover. Covers = pupils eating lunch on site ÷ sittings. Fig. 14 area: `10 + 0.35N` for 2–3 sittings in 35–45 minutes, down to `5 + 0.25N` for 3–4 sittings in 55–65 minutes. | pp. 23–24 |
| Sixth form | Social space at least `40 + 0.3·N6` (halls category). Study space at least `20 + 0.2·N6` (learning resources category). | p. 23, p. 25 |
| Learning resources | Medical inspection / therapy room. Library at least `9 + 0.05 × primary places + 0.12 × secondary places`. At least one small group room (about 9 m²) per 150 places. SEN resource base (zone C). Secondary: up to 4 music practice rooms per timetabled music room, one of them extensive. | p. 25 |
| Staff & administration | General office; secure reception; interview room; sick bay or sick room; head's office about 16 m². Primary: staff room. Secondary: reprographics, staff room, staff work area, heads of year offices, meeting room, SENCo office. | pp. 28–29 |
| Storage | 1 m² lockable per classroom; at least one 5 m² walk-in store (primary); PE store at least 10 % of hall area. Science preparation 0.35–0.5 m² per laboratory workplace. D&T preparation at least 30 m². Food store at least 10 m². Music store at least 5 m². Drama store at least 10 m². Coats: at least 3 m² per class (primary). | pp. 29–31 |

### 2.9 DfE 2026 model schedules (for generator defaults)

[S6] sheet `B_DataLibrary` holds a room-by-room model for each typology. For each space type (`Type Code`) it gives `<model>_Quantity`, `<model>_Area` and `<model>_TotalArea`, tagged with `BB103/BB104 Category` and `Pattern Book Category`. The totals in `D_DataModels` rows 99–107 are below.

**Inference:** values were read from the workbook's cached results; we did not recalculate them. Several typologies in this version of the file are empty (3FE, 4FE and 11–15FE 11–16 secondary, and most special-school models).

| DfE model | Places | Model net | Model non-net | Model GIFA | GIFA / net | BB103 min net | BB103 min gross | BB103 max gross |
|---|---|---|---|---|---|---|---|---|
| 1FE primary | 210 | 863 | 434.0 | 1297.0 | 1.503 | 849 | 1211 | 1345 |
| 2FE primary | 420 | 1500 | 832.6 | 2332.6 | 1.555 | 1458 | 2072 | 2290 |
| 2FE primary + nursery | 472 | 1677 | 847.0 | 2524.0 | 1.505 | 1609 | 2285 | 2524 |
| 3FE primary | 630 | 2091 | 1231.4 | 3322.4 | 1.589 | 2067 | 2933 | 3235 |
| 5FE 11–16 | 750 | 4283 | 2241.3 | 6524.3 | 1.523 | 4125 | 5775 | 6595 |
| 6FE 11–16 | 900 | 5017 | 2470.6 | 7487.6 | 1.492 | 4800 | 6720 | 7660 |
| 6FE + post-16 | 1125 | 6297 | 3141.9 | 9438.9 | 1.499 | 6175 | 8645 | 9856 |
| 8FE + post-16 | 1500 | 8106 | 4226.2 | 12332.2 | 1.521 | 7900 | 11060 | 12575 |

Gross-to-net ratio across all 49 populated models: 1.453–1.606, median 1.512.

- Primary-type models (n = 29): median 1.540.
- 11–16 (n = 6): median 1.501.
- 11–18 (n = 13): median 1.499.

**Department-level split of the DfE models**, in m², grouped by Pattern Book category ([S6] `B_DataLibrary`; cached values):

| Pattern Book category | 2FE primary + nursery: net | 2FE primary + nursery: non-net | 6FE + post-16: net | 6FE + post-16: non-net |
|---|---|---|---|---|
| Entrance and administration (ADM) | 42 | 90 | 71 | 181 |
| Nursery (NUR) | 199 | 33 | – | – |
| Primary classrooms (PRI) | 923 | 39 | 12 | – |
| Secondary / FE classrooms (SEC) | – | – | 1853 | – |
| Sixth form (SIX) | – | – | 219 | – |
| Science (SCI) | – | – | 969 | – |
| Design, art and technology (DAT) | – | – | 713 | – |
| Music and drama (MDR) | – | – | 210 | 14 |
| Performance and assembly (PER) | 246 | – | 197 | – |
| Activity (ACT) | – | 9 | 902 | – |
| Dining and kitchens (DIN) | 54 | 69 | 332 | 122 |
| Library and LRC (LIB) | 27 | – | 149 | – |
| SEND support (SES) | 45 | – | 44 | – |
| Staff offices (OFF) | 25 | – | 251 | – |
| Staff social and workrooms (SOC) | 54 | – | 201 | – |
| Personal care (PCS) | – | 50 | – | 426 |
| Circulation (CIR) | 33 | 370 | 62 | 1639.9 |
| Plant and services (PLT) | 29 | 107 | 112 | 409 |
| Partitions (category "n/a") | – | 80 | – | 350 |
| **Total** | **1677** | **847** | **6297** | **3141.9** |

**Inference:** two features of the 2026 models raise their non-net above BB103:

- They itemise corridors, a continuous 0.6 m "service spine", partitions, stairs and lifts as non-net.
- They classify some items that BB103 treats as net (for example "Reception", type S7004) as non-net.

Section 3 comes back to this.

---

## 3. Net-to-gross default

### 3.1 What the sources say

1. **BB103:** "Generally, the gross area of new buildings will vary between 142% and 145% of the net area in primary schools and 140% and 145% in secondary schools, depending on the provision of areas such as circulation or the kitchen. In existing buildings this proportion may rise to as much as 150%. In single-storey primary schools where a full-service kitchen is not required (for instance where catering is cook-chill), 140% may be achieved." ([S1] Part A, p. 6)
2. **BB103 graph labels:** primary gross range "350 + 4.1N (142 – 3% of minimum net)" to "400 + 4.5N (145% of maximum net)" (Fig. 3, p. 9). 11–16: "1050 + 6.3N (140% of minimum net)" to "1270 + 7.1N (145% of maximum net)" (Fig. 4, p. 10). Post-16: "350 + 7N (140% of minimum net)" to "430 + 7.85N (145% of maximum net)" (Fig. 5, p. 11).
3. **BB103 non-net rules** (section 2.7): circulation ≥22.5 % primary (20 % single-storey) and ≥25 % secondary; plant 1.5–3.5 %; internal walls 4–6 % ([S1] p. 33).
4. **Superseded 2020 GDB and 2026 Technical Manual:** both define gross, net and non-net "as defined in BB103" ([S11] pp. 13–14; [S5] Annex A). Neither gives its own grossing factor.
5. **2026 DfE model schedules:** model GIFA ÷ model net is 1.45–1.61, median 1.51 (section 2.9; [S6]).
   - **Inference:** this is not a stated DfE ratio. It is the outcome of DfE's Pattern Book room models.
   - Several of these model GIFAs exceed the BB103 maximum gross. For example, the 2FE primary model is 2332.6 m² against a BB103 maximum of 2290 m².

### 3.2 Gross ÷ net implied by the Annex A formulas (Inference: our arithmetic)

| Places | Primary, min (350+4.1N)/(240+2.9N) | Primary, max (400+4.5N)/(275+3.1N) | 11–16, min | 11–16, max (1270+7.1N)/(875+4.9N) |
|---|---|---|---|---|
| 210 / 600 | 1.426 | 1.452 | 1.400 | 1.449 |
| 420 / 900 | 1.421 | 1.452 | 1.400 | 1.449 |
| 630 / 1200 | 1.419 | 1.452 | 1.400 | 1.449 |

### 3.3 Recommended default

**Inference:** this is our recommendation, not a DfE figure.

| Use | Factor (gross = net × factor) | Basis |
|---|---|---|
| **Default, both phases** | **1.45** | BB103 upper bound for new build in both phases ([S1] p. 6). This also equals "145 % of maximum net" (Figs. 3–5). Sitting at the top of the BB103 range is deliberate: DfE's own 2026 models come out above it ([S6]), and under-sizing floor plates is the costlier mistake at RIBA Stages 1–2. |
| Preset "BB103 minimum / funding basis" | Primary **1.42**; secondary **1.40** | [S1] p. 6 lower bounds, and the Annex A minimum-gross ÷ minimum-net ratio. [S3] says minimum gross is used for funding. |
| Preset "single-storey primary, cook-chill" | **1.40** | [S1] p. 6 |
| Preset "existing buildings / remodelling" | **1.50** | [S1] p. 6 ("may rise to as much as 150%") |
| Preset "2026 DfE Pattern Book models" | **1.50** (primary models median 1.54; secondary median 1.50) | [S6] cached model results. Inference. |

When the generator works from pupil numbers rather than a user-edited net area, it can compute exact BB103 non-net instead of applying a factor: primary `110 + 1.2N`, 11–16 `300 + 1.8N`, post-16 `+100 + 2·N6` ([S1] Annex A).

---

## 4. DfE adjacency requirements

### 4.1 Is there a DfE adjacency matrix?

**No.** We found no adjacency matrix, adjacency table or bubble diagram in:

- BB103 [S1];
- the 2026 Employer's Requirements Pattern Book [S4], Technical Manual [S5], Schedule of Spaces [S6] or Project Brief [S7];
- the superseded 2020 Generic Design Brief [S11].

What DfE does provide:

- **2026 Pattern Book** [S4]: every space category (§§3.5–3.22) has a "General requirements" block with "Purpose", "Ratios" and "**Adjacencies**", and most individual spaces and clusters have their own "Adjacencies" bullets ([S4] p. 8 and pp. 73–74).
  - It applies to "all mainstream schools and ambulant special school construction projects" and is "recommended" for others ([S4] p. 8).
  - It groups rooms into **suites**: "an arrangement of spaces and/or clusters that need to be adjacent, or in close proximity" ([S4] §2.3.4, p. 46).
  - It notes that suites are "Often … about the closeness of spaces rather than their immediate adjacencies" ([S4] p. 12).
- **2026 Project Brief template** [S7]: asks each project to state its own adjacencies. Questions include "Particular indoor adjacency requirements" (sheet `03_ProjectBrief` row 38, section 2_1), "Operation of main reception and associated adjacencies" (row 112), "Key adjacencies of spaces within the nursery" (row 115) and "Particular organisation of classrooms … and associated adjacencies" (row 121). "Adjacency Diagram" appears as a document-type picklist value (`A_Picklists` J66).
- **Superseded 2014–2023 output specification:** the old School-Specific Brief template included "Annex SS7: adjacency diagrams". That page now redirects to [S8], so we could not retrieve the annex.
  - **Unverified:** whether SS7 held DfE content or was a blank project template.
- **BB103 and the 2020 GDB:** individual adjacency sentences only (section 4.3).
- **BB93 (acoustics)** [S10]: classifies every room type by activity noise and noise tolerance (Table 1). This gives an objective basis for "Avoid" ratings (section 4.4).

### 4.2 How we map source wording to the four ratings

**Inference:** this mapping is ours.

| Source wording | Rating |
|---|---|
| "direct access", "directly off", "directly linked/connected", "adjacent", "immediately next to", "accessed only from", "within" | **Essential** |
| "close to", "near", "nearby", "easy/easily accessible", "minimise distance", "co-located", and all "can be …" options | **Desirable** |
| "away from", "separated from", "avoid cross-over", "not immediately from", "acoustic buffer between", "avoiding noises … in adjacent areas" | **Avoid** |
| No statement | blank |

Two exceptions:

- A few "easy access" or "can be connected" statements are upgraded to Essential where every source agrees and the use is daily (marked "upgraded").
- A sourced Desirable or Essential always overrides an acoustic Avoid. For example, the PB places music next to the hall in a "performing arts suite", using stores as buffers.

### 4.3 Sourced adjacency statements (pairs)

Rating = suggested rating under 4.2. Quotes are verbatim; "…" marks omitted words.

#### 4.3.1 Entrance and administration

| ID | Space A | Space B | Rating | Source wording | Source |
|---|---|---|---|---|---|
| A1 | Entrance/admin cluster | Areas used by parents and community (reception, administration, halls) | Desirable | "Clusters are connected to areas frequently used by parents and the community (e.g., reception, administration, and halls)." | [S4] §3.5.1 p. 76 |
| A2 | General office | Reception / waiting area | Essential | "The administrative general office has sight lines to arriving visitors, and a door directly to the waiting area." | [S4] §3.5.2 p. 78 |
| A3 | Sick bay / sick room | General office | Essential | "A sick bay/sick room is adjacent to the administrative general office for first aid and student welfare." (p. 80). On pp. 82 and 84 (larger clusters) it is "close to". | [S4] §3.5.2 pp. 78–84 |
| A4 | Sick bay | Toilet | Essential | "There is a toilet which is adjacent to the sick bay." | [S4] §3.5.2 p. 78 |
| A5 | Sick bay | Office and toilet (BB103) | Essential | "should be near to the main office and a toilet, and include a washing facility" | [S1] p. 28 |
| A6 | Interview room | Entrance foyer / reception (+ visitor accessible toilet) | Desirable | "an interview room … ideally accessed from the entrance foyer or reception area, along with an accessible visitors' toilet, so that they can be used by visitors without them entering the main school" | [S1] p. 28 |
| A7 | Head's office + PA office | Entrance cluster (large secondary) | Essential | "The head teacher's office and PA's office cluster should be located adjacent to this cluster." | [S4] §3.5.2 p. 86 |
| A8 | Head's / PA's office | Conference room or entrance/admin suite | Desirable | "Head teacher's and PA's offices can be located adjacent to the conference room or entrance and administration suites of spaces." | [S4] §3.20.3 p. 338 |
| A9 | Head's office | PA's office | Desirable | "The head teacher's office can have a direct connection to the PA's office, but the spaces cannot become open plan." | [S4] §3.20.3 p. 338 |
| A10 | Meeting / conference room | Head's office | Desirable | "a meeting room or conference room (zone C), usually near to the head's office" | [S1] p. 29 |
| A11 | Exam office | Exam secure store | Essential | "The exam store is accessed only from the exam office." | [S4] §3.20.3 p. 339 |
| A12 | PE/sport/community entrance | Lobby with reception hatch | Desirable | "Reception desks or reception position should enable hatches to be fitted to the lobby to support community use." | [S4] §3.5.3 p. 89 |

#### 4.3.2 Early years and primary teaching

| ID | Space A | Space B | Rating | Source wording | Source |
|---|---|---|---|---|---|
| P1 | Nursery playroom | Covered outdoor area | Essential | "Provide direct access from the play space to a dedicated, covered outdoor area." | [S4] §3.6.1 p. 91 |
| P2 | Nursery playroom | Pupil toilets | Essential | "Toilets are directly off the nursery playroom and easily accessible from the playground, but without a line of sight into the space." | [S4] §3.6.1 p. 91; also p. 365 |
| P3 | Nursery playroom | Small group room | Essential | "A small group room will be located directly off the main space." | [S4] §3.6.1 p. 91 |
| P4 | Nursery | Hygiene room | Desirable (Essential if stand-alone) | "Where a nursery is part of a school, the hygiene room is located such that it is easily accessible by the nursery." For stand-alone nurseries it is "directly accessible from the main nursery playroom". | [S4] §3.6.1 p. 91 |
| P5 | Nursery | Separate entrance forecourt | Essential (external) | "Nursery requires separate Entrance Forecourt." | [S4] §3.1 p. 59 |
| P6 | Reception | Nursery | Desirable | "Co-located with the nursery if provided as part of Early Years Foundation Stage (EYFS)." | [S4] §3.7.2 p. 99 |
| P7 | Reception | Entrances and halls | Desirable | "Minimise distance to appropriate entrances and halls for ease of access for the youngest pupils." | [S4] §3.7.2 p. 99 |
| P8 | Reception | Early years outdoor play | Essential | "Direct access to early years outdoor learning and play space for reception pupils." | [S4] §3.7.1 p. 98 |
| P9 | Nursery / Reception / SEND classrooms | Courtyard garden / restorative garden | Essential | "For Nursery and Reception pupils and in SEND schools, there shall be direct access from the playrooms/classrooms to the Courtyard Garden(s) and/or Restorative Gardens." | [S4] §3.2.1 p. 62 |
| P10 | Early years and KS1 classrooms | Personal care (toilets) | Essential | "the personal care facilities shall be accessed directly from the classroom and easily accessible from the playground" | [S4] §3.7.1 p. 98; also p. 367 |
| P11 | Primary classroom | Teaching resource store | Essential | "Storage for teaching resources located directly off classroom." | [S4] §3.7.1 p. 98 |
| P12 | Primary classrooms | Practical learning spaces | Desirable | "Practical learning spaces located close to classrooms." | [S4] §3.7.1 p. 98 |
| P13 | Primary classroom | Group room | Desirable | "Where required a group room is located nearby." | [S4] §3.7.3 pp. 103–107 |
| P14 | Primary classroom | Hygiene room | Desirable | "The hygiene room is located nearby." | [S4] §3.7.3 pp. 103–107 |
| P15 | Primary classrooms | Same key stage | Desirable | "Classrooms or classbases should be in a suite, normally for each Key Stage" | [S1] p. 16 |
| P16 | Primary library | Practical classroom | Desirable | "Can be positioned next to the practical classroom as an integrated space for project work." | [S4] §3.18.2 p. 295 |

#### 4.3.3 Secondary teaching, library and sixth form

| ID | Space A | Space B | Rating | Source wording | Source |
|---|---|---|---|---|---|
| S1 | General classrooms (curriculum suite) | General teaching stores, staff workrooms, offices | Desirable | "they are located close to general teaching stores, staff workrooms and offices" | [S4] §3.8.1 p. 112 |
| S2 | Sixth form social and study | Seminar rooms, satellite library, staff offices | Desirable | "Sixth form social and study spaces can be co-located with seminar rooms, a satellite library and staff offices to create a sixth form hub." | [S4] §3.9.1 p. 117 |
| S3 | Sixth form social | Sixth form toilets | Desirable | "Sixth form social spaces can be located close to dedicated sixth form toilets." | [S4] §3.9.1 p. 117 |
| S4 | Sixth form study rooms | Main library | Desirable | "Can be located near the main school library." Also on p. 117: study spaces "can be integrated with the main library". | [S4] §3.9.3 pp. 122–126 |
| S5 | Seminar room | Suites of classrooms | Desirable | Listed under Adjacencies: "Suites of classrooms." | [S4] §3.9.4 p. 127 |
| S6 | Library / LRC | English department or sixth form | Desirable | "The library can be located close to the English department or sixth form." | [S4] §3.18.4 pp. 301–303 |
| S7 | Library | Library store | Essential | "Directly linked to the library or open as part of the library space." | [S4] §3.18.7 p. 310 |

#### 4.3.4 Science, D&T and art

| ID | Space A | Space B | Rating | Source wording | Source |
|---|---|---|---|---|---|
| X1 | Science spaces | Preparation room, chemical store | Desirable (dept) / Essential (prep room) | "The science spaces are located close to the science preparation rooms, chemical store and, where applicable, ionised material store." Preparation cluster: "Directly linked to adjacent laboratories." | [S4] §3.12.1 p. 163; §3.12.5 pp. 167–169 |
| X2 | Science labs | Central preparation room | Essential | Labs "should be serviced by a central preparation room" | [S1] p. 19 |
| X3 | Chemical store | Preparation room | Essential | "separate store for chemicals off or near the preparation room" | [S1] p. 30 |
| X4 | Science staff workroom | Science teaching spaces | Desirable | "the science staff workroom shall be located near to the science teaching spaces" | [S4] §3.12.1 p. 163 |
| X5 | D&T rooms | Art rooms | Desirable | "can be adjacent, to benefit from shared use of the preparation rooms, and to support textiles" | [S4] §3.11.1 p. 146 |
| X6 | D&T | Performance and drama areas | Desirable | "Adjacency to the performance and drama areas may be required to support making of sets and props." | [S4] §3.11.1 p. 146 |
| X7 | D&T | Ground floor / deliveries | Essential (stacking) | "Design and technology (D&T) spaces are to be located on the ground floor for deliveries." | [S4] §3.11.1 p. 146 |
| X8 | D&T workshop | Delivery point | Essential | "Located adjacent to the delivery point." | [S4] §3.11.2 p. 150 |
| X9 | D&T preparation room | D&T workshop and multi-purpose studio | Essential | "Direct access to D&T workshop. Direct access to a multi-purpose studio." | [S4] §3.11.2 p. 152 |
| X10 | Workshop / food room | Preparation and storage area | Essential | "Both types of space need a prep/ storage area adjacent" | [S1] p. 20 |
| X11 | Food room | D&T and/or science | Desirable | "Co-locating this with D&T and/or science spaces to form a suite where required." | [S4] §3.11.2 p. 151 |
| X12 | Food room | Food preparation room and store | Essential | "Direct access to a preparation room. Direct access to a storage room." Food store: "Direct access to D&T food room." | [S4] pp. 151, 154 |
| X13 | 3D art room | Kiln room | Essential | "Co-located with the kiln space where provided." Kiln cluster: "Direct access to 3D art room or other art studio space." | [S4] pp. 155, 160 |
| X14 | Photography art room | Darkroom, chemical store | Essential | "Direct access to a dark room. Direct access to a chemical store." | [S4] §3.11.3 p. 159 |
| X15 | Art rooms | Art stores | Essential | "Direct access to art rooms." | [S4] §3.11.3 p. 161 |

#### 4.3.5 Halls, performance, music and drama

| ID | Space A | Space B | Rating | Source wording | Source |
|---|---|---|---|---|---|
| H1 | Main hall (performance and assembly) | Main entrance | Desirable | "These spaces shall be close to the main entrance." | [S4] §3.16.1 p. 265 |
| H2 | Main hall | Toilets, drama changing | Desirable | "Toilets and, where provided, drama changing will be located close to the hall spaces." | [S4] §3.16.1 p. 265 |
| H3 | Main hall | Control room | Essential | "Spaces will be adjacent to the control room." BB103: "a lighting and audio control room (zone B) at the back of the main hall" (p. 26). | [S4] §3.16.1 p. 265; [S1] p. 26 |
| H4 | Main hall | Music practice and drama studios (performing arts suite) | Desirable | "These spaces can be combined with music practice spaces and drama studios as part of a performing arts suite." | [S4] §3.16.1 p. 265; also p. 272 |
| H5 | Primary hall / multi-purpose hall | Kitchen and servery | Essential | "The space will be adjacent to the kitchen and servery." BB103: the main hall "will have an adjacent servery" (p. 22). | [S4] §3.16.2–3.16.3 pp. 266–271; [S1] p. 22 |
| H6 | Secondary main hall | Drama teaching space (green room) | Desirable (Essential in superseded GDB) | "Can be located near a teaching space for drama which can be used as a 'green room' for the hall during performances." | [S4] §3.16.4 p. 273 |
| H7 | Main hall | Drama spaces, via store as acoustic buffer | Desirable, buffered | "Storage spaces can be positioned to act as an acoustic buffer between the hall and drama spaces." Also: "Drama storage spaces can act as acoustic buffer and lobby between the main hall and drama spaces." | [S4] p. 273; §3.17.1 p. 283 |
| H8 | Secondary main hall | Activity studio | Desirable | "Where this space is located on the Large spaces grid adjacent to the Activity studio it shall be fitted with a full height and full width movable partition with pass door to link the spaces." | [S4] §3.16.4 p. 273 |
| H9 | Hall | Performance hall stores | Essential | "Direct or adjacent to the performance space." | [S4] §3.16.5 pp. 280–281 |
| H10 | Music classroom | Practice rooms | Essential (upgraded) | Classroom: "These spaces can be connected to music practice spaces." Practice cluster: "can be connected to a music teaching room to provide passive supervision of the practice rooms". BB103: "a class group should be able to break into smaller groups" (p. 20). | [S4] §3.17.2 pp. 284–290; [S1] p. 20 |
| H11 | Drama studio | Drama store | Essential | "Should be directly adjacent to drama studio." BB103: a store "off one drama studio" (p. 30). | [S4] §3.17.3 p. 292; [S1] p. 30 |
| H12 | Music (SEN settings) | Noise-sensitive uses | **Avoid** | "Located away from noise sensitive uses." | [S4] §3.10.3 pp. 136–137 |
| H13 | Music performance teaching | Main hall (occasional) | Desirable | Music, drama and media studies need "occasional access to a hall for performances to audiences larger than the class group" | [S1] p. 20 |

#### 4.3.6 PE, activity and changing

| ID | Space A | Space B | Rating | Source wording | Source |
|---|---|---|---|---|---|
| E1 | Activity spaces (sports hall, studios) | Changing rooms and toilets | Essential (upgraded) | "Easy access to changing rooms and toilets." BB103: changing rooms "near to indoor and outdoor sports provision" (p. 32). | [S4] §3.14.1 p. 195; [S1] p. 32 |
| E2 | Activity spaces | Community access / lobbied entrances | Desirable | "The activity spaces are regularly used by the community and should be zoned to enable access outside school hours." Also: "Regularly used entrances should be lobbied". | [S4] §3.14.1 p. 195 |
| E3 | Sports hall | Equipment stores | Essential | "Direct access to equipment stores." BB103: indoor PE storage "opening onto the side of the sports hall and of the activity studio" (p. 30). | [S4] §3.14.2 pp. 196–199; [S1] p. 30 |
| E4 | Primary main hall | PE store | Essential | "indoor PE equipment storage, opening onto one side of the main hall, totalling at least 10% of the area of the hall" | [S1] p. 29 |
| E5 | Activity studio | Drama studio | Desirable | "Can be adjacent to the drama studio linked with full height and width doors." | [S4] §3.14.3 pp. 204–205 |
| E6 | Fitness room | Activity studio or hall | Desirable | "Close to the activity studio or hall space." | [S4] §3.14.4 pp. 206–208 |
| E7 | Dance studio | Main hall and activity studio | Desirable | "Close to the main hall and activity studio." | [S4] §3.14.5 p. 209 |
| E8 | Changing room | Showers / toilets | Essential | "Showers and toilet facilities are to be directly accessed from the changing rooms". Showers: "Changing rooms are to be directly accessed from the showers through an opening a minimum of 1.2m wide." | [S4] §3.22.5–3.22.6 pp. 382–398 |
| E9 | Changing room | External sports facilities | Desirable | "there is to be easy external access from the changing room to external sports facilities" | [S4] §3.22.5 p. 382 |
| E10 | Playing fields | Changing rooms and sports hall | Desirable (external) | "The playing fields shall be accessible from the changing room facilities and sports hall." | [S4] §3.4.1 p. 70 |
| E11 | Outdoor PE store | Outdoor PE facilities | Desirable (external) | "outdoor PE storage, accessed externally, ideally near to outdoor PE facilities" | [S1] p. 30 |
| E12 | MUGA | Dining / social and sports facilities | Desirable (external) | "A Multi Use Games Area (MUGA) can sit adjacent to social (e.g., dining) and sports facilities." | [S4] §3.3.1 p. 67 |

#### 4.3.7 Dining and kitchen

| ID | Space A | Space B | Rating | Source wording | Source |
|---|---|---|---|---|---|
| D1 | Dining (primary) | Kitchen and servery | Essential | "Direct access to kitchen and servery." | [S4] §3.15.2 pp. 218–222 |
| D2 | Dining (secondary) | Kitchen and main servery | Essential | "Direct access to kitchen and main servery, with servery length maximised." | [S4] §3.15.3 pp. 223–227 |
| D3 | Main servery | Dining area (hot food) | Essential | "The main servery is part of the kitchen area allocation and should be adjacent to the dining area used for hot food diners." | [S1] p. 23 |
| D4 | Kitchen | Dining (through servery) | Essential | "The kitchen will have a circulation route to the dining space through the servery." | [S4] §3.15.8 p. 249 |
| D5 | Servery | Main dining space (separation out of hours) | Essential, separable | "The servery will be separated from the main dining space to prevent disruption to other activities outside of mealtime." | [S4] §3.15.7 p. 241 |
| D6 | Kitchen | Secure service yard | Essential | "The kitchen will have direct access to a secure service yard for deliveries and waste collections." BB103: "There should be easy access for deliveries and a secure site for bins." (p. 33) | [S4] §3.15.8 p. 249; [S1] p. 33 |
| D7 | Dining | Queuing circulation | Essential | "Direct access to circulation or another appropriate spaces for queuing." | [S4] §3.15.1 p. 217 |
| D8 | Dining | Covered outdoor dining | Essential (external) | "Direct access to covered outdoor dining." Secondary: "dining courtyards and canopies shall be located adjacent to internal dining facilities" (p. 62). | [S4] §3.15.1 p. 217; §3.2.1 p. 62 |
| D9 | Dining | Pupil and adult toilets | Desirable, but not opening directly off dining | "Toilets for adult and pupils should be located close by (but not immediately from dining spaces)." | [S4] §3.15.1 p. 217 |
| D10 | Dining / hall | Dining furniture store | Essential | "The store will be adjacent or close by the hall." BB103: furniture storage "may be positioned immediately adjacent to the main servery" (p. 31). | [S4] §3.15.7 p. 244; [S1] p. 31 |
| D11 | Primary dining | Pupil and visitor entrances | Desirable | "Located close to pupil and visitor entrances." | [S4] §3.15.2 pp. 218–222 |
| D12 | Informal dining | Main dining | Desirable | "The informal dining space can be located adjacent to the main dining space." | [S4] §3.15.4 pp. 229–235 |
| D13 | Pupil toilets used at break and lunch | External lobby / corridor near dining | Desirable | "located adjacent to an external lobby or a corridor near dining areas" | [S4] §3.22.2 pp. 368–371 |
| D14 | Dining | Adjacent spaces | Avoid disturbance | "Dining spaces can be used across the school day without disrupting adjacent spaces." | [S4] §3.15.1 p. 217 |
| D15 | Main hall | Cold-food dining overflow | Desirable | "A useful option to enable a larger hall and smaller dining space(s) is to assume some of those eating cold food can use the main hall" | [S1] p. 24 |

#### 4.3.8 SEND support, medical and therapy

| ID | Space A | Space B | Rating | Source wording | Source |
|---|---|---|---|---|---|
| N1 | SEND support spaces | Whole school (distributed) | (distribution rule) | "Spaces should be evenly distributed across the school." | [S4] §3.13.1 p. 172 |
| N2 | Therapy and sensory rooms | Central location / pupil arrival points | Desirable | "Spaces used in a programmed way such as therapy and sensory rooms are co-located centrally and close to pupil arrival points." | [S4] §3.13.1 p. 172 |
| N3 | Therapy rooms | Pupil entrance, library, toilet or hygiene room, SENCo office, SEN resource store | Desirable | "Near the pupil entrance and library. Near a pupil toilet and/or hygiene room. Near SENCo office. Near SEN resource store." | [S4] §3.13.4 p. 182 |
| N4 | Medical inspection room | SENCo office, resource store, toilet or hygiene room | Desirable | "Near SENCo office and resource store where required. Near toilet and/or hygiene room." | [S4] §3.13.2 p. 173 |
| N5 | Group rooms | Staff workroom | Essential | "Located immediately next to or opposite a staff workroom to facilitate supervision and safeguarding at all times." | [S4] §3.13.3 pp. 176–179 |
| N6 | Group rooms / one-to-one rooms | Teaching spaces | Desirable | "Group rooms can be distributed evenly across the school, and close to teaching spaces." One-to-one rooms "can be located directly off a classroom". | [S4] §3.13.3 pp. 175–176 |
| N7 | Rebound therapy room | Activity studio or hall | Desirable | "Can be near activity studio or hall." | [S4] §3.13.4 p. 189 |
| N8 | SEN classrooms by key stage or need | Other key stages or need types | **Avoid** | "Spaces to be arranged to avoid cross-over between different key stages or non-compatible need types." | [S4] §3.10.1 p. 129 |
| N9 | SEN classrooms (ground floor) | Outside | Essential | "Direct access to outside from each classroom on ground floor." | [S4] §3.10.1 p. 129 |
| N10 | SEN practical (food) room | Main hall or dining | Desirable | "Can be located adjacent to the main hall or dining to offer training as community café." | [S4] §3.10.3 pp. 134–135 |
| N11 | Medical inspection room | Sick bay (separate rooms) | Separate (not combined) | The sick bay "is different to the MI/ therapy room" (p. 28). "a separate 'sick bay' is also required … so that the MI room will be free to be used for medical issues, visiting therapists or similar support for pupils" (p. 25). | [S1] pp. 25, 28 |

#### 4.3.9 Staff

| ID | Space A | Space B | Rating | Source wording | Source |
|---|---|---|---|---|---|
| T1 | Teaching staff offices | Head's office (central) or teaching suites | Desirable | "Teaching staff offices can be located centrally with head teacher's office or distributed with teaching spaces to support suites." | [S4] §3.20.1 p. 331 |
| T2 | Staff offices | Toilets and stairs (supervision) | Desirable | "Staff offices will be located and designed to support passive supervision of toilets and stairs." | [S4] §3.20.1 p. 331 |
| T3 | Staff social and workrooms | Central location or teaching suites | Desirable | "The staff social and workrooms can be located centrally or distributed into suites with relevant teaching spaces." | [S4] §3.21.1 p. 341 |
| T4 | Staff social room | Staff toilets | Desirable | "Close to staff toilets." | [S4] §3.21.2 p. 342 |
| T5 | Staff room | Staff workroom | Desirable | "The staff room can be connected to the staff workroom if required but cannot be open plan." BB103 (secondary): the staff work area is either "centrally located (combined with or adjacent to the staff social area)" or in local department workrooms (p. 29). | [S4] §3.21.2 p. 344; [S1] p. 29 |

#### 4.3.10 Toilets and personal care

| ID | Space A | Space B | Rating | Source wording | Source |
|---|---|---|---|---|---|
| C1 | General toilet blocks | Supervision | (rule) | "General toilet blocks are to be passively supervised in schools." | [S4] §3.22.1 p. 361 |
| C2 | Reception classroom | Early years toilets | Essential | "The toilets for reception age children are directly off the reception classroom." | [S4] §3.22.2 pp. 365–366 |
| C3 | KS1 classrooms | Infant toilets | Essential | "Space is directly off the KS1 classrooms or from cloakroom or lobby spaces which are restricted to KS1 children." | [S4] §3.22.2 p. 367 |
| C4 | Adult toilets | Conference room (visitors) | Desirable | "The toilets can support the use of the conference room for visitors." | [S4] §3.22.2 p. 372 |
| C5 | Ablution room | Faith room | Desirable | "The room is to be near a faith room." | [S4] §3.22.4 pp. 379–380 |
| C6 | Hygiene room | Main circulation and nursery | Desirable | "The hygiene room can have access using two doors to both main circulation and nursery spaces." | [S4] §3.22.4 pp. 377–378 |

#### 4.3.11 Site, service and safeguarding

| ID | Space A | Space B | Rating | Source wording | Source |
|---|---|---|---|---|---|
| Z1 | Pupil access | Vehicles, delivery areas, parking | **Avoid** | "It is most important to consider means of separating children's access from vehicular circulation, delivery areas and parking." | [S1] p. 41 |
| Z2 | Pedestrians | Vehicles | **Avoid** | "Vehicles are to be separated from pedestrians to ensure safety and to limit access to sites by vehicles where this is inappropriate." | [S4] §1.1 p. 15 |
| Z3 | Waste facilities | Building | **Avoid** within 10 m | "Waste facilities to not be within 10m of the building" | [S4] §2.2.1 p. 25 |
| Z4 | Entrance forecourt | Courtyard garden | Desirable (external) | "The Entrance Forecourt shall be adjacent or close to a Courtyard Garden." | [S4] §3.1.1 p. 58 |

#### 4.3.12 Superseded GDB statements (2020; for context only)

The May 2020 "Employer's Requirements Part B: Generic Design Brief" [S11] has been superseded: its gov.uk page now redirects to [S8]. Its sentences are listed here because some are firmer than the 2026 wording.

| ID | Statement | Rating | Source |
|---|---|---|---|
| G1 | "each suite of teaching spaces, other than a hall and performance spaces or heavy Practical Teaching areas, shall be adjacent to similar spaces wherever possible" | Desirable (teaching suites grouped) | [S11] §2.3.2.4(b) p. 31 |
| G2 | Early years suites: "toilets … immediately adjacent to classrooms" | Essential | [S11] §2.3.7 p. 37 |
| G3 | Chemical store "adjacent to and accessed from the preparation room" | Essential | [S11] §2.3.8.6 p. 40 |
| G4 | Music: "small group/practice rooms easily accessed and supervised from the main music rooms". Drum room "located to minimise disturbance and directly accessible from a circulation area". | Essential / Avoid (drum room vs quiet rooms) | [S11] §2.3.10.1 pp. 40–41 |
| G5 | Hall suite "easily reached from the main entrance and reception, dining and kitchen suite". Hall suite includes "an adjacent smaller teaching space for drama" and "an adjacent control room". | Desirable / Essential | [S11] §2.3.11.1–2 p. 41 |
| G6 | Kitchen suite to have "minimal impact on the School's educational functions, including avoiding noises and limiting smells in adjacent areas" | **Avoid** (kitchen vs teaching and quiet spaces) | [S11] §2.3.12.8(c) p. 43 |
| G7 | Dining "designed so that the space can be used during timetabled lessons without disturbing pupils who are working nearby" | Avoid disturbance | [S11] §2.3.12.3(a) p. 42 |
| G8 | Sports changing "located for easy access to internal and external sports spaces" | Essential (upgraded) | [S11] §2.3.13.2 p. 43 |
| G9 | Admin suite "centrally located yet close to the main entrance of the School and the reception area" | Desirable | [S11] §2.3.14.1 p. 44 |
| G10 | "a sick bay or sick room … adjacent to the general office for supervision, and with easy access to a toilet" | Essential | [S11] §2.3.14.3(b) p. 45 |
| G11 | Library "to be adjacent to sixth form and other study areas within a Secondary School, if required in the SSB" and "to have an adjacent secure store room" | Desirable / Essential | [S11] §2.3.17.2 p. 46 |

### 4.4 Acoustic basis for "Avoid" ratings (BB93)

BB93 "Acoustic design of schools: performance standards" (February 2015) [S10] gives each room type an activity noise rating (as a source room) and a noise tolerance (as a receiving room). Extract from Table 1 (pp. 19–21):

| Room type (BB93 Table 1) | Activity noise | Noise tolerance |
|---|---|---|
| Nursery rooms; primary classroom, class base, small group room; secondary classroom, seminar room | Average | Medium |
| Primary music room | High | Medium |
| Secondary music classroom; small and large practice / group room; performance / recital room | **Very high** | **Low** |
| Ensemble room; recording studio | Very high | Low |
| Teaching space for students with special hearing and communication needs | Average | **Low** |
| SEN calming room | High | **Low** |
| Study room; library quiet study area | Low | Medium |
| Science laboratory; D&T electronics, textiles, food, graphics; ICT; art | Average | Medium |
| D&T resistant materials, CADCAM | High | High |
| Drama studio; assembly hall; multi-purpose hall | High | Low |
| Sports hall; dance studio; gymnasium / activity studio | High | Medium |
| Dining room | High | High |
| Kitchen | High | High |
| Office, medical room, staff room | Low | Medium |
| Changing area | High | High |

Table 3a (p. 26) sets the minimum DnT,w between rooms for new build:

| Receiving room's noise tolerance | Low activity source | Average | High | Very high |
|---|---|---|---|---|
| High | not applicable | 35 | 45 | 50 |
| Medium | 40 | 45 | 50 | 55 |
| Low | 45 | 50 | 55 | 55 |

BB93 note 1 (p. 21): "Wherever possible music accommodation should make use of buffer spaces such as stores to increase the levels of sound insulation between rooms and to isolate rooms where very noisy activities such as drum practice will take place."

**Inference:** proposed rule for blank cells. Suggest **Avoid** where a "Very high" source (music, practice, ensemble, recording) would sit next to a Low- or Medium-tolerance room (classrooms, library, study, SEN calming or hearing-impaired rooms, offices, medical, staff room). Those pairs need the top 55 dB rating, and BB93 itself recommends buffers. Sourced Desirable or Essential pairs (H4, H7) override the rule; for them, flag "buffer with store". The same tolerance columns appear for every 2026 space type in [S6] `B_DataLibrary` (columns "Acoustics (Activity Noise Level)" and "Acoustics (Noise Tolerances)"), so the rule can run on the data directly.

### 4.5 Stacking evidence (DfE new model designs, Feb 2026)

Room labels were extracted from DfE's GA plans [S9]. **Inference:** we take the floor assignments as illustrative of DfE intent; DfE does not state them as requirements.

| Model | Level 00 | Level 01 | Level 02 |
|---|---|---|---|
| Primary (2FE + 52 nursery) | Nursery, reception and infant classrooms; practical classroom; multi-purpose hall; servery and furniture store; kitchen; entrance, reception, admin office, head's office, sick bay, interview and medical inspection rooms | Junior classrooms, SEN resource, library, practical classroom, staff social room, staff workroom | – |
| Secondary (6FE + 225 sixth form) | Sports hall, main hall, activity studio, fitness room, changing; drama studio; dining hall, informal dining, kitchen; art, D&T workshop and studios, food room and preparation; library/LRC; entrance, reception, admin, head's and PA offices, exam office | General classrooms, SEN resource, SENCO office, medical inspection room, conference room, staff social, sixth form study and social, music practice and recording rooms | Science laboratories, specialist laboratories, science preparation room |

Sourced stacking rules:

- D&T on the ground floor (X7).
- SEN classrooms on the ground floor need direct outside access (N9).
- Nursery and reception need direct access to outdoor play (P1, P8, P9).
- The kitchen needs direct access to a service yard (D6).

### 4.6 Draft default matrix: primary (department level)

**Draft.** These are our default proposals, built from the sources above. They are not a DfE matrix.

**Cell code:** rating then basis.

- Ratings: E = Essential, D = Desirable, A = Avoid; blank = no requirement.
- Basis: P = 2026 Pattern Book; B = BB103; G = superseded 2020 GDB; K = BB93-based inference rule (4.4); I = our inference with no DfE statement.

The matrix is symmetric; only the upper triangle is shown.

**Department codes:**

| Code | Department |
|---|---|
| ENT | Entrance and administration (reception, office, head, sick bay, interview) |
| NUR | Nursery |
| REC | Reception |
| KS1 | Infant classrooms |
| KS2 | Junior classrooms |
| PRAC | Practical classroom |
| LIB | Library |
| SES | SEND support, group, therapy and medical inspection rooms |
| HALL | Hall, also used for dining |
| KIT | Kitchen and servery |
| STF | Staff room and workroom |
| SVC | Service yard and deliveries |
| EYO | Early years outdoor and courtyard (external) |

| | NUR | REC | KS1 | KS2 | PRAC | LIB | SES | HALL | KIT | STF | SVC | EYO |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **ENT** | D·I | D·P | | | | | D·P | D·P | | D·I | A·B | |
| **NUR** | | D·P | D·I | | | | | | | | A·B | E·P |
| **REC** | | | D·I | | D·P | | D·P | D·P | | D·P | A·B | E·P |
| **KS1** | | | | D·I | D·P | | D·P | D·I | A·G | D·P | A·B | |
| **KS2** | | | | | D·P | D·I | D·P | D·I | A·G | D·P | A·B | |
| **PRAC** | | | | | | D·P | | | | | | |
| **LIB** | | | | | | | D·P | | A·G | | | |
| **SES** | | | | | | | | | A·G | D·P | | |
| **HALL** | | | | | | | | | E·P | | | |
| **KIT** | | | | | | | | | | | E·P | |
| **SVC** | | | | | | | | | | | | A·B |

Basis for each sourced cell (pair IDs from 4.3):

| Cell | Basis |
|---|---|
| ENT–REC | P7 |
| ENT–SES | N2, N3 |
| ENT–HALL | A1, H1 |
| ENT–SVC, NUR–SVC, REC–SVC, KS1–SVC, KS2–SVC, SVC–EYO | Z1, Z2 |
| NUR–REC | P6 |
| NUR–EYO | P1, P9 |
| REC–PRAC | P12 |
| REC–SES, KS1–SES, KS2–SES | N6 |
| REC–HALL | P7 |
| REC–STF, KS1–STF, KS2–STF | T3 |
| REC–EYO | P8, P9 |
| KS1–PRAC, KS2–PRAC | P12 (practical classroom adjacencies "Infant classrooms" / "Classrooms", [S4] pp. 108, 110) |
| PRAC–LIB | P16 |
| LIB–SES | N3 |
| SES–STF | N5. Essential at room level (group room to staff workroom); Desirable at department level. |
| HALL–KIT | H5 |
| KIT–SVC | D6 |
| KIT vs teaching, library and SEND | G6 (superseded GDB) |

Inferred cells (·I):

- ENT–NUR: the nursery has its own entrance forecourt (P5) but is usually near the main entrance.
- NUR–KS1, REC–KS1, KS1–KS2: phase progression (P15).
- KS1/KS2–HALL: daily movement for assembly, PE and lunch.
- KS2–LIB: the library serves junior classes.
- ENT–STF: staff room near the head and admin.

### 4.7 Draft default matrix: secondary (department level)

**Draft.** Same codes as 4.6.

**Department codes:**

| Code | Department |
|---|---|
| ENT | Entrance and administration |
| GEN | General teaching (English, maths, humanities, MFL) |
| SCI | Science |
| DT | D&T, including food |
| ART | Art |
| MUS | Music |
| DRA | Drama |
| HALL | Main hall |
| PE | Sports hall and studios |
| CHG | PE changing |
| DIN | Dining |
| KIT | Kitchen and servery |
| LIB | Library / LRC |
| SIX | Sixth form |
| SES | SEND support / resource base |
| STF | Staff social and workrooms |
| SVC | Service yard and deliveries |

| | GEN | SCI | DT | ART | MUS | DRA | HALL | PE | CHG | DIN | KIT | LIB | SIX | SES | STF | SVC |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **ENT** | | | | | | | D·P | D·P | | | | | | D·P | D·I | A·B |
| **GEN** | | | | | A·K | | | | | | A·G | D·P | D·P | D·P | D·P | |
| **SCI** | | | D·P | | A·K | | | | | | | | | | | |
| **DT** | | | | D·P | | D·P | D·P | | | | | | | | | E·P |
| **ART** | | | | | | | | | | | | | | | | |
| **MUS** | | | | | | D·P | D·P | | | | | A·K | A·K | A·K | A·K | |
| **DRA** | | | | | | | D·P | D·P | | | | | | | | |
| **HALL** | | | | | | | | D·P | | D·B | | | | | | |
| **PE** | | | | | | | | | E·I | | | | | | | |
| **DIN** | | | | | | | | | | | E·P | | | | | |
| **KIT** | | | | | | | | | | | | A·G | | A·G | | E·P |
| **LIB** | | | | | | | | | | | | | D·P | D·P | | |
| **SIX** | | | | | | | | | | | | | | | D·P | |
| **SES** | | | | | | | | | | | | | | | D·P | |

Basis for each sourced cell:

| Cell | Basis |
|---|---|
| ENT–HALL | A1, H1, G5 |
| ENT–PE | E2, A12 (a separate community entrance is acceptable) |
| ENT–SES | N2, N3 |
| ENT–SVC | Z1, Z2 |
| GEN–LIB | S6 |
| GEN–SIX | S5 |
| GEN–SES | N6 |
| GEN–STF | S1, T3 |
| GEN–KIT | G6 |
| SCI–DT | X11 |
| DT–ART | X5 |
| DT–DRA, DT–HALL | X6 |
| DT–SVC | X7, X8 |
| MUS–DRA, MUS–HALL | H4, H13. Buffer with stores (H7, BB93 note 1). |
| DRA–HALL | H6, H7, G5 |
| DRA–PE | E5 |
| HALL–PE | H8, E7 |
| HALL–DIN | D15, G5 |
| PE–CHG | E1, E8, G8 (upgraded to Essential) |
| DIN–KIT | D1–D4 |
| KIT–LIB, KIT–SES | G6 |
| KIT–SVC | D6 |
| LIB–SIX | S2, S4 |
| LIB–SES | N3 |
| SIX–STF | S2 |
| SES–STF | N5 (Essential at room level) |
| MUS–GEN, MUS–SCI, MUS–LIB, MUS–SIX, MUS–SES, MUS–STF | K rule (4.4); for SES also H12 |
| ENT–STF | I: staff room near head and admin |

### 4.8 Draft default key-room pairs

Ratings follow 4.2. "Upgraded" means the source wording was softer (see the ID).

| Key room A | Key room B | Rating | Basis (IDs) |
|---|---|---|---|
| Reception / waiting | General office | Essential | A2 |
| General office | Sick bay / sick room | Essential | A3, A5, G10 |
| Sick bay | Toilet | Essential | A4, A5 |
| Interview room | Reception / foyer | Desirable | A6 |
| Head's office | PA office | Desirable | A9 |
| Head's / PA offices | Entrance cluster | Essential (large secondary) / Desirable | A7, A8 |
| Head's office | Conference room | Desirable | A8, A10 |
| Exam office | Exam store | Essential | A11 |
| Nursery playroom | Covered outdoor area, toilets, small group room | Essential | P1–P3 |
| Reception classroom | Early years toilets; outdoor play | Essential | C2, P8 |
| KS1 classroom | Infant toilets | Essential | C3, P10 |
| Classroom | Teaching store | Essential | P11 |
| Group room | Staff workroom | Essential | N5 |
| Medical inspection room | SENCo office; toilet or hygiene room | Desirable | N4 |
| Science laboratory | Preparation room | Essential | X1, X2 |
| Preparation room | Chemical store | Essential | X3, G3 |
| D&T workshop | D&T preparation room; delivery point | Essential | X8, X9, X10 |
| Food room | Food preparation room and store | Essential | X12 |
| 3D art room | Kiln room | Essential | X13 |
| Photography room | Darkroom | Essential | X14 |
| Music classroom | Practice rooms | Essential (upgraded) | H10, G4 |
| Drum / ensemble practice room | Library, classrooms, SEN rooms | Avoid | K rule, G4, H12 |
| Drama studio | Drama store | Essential | H11 |
| Main hall | Control room | Essential | H3, G5 |
| Main hall | Hall stores / furniture store | Essential | H9, D10 |
| Main hall (secondary) | Drama studio (green room), via store buffer | Desirable | H6, H7 |
| Primary hall | Kitchen and servery | Essential | H5 |
| Primary hall | PE store | Essential | E4 |
| Sports hall | Sports equipment store | Essential | E3 |
| Sports hall / activity studio | Changing rooms | Essential (upgraded) | E1, G8 |
| Changing rooms | Showers and toilets | Essential | E8 |
| Dining | Kitchen and servery | Essential | D1–D4 |
| Kitchen | Service yard | Essential | D6 |
| Dining | Covered outdoor dining | Essential (external) | D8 |
| Dining | Toilets | Desirable, not opening directly off dining | D9 |
| Kitchen | Classrooms, library, SEN rooms | Avoid | G6 |
| Staff room | Staff toilets; staff workroom | Desirable | T4, T5 |
| Sixth form social | Sixth form toilets | Desirable | S3 |
| Library | Library store | Essential | S7 |
| Ablution room | Faith room | Desirable | C5 |
| Service yard / waste | Pupil routes, play, entrances | Avoid | Z1–Z3 |

---

## 5. Gaps and open questions

1. **No DfE adjacency matrix exists.** Every rating in 4.6–4.8 is our translation of prose (mapping in 4.2). The "upgraded" cells (PE–changing, music–practice rooms) and all ·I and ·K cells need an architect's review before they ship as defaults.
2. **Status of the 2026 Pattern Book.** It "shall be used" on mainstream projects procured under the DfE Construction Framework 2025 ([S4] p. 8; [S5] p. 5). For other procurement routes it is guidance. Many of its adjacency bullets are permissive ("can be …"). Open question: should the tool treat these as Desirable (our choice) or blank?
3. **Grossing: BB103 against the 2026 models.** BB103 gives 1.40–1.45 for new build. DfE's own 2026 Pattern Book model schedules come out at about 1.45–1.61, and several exceed the BB103 maximum gross [S6]. We found no DfE statement explaining the difference or saying which one governs funding today; [S3] (2018) says minimum gross is used for funding. Needs confirmation from DfE or a cost consultant.
4. **BB103 maxima come from graphs.** Category maxima appear only on Figures 3–5. We read them from the rendered figures and they agree with DfE's own formulas in [S6]. BB103 does not define a maximum float, and the category maxima sum to more than the maximum net (2.2).
5. **Nursery treatment** in categories other than basic teaching and halls is not spelt out in BB103 Annex A. We follow DfE's 2026 workbook, which applies the primary per-place rates ([S6]).
6. **The legacy SoA tool (v8.x) is no longer published.** Its gov.uk page redirects, and we did not retrieve the file. Only its cached "SOA 8.3" category totals survive in [S6]. Its room-quantity rules (for example, how many science labs per FE) were not reviewed. The 2026 Schedule of Spaces gives model room lists by FE but is "not dynamically linked to pupil numbers" ([S6]).
7. **Secondary curriculum analysis.** BB103 says room numbers for secondary schools should come from a curriculum analysis ([S1] p. 3 and p. 19). Neither BB103 nor [S6] gives a formula for room counts per department. **Inference:** the generator will need either a curriculum-analysis input or to scale the DfE model schedules by FE.
8. **Annex SS7 "adjacency diagrams"** (old School-Specific Brief) could not be retrieved. Unverified.
9. **Special schools, alternative provision and specially resourced provision** (BB104; BB103 "supplementary area") are out of scope.
10. **Jurisdiction.** All sources are for England. Scotland, Wales and Northern Ireland use different area guidance, which is not covered here.
11. **Archive copy.** The 2020 GDB [S11] was read from the DERA archive (UCL IOE Digital Education Resource Archive), not gov.uk, and it is superseded. It is used only for context, marked "G".
12. **Cached spreadsheet values.** Model areas from [S6] are the values cached in DfE's saved workbook. We did not recalculate them (the workbook uses Power Query refreshes).

---

## 6. Sources

All accessed 2026-11-27.

| ID | Title | Edition / date | URL | Used for |
|---|---|---|---|---|
| S1 | *Area guidelines for mainstream schools*, Building Bulletin 103, DfE | June 2014 (45 pp.) | https://assets.publishing.service.gov.uk/media/5f23ec238fa8f57acac33720/BB103_Area_Guidelines_for_Mainstream_Schools.pdf | Formulas, categories, net/gross, room rules, adjacency sentences |
| S2 | gov.uk publication page "Area guidelines and net capacity" (lists BB103 PDF and notes) | Published 20 July 2018 | https://www.gov.uk/government/publications/area-guidelines-and-net-capacity | Current status of BB103 |
| S3 | "Notes on area guidelines for mainstream schools: BB103" (HTML) | Published 20 July 2018 | https://www.gov.uk/government/publications/area-guidelines-and-net-capacity/notes-on-area-guidelines-for-mainstream-schools-bb103 | Minimum gross used for funding; flexibility |
| S4 | *Pattern Book. Employer's requirements: spatial requirements for the design of school and college buildings and outdoor environments*, ER-DFE-XX-XX-T-X-0301 | January 2026, rev. C01 (2026-01-12) | https://assets.publishing.service.gov.uk/media/6985d6826da2dee8230a9b2f/ER-DFE-XX-XX-T-X-0301-Pattern_Book-A-C01.pdf | Adjacencies, suites, rules of assembly |
| S5 | *Technical Manual. Employer's requirements*, ER-DFE-XX-XX-T-X-0201 | January 2026, rev. C01 (2026-01-12) | https://assets.publishing.service.gov.uk/media/6971f649d8adeaf266040501/ER-DFE-XX-XX-T-X-0201-Technical_Manual-A-C01.pdf | Gross/net definitions (Annex A glossary) |
| S6 | *Schedule of Spaces. Employer's requirements* (xlsx), ER-DFE-XX-XX-L-X-0412 | rev. C01 (2026-01-26) | https://assets.publishing.service.gov.uk/media/698b3ffc6c8ef8db1fcfd868/ER-DFE-XX-XX-L-X-0412-Schedule_of_Spaces-A-C01.xlsx | BB103 formulas as coded by DfE; model schedules; acoustic class per space |
| S7 | *Project Brief. Employer's requirements* (xlsx), ER-DFE-XX-XX-L-X-0402 | rev. C01 (2026-01-12) | https://assets.publishing.service.gov.uk/media/698b5a05701ea1f716d712b6/ER-DFE-XX-XX-L-X-0402-Project_Brief-A-C01.xlsx | Project-specific adjacency questions |
| S8 | gov.uk page "Design standards: employer's requirements". The old SoA tool, GDB and School-Specific Brief URLs redirect here. | Published 11 February 2026 | https://www.gov.uk/government/publications/mainstream-schools-schedule-of-accommodation-tools (redirect target) | Document suite and status |
| S9 | gov.uk "A new model design for a primary school" and "… secondary school", with GA plans (PRI-DFE-XX-00/01-D-X-0201/0202; SEC-DFE-XX-00/01/02-D-X-0201/0202/0203) | Published 11 February 2026; drawings C01 2026-01-12 | https://www.gov.uk/government/publications/a-new-model-design-for-a-primary-school ; https://www.gov.uk/government/publications/a-new-model-design-for-a-secondary-school | Stacking evidence (4.5) |
| S10 | *Acoustic design of schools: performance standards*, Building Bulletin 93, DfE | February 2015 | https://assets.publishing.service.gov.uk/media/5a8170d3e5274a2e8ab54012/BB93_February_2015.pdf | Table 1 noise classes, Table 3a, note 1 (4.4) |
| S11 | *Employer's Requirements Part B: Generic Design Brief*, DfE (superseded). Archive copy on DERA. | May 2020 | https://dera.ioe.ac.uk//35682/1/Generic_Design_Brief_May2020.pdf | Superseded adjacency sentences (4.3.12); definitions |
| S12 | gov.uk "Design guidance: standardised designs" (the old baseline-designs URL redirects here) | Published 11 February 2026 | https://www.gov.uk/government/publications/baseline-designs-630-place-primary-school (redirect target) | Confirms the 2014 baseline designs are replaced |
