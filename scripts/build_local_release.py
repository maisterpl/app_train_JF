"""Generate PWA icons and a content-derived cache version (standard library only)."""
import hashlib
import json
import re
import shutil
import struct
import zlib
from pathlib import Path

WEB = Path(__file__).resolve().parents[1] / 'web'
shutil.copyfile(WEB.parent / 'docs' / 'KATALOG_PROSTYCH_DAN.json', WEB / 'recipe-catalog.json')


def chunk(kind, data):
    return struct.pack('!I', len(data)) + kind + data + struct.pack('!I', zlib.crc32(kind + data))


def icon(size):
    # Same simple dumbbell geometry as icon.svg; keep it inside maskable safe area.
    boxes = [(152, 232, 360, 280), (120, 176, 160, 336), (168, 152, 208, 360),
             (304, 152, 344, 360), (352, 176, 392, 336)]
    raw = bytearray()
    for y in range(size):
        raw.append(0)
        for x in range(size):
            inside = any(a <= x * 512 / size < c and b <= y * 512 / size < d for a, b, c, d in boxes)
            raw.extend((213, 236, 180) if inside else (21, 59, 49))
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('!2I5B', size, size, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b''))


for size in (192, 512):
    (WEB / f'icon-{size}.png').write_bytes(icon(size))
worker = WEB / 'service-worker.js'
source = worker.read_text(encoding='utf-8')
release = json.loads((WEB / 'release.json').read_text(encoding='utf-8'))
history = json.loads((WEB / 'release-history.json').read_text(encoding='utf-8')).get('releases', [])
if (not history or history[-1].get('version') != release.get('version')
        or len({row.get('version') for row in history}) != len(history)
        or any(not isinstance(row.get('changes'), list) or not row['changes']
               or any(not isinstance(change, str) or not change.strip() for change in row['changes'])
               for row in history)):
    raise SystemExit('Uzupełnij historię wydań, unikalne wersje i opisy zmian w web/release-history.json.')
if (not isinstance(release.get('version'), str) or not release['version'].strip()
        or not isinstance(release.get('changes'), list) or not release['changes']
        or any(not isinstance(change, str) or not change.strip() for change in release['changes'])):
    raise SystemExit('Uzupełnij numer wersji i listę zmian w web/release.json.')
metadata_pattern = r'^const RELEASE_INFO = .*;$'
previous_metadata = re.search(metadata_pattern, source, flags=re.MULTILINE)
metadata = f'const RELEASE_INFO = {json.dumps(release, ensure_ascii=False)};'
neutral = re.sub(r"const RELEASE = '[^']*';", "const RELEASE = '';", source)
neutral = re.sub(metadata_pattern, lambda _: metadata, neutral, flags=re.MULTILINE)
digest = hashlib.sha256(neutral.encode())
for file in sorted(WEB.iterdir()):
    if file.is_file() and file != worker:
        digest.update(file.name.encode())
        digest.update(file.read_bytes())
version = digest.hexdigest()[:16]
output = re.sub(r"const RELEASE = '[^']*';", f"const RELEASE = '{version}';", neutral)
if source != output and previous_metadata:
    previous = json.loads(previous_metadata.group()[len('const RELEASE_INFO = '):-1])
    if previous and (release['version'] == previous['version'] or release['changes'] == previous['changes']):
        print('Pakiet się zmienił. Przed publikacją nadaj nowy numer i opisz aktualne zmiany w web/release.json.')
worker.write_text(output, encoding='utf-8')
print(f'Gotowy pakiet statyczny web/; wersja cache: {version}')
