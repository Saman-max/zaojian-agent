"""Comparable periods, conservative aggregation and evidence-based reconciliation."""
from data_store import *
from collections import defaultdict
from statistics import median
D=dt.date.fromisoformat
def shift(d,n):return str(D(d)+dt.timedelta(days=n))
def months(d,n):
    a=D(d);m=a.month-1+n;y=a.year+m//12;m=m%12+1
    import calendar
    return str(dt.date(y,m,min(a.day,calendar.monthrange(y,m)[1])))
def length(a,b):return (D(b)-D(a)).days+1
def dates(end,mode,custom=None):
    a=b=end;t=D(b);offset=7
    if mode=='custom':
        a,b,c,d=map(iso,custom or [])
        if not c<=d<a<=b:raise ValueError('请将上期放在本期之前，且两期不能重叠')
    elif mode in ('month','monthY','quarter','quarterY','year'):
        n={'month':1,'monthY':1,'quarter':3,'quarterY':3,'year':12}[mode]
        a=str(t.replace(month=((t.month-1)//n)*n+1,day=1))
        step=12 if mode.endswith('Y') else n
        c=months(a,-step);d=months(b,-step)
        if shift(b,1)==months(a,n):d=shift(months(c,n),-1)
    else:
        if mode=='day':offset=1
        elif mode=='week':
            a=shift(b,-t.weekday())
        elif mode in ('7','14','30','90'):
            offset=int(mode);a=shift(b,1-offset)
        elif mode!='weekday':raise ValueError('不支持的比较期')
        c,d=shift(a,-offset),shift(b,-offset)
    if max(length(a,b),length(c,d))>366:raise ValueError('单期最长 366 天')
    return a,b,c,d
def ratio(a,b):return None if a is None or not b else a/b
def delta(a,b):return None if not b or a is None else (a-b)/abs(b)
def fmt(x,style='n'):
    if x is None:return '暂无'
    if style=='%':return f'{x*100:.1f}%'
    if style=='d':return '不足 0.1%' if 0<abs(x)<0.0005 else f'{x*100:+.1f}%'
    if style=='r':return f'{x:.2f}'
    return ('¥' if style=='m' else '')+f'{x:,.2f}'.rstrip('0').rstrip('.')
def total(rows,k):
    if not rows or any(r.get(k) is None for r in rows):return None
    return round(math.fsum(r[k] for r in rows),6)
def group(rows,key):
    g=defaultdict(list)
    for r in rows:g[r.get(key,'')].append(r)
    return g
def unready(r):return r.get('attribution_status')!='complete' or any(r.get(k) is None for k in ('paid_orders','paid_revenue'))
def agg(rows,k):
    def s(key):return total(rows,key)
    if k=='ads':
        imp,clk,cost,orders,amt,new,bd=[s(x) for x in 'impressions clicks spend paid_orders paid_revenue new_customers budget'.split()]
        if any(map(unready,rows)):orders=amt=new=None
        return dict(spend=cost,clicks=clk,impressions=imp,paid=amt,paid_orders=orders,roas=ratio(amt,cost),ctr=ratio(clk,imp),cpm=ratio(None if cost is None else cost*1000,imp),cpc=ratio(cost,clk),cvr=ratio(orders,clk),cpa=ratio(cost,orders),aov=ratio(amt,orders),cac=ratio(cost,new),budget=bd,pace=ratio(cost,bd))
    if k=='store':
        return dict(gmv=s('gmv'),orders=s('orders'),price=ratio(s('gmv'),s('orders')),visitors=s('visitors'),conversion=ratio(s('buyers'),s('visitors')),refund=ratio(s('refunds'),s('orders')),refunds=s('refunds'),profit=s('profit'),repeat=ratio(s('repeat'),s('buyers')))
    if k=='live':
        secs=sum(r['views']*r['stay'] for r in rows) if s('stay') is not None else None
        return dict(live=s('live_gmv'),views=s('views'),uv=ratio(s('live_gmv'),s('views')),stay=ratio(secs,s('views')),live_cvr=ratio(s('live_orders'),s('live_clicks')),duration=s('duration'))
    return {field:s(field) for field in ('broken','tickets','bad','reviews')}
def ref(r):return f"{r['_src']} · {r['date']} · {r.get('plan_id') or r.get('sku') or r.get('session','市场')} · 第 {r['_line']} 行"
def coverage(rows):return len({r['date'] for r in rows})
def pairkey(r):return (r['plan_id'],r['sku'])
def pref(rows,key):return next((r[key] for r in reversed(rows) if r.get(key)),None)
def ad_state(old,now,a,b,c,d):
    allr=old+now
    first=pref(allr,'first');created=pref(allr,'created')
    for field in ['first','created','objective','channel']:
        if len({r[field] for r in allr if r.get(field)})>1:return '口径冲突'
    if first and any(r['date']<first and (r['spend'] or r['clicks']) for r in allr):return '口径冲突'
    if not now:return '本期缺报'
    if (first or created or '')>d and not any(r['spend'] or r['impressions'] for r in old):
        if first and first>b:return '尚未首投'
        start=max(a,first or created)
        if coverage([r for r in now if r['date']>=start])!=length(start,b):return '本期缺报'
        return '新增计划' if (first or created)>=a else '上期后首投'
    if coverage(now)!=length(a,b):return '本期缺报'
    if coverage(old)!=length(c,d):
        active=first or created
        if active and c<active<=d and coverage([r for r in old if r['date']>=active])==length(active,d):return '上期中途首投'
        return '上期缺报'
    if total(old,'spend')==0 and total(now,'spend')>0:
        return '暂停后复投' if all(r.get('status') in ('暂停','paused','停投') for r in old) else '上期零消耗'
    if total(now,'spend')==0:return '本期零消耗'
    return '可比计划'
def benchmark(db,shop,r,age,end):
    # Only known first-flight dates can anchor a matched-age cohort.
    if age<1 or age>90 or not all(r.get(f) for f in ['objective','channel','first']):return None
    hist=ledger(db,shop,'1900-01-01',end,['ads'])['ads'];peers=[]
    for pid,rows in group([x for x in hist if x['sku']==r['sku']],'plan_id').items():
        if pid==r['plan_id']:continue
        start=pref(rows,'first')
        if not start or start>=r['first']:continue
        window=[x for x in rows if start<=x['date']<=shift(start,age-1)]
        if len(window)!=age or any(unready(x) or x.get('objective')!=r['objective'] or x.get('channel')!=r['channel'] for x in window):continue
        x=agg(window,'ads')
        if not x['spend'] or x['roas'] is None:continue
        budget=window[0].get('budget')
        if budget and r.get('budget') and max(budget,r['budget'])>2*min(budget,r['budget']):continue
        peers.append(dict(id=pid,days=age,roas=x['roas'],start=start,match=bool(r.get('audience') and window[0].get('audience')==r['audience'])))
    peers.sort(key=lambda x:(x['match'],x['start']),reverse=True)
    return dict(n=len(peers),median=median(x['roas'] for x in peers),peers=peers[:5],days=age) if peers else None
def compare_ads(db,shop,old,now,period,p):
    a,b,c,d=period;groups=defaultdict(lambda:[[],[]])
    for i,arr in enumerate([old,now]):
        for r in arr:groups[pairkey(r)][i].append(r)
    plans=[];added=base=prev=0;unknown=0
    for (id,sku),(left,right) in sorted(groups.items()):
        x,y=agg(right,'ads'),agg(left,'ads')
        state=ad_state(left,right,*period)
        same=state in ['可比计划','本期零消耗','暂停后复投','上期零消耗']
        new=state in ['新增计划','上期后首投']
        peers=None;previous=None;drivers=[];reason=''
        if new and right:
            first=pref(right,'first')
            if first and first<=b and length(first,b)<=90:
                startrows=[v for v in ledger(db,shop,first,b,['ads'])['ads'] if pairkey(v)==(id,sku)]
                if len(startrows)==length(first,b) and not any(map(unready,startrows)):
                    peers=benchmark(db,shop,{**right[-1],'first':first},length(first,b),b)
                    if peers:peers['current']=agg(startrows,'ads')['roas']
            reason='首投期单列，不算上周增幅。'
        if state=='暂停后复投':
            h=db.execute("select day,doc from facts where shop=? and kind='ads' and item=? and day<? and json_extract(doc,'$.spend')>0 order by day desc limit 1",(shop,left[0]['_key'],c)).fetchone()
            if h:previous={'date':h[0],'spend':json.loads(h[1])['spend']}
        if state=='上期中途首投':reason='上期仅覆盖首投后的部分日期，不计算计划增幅。'
        elif not same and not new:reason='缺失不补零。请核对首投、计划状态与缺失日期。'
        if any(unready(r) for r in right):reason='成交待核验，暂缓判断投产。'
        if x['paid'] is None or (not new and ((not same and state!='上期中途首投') or y['paid'] is None)):unknown+=1
        elif new:added+=x['paid']
        else:base+=x['paid'];prev+=y['paid']
        change=delta(x['roas'],y['roas']) if same else None
        if same and x['spend'] and x['paid_orders']==0:drivers=['有消耗零成交']
        elif change is not None and change<0:
            if -change*100<p['percent'] and (y['roas']-x['roas'])*x['spend']<p['amount']:reason='轻微波动，继续观察'
            else:
                for k,m,l in [('cpc',1,'点击成本上升'),('cvr',-1,'支付转化率下降'),('aov',-1,'客单价下降')]:
                    if (delta(x[k],y[k]) or 0)*m>1e-8:drivers.append(l)
        missing=[]
        for u,v,arr in [(a,b,right),(c,d,left)]:
            seen={r['date'] for r in arr}
            if len(seen)<length(u,v):
                floor=(pref(left+right,'first') or pref(left+right,'created') or '') if new or state=='上期中途首投' else ''
                missing.extend([day for day in (shift(u,t) for t in range(length(u,v))) if day>=floor and day not in seen][:4])
        plans.append(dict(id=id,sku=sku,name=pref(left+right,'plan_name') or id,now=x,old=y if same else None,state=state,change=change,drivers=drivers,reason=reason,bench=peers,previous=previous,missing=missing,source=ref((right or left)[-1])))
    return plans,dict(new=round(added,2),existing=round(base-prev,2),prior=round(prev,2),unknown=unknown)
def get_period(db,shop,period,p):
    a,b,c,d=period
    cur=ledger(db,shop,a,b);old=ledger(db,shop,c,d)
    plans,split=compare_ads(db,shop,old['ads'],cur['ads'],period,p)
    curm={};oldm={};gaps=[];warn=[];items=[];blocked=set()
    for k in ['store','ads','live','care']:
        curm.update(agg(cur[k],k));oldm.update(agg(old[k],k))
        if not(cur[k] or old[k]):continue
        for phase,rs,days in [('本期',cur[k],length(a,b)),('上期',old[k],length(c,d))]:
            if coverage(rs)!=days:
                gaps.append(TYPES[k]+phase+f'有 {coverage(rs)}/{days} 天记录');blocked.add(k)
        if k=='store' and any(len(arr)<length(a,b) for arr in group(cur[k],'sku').values()):blocked.add(k);gaps.append('本期商品明细覆盖不齐')
        if k=='store' and (set(group(cur[k],'sku'))!=set(group(old[k],'sku')) or any(len(arr)<length(c,d) for arr in group(old[k],'sku').values())):
            blocked.add(k);gaps.append('两期商品范围或天数不同')
    if any('缺报' in j['state'] or j['state']=='口径冲突' for j in plans):blocked.add('ads');gaps.append('有计划缺报或口径冲突，广告汇总仅含可用明细')
    if length(a,b)!=length(c,d):warn.append('两期天数不同，金额与单量比较请留意天数影响。')
    ev={r['event'] for r in cur['stock']+old['stock'] if r.get('event')}
    if ev:warn.append('比较期涉及活动 '+'、'.join(sorted(ev))+'，活动影响需单独核实。')
    for sku in sorted(set(group(cur['store'],'sku'))|set(group(old['store'],'sku'))):
        x=[r for r in cur['store'] if r['sku']==sku];y=[r for r in old['store'] if r['sku']==sku]
        m,n=agg(x,'store'),agg(y,'store')
        change=m['gmv']-n['gmv'] if len(x)==length(a,b) and len(y)==length(c,d) else None
        items.append(dict(sku=sku,name=pref(y+x,'name') or sku,now=m,old=n,diff=change,source=ref((x or y)[-1])))
    items.sort(key=lambda r:r['diff'] if r['diff'] is not None else 1e20)
    return cur,old,curm,oldm,plans,split,items,blocked,gaps,warn
