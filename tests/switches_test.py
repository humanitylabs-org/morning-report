"""App switches: x-cards (morning-report#34) is the one switch, off by default, carried in every report response;
polymarket-cards is gone (always on since morning-report#22) and its stored value is cleared at start.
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
assert [s['id'] for s in doc['switches']] == ['x-cards'], doc
x = doc['switches'][0]
assert x['on'] is False and x['default'] is False, x
assert x['issues'] == ['humanitylabs-org/morning-report#34'], x
assert server.switch_on('polymarket-cards') is False
assert server.get_report()['switches'] == {'x-cards': False}

f = data / 'switches.json'
f.write_text(json.dumps({'polymarket-cards': True, 'x-cards': True}))
server.prune_switches()
assert json.loads(f.read_text()) == {'x-cards': True}, f.read_text()
server.prune_switches()  # nothing to change: no error
assert server.switch_on('x-cards') is True
assert server.get_report()['switches'] == {'x-cards': True}

print('switches: ok')
