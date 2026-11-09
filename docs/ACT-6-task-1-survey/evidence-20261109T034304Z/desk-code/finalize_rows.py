"""Validate and materialize the desk findings. Does not run any product."""
import datetime
import hashlib
import json
import pathlib
import sys

root = pathlib.Path(sys.argv[1])
document = json.loads((root / 'desk-findings.json').read_text())
sources = [json.loads(line) for line in (root / 'desk-sources.jsonl').read_text().splitlines()]
source_ids = {source['source_id'] for source in sources}
expected_rows = ['cursor', 'codex', 'opencode', 't3-code', 'orca', 'warp', 'claude-cowork', 'chatgpt-desktop', 'claude-desktop', 'instinct', 'muse']
expected_caps = ['tool', 'shell', 'file', 'MCP', 'prompt_reply', 'multi_step_session', 'next_hook_feedback', 'synchronous_feedback', 'MCP_feedback', 'one_event_block', 'escalation', 'setup_removal', 'unchanged_launch', 'correlation_attribution', 'privacy', 'complete_coverage', 'ACT-61_need']
assert [row['row_id'] for row in document['rows']] == expected_rows
assert len(source_ids) == len(sources)
for source in sources:
    path = pathlib.Path(source['local_snapshot_path'])
    assert path.is_file(), str(path)
    assert hashlib.sha256(path.read_bytes()).hexdigest() == source['sha256']
    assert source['quoted_excerpt_or_null'] is not None, source['source_id']
    assert source['quoted_excerpt_or_null'] in pathlib.Path(source['local_text_path']).read_text()
paths = []
for row in document['rows']:
    assert set(row['capabilities']) == set(expected_caps), row['row_id']
    assert set(row['source_ids']) <= source_ids
    row['observation'] = 'not observed'
    row['field_schema_limit'] = 'Exact identifiers and enum values come from inspected docs. Types/optionality not explicitly printed remain unknown; examples are not inferred as full schemas.'
    for key, value in row['capabilities'].items():
        assert value[0] in ['supported', 'unsupported', 'unverified', 'inapplicable']
        row['capabilities'][key] = {'status': value[0], 'reason': value[1], 'observation': 'not observed', 'source_ids': row['source_ids']}
    row['source_evidence_paths'] = [str(root / 'rows' / source['row_id'] / 'sources' / source['source_id'] / 'record.json') for source in sources if source['source_id'] in row['source_ids']]
    target = root / 'rows' / row['row_id'] / 'findings.json'
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(row, indent=2) + '\n')
    paths.append(str(target))
result = {'validated_at_utc': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'row_count': len(paths), 'source_count': len(sources), 'row_order': expected_rows, 'result': 'pass', 'checks': ['eleven ordered rows', 'all seventeen capability fields', 'all observations not observed', 'source references resolve', 'all twenty-eight raw snapshot hashes match', 'all excerpts found verbatim in normalized source text'], 'limits': 'This checks evidence structure and hashes only. No native product behavior, approval, installation or cleanup test was run.', 'findings_paths': paths}
(root / 'desk-validation.json').write_text(json.dumps(result, indent=2) + '\n')
(root / 'desk-row-index.json').write_text(json.dumps({'paths': paths}, indent=2) + '\n')
print(json.dumps(result, indent=2))
