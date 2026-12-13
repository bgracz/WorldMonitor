import sqlite3 as s,os,secrets,json,subprocess,time,urllib.request,urllib.error,shutil
# Run only inside a new private backup directory under PrivateNetwork=yes.
if not __debug__: raise RuntimeError("Run without -O")
os.umask(0o077)
assert not any(os.path.exists(f) for f in ('backup.sqlite','dummy','restore'))
def check(db):
 db.execute('pragma cache_size=-8192')
 for p in ['quick_check','integrity_check','foreign_key_check']:
  assert db.execute('pragma '+p).fetchone()==(None if p=='foreign_key_check' else ('ok',)),p
  print(p,'ok')
def snapshot(db):
 tables=['intel_premium_calls','kg_state','dx_jobs','kg_inbox','intel_document','intel_alerts','kg_entities','kg_observations','kg_evidence','kg_relations','kg_relation_evidence','events']
 state={t:db.execute('select count(*) from '+t).fetchone()[0] for t in tables}
 state['ledger']=db.execute('select sum(cost) from intel_premium_calls').fetchone()[0]
 print(state)
 return state,[db.execute('select * from '+t+' order by rowid').fetchall() for t in tables[:3]]
size=os.stat('/var/lib/globalpulse/globalpulse.sqlite').st_size
assert shutil.disk_usage('.').free>2*size+1536*2**20
a=s.connect('file:/var/lib/globalpulse/globalpulse.sqlite?mode=ro',uri=True)
b=s.connect('backup.sqlite')
a.backup(b,pages=512)
a.close()
print('backup')
check(b)
print(b.execute('select name,sum(pgsize) from dbstat group by name order by 2 desc limit 25').fetchall())
base=snapshot(b)
os.mkdir('restore',0o700)
r=s.connect('restore/globalpulse.sqlite')
b.backup(r)
b.close()
check(r)
assert base==snapshot(r)
r.close()
json.dump(dict(salt=secrets.token_hex(16),hash=secrets.token_hex(64)),open('dummy','w'))
env=dict(GP_PORT='18793',GP_ORIGIN='http://127.0.0.1:18793',GP_CREDENTIAL=os.path.abspath('dummy'),GP_DATA=os.path.abspath('restore'),GP_PAUSE_INTELLIGENCE='1',GP_PAUSE_SOURCES='1',GP_PAUSE_KNOWLEDGE='1',PATH=os.environ['PATH'])
p=subprocess.Popen(['node','server/index.mjs'],cwd=os.environ.get('RELEASE','../current'),env=env)
try:
 for i in range(60):
  time.sleep(.5)
  if p.poll()!=None: raise Exception('exit')
  try:urllib.request.urlopen('http://127.0.0.1:18793/api/data',timeout=2)
  except urllib.error.HTTPError as ex:
   assert ex.code==401
   print('boot 401');break
  except OSError:continue
 else:raise Exception('timeout')
finally:
 if p.poll()==None:p.terminate()
 p.wait(15)
r=s.connect('restore/globalpulse.sqlite')
assert base==snapshot(r)
r.close()
print('RESTORE PASS')
