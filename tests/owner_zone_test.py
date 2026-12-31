"""The owner's time zone (wizard-os#1948): report_day, and a Generated line written for another city.
Run: python3 tests/owner_zone_test.py (stdlib only)."""
import datetime
import json
import os
import sys
import tempfile
from pathlib import Path
from zoneinfo import ZoneInfo

tmp = Path(tempfile.mkdtemp(prefix='mr-zone-'))
(tmp / 'reports').mkdir()
clock = tmp / 'wizard' / 'owner-clock.json'
clock.parent.mkdir()
os.environ.update(REPORTS_DIR=str(tmp / 'reports'), DATA_DIR=str(tmp / 'data'), WIZARD_GRANTS_FILE=str(clock.parent / 'grants.json'))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'app'))
import server  # noqa: E402

(tmp / 'data').mkdir()
AT = datetime.datetime(2026, 12, 30, 23, 1, tzinfo=datetime.timezone.utc)   # 06:01 on the 31st in Bangkok, 18:01 on the 30th in New York


class Clock(datetime.datetime):
    @classmethod
    def now(cls, tz=None):
        return AT.astimezone(tz)


server.datetime.datetime = Clock


def zone(name):
    clock.write_text(json.dumps({'schema': 'wizard.owner-clock/1', 'time_zone': name}))


def save(line, day='2026-12-30'):
    out = server.save_report({'date': day, 'markdown': f'# Report\n\n{line}\n\n06:01 Bangkok in the text stays.\n'})
    text = server.get_report(day)['markdown']
    assert text.endswith('06:01 Bangkok in the text stays.\n')
    return text.splitlines()[2], out.get('notes', [])


OLD = '_Generated 06:01 Bangkok_'
assert server.report_day()['time_zone'] == 'UTC' and server.report_day()['chosen'] is False
assert save(OLD) == (OLD, []), 'a box without an owner zone keeps what the report says'

zone('America/New_York')
day = server.report_day()
assert day == {'date': '2026-12-30', 'time': '18:01', 'weekday': 'Wednesday', 'time_zone': 'America/New_York', 'chosen': True,
               'generated_line': '_Generated 18:01 New York_'}, day
line, notes = save(OLD)
assert line == '_Generated 18:01 New York_' and 'report_day' in notes[0], (line, notes)
assert save('_Generated 06:02 Bangkok \u00b7 final 07:52_')[0] == '_Generated 18:02 New York \u00b7 final 19:52_'
assert save('_Generated 06:02 Asia/Bangkok \u00b7 draft_')[0] == '_Generated 18:02 New York \u00b7 draft_'
for same in ('_Generated 18:01 New York_', '_Generated 18:01 Miami_', '_Generated 99:99 New York_', 'Generated 06:01 Bangkok'):
    assert save(same) == (same, []), same
assert save('_Generated 99:99 Bangkok_')[0] == '_Generated 99:99 New York_'
assert 'still 2026-12-30' in save('_Generated 18:01 New York_', '2026-12-31')[1][0]

zone('Asia/Bangkok')
assert server.report_day()['date'] == '2026-12-31'
assert save(OLD, '2026-12-31') == (OLD, [])
for bad in ('Not/AZone', '', 7):
    zone(bad)
    assert server.owner_zone() == '', bad
print('owner zone ok')
