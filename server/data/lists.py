"""Bounded stdin parser. Only organisation names and programme metadata leave the process."""
import csv, sys, json, hashlib, io, xml.etree.ElementTree as ET
def emit(code,name,program,raw,law='',date='',url=''):
    if not code.isdigit() or not name or not program: raise ValueError()
    print(json.dumps([code,name[:180],program[:250],hashlib.sha256(raw).hexdigest(),law[:150],date[:10],url[:400]]))
if sys.argv[1]=='OFAC':
    for r in csv.reader(io.TextIOWrapper(sys.stdin.buffer,encoding='latin1'),strict=True):
        if not r or r==['\x1a']: continue
        if len(r)!=12 or not r[0].isdigit(): raise ValueError()
        if r[2].strip()=='-0-': emit(r[0],r[1],r[3],json.dumps(r).encode())
else:
    class Safe:
        tail=b''
        def read(self,n):
            chunk=sys.stdin.buffer.read(n)
            buf=self.tail+chunk
            if b'\x00' in buf or b'<!' in buf: raise ValueError()
            self.tail=buf[-1:]
            return chunk
    for _,x in ET.iterparse(Safe()):
        if not x.tag.endswith('}sanctionEntity'): continue
        if x.find('{*}subjectType').get('code')=='enterprise':
            r=x.find('{*}regulation')
            emit(x.get('logicalId'),x.find('{*}nameAlias').get('wholeName'),r.get('programme'),ET.tostring(x),
                r.get('numberTitle',''),r.get('entryIntoForceDate',''),r.findtext('{*}publicationUrl',''))
        x.clear()
