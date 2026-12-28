"""App switches: report-save (morning-report#49) is the only one, off by default. polymarket-cards (morning-report#22) and x-cards (morning-report#34) are always on;
reports carry no switch state, and stored values of gone
switches are cleared at start.
Run: python3 tests/switches_test.py (stdlib only)."""
import json
import os
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
data = Path(tempfile.mkdtemp(prefix='mr-switches-'))
os.environ.update(REPORTS_DIR=str(HERE / 'fixtures'), DATA_DIR=str(data))
os.environ.pop('WIZARD_SWITCHES_DIR', None)
sys.path.insert(0, str(HERE.parent / 'app'))
import server  # noqa: E402

doc = server.switches_doc()
assert doc['contract'] == 'wizard.app-switches/1', doc
assert [(s['id'], s['on'], s['default'], s['reason']) for s in doc['switches']] == [('report-save', False, False, 'preference')], doc
assert server.switch_on('polymarket-cards') is False
assert server.switch_on('x-cards') is False
assert 'switches' not in server.get_report(), server.get_report().keys()

f = data / 'switches.json'
f.write_text(json.dumps({'polymarket-cards': True, 'x-cards': True, 'report-save': True}))
server.prune_switches()
assert json.loads(f.read_text()) == {'report-save': True}, f.read_text()
server.prune_switches()  # nothing to change: no error
assert server.switch_on('report-save') is True

print('switches: ok')
