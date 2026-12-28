"""Extract Kelly's mission library v4 without modifying the source workbook."""

import hashlib
import json
import pathlib
import runpy
import sys
from collections import Counter

ROOT = pathlib.Path(__file__).resolve().parents[1]
helpers = runpy.run_path(str(ROOT / 'scripts/extract-round3.py'))
read_sheets = helpers['read_sheets']
split = helpers['split']
family_id = helpers['family_id']
health_theme = helpers['health_theme']


def main():
    if len(sys.argv) != 2:
        raise SystemExit('Usage: python scripts/extract-round6.py workbook.xlsx')
    source = pathlib.Path(sys.argv[1])
    sheets = read_sheets(source)
    previous = json.loads((ROOT / 'data/round5/missions.json').read_text())
    previous_by_id = {mission['id']: mission for mission in previous}
    missions = []
    for row in sheets['Missions']:
        if not row.get('ID'):
            continue
        mission = dict(
            id=row['ID'], mission_text=row['Mission'], first_step=row['First step'],
            ladder=row['Ladder'], tags=split(row['Tags']), who_for=split(row["Who it's for"]),
            places=split(row['Place']), ladder_step=row['Ladder step'], stage=row['Stage'],
            size=row['Size'], level={'5-minute': 'easy', 'Normal': 'normal', 'Stretch': 'stretch'}[row['Size']],
            minutes=row['Minutes'], cost=row['Cost'], setting=row['Setting'] or '',
            safety_note=row['Safety note'] or '', interests=split(row['Interest']),
            quick_picks=split(row['Interest']), priorities=split(row['Priorities']),
            type=row['Type'].lower(), active=True,
            provenance=previous_by_id.get(row['ID'], {}).get(
                'provenance', 'Kelly · Mission library v4 · 21 December 2026'),
            ages=split(row.get('Ages')), family_id=family_id(row['ID']),
        )
        mission['theme'] = health_theme(mission)
        missions.append(mission)

    ids = {mission['id'] for mission in missions}
    assert len(missions) == len(ids), 'Duplicate ID'
    assert set(previous_by_id) <= ids, 'Historical IDs must remain available'
    additions = [m for m in missions if m['id'] not in previous_by_id]
    changes = [m for m in missions if m['id'] in previous_by_id and m != previous_by_id[m['id']]]
    assert len(missions) == 1482 and len(additions) == 198
    assert {m['id'] for m in changes} == {
        f'LR-I{index:02d}-1{size}' for index in range(1,24) for size in 'abc'
    }, 'Only the approved learning missions may change'
    assert all(m['priorities'] and m['first_step'] and m['mission_text'] and m['minutes'] > 0 for m in missions)
    for code in ('GR-LET', 'GR-JOB', 'GR-ERN', 'GR-STD', 'PE-OPN'):
        assert {f'{code}-{step}{size}' for step in range(1,6) for size in 'abc'} <= ids
    assert sum(m['type'] == 'learn' for m in missions) == 186
    assert len({p for m in missions for p in m['priorities']}) == 39

    links = [dict(interest=row['Interest'], similar_interest=row['Similar interest'], reason=row['Reason (shown to the user)'])
             for row in sheets['Interest links'] if row.get('Interest') and row.get('Similar interest')]
    previous_links = json.loads((ROOT / 'data/round5/interest-links.json').read_text())
    assert len(links) == 47 and all(x in links for x in previous_links), 'Interest links must retain their existing wording'

    previous_books = json.loads((ROOT / 'data/round5/learning-shelf.json').read_text())
    book_ids = {(book['title'], book['author']): book['id'] for book in previous_books}
    next_id = max(int(book['id'].split('-')[1]) for book in previous_books) + 1
    books = []
    for row in sheets['Learning shelf']:
        # The sheet also includes an instruction row, which is not a book.
        if not row.get('Title') or not row.get('Author'):
            continue
        key = row['Title'], row['Author']
        identifier = book_ids.get(key)
        if identifier is None:
            identifier = f'book-{next_id:02d}'
            next_id += 1
        books.append(dict(id=identifier, title=row['Title'], author=row['Author'],
                          priorities=split(row['Priorities']), interests=split(row['Interests']),
                          why_it_fits=row['Why it fits (Chloe can use this)']))
    assert len(books) == 59
    assert len({(book['title'], book['author']) for book in books}) == len(books)
    assert all(book in books for book in previous_books), 'Historical shelf entries must remain unchanged'

    target = ROOT / 'data/round6'
    target.mkdir(parents=True, exist_ok=True)
    metadata = dict(filename=source.name, sha256=hashlib.sha256(source.read_bytes()).hexdigest(),
                    missions=len(missions), previous_missions=len(previous), added_missions=len(additions),
                    changed_missions=len(changes), removed_missions=0,
                    changed_mission_ids=[m['id'] for m in changes],
                    learning_missions=sum(m['type']=='learn' for m in missions),
                    interest_links=len(links), books=len(books),
                    priority_count=len({p for m in missions for p in m['priorities']}),
                    added_by_ladder=Counter(m['ladder'] for m in additions))
    for name, data in [('missions', missions), ('interest-links', links), ('learning-shelf', books), ('source', metadata)]:
        (target / f'{name}.json').write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n')
    print(f'Validated {len(missions)} missions, {len(links)} links and {len(books)} books.')


if __name__ == '__main__':
    main()
