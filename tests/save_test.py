"""report_save (morning-report#49): offered to every owner; saving, replacing, drafts and what it refuses.
Run: python3 tests/save_test.py (stdlib only)."""
import base64
import datetime
import http.client
import json
import os
import sys
import tempfile
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
tmp = Path(tempfile.mkdtemp(prefix='mr-save-'))
reports, data = tmp / 'reports', tmp / 'data'
reports.mkdir()
data.mkdir()
PORT = 18872
os.environ.update(REPORTS_DIR=str(reports), DATA_DIR=str(data), PORT=str(PORT))
os.environ.pop('WIZARD_SWITCHES_DIR', None)
sys.path.insert(0, str(HERE.parent / 'app'))
import server  # noqa: E402

srv = ThreadingHTTPServer(('127.0.0.1', PORT), server.Handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()

PDF = b'%PDF-1.4\n' + os.urandom(300_000) + b'\n%%EOF\n'
PDF2 = b'%PDF-1.4\nsecond\n%%EOF\n'
b64 = lambda b: base64.b64encode(b).decode()  # noqa: E731


def rpc(method, params=None):
    c = http.client.HTTPConnection('127.0.0.1', PORT, timeout=10)
    c.request('POST', '/mcp', json.dumps({'jsonrpc': '2.0', 'id': 1, 'method': method, 'params': params or {}}),
              {'Content-Type': 'application/json'})
    r = c.getresponse()
    return r.status, json.loads(r.read())


def save(**args):
    s, b = rpc('tools/call', {'name': 'report_save', 'arguments': args})
    assert s == 200, (s, b)
    return b['result']


def ok(**args):
    r = save(**args)
    assert not r['isError'], r
    return r['structuredContent']


def refused(words, **args):
    before = {p.name: p.read_bytes() for p in reports.iterdir()}
    r = save(**args)
    assert r['isError'] and words in r['content'][0]['text'], (words, r)
    assert {p.name: p.read_bytes() for p in reports.iterdir()} == before, 'a refused save changed the folder'


def names():
    return sorted(p.name for p in reports.iterdir())


def tool_names():
    return [t['name'] for t in rpc('tools/list')[1]['result']['tools']]


# Always on: offered with no switch, also where the old report-save switch was stored as off.
(data / 'switches.json').write_text('{"report-save": false}')
assert tool_names() == ['reports_list', 'report_read', 'report_day', 'report_save']
assert server.switches_doc()['switches'] == []
server.prune_switches()
assert (data / 'switches.json').read_text() == '{}'
assert tool_names() == ['reports_list', 'report_read', 'report_day', 'report_save']

# A new day: both files, readable back byte for byte, and in the returned list.
v = ok(date='2026-01-05', markdown='# Draft é\n', pdf_base64=b64(PDF), final=False)
link = v['saved'].pop('link')  # wizard-os#2017: item_links_test.py
assert v['saved'] == {'date': '2026-01-05', 'markdown': True, 'pdf': True, 'final': False, 'replaced': False,
                      'pdf_from_earlier_save': False}, v
assert v['reports'] == [{'date': '2026-01-05', 'markdown': True, 'pdf': True, 'link': link}] and v['total'] == 1
assert names() == ['morning-report-2026-01-05-mobile.pdf', 'morning-report-2026-01-05.md']
assert (reports / names()[0]).read_bytes() == PDF
assert server.get_report('2026-01-05')['markdown'] == '# Draft é\n'

# The final replaces the draft; a late draft no longer does; final again does.
v = ok(date='2026-01-05', markdown='# Final', final=True)
assert v['saved']['replaced'] and v['saved']['final'] and v['saved']['pdf_from_earlier_save'], v
refused('already final', date='2026-01-05', markdown='# Late draft', final=False)
v = ok(date='2026-01-05', markdown='# Final 2', pdf_base64='\n'.join([b64(PDF2)[:8], b64(PDF2)[8:]]), final=True)
assert not v['saved']['pdf_from_earlier_save'] and (reports / names()[0]).read_bytes() == PDF2
assert ok(date='2026-01-05', pdf_base64=b64(PDF))['saved']['final'] is True  # the PDF alone keeps the state

# An edition another job wrote keeps its names, and its own note says whether it is final.
note = '# Host\n<!-- mr:edition {"format":"wizard.report-section/1","stage":"%s"} -->\n'
(reports / 'oscar-briefing-2026-01-06.md').write_text(note % 'final')
(reports / 'oscar-briefing-2026-01-06-mobile.pdf').write_bytes(PDF)
refused('already final', date='2026-01-06', markdown=note % 'draft')
ok(date='2026-01-06', markdown='# Mine', pdf_base64=b64(PDF2))
assert [n for n in names() if '2026-01-06' in n] == ['oscar-briefing-2026-01-06-mobile.pdf', 'oscar-briefing-2026-01-06.md']
assert (reports / 'oscar-briefing-2026-01-06-mobile.pdf').read_bytes() == PDF2
(reports / 'oscar-briefing-2026-01-06.md').write_text(note % 'draft')  # rewritten outside the app: its note counts
assert ok(date='2026-01-06', markdown=note % 'draft')['saved']['final'] is False

# Refused, and nothing changes.
later = (datetime.datetime.now(datetime.timezone.utc).date() + datetime.timedelta(days=3)).isoformat()
D = '2026-01-07'
refused('real day', date='2026-02-30', markdown='x')
refused('real day', date='../../etc-2026-01-07', markdown='x')
refused('real day', markdown='x')
refused('in the future', date=later, markdown='x')
refused('Send markdown', date=D)
refused('markdown must be', date=D, markdown='  ')
refused('send markdown too', date=D, pdf_base64=b64(PDF2))
refused('not valid base64', date=D, markdown='x', pdf_base64='@@@')
refused('not a PDF', date=D, markdown='x', pdf_base64=b64(b'hello'))
refused('cut off', date='2026-01-05', markdown='x', pdf_base64=b64(PDF[:200_001]), final=True)
refused('true or false', date=D, markdown='x', final='yes')
refused('Unknown field', date=D, markdown='x', path='/etc/passwd')

# A symlink in the folder is replaced, never written through.
victim = tmp / 'victim'
victim.write_text('untouched')
(reports / f'morning-report-{D}.md').symlink_to(victim)
ok(date=D, markdown='# Real')
assert victim.read_text() == 'untouched' and not (reports / f'morning-report-{D}.md').is_symlink()

# A folder it can't write: a clear error and no leftovers.
if os.geteuid() != 0:
    reports.chmod(0o555)
    refused('Could not write', date='2026-01-08', markdown='x')
    reports.chmod(0o755)

# Many saves of one day at once, with readers: always one whole edition.
bodies = [f'# {i}\n' + str(i) * 50_000 for i in range(8)]
seen, stop = set(), threading.Event()


def read():
    while not stop.is_set():
        seen.add(server.get_report('2026-01-09')['markdown'])


ok(date='2026-01-09', markdown=bodies[0])
reader = threading.Thread(target=read)
reader.start()
ts = [threading.Thread(target=ok, kwargs={'date': '2026-01-09', 'markdown': b}) for b in bodies]
[t.start() for t in ts]
[t.join() for t in ts]
stop.set()
reader.join()
assert seen <= set(bodies), 'a reader saw a half-written edition'
assert not [n for n in names() if n.startswith('.')], names()

srv.shutdown()
print('save: ok')
