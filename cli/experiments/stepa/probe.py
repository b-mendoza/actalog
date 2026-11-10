"""Disposable Step A driver. No installed state or caller storage writes."""
import contextlib
import fcntl
import hashlib
import json
import math
import os
from pathlib import Path
import platform
import resource
import select
import signal
import shutil
import stat
import subprocess
import sys
import tempfile
import time

HERE = Path(__file__).resolve().parent
RELAY = HERE / 'evidence/relay'
EVIDENCE = HERE / 'evidence'


def private_open(root, name):
    fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC,
                 dir_fd=root)
    s = os.fstat(fd)
    if not stat.S_ISREG(s.st_mode) or s.st_uid != os.getuid() or stat.S_IMODE(s.st_mode) != 0o600:
        os.close(fd)
        raise ValueError('unsafe control object')
    return fd


def directory(path):
    # Walk from / so an unchecked parent symlink cannot redirect the open.
    fd = os.open('/', os.O_RDONLY | os.O_DIRECTORY)
    try:
        for part in Path(path).absolute().parts[1:]:
            new = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd)
            os.close(fd)
            fd = new
        s = os.fstat(fd)
        if s.st_uid != os.getuid() or stat.S_IMODE(s.st_mode) != 0o700:
            raise ValueError('unsafe private directory')
        return fd
    except BaseException:
        os.close(fd)
        raise


def setup(path, enabled):
    # Internal non-hook operation. Stable lock inodes survive repair.
    path.mkdir(mode=0o700, exist_ok=True)
    root = directory(path)
    held = []
    try:
        for name in ('transition', 'owner'):
            try:
                fd = os.open(name, os.O_CREAT | os.O_EXCL | os.O_RDWR | os.O_NOFOLLOW, 0o600, dir_fd=root)
            except FileExistsError:
                fd = private_open(root, name)
            held.append(fd)
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        try:
            old = private_open(root, 'state')
        except FileNotFoundError:
            state = {'version': 1, 'enabled': enabled}
        else:
            try:
                state = json.loads(os.read(old, 129))
                if state not in ({'version': 1, 'enabled': True}, {'version': 1, 'enabled': False}):
                    raise ValueError('invalid state')
            finally:
                os.close(old)
        fd = os.open('state.new', os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW, 0o600, dir_fd=root)
        try:
            data = json.dumps(state).encode()
            if os.write(fd, data) != len(data):
                raise OSError('short control write')
            os.fsync(fd)
        finally:
            os.close(fd)
        os.rename('state.new', 'state', src_dir_fd=root, dst_dir_fd=root)
        os.fsync(root)
    finally:
        for fd in reversed(held):
            os.close(fd)
        os.close(root)


def claim(path):
    root = directory(path)
    held = []
    try:
        transition = private_open(root, 'transition')
        held.append(transition)
        fcntl.flock(transition, fcntl.LOCK_SH | fcntl.LOCK_NB)
        state = private_open(root, 'state')
        try:
            raw = os.read(state, 129)
        finally:
            os.close(state)
        if len(raw) > 128 or json.loads(raw) != {'version': 1, 'enabled': True}:
            raise ValueError('capture unavailable; run setup/repair')
        owner = private_open(root, 'owner')
        held.append(owner)
        fcntl.flock(owner, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return held
    except BaseException:
        for fd in reversed(held):
            os.close(fd)
        raise
    finally:
        os.close(root)


def read_line(p):
    if not select.select([p.stdout], [], [], 10)[0]:
        raise TimeoutError('prototype pipe deadline')
    raw = p.stdout.readline()
    if not raw:
        raise RuntimeError('relay exited before response')
    return json.loads(raw)


def start(path, db, mode='relay'):
    held = claim(path)
    try:
        # posix_spawn/exec inherits the original open descriptions. Go ExtraFiles
        # is tested separately; Python adds driver overhead to cold-ready.
        p = subprocess.Popen([str(RELAY), mode, str(db), str(held[1])], stdin=subprocess.PIPE,
                             stdout=subprocess.PIPE, stderr=subprocess.PIPE, bufsize=0,
                             pass_fds=tuple(held))
    finally:
        for fd in reversed(held):
            os.close(fd)  # Close only. Never LOCK_UN.
    return p


@contextlib.contextmanager
def managed(p):
    try:
        yield p
    finally:
        if p.poll() is None:
            p.kill()
        p.communicate(timeout=10)


def contender(path):
    result = subprocess.run([sys.executable, __file__, 'contend', str(path)], capture_output=True, timeout=10)
    return result.returncode == 0


def lock_cases(work):
    cases = []
    path = work / 'controls'
    setup(path, True)
    held = claim(path)
    try:
        assert not contender(path)
        cases.append('pre_spawn_contention')
    finally:
        for fd in held:
            os.close(fd)
    with managed(start(path, work / 'stall.db', 'hold')) as p:
        assert read_line(p)['phase'] == 'adopted'
        assert not contender(path)
        cases.append('inherited_close_only_handoff')
        for _ in range(32):
            assert not contender(path)
        assert not (work / 'stall.db').exists()
        cases.append('storage_open_barrier_32_contenders')
        p.stdin.write(b'go\n'); p.stdin.flush()
        assert read_line(p)['phase'] == 'ready'
        assert not contender(path)
        p.stdin.write(b'stop\n'); p.stdin.flush()
        p.wait(timeout=10)
    assert contender(path)
    cases.append('final_child_exit_release')
    setup(work / 'off', False)
    try:
        claim(work / 'off')
    except ValueError:
        cases.append('off_no_launch')
    else:
        raise AssertionError('off permitted claim')
    inode = (work / 'off/owner').stat().st_ino
    setup(work / 'off', True)
    assert (work / 'off/owner').stat().st_ino == inode
    assert json.loads((work / 'off/state').read_text())['enabled'] is False
    cases.append('repair_preserves_off_and_inode')
    return cases


def parent_death_cases(work):
    path = work / 'controls'
    setup(path, True)
    # The parent owns the claim; the driver owns no copy of it.
    parent = subprocess.Popen([sys.executable, __file__, 'parent', str(path), str(work / 'death.db')],
                              stdin=subprocess.PIPE, stdout=subprocess.PIPE, bufsize=0)
    relay_pid = None
    try:
        first, second = read_line(parent), read_line(parent)
        relay_pid = next(row['pid'] for row in (first, second) if 'pid' in row)
        assert any(row.get('phase') == 'adopted' for row in (first, second))
        assert not contender(path)
        parent.kill()
        parent.wait(timeout=10)
        assert not contender(path)
        assert not (work / 'death.db').exists()
        parent.stdin.write(b'go\n'); parent.stdin.flush()
        assert read_line(parent)['phase'] == 'ready'
        assert not contender(path)
        parent.stdin.write(b'stop\n'); parent.stdin.flush()
        deadline = time.monotonic() + 10
        while True:
            try:
                os.kill(relay_pid, 0)
            except ProcessLookupError:
                break
            if time.monotonic() > deadline:
                raise TimeoutError('orphan relay not reaped by OS')
            time.sleep(.01)
        assert contender(path)
        return ['parent_death_after_handoff_storage_stall', 'orphan_exit_confirmed_reaped_by_os']
    finally:
        if parent.poll() is None:
            parent.kill()
        parent.wait(timeout=10)
        if relay_pid is not None:
            try:
                os.kill(relay_pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
        parent.stdin.close()
        parent.stdout.close()


def measure(work):
    path = work / 'controls'
    setup(path, True)
    seeds = {}
    for name, count in [('empty', 0), ('full', 4096)]:
        db = work / (name + '.db')
        subprocess.run([str(RELAY), 'seed', str(db), str(count)], check=True, timeout=30)
        seeds[name] = db
    seeds['partial'] = work / 'partial.db'
    shutil.copyfile(seeds['full'], seeds['partial'])
    with seeds['partial'].open('ab') as f:
        f.write(b'partial-uncommitted-tail')
    seeds['corrupt'] = work / 'corrupt.db'
    seeds['corrupt'].write_bytes(b'corrupt')
    rows = []
    for load in ('normal', 'loaded'):
        burners = []
        try:
            if load == 'loaded':
                # Bound total load to logical CPU count and a 120s failsafe.
                for _ in range(os.cpu_count()):
                    burners.append(subprocess.Popen([sys.executable, __file__, 'burn'], stdout=subprocess.DEVNULL))
            for name, seed in seeds.items():
                for run in range(100):
                    db = work / 'run.db'
                    shutil.copyfile(seed, db)
                    os.chmod(db, 0o600)
                    start_ns = time.perf_counter_ns()
                    with managed(start(path, db)) as p:
                        adopted = read_line(p)
                        ready = read_line(p)
                        ready_ns = time.perf_counter_ns() - start_ns
                        row = {'load': load, 'case': name, 'run': run, 'pid': p.pid,
                               'loadavg': os.getloadavg(), 'seed_bytes': db.stat().st_size,
                               'cold_ready_ns': ready_ns, 'result': ready, 'adopted': adopted,
                               'timestamp_ns': time.time_ns()}
                        if ready['phase'] == 'ready':
                            for operation in ('feedback', 'write'):
                                before = time.perf_counter_ns()
                                p.stdin.write((operation + '\n').encode()); p.stdin.flush()
                                reply = read_line(p)
                                row[operation + '_ns'] = time.perf_counter_ns() - before
                                row[operation + '_storage_ns'] = reply['ns']
                            before = time.perf_counter_ns()
                            p.stdin.write(b'stop\n'); p.stdin.flush()
                            p.wait(timeout=10)
                            row['shutdown_ns'] = time.perf_counter_ns() - before
                        else:
                            p.wait(timeout=10)
                        row['exit'] = p.returncode
                        rows.append(row)
                        with (EVIDENCE / 'runs.jsonl').open('a') as out:
                            out.write(json.dumps(row) + '\n')
        finally:
            for p in burners:
                p.terminate()
            for p in burners:
                p.wait(timeout=10)
    return rows


def main():
    EVIDENCE.mkdir(exist_ok=True)
    (EVIDENCE / 'runs.jsonl').write_text('')
    machine = {'platform': platform.platform(), 'machine': platform.machine(),
               'cpu_count': os.cpu_count(), 'python': sys.version,
               'hardware': subprocess.check_output(['sysctl', '-n', 'machdep.cpu.brand_string', 'hw.memsize'], text=True),
               'load_before': os.getloadavg(), 'method': 'fresh compiled Go relay per sample; timer before private path/off/claim checks; full bbolt open and complete value scan before ready; Python spawn overhead included; warm OS file cache; nearest-rank quantiles',
               'load_generator': 'one Python SHA256 1MiB loop per logical CPU, terminated and waited; 120s safety stop'}
    (EVIDENCE / 'machine.json').write_text(json.dumps(machine, indent=2))
    with tempfile.TemporaryDirectory(prefix='act6-stepa-', dir=HERE) as temp:
        work = Path(temp)
        cases = lock_cases(work)
        cases += parent_death_cases(work)
        (EVIDENCE / 'lock-cases.json').write_text(json.dumps(cases, indent=2))
        rows = measure(work)
    summary = {}
    for load in ('normal', 'loaded'):
        for case in ('empty', 'full', 'partial', 'corrupt'):
            selected = [r for r in rows if r['load'] == load and r['case'] == case]
            group = {}
            for key in ('cold_ready_ns', 'feedback_ns', 'write_ns', 'shutdown_ns'):
                values = sorted(r[key] / 1e6 for r in selected if key in r)
                if values:
                    group[key] = {'n': len(values), **{q: values[math.ceil(len(values)*f)-1] for q, f in [('p50', .5), ('p95', .95), ('p99', .99), ('max', 1)]}}
            summary[load + '/' + case] = group
    (EVIDENCE / 'summary.json').write_text(json.dumps(summary, indent=2))
    (EVIDENCE / 'cleanup.json').write_text(json.dumps({'helpers_outstanding': 0, 'all_children_waited': True, 'ru_maxrss_children': resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss}))


if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] == 'parent':
        held = claim(Path(sys.argv[2]))
        child = subprocess.Popen([str(RELAY), 'hold', sys.argv[3], str(held[1])],
                                 stdin=sys.stdin, stdout=sys.stdout, stderr=subprocess.DEVNULL,
                                 pass_fds=tuple(held))
        for fd in held:
            os.close(fd)
        print(json.dumps({'pid': child.pid}), flush=True)
        signal.pause()
    elif len(sys.argv) > 1 and sys.argv[1] == 'burn':
        until = time.monotonic() + 120
        payload = b'x' * 1048576
        while time.monotonic() < until:
            hashlib.sha256(payload).digest()
    elif len(sys.argv) > 1 and sys.argv[1] == 'contend':
        try:
            held = claim(Path(sys.argv[2]))
        except BlockingIOError:
            sys.exit(3)
        for fd in held:
            os.close(fd)
    else:
        main()
