# -*- coding: utf-8 -*-
"""Extracts DfE's 2026 model room schedules for HM Adjacency's BB103 generator.

Source: DfE "Schedule of spaces" workbook, ER-DFE-XX-XX-L-X-0412 rev C01 (26 Jan 2026), from
gov.uk "Design standards: employer's requirements". Crown copyright, Open Government Licence v3.0.

Usage:  python -I tools/extract_dfe_models.py <Schedule_of_Spaces.xlsx> src/data/dfeModels.json

Reads sheet B_DataLibrary (rooms per model) and D_DataModels (pupil places per model).
Keeps the mainstream typologies only, and only the rooms a block/adjacency diagram needs:
net rooms plus functional non-net rooms (kitchens, toilets, changing, hygiene, reception).
Non-net circulation, plant, partitions, corridors, stairs and lifts are left out: the grossing factor covers them.
Net stores and offices that DfE files under circulation or plant are kept.
"""
import json
import re
import sys

import openpyxl

TYPOLOGIES = ['Primary', 'Primary and Nursery', 'Secondary', 'Secondary with Post-16']
LEAVE_OUT_PB = {'Circulation (CIR)', 'Plant and services (PLT)', 'n/a'}
LEAVE_OUT_NAME = re.compile(r'corridor|circulation to|plant|stair|lift|service spine|partition|roof access', re.I)


def main(src, out):
    wb = openpyxl.load_workbook(src, read_only=True, data_only=True)

    # Places per model, D_DataModels rows 3-17 (one row per year group), header on row 2.
    dm = list(wb['D_DataModels'].iter_rows(min_row=1, max_row=19, values_only=True))
    header = dm[1]
    places = {}
    for j, name in enumerate(header):
        if not isinstance(name, str) or '_' not in name:
            continue
        col = [(dm[r][j] or 0) for r in range(2, 17)]  # rows 3..17
        places[name] = {
            'nursery': col[0],
            'primary': sum(col[1:8]),
            'secondary': sum(col[8:13]),
            'post16': sum(col[13:15]),
        }

    rows = list(wb['B_DataLibrary'].iter_rows(values_only=True))
    hdr = rows[1]
    col = {h: j for j, h in enumerate(hdr) if isinstance(h, str)}
    rooms = {}
    models = []
    for typ in TYPOLOGIES:
        for h in hdr:
            m = re.match(r'^([\d.]+)FE_' + re.escape(typ) + r'_Quantity$', h or '')
            if not m:
                continue
            model_id = '%sFE_%s' % (m.group(1), typ)
            qj, aj = col[h], col[model_id + '_Area']
            entries = []
            for r in rows[2:]:
                code, qty = r[col['Type Code']], r[qj] or 0
                if not code or qty <= 0:
                    continue
                bb, pb, name = r[col['BB103/BB104 Category']], r[col['Pattern Book Category']], r[col['Type Name']]
                if bb == 'Non-net' and (pb in LEAVE_OUT_PB or LEAVE_OUT_NAME.search(name or '')):
                    continue
                rooms.setdefault(code, {'name': name, 'bb103': bb, 'pb': pb, 'title': r[col['Pattern Book Title']]})
                area = r[aj] if r[aj] is not None else r[col['Area']]
                entries.append([code, qty, area])
            if not entries:
                continue  # empty typology in this version of the workbook
            models.append({'id': model_id, 'typology': typ, 'fe': float(m.group(1)),
                           'places': places[model_id], 'rooms': entries})

    data = {
        'source': 'DfE Schedule of spaces, ER-DFE-XX-XX-L-X-0412 rev C01, 26 Jan 2026 (sheets B_DataLibrary, D_DataModels)',
        'licence': 'Contains public sector information licensed under the Open Government Licence v3.0.',
        'note': 'Circulation, plant, partitions, corridors, stairs and lifts are left out.',
        'rooms': rooms,
        'models': models,
    }
    with open(out, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    print('%d models, %d room types' % (len(models), len(rooms)))
    for mo in models:
        print('  %-32s places %s  rooms %d' % (mo['id'], mo['places'], len(mo['rooms'])))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
