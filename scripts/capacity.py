"""Deployment space check and backup/release retention. Dry run by default."""
import argparse
from collections import Counter
import hashlib
import json
import os
from pathlib import Path
import shutil
import stat
import time

MIB = 1024**2

def reclaim(paths):
    counts, stats = Counter(), {}
    for path in paths:
        for directory, dirs, names in os.walk(path, followlinks=False):
            for name in names:
                entry = Path(directory) / name
                info = entry.lstat()
                if not stat.S_ISREG(info.st_mode):
                    continue
                identity = (info.st_dev, info.st_ino)
                counts[identity] += 1
                stats[identity] = info
    return sum(s.st_blocks * 512 for key, s in stats.items() if s.st_nlink == counts[key])

def verified_backups(root):
    backups = [p for p in root.glob('pre-*') if p.is_dir() and not p.is_symlink()]
    verified = [p for p in backups if (p/'result').is_file() and
                (p/'result').read_text().rstrip().endswith('RESTORE PASS') and
                (p/'backup.sqlite').is_file() and (p/'settings').is_file()]
    # Old reports also preserve an immutable copy time on the actual SQLite file.
    return sorted(verified, key=lambda p: (p/'backup.sqlite').stat().st_mtime, reverse=True)

def verify_digest(path):
    database = path/'backup.sqlite'
    for entry in (path, database, path/'verified.json', path/'backup.sha256', path/'settings'):
        info = entry.lstat()
        if entry.is_symlink() or info.st_uid != os.geteuid() or info.st_mode & 0o077:
            raise ValueError(f'Unsafe backup permissions: {entry.name}')
    manifest = json.loads((path/'verified.json').read_text())
    with database.open('rb') as original:
        digest = hashlib.sha256()
        for chunk in iter(lambda: original.read(MIB), b''):
            digest.update(chunk)
    if (manifest.get('restoreTest') is not True or manifest.get('bytes') != database.stat().st_size
        or manifest.get('sha256') != digest.hexdigest()
        or (path/'backup.sha256').read_text().strip() != digest.hexdigest()+'  backup.sqlite'):
        raise ValueError(f'Backup verification failed: {path.name}')

def rotate_backups(root, approved):
    backups = verified_backups(root)
    protected, candidates = backups[:2], {p.name:p for p in backups[2:]}
    if len(protected) != 2 or set(approved) - candidates.keys():
        raise ValueError('Two newer verified backups and an approved backup name are required')
    for keep in protected:
        verify_digest(keep)
    for name in set(approved):
        candidate = candidates[name]
        if (candidate.stat().st_mode & 0o077 or candidate.stat().st_uid != os.geteuid()
            or any((candidate/scratch).exists() for scratch in ('restore','dummy'))):
            raise ValueError(f'Backup directory still in use or unsafe: {name}')
    for name in sorted(set(approved)):
        shutil.rmtree(candidates[name])

def backup_inventory(root, bindings, active):
    """Report retained backups. Matching manifests are hints for manual verification."""
    inventory = []
    now = time.time()
    for path in sorted(root.glob('pre-*')):
        if path.is_symlink() or not path.is_dir():
            continue
        for layout, metadata in (('backup.sqlite','verified.json'), ('backup.sqlite.gz','verified-compressed.json')):
            database = path/layout
            if database.is_symlink() or not database.is_file():
                continue
            try:
                manifest = json.loads((path/metadata).read_text())
            except (OSError, ValueError):
                manifest = {}
            info = database.stat()
            digest = manifest.get('sqliteSHA256') if layout.endswith('.gz') else manifest.get('sha256')
            inventory.append(dict(name=path.name, file=layout, kind=manifest.get('kind','production'),
                created=int(info.st_mtime), ageDays=round(max(0,now-info.st_mtime)/86400,1),
                bytes=info.st_size, allocatedBytes=info.st_blocks*512, manifestDigest=digest,
                previous=bindings.get(path.name), previousIsActive=bindings.get(path.name)==active,
                scratch=(path/'restore').exists()))
    duplicates = Counter(item['manifestDigest'] for item in inventory if item['manifestDigest'])
    for item in inventory:
        item['manifestDuplicate']=duplicates[item['manifestDigest']]>1
    return inventory


def plan(root, previous, db, keep=(), target_mib=3072):
    releases = (root/'releases').resolve()
    reasons = {(root/'current').resolve(strict=True): ['aktywny'], previous: ['poprzedni']}
    if (root/'current').resolve(strict=True) == previous:
        reasons[previous] = ['aktywny', 'poprzedni']
    bindings = {}
    for backup in sorted(root.glob('pre-*')):
        for name in ('previous','release'):
            binding = backup/name
            if binding.is_file():
                dest = Path(binding.read_text().strip())
                if dest.is_absolute() and dest.parent == releases:
                    dest = dest.resolve()
                    bindings[backup.name] = dest.name
                    reasons.setdefault(dest, []).append(backup.name)
    for path in keep:
        reasons.setdefault(path, []).append('punkt odtworzenia')
    if any(path.parent != releases for path in reasons):
        raise SystemExit('Invalid release location')
    candidates = [p for p in sorted(releases.iterdir()) if p.is_dir() and not p.is_symlink() and p not in reasons]
    backups = verified_backups(root)
    size = db.stat().st_size
    wal = db.with_name(db.name+'-wal')
    amount = size+(wal.stat().st_size if wal.exists() else 0)
    free = shutil.disk_usage(root).free
    required = 2*amount+1536*MIB
    operational = sum(p.stat().st_size for p in db.parent.rglob('*') if p.is_file())
    target = target_mib*MIB
    target_required = max(0,target-operational)+2*target+1536*MIB
    return dict(freeMiB=free//MIB,requiredMiB=(required+MIB-1)//MIB,admitted=free>required,
        operationalBytes=operational,targetOperationalMiB=target_mib,
        targetRequiredFreeMiB=(target_required+MIB-1)//MIB,
        targetAdditionalMiB=max(0,(target_required-free+MIB-1)//MIB),targetAdmitted=free>target_required,
        keepBackups=[p.name for p in backups[:2]],backupCandidates=[p.name for p in backups[2:]],
        backupReclaimBytes=reclaim(backups[2:]),rollbackBindings=bindings,backupInventory=backup_inventory(root,bindings,(root/'current').resolve().name),
        protected={p.name:v for p,v in sorted(reasons.items())},releaseCandidates=[p.name for p in candidates],
        releaseReclaimBytes=reclaim(candidates))

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('previous',type=Path)
    parser.add_argument('--keep',type=Path,action='append',default=[])
    parser.add_argument('--target-mib',type=int,choices=(2048,3072),default=3072)
    parser.add_argument('--remove-backup',action='append',default=[],metavar='NAME',
                        help='Apply an administrator-approved removal of a named older deployment backup')
    args=parser.parse_args()
    result=plan(Path('/opt/globalpulse'),args.previous.resolve(strict=True),
                Path('/var/lib/globalpulse/globalpulse.sqlite'),[p.resolve(strict=True) for p in args.keep],args.target_mib)
    print(json.dumps(result,ensure_ascii=False,indent=2))
    if args.remove_backup:
        rotate_backups(Path('/opt/globalpulse'),args.remove_backup)
        print('Removed approved backups:', ', '.join(args.remove_backup))
        return
    if not result['admitted']:
        raise SystemExit('Insufficient headroom for another backup, restore and staging')

if __name__ == '__main__':
    main()
