"""Index saved public HTML. This script runs outside downloaded folders."""
import html.parser
import json
import pathlib
import re
import sys

class Text(html.parser.HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []
        self.skip = 0
    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style'):
            self.skip += 1
    def handle_endtag(self, tag):
        if tag in ('script', 'style') and self.skip:
            self.skip -= 1
    def handle_data(self, data):
        if not self.skip:
            self.parts.append(data)

root = pathlib.Path(sys.argv[1])
needles = json.loads((root / 'desk-excerpts.json').read_text())
records = [json.loads(line) for line in (root / 'desk-retrieved-sources.jsonl').read_text().splitlines()]
for record in records:
    record['edition'] = 'See row findings; not inferred from installed software'
    record['seed_reverified'] = False
    record['evidence_limit'] = 'Official documentation only. Runtime behavior not observed. Mutable unversioned page; hashes preserve this retrieval. No native probes.'
    record['quoted_excerpt_or_null'] = None
    if record['status'] == 'retrieved':
        parser = Text()
        parser.feed(pathlib.Path(record['local_snapshot_path']).read_text(errors='replace'))
        text = re.sub(r'\s+', ' ', ' '.join(parser.parts)).strip()
        target = pathlib.Path(record['local_snapshot_path']).with_name('source-text.txt')
        target.write_text(text + '\n')
        record['local_text_path'] = str(target)
        needle = needles[record['source_id']]
        index = text.find(needle)
        if index < 0:
            index = text.lower().find(needle.lower())
        if index >= 0:
            start = max(0, index - 50)
            end = min(len(text), index + len(needle) + 120)
            record['quoted_excerpt_or_null'] = text[start:end]
        else:
            print('EXCERPT_NOT_FOUND', record['source_id'], needle)
        (target.parent / 'record.json').write_text(json.dumps(record, indent=2) + '\n')
(root / 'desk-sources.jsonl').write_text(''.join(json.dumps(r) + '\n' for r in records))
print('Indexed', len(records), 'public sources')
