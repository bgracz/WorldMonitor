"""Create a private SQLite snapshot and a verified compressed rollback copy.

Run inside a fresh pre-v0311-rollout-* directory, in a resource-limited unit.
The full-size restore is owned by this run and reused for candidate acceptance.
"""
import gzip
import hashlib
import json
import os
import shutil
import sqlite3
import time
from pathlib import Path

MIB = 1024**2
RESERVE = 1500 * MIB
GROWTH = 128 * MIB
CHUNK = MIB
ROOT = Path('/opt/globalpulse')
SOURCE = Path('/var/lib/globalpulse/globalpulse.sqlite')


def space(directory, required):
    free = shutil.disk_usage(directory).free
    if free < required:
        raise RuntimeError(f'Free bytes {free}, required {required}')
    return free


def digest(reader):
    sha = hashlib.sha256()
    for block in iter(lambda: reader.read(CHUNK), b''):
        sha.update(block)
    return sha.hexdigest()


def snapshot(directory):
    raw = directory / 'restore' / 'globalpulse.sqlite'
    raw.parent.mkdir(mode=0o700)
    original = sqlite3.connect(f'{SOURCE.as_uri()}?mode=ro', uri=True, timeout=5)
    destination = sqlite3.connect(raw, timeout=5)
    try:
        # Keep the application WAL bounded. SQLite snapshots each backup step.
        def progress(status, remaining, total):
            space(directory, RESERVE + GROWTH + remaining * page)
            if time.monotonic() > deadline:
                raise TimeoutError('Snapshot deadline')
        page = original.execute('PRAGMA page_size').fetchone()[0]
        deadline = time.monotonic() + 1200
        original.backup(destination, pages=256, progress=progress, sleep=0.1)
    finally:
        destination.close()
        original.close()
    print('SQLITE SNAPSHOT', raw.stat().st_size, flush=True)
    return raw


def main():
    directory = Path.cwd().resolve()
    if directory.parent != ROOT or not directory.name.startswith('pre-v0311-rollout-'):
        raise RuntimeError('Expected isolated rollout directory')
    if directory.stat().st_mode & 0o077:
        raise RuntimeError('Rollout directory must be private')
    os.umask(0o077)
    production = (ROOT / 'current').resolve(strict=True)
    before = space(directory, RESERVE + GROWTH + SOURCE.stat().st_size + 32 * MIB)
    raw = snapshot(directory)
    with sqlite3.connect(f'{raw.as_uri()}?mode=ro', uri=True) as db:
        db.execute('PRAGMA cache_size=-8192')
        result = db.execute('PRAGMA quick_check').fetchall()
        if result != [('ok',)]:
            raise RuntimeError('SQLite quick_check failed')
    print('SQLITE QUICK CHECK PASS', flush=True)
    sha = hashlib.sha256()
    temporary = directory / 'backup.sqlite.gz.part'
    final = directory / 'backup.sqlite.gz'
    with raw.open('rb') as src, temporary.open('xb') as packed:
        with gzip.GzipFile(fileobj=packed, mode='wb', compresslevel=1, mtime=0) as writer:
            for index, block in enumerate(iter(lambda: src.read(CHUNK), b'')):
                if index % 8 == 0:
                    space(directory, RESERVE + GROWTH + 8 * MIB)
                sha.update(block)
                writer.write(block)
        packed.flush()
        os.fsync(packed.fileno())
    with gzip.open(temporary, 'rb') as restored:
        if digest(restored) != sha.hexdigest():
            raise RuntimeError('Decompressed snapshot differs')
    with temporary.open('rb') as packed:
        packed_sha = digest(packed)
    temporary.rename(final)
    os.chmod(raw, 0o600)
    with (directory / 'backup.sha256').open('x') as output:
        output.write(f'{packed_sha}  {final.name}\n')
    manifest = {
        'kind': 'production-rollback', 'created': int(time.time()),
        'source': str(production), 'snapshotBytes': raw.stat().st_size,
        'compressedBytes': final.stat().st_size, 'sqliteSHA256': sha.hexdigest(),
        'sha256': packed_sha, 'decompressionVerified': True,
        'quickCheck': True, 'freeBefore': before, 'freeAfter': space(directory, RESERVE + GROWTH),
    }
    with (directory / 'verified-compressed.json').open('x') as output:
        json.dump(manifest, output, indent=2)
    print(json.dumps(manifest), flush=True)


if __name__ == '__main__':
    main()
