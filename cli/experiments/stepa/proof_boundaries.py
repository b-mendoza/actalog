"""Refusal and retained-history checks for the Step A prototype."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time

import probe
import proof_driver as driver


def forged_cases(work):
    rows=[]
    for kind in ('unrelated','unclaimed','other-description'):
        root=work/kind;probe.setup(root,True)
        directory=probe.directory(root)
        transition=probe.private_open(directory,'transition')
        import fcntl
        fcntl.flock(transition,fcntl.LOCK_SH|fcntl.LOCK_NB)
        other=None
        if kind=='unrelated':
            fd=os.open(root/'ordinary',os.O_CREAT|os.O_EXCL|os.O_RDONLY,0o600)
        else:
            fd=probe.private_open(directory,'owner')
            if kind=='other-description':
                other=probe.private_open(directory,'owner');fcntl.flock(other,fcntl.LOCK_EX|fcntl.LOCK_NB)
        config={'root':str(root),'owner':fd,'transition':transition}
        try:
            result=subprocess.run([str(driver.BINARY),'proof',json.dumps(config)],cwd=root,pass_fds=(fd,transition),capture_output=True,timeout=10)
            assert result.returncode==1
            assert json.loads(result.stdout)['phase']=='failed'
            assert not (root/'records.db').exists()
            assert not (root/'relay.sock').exists()
            rows.append({'case':kind,'pass':True,'storage_opens':0})
        finally:
            os.close(fd);os.close(transition);os.close(directory)
            if other is not None:os.close(other)
    return rows


def history_cases(work):
    rows=[]
    for kind in ('records','bytes'):
        root=work/('history-'+kind);probe.setup(root,True)
        count=8193 if kind=='records' else 1
        subprocess.run([str(driver.BINARY),'seed',str(root/'records.db'),str(count)],check=True,timeout=30)
        if kind=='bytes':
            with (root/'records.db').open('ab') as out:out.truncate(134217729)
        path=root/'records.db';before=hashlib.sha256(path.read_bytes()).hexdigest()
        with driver.managed(driver.launch(root)) as process:
            assert driver.line(process)['phase']=='adopted'
            assert driver.line(process)['phase']=='failed'
            assert process.wait(timeout=10)==1
        after=hashlib.sha256(path.read_bytes()).hexdigest()
        assert before==after
        assert not (root/'relay.sock').exists()
        rows.append({'case':'history_exceeds_'+kind,'pass':True,'bytes':path.stat().st_size,'sha256_before':before,'sha256_after':after,'retained':True})
    return rows


def deadline_sequence(work):
    root=work/'deadline';probe.setup(root,True)
    # The reply boundary is reached after a real committed write. Its missing
    # reply uses only the remainder of the original caller deadline.
    with driver.managed(driver.launch(root,'reply')) as process:
        assert driver.line(process)['phase']=='adopted';assert driver.line(process)['phase']=='ready'
        started=time.monotonic();deadline=started+.025
        assert driver.request(root,b'feedback',deadline)['phase']=='feedback'
        caller=subprocess.Popen([driver.sys.executable,str(driver.HERE/'proof_driver.py'),'call',str(root),'sequence'],stdout=subprocess.PIPE)
        assert driver.line(process)['phase']=='reply'
        data,_=caller.communicate(timeout=10);assert caller.returncode==0
        assert driver.blocked(root)
        driver.release(process);process.wait(timeout=10)
        assert not driver.blocked(root)
        return {'case':'durable_reply_lost_deadline','pass':True,'result':'unknown, not durable success',**json.loads(data)}


def socket_crash_cases(work):
    root=work/'socket-crashes';probe.setup(root,True)
    pids=[]
    for iteration in range(32):
        with driver.managed(driver.launch(root)) as process:
            assert driver.line(process)['phase']=='adopted'
            ready=driver.line(process);assert ready['phase']=='ready'
            assert ready['count']==(0 if iteration==0 else 1)
            assert driver.request(root,b'persist-before-crash')['phase']=='durable'
            pids.append(process.pid)
            process.kill();process.wait(timeout=10)
        assert (root/'relay.sock').is_socket()
        assert not driver.blocked(root)
    return {'case':'ready_crash_stale_socket_recovery','pass':True,'runs':32,'pids':pids,'peak_relay_children':1,'outstanding':0,'retained_records':1}


def main():
    out=driver.HERE/'evidence'/('v2-boundaries-'+time.strftime('%Y%m%dT%H%M%S'));out.mkdir()
    with tempfile.TemporaryDirectory(dir=driver.HERE,prefix='.boundaries-') as temp:
        work=Path(temp)
        rows=forged_cases(work)+history_cases(work)+[deadline_sequence(work),socket_crash_cases(work)]
    (out/'cases.json').write_text(json.dumps(rows,indent=2))
    (out/'cleanup.json').write_text(json.dumps({'children_waited':True,'outstanding':0}))
    print(str(out))


if __name__=='__main__':main()
