"""wizard-os#2017: every item an agent tool returns carries a link that opens exactly that item in the app.
Run: python3 tests/item_links_test.py (stdlib only)"""
import os
import shutil
import sys
import tempfile
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

HERE = Path(__file__).resolve().parent
tmp = Path(tempfile.mkdtemp(prefix='mr-links-'))
(tmp / 'reports').mkdir()
for name in ('synthetic-2026-01-01.md', 'synthetic-2026-01-02.md'):
    shutil.copy(HERE / 'fixtures' / name, tmp / 'reports' / name)
(tmp / 'reports' / 'synthetic-2026-01-03.pdf').write_bytes(b'%PDF-1.4')
os.environ.update(REPORTS_DIR=str(tmp / 'reports'), DATA_DIR=str(tmp / 'data'))
sys.path.insert(0, str(HERE.parent / 'app'))
import server  # noqa: E402


def place(link, app):
    """The place in the app a link names, as the shell hands it to the page."""
    u = urlsplit(link)
    q = parse_qs(u.query)
    assert u.path == '/wizard-os-home/' and q['open'] == [app], link
    assert not set(q['page'][0]) & set(' \\'), 'the shell refuses a place with a space: ' + link
    return q['page'][0]


def tool(name, **args):
    return server.rpc({'id': 1, 'method': 'tools/call', 'params': {'name': name, 'arguments': args}})['result']['structuredContent']


rows = {r['date']: r for r in tool('reports_list')['reports']}
assert place(rows['2026-01-01']['link'], 'morning-report') == '#date=2026-01-01'
assert 'link' not in rows['2026-01-03'], 'a PDF-only date has no page to open'
assert tool('report_read', date='2026-01-01')['link'] == rows['2026-01-01']['link']
saved = tool('report_save', date='2026-01-04', markdown='# Hello')
assert place(saved['saved']['link'], 'morning-report') == '#date=2026-01-04'
assert {r['date']: r.get('link') for r in saved['reports']}['2026-01-01'] == rows['2026-01-01']['link']
assert 'link' not in server.get_report('2026-01-01'), "the app's own API is unchanged"
print('ok item links')
