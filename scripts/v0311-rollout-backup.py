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
import sys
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


def rollout_directory():
    directory = Path.cwd().resolve()
    if directory.parent != ROOT or not directory.name.startswith('pre-v0311-rollout-'):
        raise RuntimeError('Expected isolated rollout directory')
    if directory.stat().st_mode & 0o077:
        raise RuntimeError('Rollout directory must be private')
    return directory


def main():
    directory = rollout_directory()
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


def cleanup_restore():
    directory = rollout_directory()
    manifest = json.loads((directory / 'verified-compressed.json').read_text())
    archive = directory / 'backup.sqlite.gz'
    with archive.open('rb') as packed:
        if manifest.get('decompressionVerified') is not True or digest(packed) != manifest['sha256']:
            raise RuntimeError('Unverified rollback backup')
    reports = {'catalog-acceptance.log': 'CATALOG AND RESTORE PASS',
               'http-acceptance.log': 'HTTP AND OLD RELEASE ROLLBACK PASS'}
    for name, result in reports.items():
        if result not in (directory / name).read_text().splitlines():
            raise RuntimeError('Acceptance is still incomplete')
    target = directory / 'restore'
    if target.is_symlink() or not target.is_dir():
        raise RuntimeError('Expected the owned restore directory')
    paths = sorted(target.iterdir())
    allowed = {'globalpulse.sqlite','globalpulse.sqlite-wal','globalpulse.sqlite-shm'}
    if not paths or any(p.name not in allowed or p.is_symlink() or not p.is_file() or p.stat().st_nlink != 1 for p in paths):
        raise RuntimeError('Unexpected restore contents')
    for fd in Path('/proc').glob('[0-9]*/fd/*'):
        try:
            if os.readlink(fd).startswith(str(target)+'/'):
                raise RuntimeError('The restore remains open')
        except (FileNotFoundError, PermissionError, ProcessLookupError):
            continue
    before = shutil.disk_usage(directory).free
    for path in paths:
        path.unlink()
    target.rmdir()
    credential = directory / 'test-login.json'
    if credential.is_file() and not credential.is_symlink():
        credential.unlink()
    print('RESTORE CLEANED',shutil.disk_usage(directory).free-before,flush=True)


if __name__ == '__main__':
    if sys.argv[1:] == ['--cleanup-restore']:
        cleanup_restore()
    elif len(sys.argv) == 1:
        main()
    else:
        raise SystemExit('Use no options or --cleanup-restore')

