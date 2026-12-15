import sys, zipfile, re, json, glob, os
import xml.etree.ElementTree as ET
NS='{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
def col(ref):
    n=0
    for ch in re.match(r'[A-Z]+',ref).group(0): n=n*26+ord(ch)-64
    return n-1
def read(path):
    z=zipfile.ZipFile(path); names=z.namelist()
    shared=[]
    if 'xl/sharedStrings.xml' in names:
        for si in ET.parse(z.open('xl/sharedStrings.xml')).getroot().findall(NS+'si'):
            shared.append(''.join(t.text or '' for t in si.iter(NS+'t')))
    wb=ET.parse(z.open('xl/workbook.xml')).getroot()
    sheets=[s.get('name') for s in wb.iter(NS+'sheet')]
    out={}
    files=sorted(n for n in names if re.match(r'xl/worksheets/sheet\d+\.xml',n))
    media=[n for n in names if n.startswith('xl/media/')]
    for i,f in enumerate(files):
        rows=[]
        for row in ET.parse(z.open(f)).getroot().iter(NS+'row'):
            r={}
            for c in row.findall(NS+'c'):
                t=c.get('t')
                if t=='inlineStr': v=''.join(x.text or '' for x in c.iter(NS+'t'))
                else:
                    ve=c.find(NS+'v'); v=ve.text if ve is not None else None
                    if t=='s' and v is not None: v=shared[int(v)]
                if v is not None and str(v).strip()!='': r[col(c.get('r'))]=str(v)
            if r: rows.append(r)
        out[sheets[i] if i<len(sheets) else f]=rows
    return out, media
allrows=[]
for p in sorted(glob.glob(sys.argv[1]+'/*.xlsx')):
    year=re.search(r'(\d{4})',os.path.basename(p)).group(1)
    data,media=read(p)
    for name,rows in data.items():
        hdr=[rows[0].get(i,'') for i in range(max(rows[0])+1)] if rows else []
        print(year,'|',name,'|',len(rows)-1,'rows | media',len(media),'|',hdr if year in('1988','2021') or name!='Sheet1' and False else len(hdr))
        if list(data).index(name)==0:
            for r in rows[1:]: allrows.append({'year':year,**{hdr[k] if k<len(hdr) else str(k):v for k,v in r.items()}})
json.dump(allrows,open(sys.argv[2],'w'),ensure_ascii=False)
