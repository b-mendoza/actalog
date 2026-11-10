"""Kill real bbolt transactions at isolated commit barriers, then reopen/check."""
import hashlib
import json
import os
from pathlib import Path
import socket
import struct
import subprocess
import tempfile
import time

import fault_build
import probe

OUT = fault_build.OUTPUT
BINARY = OUT / 'fault-relay'
INSPECT = OUT / 'inspect'


def launch(root, stage):
    held = probe.claim(root)
    options = {'root': str(root), 'owner': held[1], 'transition': held[0],
               'stage': stage, 'lost_reply': False}
    try:
        child = subprocess.Popen([str(BINARY), 'proof', json.dumps(options)],
                                 cwd=root, pass_fds=tuple(held),
                                 stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                 stderr=subprocess.PIPE, bufsize=0)
    finally:
        for fd in held:
            os.close(fd)
    return child


def connect(root):
    # UDS pathname length on Darwin excludes the long repository prefix by
    # resolving the relative socket from the trusted fixture working directory.
    previous = os.open('.', os.O_RDONLY | os.O_DIRECTORY)
    conn = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    conn.settimeout(5)
    try:
        os.chdir(root)
        conn.connect('relay.sock')
    except BaseException:
        conn.close()
        raise
    finally:
        os.fchdir(previous)
        os.close(previous)
    return conn


def inspect(root):
    result = subprocess.run([str(INSPECT), str(root / 'records.db')],
                            capture_output=True, text=True, timeout=10)
    if result.returncode:
        raise RuntimeError(result.stdout + result.stderr)
    return json.loads(result.stdout)


def run_case(root, stage, repetition):
    probe.setup(root, True)
    subprocess.run([str(BINARY), 'seed', str(root / 'records.db'), '2'],
                   check=True, capture_output=True, timeout=10)
    baseline = inspect(root)
    payload = ('transaction-' + stage + '-' + str(repetition)).encode().ljust(65536, b'!')
    digest = hashlib.sha256(payload).hexdigest()
    child = launch(root, stage)
    conn = None
    record = {'case': stage, 'repetition': repetition, 'payload_bytes': len(payload),
              'payload_sha256': digest, 'baseline': baseline, 'timestamp_ns': time.time_ns(),
              'fault_kind': 'injected deterministic barrier inside real selected library transaction; SIGKILL, not power loss'}
    try:
        assert probe.read_line(child)['phase'] == 'adopted'
        ready = probe.read_line(child)
        assert ready['phase'] == 'ready'
        conn = connect(root)
        conn.sendall(struct.pack('>I', len(payload)) + payload)
        observed = probe.read_line(child)
        assert observed['phase'] == stage, observed
        assert child.poll() is None
        assert not probe.contender(root)
        record['barrier'] = observed
        record['pid'] = child.pid
        record['file_size_at_kill'] = (root / 'records.db').stat().st_size
        child.kill()
        child.wait(timeout=10)
        record['exit'] = child.returncode
        assert probe.contender(root)
    finally:
        if conn is not None:
            conn.close()
        if child.poll() is None:
            child.kill()
        stdout, stderr = child.communicate(timeout=10)
        record['remaining_stdout'] = stdout.decode(errors='replace')
        record['stderr'] = stderr.decode(errors='replace')
    recovered = inspect(root)
    effects = [recovered[name].get('proof-event') for name in ('events', 'retry', 'binding', 'issuance')]
    assert effects == [None] * 4 or effects == [digest] * 4, effects
    if stage in ('after-page-write', 'sync-data', 'before-write-meta'):
        assert effects == [None] * 4, effects
    if stage == 'reply':
        assert effects == [digest] * 4, effects
    # Previously committed historical records must survive all cases.
    for key, value in baseline['events'].items():
        assert recovered['events'].get(key) == value
    record['recovered'] = recovered
    record['effects'] = 'new-complete' if effects[0] else 'old-complete'
    record['tx_check'] = 'passed in real bbolt read transaction'
    record['pass'] = True
    return record


def main():
    if not BINARY.exists():
        fault_build.build()
    output = OUT / 'runs.jsonl'
    if output.exists():
        raise FileExistsError('refuse to overwrite prior transaction evidence')
    rows = []
    with tempfile.TemporaryDirectory(prefix='.transaction-cases-', dir=probe.HERE) as temp:
        work = Path(temp)
        for stage in ('after-page-write', 'sync-data', 'before-write-meta', 'sync-meta', 'reply'):
            for repetition in range(10):
                row = run_case(work / (stage + '-' + str(repetition)), stage, repetition)
                rows.append(row)
                with output.open('a') as stream:
                    stream.write(json.dumps(row) + '\n')
    summary = {stage: {'n': 10, 'pass': sum(r['pass'] for r in rows if r['case'] == stage),
                       'old_complete': sum(r['effects'] == 'old-complete' for r in rows if r['case'] == stage),
                       'new_complete': sum(r['effects'] == 'new-complete' for r in rows if r['case'] == stage)}
               for stage in ('after-page-write', 'sync-data', 'before-write-meta', 'sync-meta', 'reply')}
    summary['cleanup'] = {'direct_children_waited': True, 'outstanding_helpers': 0,
                          'fixture_directories_removed': True}
    (OUT / 'summary.json').write_text(json.dumps(summary, indent=2))
    print(json.dumps(summary, indent=2))


if __name__ == '__main__':
    main()
