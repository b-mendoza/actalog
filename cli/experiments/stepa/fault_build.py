"""Build a disposable instrumented copy of pinned bbolt for Step A only."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUTPUT = HERE / 'evidence' / 'v2-transaction'
MODULE = Path('/Users/b-mendoza/go/pkg/mod/go.etcd.io/bbolt@v1.4.3')

INSPECTOR = r'''package main
import (
 "crypto/sha256"
 "encoding/hex"
 "encoding/json"
 "os"
 bolt "go.etcd.io/bbolt"
)
func main() {
 db,err:=bolt.Open(os.Args[1],0600,&bolt.Options{ReadOnly:true})
 if err!=nil { panic(err) }
 result:=map[string]map[string]string{}
 err=db.View(func(tx *bolt.Tx) error {
  for _,name:=range []string{"events","retry","binding","issuance"} {
   values:=map[string]string{}
   bucket:=tx.Bucket([]byte(name))
   if bucket!=nil { if err:=bucket.ForEach(func(key,value []byte) error {
    sum:=sha256.Sum256(value);values[string(key)]=hex.EncodeToString(sum[:]);return nil
   });err!=nil{return err} }
   result[name]=values
  }
  for issue:=range tx.Check() { if issue!=nil{return issue} }
  return nil
 })
 if err!=nil { panic(err) }
 if err=db.Close();err!=nil{panic(err)}
 if err=json.NewEncoder(os.Stdout).Encode(result);err!=nil{panic(err)}
}
'''


def build():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    if (OUTPUT / 'build.json').exists():
        raise FileExistsError('refuse to overwrite transaction evidence')
    commands = []
    env = os.environ.copy()
    env['GOCACHE'] = '/tmp/act6-stepa-go-cache'
    with tempfile.TemporaryDirectory(prefix='.fault-build-', dir=HERE) as temp:
        work = Path(temp)
        library = work / 'bbolt'
        shutil.copytree(MODULE, library)
        source = library / 'tx.go'
        original = source.read_text()
        source.chmod(0o600)
        modified = original
        anchors = {
            '// gofail: var beforeSyncDataPages struct{}': 'sync-data',
            '// gofail: var beforeSyncMetaPage struct{}': 'sync-meta',
            '// gofail: var beforeWriteMetaError string': 'before-write-meta',
        }
        for anchor, stage in anchors.items():
            assert modified.count(anchor) == 1, anchor
            modified = modified.replace(anchor, anchor + '\n\tif StepAFault != nil { StepAFault("' + stage + '") }')
        # This barrier is after a real first data-page write, before the rest of
        # the dirty-page loop and before metadata publication.
        anchor = '// Update statistics.\n\t\t\ttx.stats.IncWrite(1)'
        assert modified.count(anchor) == 1
        modified = modified.replace(anchor, 'if StepAFault != nil { StepAFault("after-page-write") }\n\t\t\t' + anchor)
        modified += '\n// StepAFault is present only in the disposable instrumented module.\nvar StepAFault func(string)\n'
        source.write_text(modified)
        modfile = work / 'fault.mod'
        modfile.write_text((ROOT / 'go.mod').read_text() + '\nreplace go.etcd.io/bbolt => ' + str(library) + '\n')
        (work / 'fault.sum').write_text((ROOT / 'go.sum').read_text())
        inspector = work / 'inspect.go'
        inspector.write_text(INSPECTOR)
        (OUTPUT / 'inspector-source.txt').write_text(INSPECTOR)
        commands.append(['go', '-C', str(ROOT), 'build', '-modfile=' + str(modfile), '-tags=stepafault', '-o', str(OUTPUT / 'fault-relay'), './experiments/stepa'])
        commands.append(['go', '-C', str(ROOT), 'build', '-o', str(OUTPUT / 'inspect'), str(inspector)])
        for command in commands:
            result = subprocess.run(command, env=env, capture_output=True, text=True, timeout=90)
            if result.returncode:
                raise RuntimeError(result.stdout + result.stderr)
        record = {
            'module': 'go.etcd.io/bbolt v1.4.3', 'commands': commands,
            'original_tx_sha256': hashlib.sha256(original.encode()).hexdigest(),
            'patched_tx_sha256': hashlib.sha256(modified.encode()).hexdigest(),
            'anchors': anchors, 'additional_stage': 'after-page-write',
            'normal_sync_semantics': 'NoSync remains false. Callbacks only block at real commit boundaries.',
            'fault_binary_sha256': hashlib.sha256((OUTPUT / 'fault-relay').read_bytes()).hexdigest(),
            'temporary_module_removed_on_return': True,
        }
    (OUTPUT / 'build.json').write_text(json.dumps(record, indent=2))
    return OUTPUT / 'fault-relay'


if __name__ == '__main__':
    print(build())
