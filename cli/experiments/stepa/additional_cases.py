"""Additional standalone control-path and process-failure checks."""
import json
import os
from pathlib import Path
import subprocess
import tempfile

import probe


def check():
    results = []
    with tempfile.TemporaryDirectory(dir=probe.HERE) as temp:
        work = Path(temp)
        path = work / 'private'
        probe.setup(path, True)
        for kind in ('missing', 'symlink', 'fifo', 'mode', 'corrupt', 'oversized'):
            bad = work / kind
            probe.setup(bad, True)
            state = bad / 'state'
            original = state.read_bytes()
            state.unlink()
            if kind == 'symlink':
                state.symlink_to(path / 'state')
            if kind == 'fifo':
                os.mkfifo(state, 0o600)
            if kind == 'mode':
                state.write_bytes(original)
                state.chmod(0o644)
            if kind == 'corrupt':
                state.write_bytes(b'invalid')
                state.chmod(0o600)
            if kind == 'oversized':
                state.write_bytes(b'x' * 129)
                state.chmod(0o600)
            try:
                held = probe.claim(bad)
            except (ValueError, OSError):
                results.append(kind + '_fail_closed')
            else:
                for fd in held:
                    os.close(fd)
                raise AssertionError(kind + ' permitted capture')
        with probe.managed(probe.start(path, work / 'die.db', 'hold')) as relay:
            assert probe.read_line(relay)['phase'] == 'adopted'
            assert not probe.contender(path)
            relay.kill()
            relay.wait(timeout=10)
        assert probe.contender(path)
        results.append('child_death_releases_final_reference')
        held = probe.claim(path)
        try:
            try:
                subprocess.Popen(['/nonexistent-act6-relay'], pass_fds=tuple(held))
            except FileNotFoundError:
                pass
            else:
                raise AssertionError('unexpected executable')
        finally:
            for fd in held:
                os.close(fd)
        assert probe.contender(path)
        results.append('spawn_failure_close_only_releases')
    return results


if __name__ == '__main__':
    (probe.EVIDENCE / 'additional-cases.json').write_text(json.dumps(check(), indent=2))
