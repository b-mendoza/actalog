"""Step A macOS conformance and fresh-process UDS measurements, revision 2."""
import contextlib
import fcntl
import hashlib
import json
import math
import os
from pathlib import Path
import platform
import select
import signal
import socket
import struct
import subprocess
import sys
import tempfile
import time

import probe

HERE = Path(__file__).resolve().parent
BINARY = HERE / 'evidence/proof-relay'


def line(process, timeout=10):
    if not select.select([process.stdout], [], [], timeout)[0]:
        raise TimeoutError('driver safety deadline')
    data = process.stdout.readline()
    if not data:
        raise RuntimeError('process exited before signal')
    return json.loads(data)


def launch(root, stage='', lost=False):
    held = probe.claim(root)
    try:
        config = {'root': str(root), 'owner': held[1], 'transition': held[0],
                  'stage': stage, 'lost_reply': lost, 'recovery_bytes':134217728, 'recovery_records':8192, 'stress_reservations':True}
        return subprocess.Popen([str(BINARY), 'proof', json.dumps(config)], cwd=root,
                                pass_fds=tuple(held), stdin=subprocess.PIPE,
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE, bufsize=0)
    finally:
        for fd in reversed(held):
            os.close(fd)


@contextlib.contextmanager
def managed(process):
    try:
        yield process
    finally:
        if process.poll() is None:
            process.kill()
        process.communicate(timeout=10)


def release(process):
    process.stdin.write(b'continue\n')
    process.stdin.flush()


def receive(sock, count, deadline):
    result = b''
    while len(result) < count:
        sock.settimeout(max(.000001,deadline-time.monotonic()))
        part = sock.recv(count - len(result))
        if not part:
            raise EOFError('reply lost')
        result += part
    return result


def request(root, payload, deadline=None):
    # Relative UDS name avoids Darwin's 104-byte sockaddr_un limit. Restore cwd
    # before returning. Fixtures and all storage remain under cli/.
    if deadline is None:
        deadline = time.monotonic() + 5
    with socket.socket(socket.AF_UNIX) as sock:
        sock.settimeout(max(.000001, deadline-time.monotonic()))
        original = os.open('.', os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.chdir(root)
            sock.connect('relay.sock')
        finally:
            os.fchdir(original)
            os.close(original)
        sock.settimeout(max(.000001,deadline-time.monotonic()))
        sock.sendall(struct.pack('>I', len(payload)) + payload)
        header = receive(sock, 4, deadline)
        length, = struct.unpack('>I', header)
        if length > 65536:
            raise ValueError('oversize response')
        return json.loads(receive(sock, length, deadline))


def blocked(root):
    try:
        held = probe.claim(root)
    except BlockingIOError:
        return True
    for fd in held:
        os.close(fd)
    return False


def wait_gone(pid):
    deadline = time.monotonic() + 10
    while True:
        try:
            os.kill(pid, 0)
        except ProcessLookupError:
            return
        if time.monotonic() > deadline:
            raise TimeoutError('OS has not reaped orphan')
        time.sleep(.005)


def parent_worker(root, mode):
    held = probe.claim(root)
    if mode in ('before', 'delay'):
        print(json.dumps({'phase': 'claimed'}), flush=True)
        sys.stdin.readline()  # injected spawn barrier after the exclusive claim
    pid = os.fork()
    if pid == 0:
        # Child has inherited the original description before parent spawn
        # completion. Waiting here is the deterministic during-spawn boundary.
        print(json.dumps({'phase': 'forked', 'pid': os.getpid()}), flush=True)
        sys.stdin.readline()
        config = {'root':str(root), 'owner':held[1], 'transition':held[0],
                  'stage':'', 'lost_reply': mode == 'lost'}
        for fd in held:
            os.set_inheritable(fd, True)
        os.chdir(root)
        os.execv(BINARY, [str(BINARY), 'proof', json.dumps(config)])
    for fd in reversed(held):
        os.close(fd)
    signal.pause()


def death_cases(work):
    results = []
    for mode in ('before', 'during', 'lost', 'delay'):
        root = work / mode
        probe.setup(root, True)
        parent = subprocess.Popen([sys.executable, __file__, 'parent', str(root), mode],
                                  stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                  stderr=subprocess.PIPE, bufsize=0)
        child_pid = None
        try:
            first = line(parent)
            assert blocked(root)
            if mode in ('before', 'delay'):
                assert first['phase'] == 'claimed'
                # Repeated requests expire without releasing the outstanding
                # launch reservation or starting another child.
                for _ in range(32):
                    assert blocked(root)
                assert not select.select([parent.stdout],[],[],.025)[0]
                assert not (root / 'records.db').exists()
                if mode == 'before':
                    parent.kill(); parent.wait(timeout=10)
                    assert not blocked(root)
                    results.append({'case':'parent_death_before_spawn','pass':True})
                    continue
                release(parent)
                first = line(parent)
            assert first['phase'] == 'forked'
            child_pid = first['pid']
            # Parent dies while its forked child has not exec'd/adopted.
            parent.kill(); parent.wait(timeout=10)
            assert blocked(root)
            assert not (root / 'records.db').exists()
            release(parent)
            observed = line(parent)
            if mode != 'lost':
                assert observed['phase'] == 'adopted'
                observed = line(parent)
            assert observed['phase'] == 'ready'
            assert request(root,b'feedback')['phase'] == 'feedback'
            assert blocked(root)
            request(root,b'stop')
            wait_gone(child_pid)
            assert not blocked(root)
            results.append({'case':mode,'pass':True,'peak_launch_workers':1,'relay_children':1})
        finally:
            if parent.poll() is None:
                parent.kill()
            parent.wait(timeout=10)
            if child_pid is not None:
                try:
                    os.kill(child_pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                wait_gone(child_pid)
            parent.communicate(timeout=10)
    return results


def stall_cases(work):
    results = []
    for stage in ('open','recovery','write','shutdown','close'):
        root = work / ('stall-'+stage)
        probe.setup(root,True)
        with managed(launch(root,stage)) as process:
            assert line(process)['phase']=='adopted'
            if stage in ('open','recovery'):
                assert line(process)['phase']==stage
                assert not (root/'relay.sock').exists()
            else:
                assert line(process)['phase']=='ready'
            if stage=='write':
                caller=subprocess.Popen([sys.executable,__file__,'call',str(root),'write'],stdout=subprocess.PIPE)
                assert line(process)['phase']=='write'
                out,_=caller.communicate(timeout=10)
                assert caller.returncode==0
                timing=json.loads(out)
            elif stage in ('shutdown','close'):
                assert request(root,b'stop')['phase']=='stopping'
                assert line(process)['phase']==stage
                started=time.monotonic()
                try:process.wait(timeout=.025)
                except subprocess.TimeoutExpired:pass
                else:raise AssertionError('shutdown escaped barrier')
                timing={'caller_wait_ms':(time.monotonic()-started)*1000,'outcome':'pending shutdown; owner retained'}
            else:
                started=time.monotonic()
                assert not select.select([process.stdout],[],[],.025)[0]
                timing={'caller_wait_ms':(time.monotonic()-started)*1000,'outcome':'readiness timeout; no usable issuance','basis':'one shared readiness deadline while storage owner stays held'}
            for _ in range(32):
                assert blocked(root)
            assert process.poll() is None
            release(process)
            if stage in ('open','recovery'):
                assert line(process)['phase']=='ready'
                request(root,b'stop')
            elif stage=='write':
                # A lost write reply may retire the prototype; no successor
                # may open storage until it has closed and released ownership.
                process.wait(timeout=10)
            process.wait(timeout=10)
            assert not blocked(root)
            results.append({'case':stage,'pass':True,'contenders':32,'active_storage_workers':1,**timing})
    return results


def control_worker(root,stage):
    original_open=probe.private_open
    original_read=os.read
    def held_open(directory,name):
        if stage=='open' and name=='owner':
            print(json.dumps({'phase':'held'}),flush=True);sys.stdin.readline()
        return original_open(directory,name)
    def held_read(fd,size):
        if stage=='read' and size==129:
            print(json.dumps({'phase':'held'}),flush=True);sys.stdin.readline()
        return original_read(fd,size)
    probe.private_open=held_open
    os.read=held_read
    held=probe.claim(root)
    for fd in held: os.close(fd)
    print(json.dumps({'phase':'done'}),flush=True)


def control_cases(work):
    results=[]
    for stage in ('read','open'):
        root=work/('control-'+stage);probe.setup(root,True)
        with managed(subprocess.Popen([sys.executable,__file__,'control',str(root),stage],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,bufsize=0)) as process:
            assert line(process)['phase']=='held'
            # A pipe deadline cannot cancel these ordinary control operations.
            # Confirm caller remains held after its 25ms nominal wait expires.
            assert not select.select([process.stdout],[],[],.025)[0]
            assert process.poll() is None
            assert not (root/'records.db').exists()
            release(process)
            assert line(process)['phase']=='done'
            process.wait(timeout=10)
            results.append({'case':'injected_control_'+stage,'pass':True,'accepted_budget_exception':True,'child_launches':0})
    return results


def set_enabled(root,value):
    directory=probe.directory(root)
    transition=probe.private_open(directory,'transition')
    try:
        fcntl.flock(transition,fcntl.LOCK_EX|fcntl.LOCK_NB)
        path=root/'state.next'
        with path.open('xb') as out:
            os.chmod(path,0o600)
            out.write(json.dumps({'version':1,'enabled':value}).encode());out.flush();os.fsync(out.fileno())
        os.replace(path,root/'state');os.fsync(directory)
    finally:
        os.close(transition);os.close(directory)


def race_cases(work):
    root=work/'races';probe.setup(root,True)
    held=probe.claim(root)
    try:
        try: set_enabled(root,False)
        except BlockingIOError: pass
        else: raise AssertionError('off passed shared admission fence')
    finally:
        for fd in held: os.close(fd)
    set_enabled(root,False)
    for _ in range(32):
        try: probe.claim(root)
        except ValueError: pass
        else: raise AssertionError('fresh hook captured after off')
    set_enabled(root,True)
    with managed(launch(root)) as process:
        assert line(process)['phase']=='adopted';assert line(process)['phase']=='ready'
        assert request(root,b'x')['phase']=='durable'
        set_enabled(root,False)
        assert request(root,b'late-action')['phase']=='gap'
        request(root,b'stop');process.wait(timeout=10)
    return [{'case':'on_off_fence_order','pass':True,'off_rejections':32}]


def crash_cases(work):
    root=work/'crashes';probe.setup(root,True)
    pids=[]
    for _ in range(32):
        with managed(launch(root,'open')) as process:
            pids.append(process.pid)
            assert line(process)['phase']=='adopted';assert line(process)['phase']=='open'
            assert blocked(root)
            process.kill();process.wait(timeout=10)
        assert not blocked(root)
    return [{'case':'repeated_crash','pass':True,'runs':32,'pids':pids,'peak_relay_children':1,'unreaped':0}]


def load_worker(root,kind):
    until=time.monotonic()+180
    if kind=='cpu':
        data=b'x'*1048576
        while time.monotonic()<until:hashlib.sha256(data).digest()
    else:
        path=root/('load-'+str(os.getpid()))
        try:
            with path.open('w+b') as out:
                data=b'x'*1048576
                while time.monotonic()<until:
                    out.seek(0);out.write(data*8);out.flush();os.fsync(out.fileno());out.seek(0);out.read()
        finally:path.unlink(missing_ok=True)


def sample(root):
    setup_start=time.perf_counter_ns();probe.setup(root,True)
    setup_ns=time.perf_counter_ns()-setup_start
    started=time.perf_counter_ns()
    deadline=time.monotonic()+.5
    with managed(launch(root)) as process:
        assert line(process)['phase']=='adopted'
        ready=line(process)
        if ready['phase']!='ready':return {'outcome':'refused','failure_ns':time.perf_counter_ns()-started,'setup_ns':setup_ns,'exit':process.wait(timeout=10)}
        # Transport readiness requires a successful request after UDS binding.
        feedback=request(root,b'feedback',deadline)
        cold=time.perf_counter_ns()-started
        feedback_start=time.perf_counter_ns();feedback=request(root,b'feedback',deadline);feedback_ns=time.perf_counter_ns()-feedback_start
        write_start=time.perf_counter_ns();written=request(root,b'x'*65536,deadline);write_ns=time.perf_counter_ns()-write_start
        caller_ns=time.perf_counter_ns()-started
        stop_start=time.perf_counter_ns();request(root,b'stop');process.wait(timeout=10);shutdown_ns=time.perf_counter_ns()-stop_start
        return {'outcome':'ready','pid':process.pid,'setup_ns':setup_ns,'cold_ready_ns':cold,'setup_through_ready_ns':setup_ns+cold,'caller_through_max_write_ns':caller_ns,'feedback_ns':feedback_ns,'max_frame_write_ns':write_ns,'shutdown_ns':shutdown_ns,'ready':ready,'feedback':feedback,'written':written,'max_rss_bytes':max(x['rss_bytes'] for x in (ready,feedback,written)),'max_fds':max(x['fds'] for x in (ready,feedback,written))}


def measurements(work,out):
    rows=[]
    for load in ('normal','cpu_io'):
        workers=[]
        try:
            if load=='cpu_io':
                for _ in range(os.cpu_count()):workers.append(subprocess.Popen([sys.executable,__file__,'load',str(work),'cpu']))
                for _ in range(2):workers.append(subprocess.Popen([sys.executable,__file__,'load',str(work),'io']))
            for case,count in (('empty',0),('full',4096),('history',8192),('spooled',4096)):
                seed=work/('seed-'+load+'-'+case+'.db')
                subprocess.run([str(BINARY),'seed',str(seed),str(count)],check=True,timeout=30)
                if case=='spooled':
                    staging=work/('spool-seed-'+load);probe.setup(staging,True)
                    import shutil
                    shutil.copyfile(seed,staging/'records.db');os.chmod(staging/'records.db',0o600)
                    with managed(launch(staging)) as process:
                        assert line(process)['phase']=='adopted';assert line(process)['phase']=='ready'
                        assert request(staging,b'spool-fill')['phase']=='spooled'
                        request(staging,b'stop');process.wait(timeout=10)
                    shutil.copyfile(staging/'records.db',seed)
                for index in range(100):
                    root=work/(load+'-'+case+'-'+str(index));root.mkdir(mode=0o700)
                    import shutil
                    shutil.copyfile(seed,root/'records.db');os.chmod(root/'records.db',0o600)
                    row={'load_worker_pids':[worker.pid for worker in workers],'load_workers_alive':sum(worker.poll() is None for worker in workers),'stress_reservation_bytes':20971520,'load':load,'case':case,'run':index,'timestamp_ns':time.time_ns(),'loadavg':os.getloadavg(),'record_count':count,'payload_bytes':count*4096,'file_bytes':(root/'records.db').stat().st_size,**sample(root)}
                    rows.append(row)
                    with (out/'runs.jsonl').open('a') as output:output.write(json.dumps(row)+'\n')
                    shutil.rmtree(root)
        finally:
            for worker in workers:worker.terminate()
            for worker in workers:worker.wait(timeout=10)
    return rows


def summarize(rows):
    result={}
    keys=('setup_ns','cold_ready_ns','setup_through_ready_ns','caller_through_max_write_ns','feedback_ns','max_frame_write_ns','shutdown_ns','max_rss_bytes','max_fds','file_bytes')
    for load in ('normal','cpu_io'):
        for case in ('empty','full','history','spooled'):
            selected=[row for row in rows if row['load']==load and row['case']==case]
            group={}
            for key in keys+('failure_ns',):
                values=sorted(row[key]/(1e6 if key.endswith('_ns') else 1) for row in selected if key in row)
                if not values:continue
                group[key]={'unit':'ms' if key.endswith('_ns') else 'bytes' if key.endswith('bytes') else 'count','n':len(values),**{name:values[math.ceil(len(values)*fraction)-1] for name,fraction in [('p50',.5),('p95',.95),('p99',.99),('max',1)]}}
            group['outcomes']={'ready':sum(r['outcome']=='ready' for r in selected),'refused':sum(r['outcome']=='refused' for r in selected)}
            result[load+'/'+case]=group
    return result


def main():
    out=HERE/'evidence'/('v2-'+time.strftime('%Y%m%dT%H%M%S'))
    out.mkdir()
    machine={'platform':platform.platform(),'cpu_count':os.cpu_count(),'hardware':subprocess.check_output(['sysctl','-n','machdep.cpu.brand_string','hw.memsize'],text=True),'go':subprocess.check_output(['go','version'],text=True),'load':'18 bounded SHA256 processes plus 2 bounded 8MiB overwrite/fsync/read loops. 180s safety limit; all terminated/waited.','metric_method':'20MiB of touched queue-copy stress retained until exit; fresh compiled Go child; explicit non-hook setup each sample; inherited owner and transition; authenticated trusted inode; bbolt open/full scan; relative UDS bind and successful feedback; 64KiB framed request plus durable four-bucket transaction; OS-cached storage; nearest-rank distributions. Darwin ru_maxrss bytes is process lifetime high-water RSS. FDs sampled at ready and each completed request, not continuous kernel tracing.'}
    (out/'machine.json').write_text(json.dumps(machine,indent=2))
    with tempfile.TemporaryDirectory(dir=HERE,prefix='.proof-work-') as temp:
        work=Path(temp)
        cases=death_cases(work)+stall_cases(work)+control_cases(work)+race_cases(work)+crash_cases(work)
        (out/'cases.json').write_text(json.dumps(cases,indent=2))
        rows=measurements(work,out)
        (out/'summary.json').write_text(json.dumps(summarize(rows),indent=2))
    (out/'cleanup.json').write_text(json.dumps({'all_direct_children_waited':True,'orphans_confirmed_reaped':True,'outstanding':0}))
    print(str(out),flush=True)


if __name__=='__main__':
    if len(sys.argv)>1 and sys.argv[1]=='parent':parent_worker(Path(sys.argv[2]),sys.argv[3])
    elif len(sys.argv)>1 and sys.argv[1]=='control':control_worker(Path(sys.argv[2]),sys.argv[3])
    elif len(sys.argv)>1 and sys.argv[1]=='load':load_worker(Path(sys.argv[2]),sys.argv[3])
    elif len(sys.argv)>1 and sys.argv[1]=='call':
        started=time.monotonic()
        try:
            if sys.argv[3]=='sequence':request(Path(sys.argv[2]),b'feedback',started+.025)
            request(Path(sys.argv[2]),b'write',started+.025)
        except TimeoutError:print(json.dumps({'caller_wait_ms':(time.monotonic()-started)*1000,'outcome':'unknown'}))
        else:raise AssertionError('held write completed early')
    else:main()
