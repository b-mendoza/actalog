"""Summarize raw Step A observations without treating choices as measurements."""
import hashlib
import json
import math
from pathlib import Path

root = Path(__file__).resolve().parent / 'evidence'
rows = [json.loads(line) for line in (root / 'runs.jsonl').read_text().splitlines()]


def quantiles(values):
    ordered = sorted(values)
    return {'n': len(ordered), **{
        name: ordered[math.ceil(len(ordered) * fraction)-1]
        for name, fraction in [('p50', .5), ('p95', .95), ('p99', .99), ('max', 1)]}}


metrics = {}
for load in ('normal', 'loaded'):
    for case in ('empty', 'full', 'partial', 'corrupt'):
        selected = [r for r in rows if r['load'] == load and r['case'] == case]
        metrics[load + '/' + case] = {
            'open_and_scan_ms': quantiles([r['result']['ns']/1e6 for r in selected if r['result']['phase'] == 'ready']) if case != 'corrupt' else None,
            'heap_at_ready_bytes': quantiles([r['result']['heap'] for r in selected if r['result']['phase'] == 'ready']) if case != 'corrupt' else None,
            'storage_file_bytes_before_operations': quantiles([r['seed_bytes'] for r in selected]),
            'loadavg_1m': quantiles([r['loadavg'][0] for r in selected]),
        }
success = [r for r in rows if r['result']['phase'] == 'ready']
metrics['pooled_success'] = {
    key: quantiles([r[key]/1e6 for r in success])
    for key in ('cold_ready_ns', 'feedback_ns', 'write_ns', 'shutdown_ns', 'feedback_storage_ns', 'write_storage_ns')}
metrics['pooled_success']['open_and_scan_ms'] = quantiles([r['result']['ns']/1e6 for r in success])
metrics['pooled_success']['heap_at_ready_bytes'] = quantiles([r['result']['heap'] for r in success])
metrics['outcomes'] = {'success': len(success), 'corrupt_refused': sum(r['exit'] == 1 and r['result']['phase'] == 'failed' for r in rows), 'unexpected': sum(r['exit'] not in (0, 1) for r in rows)}
(root / 'metrics.json').write_text(json.dumps(metrics, indent=2))
profile = [
 ['caller_total_ms', 500, 'Choice; shared deadline, no independent repeated full budgets. Complete client caller path unmeasured.'],
 ['control_readiness_ms', 350, 'Choice; final highest success p99 103.464ms + 246.536ms margin. Corrupt-refusal p99 271.720ms + 78.280ms.'],
 ['feedback_read_ms', 25, 'Choice; measured pipe feedback maximum 15.747ms. Socket feedback unmeasured.'],
 ['startup_ms', 350, 'Choice; included within readiness and caller, not additive.'],
 ['recovery_ms', 100, 'Choice; measured bbolt open+scan. Recovery cutoff cannot cancel kernel I/O; keep one charged owner.'],
 ['shutdown_wait_ms', 100, 'Choice; measured stop/close maximum 58.409ms. Held sync/close remains charged after wait ends.'],
 ['idle_seconds', 60, 'Choice; 350ms restart / 60s = 0.583% amortized startup time, not observed idle optimality.'],
 ['event_bytes', 65536, 'Choice; 4096-byte synthetic values measured; maximum encoded event not measured.'],
 ['working_memory_bytes', 134217728, 'Choice; ready heap measured, relay peak RSS not measured.'],
 ['spool_bytes', 16777216, 'Choice; same payload size scanned in fixture, actual spool not implemented.'],
 ['spool_items', 4096, 'Choice; same item count scanned in fixture.'],
 ['spool_per_item_bytes', 65536, 'Choice; both byte and count limits apply; maximum-size items reach byte limit at 256.'],
 ['connections', 16, 'Derived choice; at most 1MiB of 64KiB input frames. Not enforced in prototype.'],
 ['frame_bytes', 65536, 'Derived choice; check length before allocation. No framing implemented.'],
 ['queued_items', 64, 'Derived choice; 4MiB encoded payload; reserve up to 20MiB for five simultaneous representations.'],
 ['queued_bytes', 4194304, 'Derived choice; includes active and timed-out work in reservation.'],
 ['active_persistence_workers', 1, 'Choice; one serialized prototype command loop. Admission limits unproved.'],
 ['launch_slots', 1, 'Choice; exclusive lock proof. Delayed spawn worker accounting unproved.'],
 ['recovery_database_bytes', 67108864, 'Choice; full fixture file 50561024 bytes. Larger history must refuse readiness and retain all data.'],
 ['recovery_records', 4096, 'Choice; measured full scan count. No history expiry or silent eviction.'],
]
(root / 'proposed-profile.json').write_text(json.dumps({'approved': False, 'gate_complete': False, 'profile': profile}, indent=2))
(root / 'binary-sha256.json').write_text(json.dumps({'sha256': hashlib.sha256((root/'relay').read_bytes()).hexdigest(), 'build': 'GOCACHE=/tmp/act6-stepa-go-cache go -C cli build -o experiments/stepa/evidence/relay ./experiments/stepa'}, indent=2))
print(json.dumps(metrics['pooled_success'], indent=2))
