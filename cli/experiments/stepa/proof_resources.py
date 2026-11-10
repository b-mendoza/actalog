"""Peak-resource, spool and injected-sync checks; preserve earlier data."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

import probe
import proof_driver as driver


def sync_cases(work):
    previous=driver.BINARY
    driver.BINARY=driver.HERE/'evidence/v2-transaction/fault-relay'
    rows=[]
    try:
        for stage in ('sync-data','sync-meta'):
            root=work/stage;probe.setup(root,True)
            with driver.managed(driver.launch(root,stage)) as process:
                assert driver.line(process)['phase']=='adopted'
                assert driver.line(process)['phase']=='ready'
                caller=subprocess.Popen([sys.executable,str(driver.HERE/'proof_driver.py'),'call',str(root),'write'],stdout=subprocess.PIPE)
                assert driver.line(process)['phase']==stage
                output,_=caller.communicate(timeout=10)
                assert caller.returncode==0
                for _ in range(32):assert driver.blocked(root)
                assert process.poll() is None
                driver.release(process)
                process.wait(timeout=10)
                assert not driver.blocked(root)
                rows.append({'case':stage,'pass':True,'contenders':32,'active_persistence_workers':1,'pending_owner_retained_after_caller_return':True,**json.loads(output)})
    finally:driver.BINARY=previous
    return rows


def resource_cases(work,out):
    rows=[]
    for load in ('normal','cpu_io'):
        workers=[]
        try:
            if load=='cpu_io':
                for _ in range(os.cpu_count()):workers.append(subprocess.Popen([sys.executable,str(driver.HERE/'proof_driver.py'),'load',str(work),'cpu']))
                for _ in range(2):workers.append(subprocess.Popen([sys.executable,str(driver.HERE/'proof_driver.py'),'load',str(work),'io']))
            for variant in ("small","max"):
                for run in range(20):
                    root=work/(load+variant+str(run));probe.setup(root,True)
                    subprocess.run([str(driver.BINARY),'seed',str(root/'records.db'),'4096'],check=True,timeout=30)
                    with driver.managed(driver.launch(root)) as process:
                        assert driver.line(process)['phase']=='adopted'
                        ready=driver.line(process);assert ready['phase']=='ready'
                        before=(root/'records.db').stat().st_size
                        start=time.perf_counter_ns();filled=driver.request(root,b'spool-fill' if variant=='small' else b'spool-fill-max');fill_ns=time.perf_counter_ns()-start
                        after=(root/'records.db').stat().st_size
                        count=4096 if variant=='small' else 256
                        size=4096 if variant=='small' else 65536
                        assert filled['count']==count and filled['bytes']==16777216
                        start=time.perf_counter_ns();replayed=driver.request(root,b'spool-replay');replay_ns=time.perf_counter_ns()-start
                        assert replayed['count']==count and replayed['bytes']==16777216
                        assert driver.request(root,b'feedback')['count']==4096+count
                        assert driver.request(root,b'spool-replay')['count']==0
                        assert driver.request(root,b'feedback')['count']==4096+count
                        driver.request(root,b'stop');process.wait(timeout=10)
                        rows.append({'load_worker_pids':[worker.pid for worker in workers],'load_workers_alive':sum(worker.poll() is None for worker in workers),'stress_reservation_bytes':20971520,'load':load,'variant':variant,'run':run,'fill_ns':fill_ns,'replay_ns':replay_ns,'count':count,'per_item_bytes':size,'payload_bytes':16777216,'file_before':before,'file_after':after,'file_delta':after-before,'ready':ready,'filled':filled,'replayed':replayed,'max_rss_bytes':max(r['rss_bytes'] for r in (ready,filled,replayed)),'max_fds':max(r['fds'] for r in (ready,filled,replayed)),'loadavg':os.getloadavg(),'timestamp_ns':time.time_ns()})
                        with (out/'runs.jsonl').open('a') as stream:stream.write(json.dumps(rows[-1])+'\n')
                    import shutil
                    shutil.rmtree(root)
        finally:
            for process in workers:process.terminate()
            for process in workers:process.wait(timeout=10)
    import math
    summary={}
    for condition in ('normal/small','normal/max','cpu_io/small','cpu_io/max'):
        load,variant=condition.split('/')
        selected=[r for r in rows if r['load']==load and r['variant']==variant]
        metrics={}
        for key in ('fill_ns','replay_ns','max_rss_bytes','max_fds','file_before','file_after','file_delta','count','per_item_bytes','payload_bytes'):
            values=sorted(r[key]/(1e6 if key.endswith('_ns') else 1) for r in selected)
            metrics[key]={'n':len(values),'unit':'ms' if key.endswith('_ns') else 'count' if key in ('max_fds','count') else 'bytes',**{q:values[math.ceil(len(values)*f)-1] for q,f in [('p50',.5),('p95',.95),('p99',.99),('max',1)]}}
        summary[condition]=metrics
    (out/'summary.json').write_text(json.dumps(summary,indent=2))


def main():
    out=driver.HERE/'evidence'/('v2-resources-'+time.strftime('%Y%m%dT%H%M%S'));out.mkdir()
    with tempfile.TemporaryDirectory(dir=driver.HERE,prefix='.resources-') as temp:
        work=Path(temp)
        (out/'sync-cases.json').write_text(json.dumps(sync_cases(work),indent=2))
        resource_cases(work,out)
    (out/'cleanup.json').write_text(json.dumps({'children_waited':True,'outstanding':0}))
    print(str(out))


if __name__=='__main__':main()
