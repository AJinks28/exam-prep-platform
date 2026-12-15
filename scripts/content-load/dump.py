import sys, zipfile, json, re
import xml.etree.ElementTree as ET
NS='{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
def col(ref):
    m=re.match(r'[A-Z]+',ref).group(0); n=0
    for ch in m: n=n*26+ord(ch)-64
    return n-1
def rows(z,name):
    with z.open(name) as f:
        for ev,el in ET.iterparse(f):
            if el.tag==NS+'row':
                r={}
                for c in el.findall(NS+'c'):
                    t=c.get('t'); v=None
                    if t=='inlineStr':
                        v=''.join(x.text or '' for x in c.iter(NS+'t'))
                    else:
                        ve=c.find(NS+'v'); v=ve.text if ve is not None else None
                        if t=='s': v='<<SHARED:'+str(v)+'>>'
                    if v is not None: r[col(c.get('r'))]=v
                yield int(el.get('r')), r
                el.clear()
src,outdir=sys.argv[1],sys.argv[2]
z=zipfile.ZipFile(src)
for i in (1,2,3):
    with open(f'{outdir}/sheet{i}.jsonl','w') as o:
        n=0
        for rn,r in rows(z,f'xl/worksheets/sheet{i}.xml'):
            o.write(json.dumps([rn,r],ensure_ascii=False)+'\n'); n+=1
    print('sheet',i,'rows',n)
