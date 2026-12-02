import sys,re
b,a,z=sys.argv[1],int(sys.argv[2]),int(sys.argv[3])
t=open(f'/tmp/work/txt/{b}.txt',encoding='utf-8',errors='ignore').read().split('\f')
for i in range(a-1,z):
    p=re.sub(r'[ \t]{3,}','  ',t[i]); p=re.sub(r'\n\s*\n+','\n',p)
    print(f'##### {b} p{i+1}\n{p}')
