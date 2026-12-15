import sys, zipfile, re, glob, os, json
import xml.etree.ElementTree as ET
W='{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
out={}
for p in sorted(glob.glob(sys.argv[1]+'/*.docx')):
    z=zipfile.ZipFile(p); root=ET.parse(z.open('word/document.xml')).getroot()
    paras=[]
    body=root.find(W+'body')
    def para(pe):
        style=''; ppr=pe.find(W+'pPr')
        num=False
        if ppr is not None:
            s=ppr.find(W+'pStyle'); style=s.get(W+'val') if s is not None else ''
            num=ppr.find(W+'numPr') is not None
        text=''.join((t.text or '') if t.tag==W+'t' else ('\t' if t.tag==W+'tab' else '\n' if t.tag==W+'br' else '') for t in pe.iter() if t.tag in (W+'t',W+'tab',W+'br'))
        bold=all((r.find(W+'rPr') is not None and r.find(W+'rPr').find(W+'b') is not None) for r in pe.findall(W+'r') if ''.join(t.text or '' for t in r.iter(W+'t')).strip()) and bool(text.strip())
        return {'style':style,'list':num,'bold':bold,'text':text.strip()}
    for el in body:
        if el.tag==W+'p':
            d=para(el)
            if d['text']: paras.append(d)
        elif el.tag==W+'tbl':
            for tr in el.iter(W+'tr'):
                cells=[' '.join(para(pe)['text'] for pe in tc.iter(W+'p') if para(pe)['text']) for tc in tr.findall(W+'tc')]
                paras.append({'style':'TABLEROW','list':False,'bold':False,'text':' | '.join(cells)})
    name=os.path.basename(p)[:-5]; out[name]=paras
    print('==',name,len(paras),'paragraphs',sum(len(x['text']) for x in paras),'chars', 'styles:',sorted(set(x['style'] for x in paras)))
json.dump(out,open(sys.argv[2],'w'),ensure_ascii=False,indent=1)
