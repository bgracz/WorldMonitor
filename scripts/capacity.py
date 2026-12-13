"""Read-only deployment admission and rotation report. No pruning."""
from pathlib import Path
import shutil
import sys
import json

root = Path('/opt/globalpulse')
db = Path('/var/lib/globalpulse/globalpulse.sqlite')
current = (root/'current').resolve(strict=True)
previous = Path(sys.argv[1]).resolve(strict=True)
assert previous.parent == current.parent == root/'releases'
mib = 1024**2
used = sum(p.stat().st_size for p in db.parent.rglob('*') if p.is_file())
size = db.stat().st_size
free = shutil.disk_usage(root).free
backups = sorted(root.glob('pre-*'),key=lambda p:p.stat().st_mtime,reverse=True)
verified = [p for p in backups if (p/'result').is_file() and
            (p/'result').read_text().rstrip().endswith('RESTORE PASS') and
            (p/'backup.sqlite').exists() and (p/'settings').exists()]
print(json.dumps(dict(free=free//mib,operational=used//mib,requiredForBackupAndRestore=2*size//mib+1536,
 keep=[p.name for p in verified[:2]],reviewOnly=[p.name for p in backups if p not in verified[:2]],
 releasesForReview=[p.name for p in current.parent.iterdir() if p.is_dir() and p not in (current,previous)])))
if used>=1800*mib or free<2*size+1536*mib:
    raise SystemExit('Insufficient headroom for another backup, restore and staging')
