"""Collect all numeric Step A metrics; metadata IDs are not distributions."""
import hashlib
import json
import math
from pathlib import Path
import subprocess

HERE=Path(__file__).resolve().parent
OUT=HERE/'evidence'
MAIN=OUT/'v2-20261109T124120'
SPOOL=OUT/'v2-resources-20261109T123942'
BOUNDARY=OUT/'v2-boundaries-20261109T124107'


def flatten(value,prefix=''):
    result={}
    if isinstance(value,dict):
        for key,item in value.items():
            if key in ('pid','pids','timestamp_ns','run','load_worker_pids'):continue
            result.update(flatten(item,prefix+'.'+key if prefix else key))
    elif isinstance(value,(list,tuple)):
        for index,item in enumerate(value):result.update(flatten(item,prefix+'.'+str(index)))
    elif isinstance(value,(int,float)) and not isinstance(value,bool):result[prefix]=value
    return result


def metrics(rows):
    columns={}
    for row in rows:
        for name,value in flatten(row).items():
            if name.endswith('_ns') or name.endswith('.ns'):value/=1e6
            columns.setdefault(name,[]).append(value)
    result={}
    for name,values in columns.items():
        values.sort()
        unit='ms' if name.endswith('_ns') or name.endswith('.ns') or name.endswith('_ms') else 'bytes' if 'bytes' in name or 'rss' in name or 'heap' in name or name.startswith('file_') else 'count/load'
        result[name]={'n':len(values),'unit':unit,**{q:values[math.ceil(len(values)*p)-1] for q,p in [('p50',.5),('p95',.95),('p99',.99),('max',1)]}}
    return result


def main():
    rows=[json.loads(line) for line in (MAIN/'runs.jsonl').read_text().splitlines()]
    spool=[json.loads(line) for line in (SPOOL/'runs.jsonl').read_text().splitlines()]
    report={'main_dataset':str(MAIN),'spool_dataset':str(SPOOL),'metadata_excluded_from_quantiles':['pid','pids','timestamp_ns','run','load_worker_pids'],'main':{'pooled':metrics(rows)},'spool':{'pooled':metrics(spool)}}
    for load in ('normal','cpu_io'):
        for case in ('empty','full','history','spooled'):
            report['main'][load+'/'+case]=metrics([r for r in rows if r['load']==load and r['case']==case])
        for variant in ('small','max'):
            report['spool'][load+'/'+variant]=metrics([r for r in spool if r['load']==load and r['variant']==variant])
    report['fault_case_metrics']=metrics(json.loads((MAIN/'cases.json').read_text())+json.loads((SPOOL/'sync-cases.json').read_text())+json.loads((BOUNDARY/'cases.json').read_text()))
    (OUT/'v2-all-metrics.json').write_text(json.dumps(report,indent=2))
    peak=max(r['max_rss_bytes'] for r in rows+spool)
    profile=[
      ['overall caller','500 ms','Choice; final complete-path worst per-case p99 253.697ms, maximum recorded separately. Shared absolute deadline; no fresh budget for each transport operation.'],
      ['control readiness','350 ms','Choice; final worst cold-ready p99 212.149ms plus 137.851ms margin. Only eligible control calls wait.'],
      ['feedback read','50 ms','Choice; compare final per-case feedback p99/max in metrics. Includes full-history read in prototype.'],
      ['startup','350 ms','Same readiness deadline, not additive. Explicit setup measured separately.'],
      ['recovery','250 ms','Choice; storage open, full spool replay, complete scan before UDS readiness. Charged owner remains after wait expiry.'],
      ['shutdown wait','100 ms','Choice; stop through exit measured. Injected sync/close stays charged after wait expires.'],
      ['idle','60 s','Choice; 350ms restart / 60s = 0.583% amortized time. No age-based accepted-data removal.'],
      ['frame/event body','65,536 bytes','Measured max-frame actual UDS request; four-byte length prefix is extra.'],
      ['working memory','268,435,456 bytes','Choice; measured peak RSS '+str(peak)+' bytes includes touched 20MiB queue copies and full persisted-spool recovery; add 64MiB reserve and round up to 256MiB. Not an OS hard-real-time or RSS enforcement claim.'],
      ['spool encoded payload','16,777,216 bytes','Measured 4096x4096-byte and 256x65536-byte cases. Both count and byte caps apply.'],
      ['spool disk allowance','83,886,080 bytes','Choice; measured 32.125MiB disk delta times two is 64.25MiB; round up to 80MiB. Shared 128MiB database cap also applies.'],
      ['spool items','4,096','Measured full item-count case.'],
      ['spool per item','65,536 bytes','Measured maximum-size case reaches payload cap at 256 items.'],
      ['recovery database','134,217,728 bytes','Choice; measured recovered history and spool cases. Larger file refuses readiness with identical retained data hash.'],
      ['recovery historical records','8,192','Measured full history and post-replay count. 8193-record refusal retains file bytes.'],
      ['connections','16','Derived later implementation cap, 1MiB maximum raw input frames. Prototype serves serially, not a 16-connection scheduler.'],
      ['queued items/encoded bytes','64 / 4,194,304 bytes','Derived choice. 64x64KiB. Five simultaneous representations allocate/touch 20MiB in every authoritative sample.'],
      ['active persistence','1','Measured/injected serialized owner; pending work retains claim after caller return.'],
      ['launch slots','1','Original held claim charges pending spawn; 32 retries cannot start another relay.'],
      ['relay descriptors','32','Choice; measured instrumented FD high-water 12 includes sampling overhead and temporary admission descriptors. Margin for later bounded transport wiring.'],
    ]
    record={'status':'NEEDS_CONTEXT','scope':'ACT-6 Task4 Step A only; B-F not started','macos_targeted_cases':'All executed targeted cases passed. No demonstrated mechanism counterexample.','profile_approved':False,'profile':profile,'library_comparison':'Actual pinned bbolt tested. Custom append/replay comparison is analytical only, not a benchmark; no custom store was built. Its extra transaction/replay/privacy-compaction correctness work is not justified by measured library failure.','remaining_evidence_limits':['Linux unavailable; no Linux simulation.','Fault barriers and SIGKILL prove deterministic contract/crash behavior, not actual hung filesystem or power loss.','Cold process with warm OS caches, not reboot/cold physical storage.','Spool fill/replay is a bounded transaction batch; per-item latency must not be inferred from batch latency.','Future B-F must wire and enforce the approved profile in the actual wire/identity/privacy/admission contracts. No public configuration or runtime feature added.'],'previous_data':'All initial-report data retained. Earlier revision-2 datasets retained. v2-123558 and v2-resources-123623 overlapped load generators and are excluded from authoritative normal/load comparison. v2-123353 contains correct over-profile refusals from seed rewrite growth; method note retained.','sources':{'process_cases':str(HERE/'proof_driver.py')+':140','stalls':str(HERE/'proof_driver.py')+':199','control':str(HERE/'proof_driver.py')+':264','on_off_fences':str(HERE/'proof_driver.py')+':296','repeated_crashes':str(HERE/'proof_driver.py')+':320','forged_descriptors':str(HERE/'proof_boundaries.py')+':16','stale_socket_crashes':str(HERE/'proof_boundaries.py')+':80','transaction_crashes':str(HERE/'transaction_cases.py')+':61'},'cleanup':'All direct experiment children waited; orphan disappearance confirmed after OS reaping; load workers terminated and waited; native helper complete.','pending_commits':'No staging, commit, push, PR, tracker or documentation writes.'}
    (OUT/'v2-assessment.json').write_text(json.dumps(record,indent=2))
    for file in ('proof-relay','v2-transaction/fault-relay','v2-transaction/inspect'):
        path=OUT/file
        if path.exists():
            record.setdefault('binary_sha256',{})[file]=hashlib.sha256(path.read_bytes()).hexdigest()
    (OUT/'v2-assessment.json').write_text(json.dumps(record,indent=2))
    print(json.dumps({'peak_rss':peak,'pooled_main':report['main']['pooled'],'pooled_spool':report['spool']['pooled']},indent=2))


if __name__=='__main__':main()
