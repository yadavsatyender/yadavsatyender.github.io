"""Rebuild the bibliographic index from GSI's public Recent Landslide Incidences list.
Run from the repository root. Review the diff and check sample PDFs before publishing.
Only titles, state tags and report years are retained. Never execute upstream JS.
"""
import datetime
import json
from pathlib import Path
import re
from urllib.request import urlopen

URL = 'https://bhusanket.gsi.gov.in/json/Landslide%20Incidence/IncidentContent.json'
def build(text):
    text = re.sub(r'^\s*//.*$', '', text, flags=re.M)
    rows = json.loads(re.sub(r',\s*\]', ']', text[text.index('['):text.rindex(']')+1]))
    records = set()
    for row in rows:
        if row['Pdf_available'] is not True:
            continue
        year, state, title = row['Year'], row['State'].strip(), row['Title']
        if not state or not title.strip() or '/' in title or not 1900 <= year <= datetime.date.today().year:
            raise ValueError('Unexpected GSI metadata')
        records.add((year, state.replace('Jammu-Kashmir','Jammu and Kashmir'), title))
    if not records:
        raise ValueError('No records')
    return dict(source=URL, accessed=str(datetime.datetime.now(datetime.timezone.utc).date()),
                reports=sorted(records, key=lambda r: (-r[0], r[1], r[2])))

if __name__ == '__main__':
    with urlopen(URL, timeout=60) as response:
        data = build(response.read().decode('utf-8-sig'))
    Path('assets/data/gsi-index.json').write_text(json.dumps(data, ensure_ascii=False)+'\n', encoding='utf-8')
