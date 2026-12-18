"""Refresh only verified Siheung apartment matches. Never includes unit numbers."""
import datetime as dt, json, os, re, time, urllib.parse, urllib.request
from pathlib import Path
import xml.etree.ElementTree as ET
from zoneinfo import ZoneInfo

ROOT=Path(__file__).resolve().parents[2]
TODAY=dt.datetime.now(ZoneInfo('Asia/Seoul')).date()
def money(v):
    v=int(v)
    return (str(v//10000)+'억' if v>=10000 else '')+(' ' if v>=10000 and v%10000 else '')+(f'{v%10000:,}만원' if v%10000 or v==0 else '원')
def month(i):
    y,m=divmod(TODAY.year*12+TODAY.month-1-i,12)
    return f'{y}{m+1:02}'
def request(kind,ym,key):
    path='RTMSDataSvcApt'+kind
    data=[]
    for page in range(1,30):
        params=urllib.parse.urlencode(dict(serviceKey=urllib.parse.unquote(key),LAWD_CD='41390',DEAL_YMD=ym,numOfRows=1000,pageNo=page))
        url='https://apis.data.go.kr/1613000/'+path+'/get'+path+'?'+params
        for attempt in range(3):
            try:
                with urllib.request.urlopen(url,timeout=40) as h:
                    root=ET.fromstring(h.read())
                if root.findtext('.//resultCode') not in ('0','00','000'):raise ValueError()
                total=int(root.findtext('.//totalCount'))
                break
            except Exception:
                if attempt==2:raise RuntimeError('Check API access for '+kind+' '+ym) from None
                time.sleep(2+attempt)
        rows=[{t.tag:(t.text or '').strip() for t in x} for x in root.findall('.//item')]
        data.extend(rows)
        if len(data)==total:return data
        if not rows:break
    raise ValueError('incomplete pagination')
def norm(s):
    return re.sub(r'[\s.(),·-]|아파트','',s).lower()
def parse(r,kind):
    if r.get('cdealType') or r.get('cdealDay'):return
    date=dt.date(*[int(r['deal'+k]) for k in ('Year','Month','Day')])
    size=float(r['excluUseAr']);floor=int(r['floor'])
    if not (0<size<1000 and -20<=floor<=150 and date<=TODAY):raise ValueError('unexpected transaction')
    def number(k):return int(r[k].replace(',','').strip() or '0')
    if kind=='Trade':deal='매매';price=money(number('dealAmount'))
    else:
        rent=number('monthlyRent');deal='월세' if rent else '전세'
        price=money(number('deposit'))+(' / '+money(rent) if rent else '')
    return [date.strftime('%Y.%m.%d'),f'{size:g}㎡',str(floor)+'층',deal,price]
def write(p,v):
    p.write_text(json.dumps(v,ensure_ascii=False,separators=(',',':'))+'\n')
def main():
    key=os.getenv('MOLIT_SERVICE_KEY','').strip()
    if not key:
        print('MOLIT_SERVICE_KEY not configured. Keeping published snapshot.');return
    base=ROOT/'complexes-v2.json'
    catalog=json.loads(base.read_text())
    paths=sorted(ROOT.glob('apt-history-*.json'))
    groups={p:json.loads(p.read_text()) for p in paths}
    records={int(j):o for g in groups.values() for j,o in g.items()}
    if len(records)!=len(catalog):raise ValueError('invalid local dataset')
    lookup={}
    for j,o in enumerate(catalog):
        if not o.get('parcel') or not o.get('u','').startswith('https://apt.infomoa.co.kr/'):continue
        for name in (o['n'],o.get('alias',''), '현진1' if o['n']=='현진1차' else ''):
            if name:lookup.setdefault((o['parcel'],norm(name)),set()).add(j)
    recent={j:[] for j in records}
    for i in range(13):
        for kind in ('Trade','Rent'):
            rows=request(kind,month(i),key)
            if i>1 and not rows:raise ValueError('missing month')
            for r in rows:
                hits=lookup.get((r['umdNm']+' '+r['jibun'],norm(r['aptNm'])),set())
                if len(hits)!=1:continue
                rec=parse(r,kind)
                if rec:recent[next(iter(hits))].append(rec)
    cutoff=(TODAY-dt.timedelta(days=365)).strftime('%Y.%m.%d')
    if sum(bool(v) for v in recent.values())<60:raise ValueError('insufficient verified matches')
    changed=False
    for j,rows in recent.items():
        if not rows:continue
        o=catalog[j];detail=records[j]
        before=(o.get('a'),o.get('b'),o.get('v'),detail['tr'])
        previous=[v for v in detail['tr'] if v[0].replace('.','')[:6]<month(12)]
        for k,types in [('a',('매매',)),('b',('월세','전세'))]:
            n=sum(v[0]>=cutoff and v[3] in types for v in rows)
            if n==0 and int(o.get(k) or 0)>4:raise ValueError('unexpected gap for '+str(j))
            o[k]=str(n)
        history=sorted(rows+previous,key=lambda z:z[0],reverse=True)
        detail['tr']=[v for v in history if v[0]>=cutoff]+[v for v in history if v[0]<cutoff][:50]
        sale=next((r for r in history if r[3]=='매매'),None)
        o['v']=sale[4]+' ('+sale[0][2:7]+')' if sale else '-'
        if o.get('live') and before==(o['a'],o['b'],o['v'],detail['tr']):continue
        changed=True
        o['live']=True
        o['asof']=TODAY.strftime('%Y.%m.%d')
    if not changed:return
    write(base,catalog)
    for p,g in groups.items():write(p,g)
if __name__=='__main__':main()
