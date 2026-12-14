import os
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from capacity import plan, reclaim, rotate_backups, verified_backups

class Retention(unittest.TestCase):
    def test_links_and_protected_releases(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory)
            releases=root/'releases'
            releases.mkdir()
            for name in ('active','old','bound','candidate'):
                (releases/name).mkdir()
            (root/'current').symlink_to(releases/'active')
            a=releases/'active'/'dependency'
            a.write_bytes(b'a'*8192)
            dated=[root/('pre-'+str(i)) for i in range(3)]
            for i, folder in enumerate(dated):
                folder.mkdir()
                disk=folder/'backup.sqlite'
                disk.write_text('fixture')
                os.utime(disk,(10+i,10+i))
                (folder/'settings').touch()
                (folder/'result').write_text('RESTORE PASS\n')
            (dated[2]/'previous').write_text(str(releases/'bound'))
            b=releases/'candidate'/'dependency'
            os.link(a,b)
            c=releases/'candidate'/'unique'
            c.write_bytes(b'c'*4096)
            db=root/'active.sqlite'
            db.touch()
            report=plan(root,releases/'old',db)
            self.assertEqual(report['releaseCandidates'],['candidate'])
            self.assertEqual(report['releaseReclaimBytes'],c.stat().st_blocks*512)
            self.assertEqual(report['keepBackups'],['pre-2','pre-1'])
            self.assertEqual(report['backupCandidates'],['pre-0'])
            self.assertEqual(reclaim([releases/'active',releases/'candidate']),(a.stat().st_blocks+c.stat().st_blocks)*512)
            (dated[2]/'result').write_text('partial')
            self.assertEqual(verified_backups(root),[dated[1],dated[0]])

    def test_removal_requires_two_checksum_verified_backups(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory)
            for i in range(3):
                path=root/f'pre-{i}'
                path.mkdir(mode=0o700)
                data=f'backup-{i}'.encode()
                digest=hashlib.sha256(data).hexdigest()
                for name,contents in {'backup.sqlite':data,'result':b'RESTORE PASS\n','settings':b'',
                    'backup.sha256':f'{digest}  backup.sqlite\n'.encode(),
                    'verified.json':json.dumps(dict(sha256=digest,bytes=len(data),restoreTest=True)).encode()}.items():
                    f=path/name
                    f.write_bytes(contents)
                    f.chmod(0o600)
                    os.utime(f,(10+i,10+i))
            with self.assertRaises(ValueError):
                rotate_backups(root,['pre-1'])
            (root/'pre-2'/'backup.sqlite').write_bytes(b'damaged')
            os.utime(root/'pre-2'/'backup.sqlite',(12,12))
            with self.assertRaises(ValueError):
                rotate_backups(root,['pre-0'])
            self.assertTrue((root/'pre-0').exists())
            (root/'pre-2'/'backup.sqlite').write_bytes(b'backup-2')
            rotate_backups(root,['pre-0'])
            self.assertEqual(sorted(p.name for p in root.iterdir()),['pre-1','pre-2'])

if __name__=='__main__':
    unittest.main()
