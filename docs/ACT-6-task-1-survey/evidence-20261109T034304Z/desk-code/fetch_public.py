"""Read a fixed list of public documentation URLs once and save provenance.
No credentials, config reads, retries, code execution, or native product probes.
"""
import datetime
import hashlib
import json
import pathlib
import urllib.error
import urllib.request
import sys

manifest_path = pathlib.Path(sys.argv[1])
root = pathlib.Path(sys.argv[2])
records = json.loads(manifest_path.read_text())
for item in records:
    folder = root / 'rows' / item['row_id'] / 'sources' / item['source_id']
    folder.mkdir(mode=0o700, parents=True, exist_ok=False)
    record = dict(item)
    record['retrieved_at_utc'] = datetime.datetime.now(datetime.timezone.utc).isoformat()
    record['evidence_kind'] = 'official-documentation'
    record['observation'] = 'not observed'
    request = urllib.request.Request(item['exact_url'], headers={'User-Agent': 'ACT-6-public-documentation-survey'})
    try:
        with urllib.request.urlopen(request, timeout=35) as response:
            content = response.read(8 * 1024 * 1024)
            record['http_status'] = response.status
            record['final_url'] = response.url
            record['content_type'] = response.headers.get('Content-Type')
        snapshot = folder / 'source.html'
        snapshot.write_bytes(content)
        record['local_snapshot_path'] = str(snapshot)
        record['sha256'] = hashlib.sha256(content).hexdigest()
        record['status'] = 'retrieved'
    except (urllib.error.URLError, TimeoutError) as error:
        record['status'] = 'blocked-or-failed'
        record['error'] = str(error)
        record['local_snapshot_path'] = None
        record['evidence_limit'] = 'No retry. Required codex delegation is unavailable under parent_not_active and this bounded assignment forbids delegation.'
    record['finished_at_utc'] = datetime.datetime.now(datetime.timezone.utc).isoformat()
    (folder / 'provenance.json').write_text(json.dumps(record, indent=2) + '\n')
    print(json.dumps(record), flush=True)
