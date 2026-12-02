import re,json,sys
specs={
 'IVM':[('optimista',300,-1),('base',317,-1),('pesimista',334,-1),('legal',351,-1),('reforma_integral',504,-1),('reforma_urgente',535,-1),('reforma_comision',556,-1)],
 'SAL':[('legal',284,-1),('base',293,-1),('alternativo',302,-1),('pesimista',311,-1),('reforma_integral',341,-1)],
 'RTR':[('legal',251,-1),('base',266,-1),('pesimista',281,-1),('reforma_integral',312,-1),('reforma_urgente',340,-1)],
 'SSC':[('optimista',252,-1),('base',266,-1),('pesimista',280,-1),('legal',294,-1),('reforma_integral',347,-1),('reforma_urgente',376,-1)],
 'CES':[('legal',232,-2),('pesimista',241,-2),('optimista',250,-2),('reforma_integral',275,-2),('reforma_urgente',284,-2)],
 'DES':[('legal',165,-1),('reforma_integral',185,-1),('reforma_urgente',198,-1)],
}
num=r'-?\d{1,3}(?:\.\d{3})*,\d+|-?\d+'
def val(s): return float(s.replace('.','').replace(',','.'))
out={}
for doc,lst in specs.items():
    pages=open(f'/tmp/work/txt/{doc}.txt',encoding='utf-8',errors='ignore').read().split('\f')
    out[doc]={}
    for name,pg,idx in lst:
        rows={};tab=None;last=None
        for i in range(pg-1,pg+4):
            p=pages[i]
            if tab is None:
                m=re.search(r'Tabla (\d+\.\d+):',p); tab=m.group(1) if m else None
            for line in p.split('\n'):
                m=re.match(r'\s*(20[2-6]\d)\s+(.*)$',line)
                if not m: continue
                y=int(m.group(1)); nums=re.findall(num,m.group(2))
                nums=[n for n in nums]
                if len(nums)<2 and not (doc=='CES' and len(nums)>=2): 
                    if len(nums)<1: continue
                if last is not None and y!=last+1: continue
                if y in rows: continue
                try: rows[y]=val(nums[idx]) if len(nums)>=abs(idx) else None
                except: continue
                last=y
            if last and last>=2064 or (doc=='SAL' and last and last>=2034) or (doc=='SSC' and last and last>=2044): break
        out[doc][name]={'tabla':tab,'pagina':pg,'serie':rows}
        ys=sorted(rows); print(doc,name,tab,ys[0],ys[-1],len(ys),rows[ys[0]],rows[ys[-1]],file=sys.stderr)
json.dump(out,open('/tmp/work/series.json','w'),ensure_ascii=False)
