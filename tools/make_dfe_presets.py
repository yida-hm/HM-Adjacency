# -*- coding: utf-8 -*-
"""Writes the DfE-based draft adjacency presets (primary and secondary) for HM Adjacency.

The ratings are transcribed from docs/research/dfe-school-areas-and-adjacencies.md, sections 4.6 and 4.7.
DfE publishes no adjacency matrix: each cell is our translation of DfE wording (basis P, B, G, K) or our
inference (basis I). They need an architect's review before they are treated as office defaults.

Usage:  python -I tools/make_dfe_presets.py      (writes src/data/presets/*.json)
"""
import json
import os

SRC = ('Drafted from DfE publications (2026 Pattern Book, BB103, 2020 GDB, BB93); see '
       'docs/research/dfe-school-areas-and-adjacencies.md sections 4.6-4.7. DfE publishes no adjacency matrix: '
       'these are our translations of its wording, and cells with basis I are our inference.')
BASIS = {'P': 'DfE 2026 Pattern Book', 'B': 'BB103', 'G': 'DfE Generic Design Brief 2020 (superseded)',
         'K': 'BB93 acoustics rule', 'I': 'our inference, no DfE statement'}

PRIMARY_DEPTS = [
    ('ENT', 'Entrance and administration', ['entrance and administration', 'entrance', 'administration', 'admin',
                                            'reception and office', 'office', 'staff office', 'front of house']),
    ('NUR', 'Nursery', ['nursery', 'early years', 'eyfs', 'early learning', 'elc']),
    ('REC', 'Reception classrooms', ['reception classroom', 'reception class', 'primary classroom', 'foundation']),
    ('KS1', 'Infant classrooms', ['infant', 'ks1', 'key stage 1', 'primary classroom', 'lower primary']),
    ('KS2', 'Junior classrooms', ['junior', 'ks2', 'key stage 2', 'primary classroom', 'upper primary']),
    ('PRAC', 'Practical classroom', ['practical', 'practical classroom']),
    ('LIB', 'Library', ['library', 'lrc', 'learning resource', 'library and lrc']),
    ('SES', 'SEND support', ['send', 'sen', 'asn', 'asl', 'additional support', 'support for learning', 'send support',
                             'learning support', 'medical', 'therapy', 'nurture']),
    ('HALL', 'Hall (also used for dining)', ['hall', 'performance and assembly', 'assembly', 'multi purpose hall']),
    ('KIT', 'Kitchen and servery', ['kitchen', 'servery', 'catering', 'dining and kitchen', 'dining']),
    ('STF', 'Staff room and workroom', ['staff', 'staff room', 'staff social', 'staff social and workroom',
                                        'staff area', 'workroom']),
    ('SVC', 'Service yard and deliveries', ['service yard', 'delivery', 'deliveries', 'refuse', 'bin store']),
    ('EYO', 'Early years outdoor (external)', ['early years outdoor', 'outdoor', 'courtyard', 'external area']),
]
PRIMARY = {
    'ENT': {'NUR': 'D.I', 'REC': 'D.P', 'SES': 'D.P', 'HALL': 'D.P', 'STF': 'D.I', 'SVC': 'A.B'},
    'NUR': {'REC': 'D.P', 'KS1': 'D.I', 'SVC': 'A.B', 'EYO': 'E.P'},
    'REC': {'KS1': 'D.I', 'PRAC': 'D.P', 'SES': 'D.P', 'HALL': 'D.P', 'STF': 'D.P', 'SVC': 'A.B', 'EYO': 'E.P'},
    'KS1': {'KS2': 'D.I', 'PRAC': 'D.P', 'SES': 'D.P', 'HALL': 'D.I', 'KIT': 'A.G', 'STF': 'D.P', 'SVC': 'A.B'},
    'KS2': {'PRAC': 'D.P', 'LIB': 'D.I', 'SES': 'D.P', 'HALL': 'D.I', 'KIT': 'A.G', 'STF': 'D.P', 'SVC': 'A.B'},
    'PRAC': {'LIB': 'D.P'},
    'LIB': {'SES': 'D.P', 'KIT': 'A.G'},
    'SES': {'KIT': 'A.G', 'STF': 'D.P'},
    'HALL': {'KIT': 'E.P'},
    'KIT': {'SVC': 'E.P'},
    'SVC': {'EYO': 'A.B'},
}

SECONDARY_DEPTS = [
    ('ENT', 'Entrance and administration', ['entrance and administration', 'entrance', 'administration', 'admin',
                                            'office', 'staff office', 'front of house']),
    ('GEN', 'General teaching', ['general teaching', 'general classroom', 'classroom', 'non practical', 'english',
                                 'math', 'mathematic', 'humanities', 'modern language', 'mfl', 'social subject',
                                 'secondary fe classroom', 'secondary classroom', 'business', 'computing', 'religious']),
    ('SCI', 'Science', ['science', 'laboratory', 'lab']),
    ('DT', 'D&T, including food', ['design and technology', 'd and t', 'dt', 'technology', 'technical',
                                   'craft design and technology', 'cdt', 'home economic', 'food',
                                   'design art and technology']),
    ('ART', 'Art', ['art', 'art and design', 'design art and technology']),
    ('MUS', 'Music', ['music', 'music and drama', 'performing art']),
    ('DRA', 'Drama', ['drama', 'music and drama', 'performing art']),
    ('HALL', 'Main hall', ['hall', 'main hall', 'performance and assembly', 'assembly', 'theatre']),
    ('PE', 'Sports hall and studios', ['pe', 'physical education', 'sport', 'activity', 'sports hall', 'games hall', 'gym']),
    ('CHG', 'PE changing', ['changing', 'toilet and changing', 'pe changing']),
    ('DIN', 'Dining', ['dining', 'dining social', 'social', 'dining and kitchen', 'canteen', 'cafe']),
    ('KIT', 'Kitchen and servery', ['kitchen', 'servery', 'catering', 'dining and kitchen']),
    ('LIB', 'Library / LRC', ['library', 'lrc', 'learning resource', 'library and lrc']),
    ('SIX', 'Sixth form', ['sixth form', 'post 16', 'senior phase']),
    ('SES', 'SEND support / resource base', ['send', 'sen', 'asn', 'asl', 'additional support', 'support for learning',
                                             'learning support', 'send support', 'medical', 'nurture', 'inclusion']),
    ('STF', 'Staff social and workrooms', ['staff', 'staff room', 'staff social', 'staff social and workroom',
                                           'staff area', 'workroom', 'staff base']),
    ('SVC', 'Service yard and deliveries', ['service yard', 'delivery', 'deliveries', 'refuse', 'bin store']),
]
SECONDARY = {
    'ENT': {'HALL': 'D.P', 'PE': 'D.P', 'SES': 'D.P', 'STF': 'D.I', 'SVC': 'A.B'},
    'GEN': {'MUS': 'A.K', 'KIT': 'A.G', 'LIB': 'D.P', 'SIX': 'D.P', 'SES': 'D.P', 'STF': 'D.P'},
    'SCI': {'DT': 'D.P', 'MUS': 'A.K'},
    'DT': {'ART': 'D.P', 'DRA': 'D.P', 'HALL': 'D.P', 'SVC': 'E.P'},
    'MUS': {'DRA': 'D.P', 'HALL': 'D.P', 'LIB': 'A.K', 'SIX': 'A.K', 'SES': 'A.K', 'STF': 'A.K'},
    'DRA': {'HALL': 'D.P', 'PE': 'D.P'},
    'HALL': {'PE': 'D.P', 'DIN': 'D.B'},
    'PE': {'CHG': 'E.I'},
    'DIN': {'KIT': 'E.P'},
    'KIT': {'LIB': 'A.G', 'SES': 'A.G', 'SVC': 'E.P'},
    'LIB': {'SIX': 'D.P', 'SES': 'D.P'},
    'SIX': {'STF': 'D.P'},
    'SES': {'STF': 'D.P'},
}
NOTES = {
    ('PE', 'CHG'): 'Upgraded to Essential: every source wants changing next to the sports hall.',
    ('MUS', 'HALL'): 'Performing arts suite: buffer with stores (BB93).',
    ('SES', 'STF'): 'Essential at room level (group room to staff workroom).',
}


def build(name, depts, rows):
    codes = {c for c, _, _ in depts}
    adjacencies = []
    for a, cols in rows.items():
        for b, cell in cols.items():
            rating, basis = cell.split('.')
            assert a in codes and b in codes, (name, a, b)
            e = {'a': a, 'b': b, 'rating': rating, 'basis': basis}
            if (a, b) in NOTES:
                e['note'] = NOTES[(a, b)]
            adjacencies.append(e)
    return {
        'format': 'hm-adjacency-preset', 'version': 1, 'name': name, 'status': 'draft', 'source': SRC,
        'basisKey': BASIS,
        'departments': [{'code': c, 'name': n, 'aliases': al} for c, n, al in depts],
        'adjacencies': adjacencies,
    }


def main():
    out = os.path.join(os.path.dirname(__file__), '..', 'src', 'data', 'presets')
    for fname, name, depts, rows in [
        ('dfe-primary-draft.json', 'Schools: primary (DfE-based draft)', PRIMARY_DEPTS, PRIMARY),
        ('dfe-secondary-draft.json', 'Schools: secondary (DfE-based draft)', SECONDARY_DEPTS, SECONDARY),
    ]:
        data = build(name, depts, rows)
        with open(os.path.join(out, fname), 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, indent=1)
        print('%s: %d departments, %d ratings' % (fname, len(depts), len(data['adjacencies'])))


if __name__ == '__main__':
    main()
