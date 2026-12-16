"""Offline decision policy. Every numerical claim comes from a scoped observation."""
from analysis_core import *
from local_model import suggest,NAMES,LABELS
KB=[
('stock','缺货、断货、库存与补货','对照同一 SKU 的缺货区间与直播讲解时间。恢复在售后比较同主播、相近时段的转化率。'),
('care','物流破损、售后与退款','先按订单批次与仓库看每千单破损，再分物流商抽检包装。工单数需匹配同批次的订单数。'),
('market','竞品降价与季节性','仅比较同规格、同渠道和相同领券条件的到手价。行业同步变化只能支持季节性解释。'),
('ads','投产下滑、点击成本与转化','按同一归因窗口比较支付转化率、客单价和点击成本。先核实回填，再决定是否测试出价。'),
('live','直播场观与转化','匹配主播、时段、货盘和时长，区分观看人数下降与商品点击后转化下降。'),
('product','商品贡献','按商品拆解成交额增减。新增与缺报分开，负向贡献不能直接视作可挽回损失。'),
('history','新增计划与过去经验','首次投放前没有可比基数。仅参考同目标计划首投相同天数的表现。'),
('overview','成交增长与效率','全店成交含自然流量和付费流量。直播和广告归因可能重叠，不能与店铺金额相加。')]
def retrieve(q,key,p,b):
    def tokens(t):
        t=re.sub(r'[^a-z0-9一-龥]','',t.lower())
        return {t[i:i+2] for i in range(len(t)-1)}
    docs=[dict(title=t,text=x,kind=k) for k,t,x in KB]+[dict(title='本店记录 · '+m['date'],text=m['text'],kind='memory') for m in p['memory'] if m['date']<=b]
    query=tokens(q+' '+next((t for k,t,x in KB if k==key),''))
    def score(doc):
        s=tokens(doc['title']+doc['text']);return len(s&query)/max(1,len(s|query))+(0.25 if key==doc['kind'] else 0)
    return [m for m in sorted(docs,key=score,reverse=True) if score(m)>0][:3]
RULES=[('action','一件|先做|先处理|优先|先解决|先查什么|行动|紧急|先干|先抓|马上处理|先看哪|最急|安排工作'),('history','暂停.*(推广|投放|恢复|重新)|冷启动|新.{0,4}计划|类似案例|相似案例|刚起量|首投|新建|新增计划|新计划|新投|以前.*投放|往期.*推广|同类计划|重启|复投|相似计划|找不到上周|历史计划|历史案例|以前怎么'),('care','包裹|碎瓶|运输|压坏|损坏|漏液|漏酒|破裂|凹陷|快递|配送|碎了|摔碎|破了|坏了|破瓶|售后|评价|差评|退[款货]|物流|包装|破损|工单|客服|投诉|服务'),('stock','够卖|还能卖|撑几|仓里|存货|在售量|有多少货|库存|有货|没货|断货|缺货|补货|售罄|还剩|可售|优惠券|活动'),('market','隔壁店|价格优势|同行价|行业|类目|天气|对手|别家|贵多少|便宜多少|季节|换季|同行|竞[对品]|降价|价格战|市场|大盘|入冬|淡季'),('ads','投产|roi|roas|广告|投放|获客|推广|引流|投流|付费|预算|钱都|钱花|花销|花费|投手|消耗|计划|成本|千川|点击|出价'),('live','看播|开播|直播|主播|场观|观看|停留|百应'),('product','谁在掉|掉量|卖得最|卖得好|哪个|商品|单品|sku|拖累|哪款|货品|款式|卖得'),('overview','营业额|报告|表现|晨报|销售|卖了|利润|复购|生意|经营|成交|转化|订单|gmv|情况|整体|数据|对比|营收|流水|复盘|销售额')]
def route(q,model=None):
    hits=[k for k,pat in RULES if re.search(pat,q.lower())]
    if 'live' in hits and 'ads' in hits and re.search('还是|对比|哪个|谁|两者|分别|哪边|叠加|加总|合并|合计|相加|加在一起',q):return 'compare'
    if 'history' in hits or ('计划' in q and re.search('没有数据|缺报|没数据|查不到|缺少',q)):return 'history'
    if 'market' in hits and re.search('竞品|同行|竞对|对手|别家',q):return 'market'
    if re.search('投产|roi|roas',q.lower()) and re.search('gmv|成交|销售额',q.lower()):return 'overview'
    if re.search('拖累|哪个商品|哪款|哪个单品',q):return 'product'
    if 'action' in hits and re.search('一件|优先|先处理|先做',q):return 'action'
    if hits and model in hits[:2] and 'overview' not in hits and hits[0] not in ('stock','care','market'):return model
    if hits:return hits[0]
    if re.search('货|卖|店|款|增|跌|降|下滑|涨|占比|退款|买|赔|赚|流量|视频|价|钱|异常|客',q):return model or 'overview'
    return 'unknown'
def dated_change(m,n,field,style):
    return fmt(n.get(field),style)+' → '+fmt(m.get(field),style)+'（'+fmt(delta(m.get(field),n.get(field)),'d')+'）'
def attribution_gap(r):
    fields='、'.join(n for key,n in [('paid_orders','支付订单'),('paid_revenue','支付金额')] if r.get(key) is None)
    state=r.get('attribution_status')
    if state=='pending':return '来源标为回填中，核对窗口结束时间并重导'
    if fields and state=='complete':return '来源标为已完成但缺'+fields+'，核对原表空值和列映射'
    if fields:return '缺'+fields+'，先核对源表、字段映射及导出时间'
    return '有成交值但回填状态未核实，先确认归因窗口'
def check_live(cur,r):
    """Daily SKU totals bound a reported intersection but cannot prove overlap."""
    live=[v for v in cur['live'] if v['date']==r['date'] and v.get('sku')==r['sku']]
    ceiling=total(live,'duration')
    prefix=f"{r['sku']} · {r['date']} · 库存表记录与直播重叠缺货 {fmt(r['overlap'])} 分钟"
    if ceiling is None:
        return '待核验',prefix+'，缺少同日同款完整开播时长。','补齐该商品的直播场次、时长及讲解记录，暂不判断缺货影响。',live
    prefix+='，同日同款开播合计 '+fmt(ceiling)+' 分钟。'
    if r['overlap']>ceiling:
        return '时长冲突',prefix+'重叠时长超过开播时长。','核对直播场次、日期和商品编号，排查重复统计或漏报，修正后重算。',live
    return '时长可容纳',prefix,'开播前核对可售量和到仓时间，准备替代规格。播后按讲解时段复核支付转化。',live

def stock_rank(cur,r):
    if not r.get('overlap'):return (0,r.get('out_minutes',0),r.get('stock')==0,r['date'])
    return ({'时长冲突':3,'待核验':2,'时长可容纳':1}[check_live(cur,r)[0]],r['overlap'],False,r['date'])

def inspect_sku(cur,old,t):
    sku=t['sku'];checks=[]
    def note(topic,fact,next_step,rows):
        checks.append(dict(topic=topic,fact=fact,action=next_step,refs=[ref(r) for r in rows]))
    rows=lambda source,k:[r for r in source[k] if r.get('sku')==sku]
    inv=rows(cur,'stock')
    outage=max(inv,key=lambda r:stock_rank(cur,r),default={})
    if outage.get('overlap'):
        state,fact,action,live=check_live(cur,outage)
        note('库存与直播',state+' · '+fact,action,[outage]+live[:3])
    elif inv:
        r=inv[-1]
        note('库存与活动',r['date']+' 可售快照 '+fmt(r.get('stock'))+'，券状态 '+(r.get('coupon') or '未填')+'。','核对分时在售记录，快照不能排除短时缺货。',[r])
    else:note('库存与活动','缺少本商品的在售记录。','导入可售量、缺货时段和活动。',[])
    rivals=[r for r in rows(cur,'market') if r.get('comparable') in ('是','true','1')]
    if rivals:
        r=rivals[-1];prior=next((x for x in reversed(rows(old,'market')) if x.get('rival')==r.get('rival') and x.get('comparable') in ('是','true','1')),None)
        own=next((x for x in inv if x['date']==r['date']),None)
        if r.get('rival_price') is not None:
            note('同规格价格',(r.get('rival') or '参照款')+' '+(fmt(prior.get('rival_price'),'m')+' → ' if prior else '')+fmt(r['rival_price'],'m')+'，本店 '+fmt((own or {}).get('price'),'m')+'。','核实券、运费和赠品后，再用同流量小样本测试优惠。',[x for x in [prior,r,own] if x])
        if r.get('rival_rating') is not None and r.get('rating') is not None:
            note('评分与服务','本店 '+fmt(r['rating'])+' 分，竞品 '+fmt(r['rival_rating'])+' 分。'+('竞品服务 '+r['rival_service'] if r.get('rival_service') else ''),'核对评分周期、样本量与高频差评，优先修复可验证的履约问题。',[r])
    else:note('同行对比','暂无同规格、同口径的竞品记录。','需补同渠道实付价和评价样本，不推断竞品影响。',[])
    care=rows(cur,'care')
    if care:
        r=care[-1]
        note('售后体验','本期破损工单 '+fmt(total(care,'broken'))+'，最近评价主题 '+(r.get('complaint') or '未填')+'，客服响应 '+fmt(r.get('response'))+' 秒。','按仓库和物流批次抽检，核对同批订单分母。',[r])
    return checks
def derive(db,shop,period,p):
    a,b,c,d=period
    cur,old,x,y,plans,split,items,blocked,gaps,warn=get_period(db,shop,period,p)
    issues=[];sources={};pending=[r for r in cur['ads']+old['ads'] if unready(r)]
    names={i['sku']:i['name'] for i in items}
    for k in TYPES:
        sources[k]=dict(n=len(cur[k]),before=len(old[k]),examples=[ref(r) for r in cur[k][-2:]])
    def add(key,rank,title,answer,proof,action,owner,metric,up,rows,sku='',confidence='已核实',limit=''):
        issues.append(dict(key=key,rank=rank,title=title,answer=answer,proof=proof,action=action,owner=owner,metric=metric,up=up,sku=sku,confidence=confidence,limit=limit,refs=list(dict.fromkeys(ref(r) for r in rows))[:6]))
    if pending:
        r=pending[0]
        add('pending',96,'哪些成交数据还不能用？',f"{len(pending)} 条明细待核验，暂缓判断相关投产。",ref(r)+' · '+attribution_gap(r),'核对平台归因窗口和导出时间，按清单重导受影响日期，核对后覆盖旧记录。','投放运营','pending',False,pending[:4],confidence='待核验')
    if gaps:
        add('gap',81,'哪些对比暂时不可靠？',gaps[0],'。'.join(gaps),'按缺报清单补齐源报表。核实新计划首投日期后再比较，避免将缺失记录填零。','数据运营','gaps',False,[],confidence='待核验')
    stock=sorted(cur['stock'],key=lambda r:stock_rank(cur,r),reverse=True)
    for r in stock:
        sku=r['sku'];name=names.get(sku,sku);m=r.get('overlap',0);z=r.get('out_minutes',0)
        if m:
            status,fact,step,live=check_live(cur,r)
            valid=status=='时长可容纳'
            answer='直播期间报缺货 '+fmt(m)+' 分钟，先核实下一场可售量。' if valid else status+'，暂停使用这条缺货记录判断成交下滑。'
            add('stock',101 if valid else 104,f'{name} 是否缺货？',answer,fact,sku+' '+step,'店铺运营' if valid else '数据运营','overlap',False,[r]+live[:5],sku,confidence=status,limit='时长校验只能检查矛盾。认定影响还需分钟级上下架、讲解和支付记录。')
            issues[-1]['check_day']=r['date']
            if not valid:warn.append(status+' · '+fact)
            break
        if z or r.get('stock')==0:
            what=(f'缺货 {z:g} 分钟' if z else '库存快照为零')
            add('stock',84,f'{name} 是否缺货？',what+'。'+'需要核对实际缺货时段。',r['date']+' '+r.get('out_range','')+' '+what+'，库存快照 '+fmt(r.get('stock'))+' 件。',f'下次开播前核对 {sku} 可售量和到仓时间，准备替代规格。播后复查直播缺货分钟数。','店铺运营','out_minutes' if z else 'stock',not z,[r],sku,limit='仅按库存记录定位缺货，无法据此估算损失或证明全部降幅。')
            break
    def gap(k):return None if k in blocked else True
    adchange=delta(x['roas'],y['roas']) if gap('ads') else None
    drop=[t for t in plans if t['drivers']]
    if drop:
        r=max(drop,key=lambda t:((t['old']['roas'] or 0)-(t['now']['roas'] or 0))*(t['now']['spend'] or 0))
        drivers='、'.join(r['drivers']);sku=r['sku'];i=r['id'];info=[]
        opts=[('点击成本上升','cpc','点击成本','m','拆分千次曝光成本和点击率，对照同人群的素材及出价记录，选同预算计划做小流量测试。'),('客单价下降','aov','客单价','m','按券种、件单量及规格拆解成交，复核低价款占比，再做同流量优惠对照。'),('支付转化率下降','cvr','支付转化率','%','对齐库存时段、券后价和落地页，分流量来源核对点击后支付率。'),('有消耗零成交','paid_orders','支付订单','n','核对支付事件与归因记录，再按点击时段验证下单路径和商品可售状态。')]
        steps=[]
        for name,key,label,style,action in opts:
            if name in drivers:info.append(label+' '+dated_change(r['now'],r['old'],key,style));steps.append(action)
        add('ads',87+(8 if p['goal']=='投产效率' else 0),'哪个计划需要先排查？',r['name']+' · '+drivers,'，'.join(info)+'。ROAS '+dated_change(r['now'],r['old'],'roas','r'),f'计划 {i} '+' '.join(steps),'投放运营','roas',True,[v for v in cur['ads'][::-1]+old['ads'][::-1] if v['plan_id']==i and v['sku']==sku][:4],sku,limit='指标拆解只能定位变化环节，需核实排期和归因，暂不改预算。')
        issues[-1]['plan']=i
    elif adchange is not None and adchange<0 and -adchange*100>=p['percent'] and x['spend']*(y['roas']-x['roas'])>=p['amount']:
        add('ads',80,'整体投产为什么下降？','需核对新旧计划的消耗占比。','ROAS '+dated_change(x,y,'roas','r'),'在计划表分别比较新增和原有计划，核查预算向低回报计划转移的幅度。','投放运营','roas',True,cur['ads'][-2:])
    if x['roas'] is not None and x['roas']<p['target'] and not drop and gap('ads'):
        add('target',75,'广告投产达标了吗？','低于店铺设置的目标。',f"本期 {x['roas']:.2f}，目标 {p['target']:.2f}",'按花费排序核对前三个计划的转化、客单价和获客成本，复核毛利后再安排预算。','投放运营','roas',True,cur['ads'][-2:])
    care=[]
    for t in items:
        sku=t['sku'];u,v=t['now'],t['old']
        ca=[r for r in cur['care'] if r['sku']==sku];cb=[r for r in old['care'] if r['sku']==sku]
        br=total(ca,'broken');pr=total(cb,'broken')
        if t['diff'] is not None and ((u['refund'] is not None and v['refund'] is not None and u['refund']-v['refund']>.005) or (br and pr is not None and br>=pr+3)):
            care.append((t,ca,cb,br,pr))
    if care:
        t,ca,cb,br,pr=max(care,key=lambda z:z[0]['now']['refunds'] or 0);sku=t['sku']
        add('care',90+(6 if p['goal']=='售后体验' else 0),'退款集中在哪个商品？',t['name']+' 需要核实售后批次。','退款率 '+dated_change(t['now'],t['old'],'refund','%')+'，破损工单 '+fmt(pr)+' → '+fmt(br)+'。',f"抽查 {sku} 退款工单，按仓库、物流商和包装批次统计每千单破损量。对异常批次试用加固包装并跟踪赔付。",'售后负责人','refund',False,ca[-2:]+cb[-1:]+[r for r in cur['store'] if r['sku']==sku][-1:],sku,limit='退款与工单未逐单关联，不能将全部退款归为破损。')
    if items and items[0]['diff'] is not None and items[0]['diff']< -p['amount'] and (delta(items[0]['now']['gmv'],items[0]['old']['gmv']) or 0)*-100>=p['percent']:
        t=items[0];sku=t['sku']
        add('product',80+(14 if p['goal']=='成交增长' else 0),'哪个商品拖累了成交？',t['name']+' 减少 '+fmt(-t['diff'],'m'),'访客 '+dated_change(t['now'],t['old'],'visitors','n')+'，支付转化 '+dated_change(t['now'],t['old'],'conversion','%'),f'对照 {sku} 在售时段与活动券，分直播、商品卡和广告来源核查支付转化，优先复核降幅最大的渠道。','商品运营','gmv',True,[r for r in cur['store'][::-1] if r['sku']==sku][:2],sku)
    if gap('live') and (delta(x['live'],y['live']) or 0)<-.1:
        add('live',73,'直播成交哪里变了？','直播成交下降 '+fmt(-delta(x['live'],y['live']),'%'),'场观 '+dated_change(x,y,'views','n')+'，UV 价值 '+dated_change(x,y,'uv','m'),'选同主播、同时段和相近直播时长的场次，回看主推款讲解及挂车时间，比较商品点击后成交。','直播运营','uv',True,cur['live'][-2:]+old['live'][-1:])
    def market(rows):
        by=group(rows,'date')
        if any(len({r.get('category') for r in rs if r.get('category') is not None})!=1 for rs in by.values()):return None
        return total([next(r for r in rs if r.get('category') is not None) for rs in by.values()],'category')
    cat=delta(market(cur['market']),market(old['market'])) if coverage(cur['market'])==length(a,b) and coverage(old['market'])==length(c,d) else None
    g=delta(x['gmv'],y['gmv']) if gap('store') else None
    if cat is not None and g is not None and g<cat-.03:
        add('market',79,'本店跟上类目了吗？',f'本店增速低于类目 {(cat-g)*100:.1f} 个百分点。','类目 '+fmt(cat,'d')+'，本店 '+fmt(g,'d'),'核对同渠道、同规格和领券条件，先复盘落后类目的主推款，再决定是否测试优惠。','商品运营','gmv',True,cur['market'][-2:],limit='类目指数和竞品价格来自导入资料，需核实可比口径。')
    for r in cur['care']+cur['stock']:
        if r.get('warning') and r['warning'] not in ('无','0','否'):
            add('warning',110,'店铺有哪些违规提醒？',r['warning'],ref(r),'到抖店核对提醒原文、涉及商品和申诉期限，保存证据并确认整改责任人。','店铺负责人','warning',False,[r],r.get('sku',''));break
    for issue in issues:
        if issue['sku'] and issue['key'] in ('stock','product','care','ads'):
            issue['checks']=inspect_sku(cur,old,issue)
    issues.sort(key=lambda t:-t['rank'])
    return {k:v for k,v in locals().items() if k in 'db shop period p a b c d cur old x y plans split items blocked gaps warn issues sources pending g cat adchange'.split()}
def report(ctx):
    x,y,p,issues=ctx['x'],ctx['y'],ctx['p'],ctx['issues']
    res={k:ctx[k] for k in ('period','x','y','plans','split','items','gaps','warn','issues','cat','g','adchange','sources')}
    res['blocked']=list(ctx['blocked']);res['pending']=[ref(r)+' · '+attribution_gap(r) for r in ctx['pending']][:100]
    res['pendingCount']=len(ctx['pending'])
    res['goal']=p['goal'];res['target']=p['target']
    res['headline']=('成交'+('上升' if ctx['g']>0 else '下降' if ctx['g']<0 else '持平')+(' '+fmt(abs(ctx['g']),'%') if ctx['g'] else '')) if ctx['g'] is not None else '已整理可用报表'
    if ctx['adchange'] is not None:res['headline']+='，投产'+('提升' if ctx['adchange']>0 else '下降' if ctx['adchange']<0 else '持平')+(' '+fmt(abs(ctx['adchange']),'%') if ctx['adchange'] else '')
    res['summary']=((issues[0]['title']+' '+issues[0]['answer']) if issues else '当前可用数据未触发重点提醒，仍需留意缺少的数据源。')
    res['rows']={k:rows[-6:][::-1] for k,rows in ctx['cur'].items()}
    res['trends']={}
    b=ctx['b']
    start=shift(b,-13)
    recent=ledger(ctx['db'],ctx['shop'],start,b,['store','ads'])
    for k in recent:
        grouped=group(recent[k],'date')
        for i in range(14):
            for metric,v in agg(grouped.get(shift(start,i),[]),k).items():
                res['trends'].setdefault(metric,[]).append(v)
    return res
def measured(t,cur):
    k=t['metric'];sku=t.get('sku')
    kind=next((v for v in ('store','live','ads') if k in agg([],v)),None)
    if k=='pending':return sum(map(unready,cur['ads'])) if cur['ads'] else None
    if k in ('stock','overlap','out_minutes'):kind='stock'
    if not kind:return None
    arr=[r for r in cur[kind] if (not sku or r.get('sku')==sku) and (not t.get('plan') or r.get('plan_id')==t['plan'])]
    if k=='overlap' and any(r.get('overlap') and check_live(cur,r)[0]!='时长可容纳' for r in arr):return None
    if kind=='stock':return arr[-1].get(k) if arr and k=='stock' else total(arr,k)
    return agg(arr,kind)[k]
def verify(db,shop,t,b):
    if t['key']=='stock' and t.get('confidence') in ('待核验','时长冲突'):
        day=t['check_day'];cur=ledger(db,shop,day,day,['stock','live'])
        row=next((i for i in cur['stock'] if i['sku']==t['sku']),None)
        if not row or row.get('overlap') is None:return '仍缺少原始缺货记录。'
        if not row['overlap']:return '原日重叠时长已更正为零，请核对修正依据。'
        status,fact,_,_=check_live(cur,row)
        return status+' · '+fact+'请核对原始场次后人工确认。'
    if t['key'] in ('pending','gap'):
        if t.get('period'):
            updated=derive(db,shop,t['period'],fetch(db,shop))
            if t['key']=='gap':
                return '仍缺数据。'+'；'.join(updated['gaps']) if updated['gaps'] else '原对比期的覆盖问题已消除，请核实补录来源后关闭。'
            if updated['pending']:return f"两期仍有 {len(updated['pending'])} 条成交待核验。"+attribution_gap(updated['pending'][0])
            return '两期成交待核验记录已清零，请核对补录口径后关闭。'
        a=ledger(db,shop,t['start'],t['end'])
        if t['key']=='pending':
            return '原期间仍有成交待核验。' if any(map(unready,a['ads'])) else '请对照原期间归因口径及补录清单，确认完整后再关闭。'
        return '请回到原期间复核缺报清单，核对覆盖后再关闭。'
    if b<=t['end']:return '尚无更新日期，请切换至处理后的数据日期。'
    n=length(t['start'],t['end']);start=shift(b,1-n)
    if start<=t['end']:return '需要一段与原期间等长、无重叠的新数据。'
    cur=ledger(db,shop,start,b)
    m=measured(t,cur);baseline=t.get('baseline')
    if m is None or baseline is None:return '缺少同口径的后续记录，保留待核实状态。'
    for k in ('store','ads','stock','live'):
        if t['metric'] in (agg([],k) if k!='stock' else ['stock','out_minutes','overlap']):
            rs=[r for r in cur[k] if (not t.get('sku') or r.get('sku')==t['sku']) and (not t.get('plan') or r.get('plan_id')==t['plan'])]
            if coverage(rs)<n:return '复查期间有缺报，先补足同一范围的记录。'
    style='%' if t['metric']=='refund' else 'r'
    result='持平' if abs(m-baseline)<1e-9 else ('方向改善' if (m>baseline)==t['up'] else '未改善')
    return f'{start} 至 {b}，{fmt(baseline,style)} → {fmt(m,style)}，{result}。同期活动及客群可能变化，不能确认因果。'
def ask(db,shop,period,p,q,force=None,model=True):
    if re.search('直接.*(改价|调价|预算|停投|关闭|发送)|给.*发消息|修改预算|关闭计划|删除订单|导出.*(电话|手机|地址)|其他店铺.*(订单|账户)',q):
        return dict(answer='当前只有本店只读分析权限。可查看本店汇总或拟定操作，不能改价、调整预算、读取别店私有数据或对外发送。',trace=['权限核验 · 已拦截'],evidence=[],knowledge=[],route='blocked',model=None)
    choice=suggest(q) if model and not force else None
    key=force if force in NAMES else route(q,choice)
    if key=='unknown':return dict(answer='暂时无法确定你要查哪项经营数据。可注明商品、计划或指标，例如“哪款商品拖累成交”。',route=key,trace=['未能匹配经营问题'],evidence=[],knowledge=[],model=choice)
    a,b,c,d=period
    tr=['确认本店权限和时间范围',f'对比 {a} 至 {b} 与 {c} 至 {d}']
    evidence=[];result=[];seen=set()
    def tool(k):
        if k not in seen:
            seen.add(k);tr.append(TYPES[k]+f" · 本期 {len(cur[k])} 行，上期 {len(old[k])} 行")
            evidence.extend([ref(r) for r in cur[k][-1:]+old[k][-1:]])
        return cur[k],old[k]
    ctx=derive(db,shop,period,p)
    cur,old,x,y,items,plans,issues=[ctx[k] for k in ['cur','old','x','y','items','plans','issues']]
    names={r['sku']:r.get('name','') for k in ('stock','ads','market','care','store') for r in cur[k] if r.get('sku')}
    sku=next((i for i in sorted(names,key=len,reverse=True) if i.lower() in q.lower() or (names[i] and (names[i] in q or names[i].split()[0] in q))),None)
    explicit=sku
    focus=None
    if key in ('ads','history'):
        text=re.sub(r'\s+','',q.lower())
        focus=next((i for i in sorted(plans,key=lambda i:-len(i['id'])) if re.search('计划'+re.escape(i['id'].lower())+r'(?![a-z0-9_-])',text) or (i['name']!=i['id'] and i['name'] in q)),None)
        if not focus and re.search(r'计划[a-z0-9_-]+',text):
            return dict(answer='当前日期范围没有匹配的计划编号，请核对账户、计划 ID 与日期。',trace=tr,evidence=[],knowledge=[],route=key,model=choice)
        if focus:sku=focus['sku']
    if re.search(r'(?i)(?<![a-z0-9])[a-z]{1,5}\d{2,}(?![a-z0-9])',q) and not sku and not focus:
        return dict(answer='在本店所选期间找不到这个商品编号，请核对 SKU 和日期。',trace=tr,evidence=[],knowledge=[],route=key,model=choice)

    if key in ('overview','product','market','care','action','compare') or re.search('成交|GMV|gmv|销售',q):
        u,v=tool('store')
        if key not in ['action','care']:
            result.append(('店铺成交 '+dated_change(x,y,'gmv','m')+'。' if ctx['g'] is not None else '店铺成交缺少可比数据。'))
        if key in ('overview','product','market') and items and (not sku or any(t['sku']==sku for t in items)) and not (key=='overview' and re.search('roi|roas|投产',q.lower())):
            t=next((i for i in items if i['sku']==sku),items[0]);sku=t['sku']
            if t['diff'] is not None:
                result.append(t['name']+(' 是可比商品中最大拖累，' if t==items[0] and t['diff']<0 else '，')+'成交变化 '+fmt(t['diff'],'m')+'，支付转化 '+dated_change(t['now'],t['old'],'conversion','%')+'。')
                evidence.insert(0,t['source'])
            else:result.append('该商品缺少完整对比期。')
    if key in ('ads','history','compare','action','overview'):
        tool('ads')
        if ctx['pending']:result.append(f"有 {len(ctx['pending'])} 条成交待核验，不据此调整预算。")
        if key!='action':
            if ctx['adchange'] is not None:
                result.append('广告 ROAS '+dated_change(x,y,'roas','r')+'，消耗 '+dated_change(x,y,'spend','m')+'，归因支付 '+dated_change(x,y,'paid','m')+'。')
                if key=='overview' and (ctx['g'] or 0)>0 and ctx['adchange']<0:result.insert(0,'全店还包含其他渠道。广告归因支付的增幅低于消耗增幅，两者可以同时发生。')
            else:result.append('暂无可信的两期整体投产对比。')
            if key=='ads' and plans and re.search('花|消耗|预算|钱',q):
                top=max(plans,key=lambda t:t['now']['spend'] or -1)
                if top['now']['spend'] is not None:result.insert(0,'消耗最高的是 '+top['name']+'，花费 '+fmt(top['now']['spend'],'m')+'，占可用记录 '+fmt(ratio(top['now']['spend'],x['spend']),'%')+'。')
            if focus and (key!='history' or focus['state'] in ('可比计划','本期零消耗')):
                t=focus;label=t['name']+' · '+t['state']+'，本期 ROAS '+fmt(t['now']['roas'],'r')+'。'
                result.insert(0,label+('、'.join(t['drivers'])+'。' if t['drivers'] else t['reason']))
                evidence.insert(0,t['source'])
        if key=='history':
            tr.append('回查首投日期、暂停记录与同商品同阶段参照')
            for t in plans:
                if focus and focus!=t:continue
                if t['state'] in ('可比计划','本期零消耗'):continue
                h=t['bench'];info=t['reason']
                if h:info+=f"首投 {h['days']} 天 ROAS {fmt(h['current'],'r')}。同商品、目标及渠道的 {h['n']} 个历史计划，首 {h['days']} 天 ROAS 中位数 {h['median']:.2f}，仅作参考。"
                elif t['state']=='新增计划':info+='无足量同阶段参照，先核对目标。'
                if t.get('previous'):info+='最近有消耗日 '+t['previous']['date']+'。'
                result.append(t['name']+' · '+t['state']+'。'+info)
            z=ctx['split']
            if not z['unknown'] and plans:result.append('原有计划成交变化 '+fmt(z['existing'],'m')+'，新增计划账面贡献 '+fmt(z['new'],'m')+'，不等于因果增量。')
    if key in ('live','compare','action'):
        u,v=tool('live')
        if key!='action':
            if u:
                r=u[-1];result.append('最新场次 '+r['session']+'，场观 '+fmt(r['views'])+'，平均停留 '+fmt(r.get('stay'))+' 秒。')
                if 'live' not in ctx['blocked']:result.append('直播成交 '+dated_change(x,y,'live','m')+'，UV 价值 '+dated_change(x,y,'uv','m')+'。')
            else:result.append('缺少直播场次记录。')
            if key=='compare':result.insert(0,'直播成交与广告归因可能重叠，需同场次的付费与自然流量明细才能分清贡献。')
    if key in ('stock','action','product','market','compare','live') or any('转化率下降' in ''.join(i['drivers']) for i in plans) and key in ('ads','overview'):
        rs,_=tool('stock');rs=[r for r in rs if not sku or r['sku']==sku]
        if rs:
            r=max(rs[::-1],key=lambda v:stock_rank(cur,v))
            if key!='action':
                if re.search('够卖|还能卖|卖几天|能撑|撑几|还够',q):
                    result.append('可售库存快照只代表当时可售量。缺少按天的实际销售件数，订单数不能替代件数，无法推断可售天数。')
                if r.get('overlap'):
                    tool('live')
                    status,fact,action,liv=check_live(cur,r)
                    msg=status+' · '+fact+('不能由此认定全部损失。' if status=='时长可容纳' else action)
                    if status=='时长可容纳':result.append(msg)
                    else:result.insert(0,msg)
                    evidence[:0]=[ref(i) for i in liv[:3]]
                else:result.append(r['sku']+' 可售库存快照 '+fmt(r.get('stock'))+'，单次快照无法排除短时缺货。')
                if r.get('event') or r.get('coupon'):result.append('活动 '+(r.get('event') or '无记录')+'，优惠券 '+(r.get('coupon') or '未知')+'。')
                evidence.insert(0,ref(r))
        elif key!='action':result.append('本地未找到可用的库存流水，缺货情况待核验。')
    if key in ('market','product','action') or key=='overview' and (ctx['g'] or 0)<0:
        rs,prev=tool('market');cat=ctx['cat']
        if key!='action':
            if cat is None:result.append('没有同周期类目记录，无法判断行业走势。')
            else:
                result.append('类目变化 '+fmt(cat,'d')+'。')
                if ctx['g'] is not None:result.append(f"本店与类目增速相差 {(ctx['g']-cat)*100:+.1f} 个百分点。")
            if re.search('季|天[气冷]|淡旺|入冬',q) or (cat is not None and cat<0):
                prior=ledger(db,shop,months(a,-12),months(b,-12),['store'])['store'];tr.append('检索去年同期店铺数据')
                if coverage(prior)==length(months(a,-12),months(b,-12)):
                    result.append('去年同期记录成交 '+fmt(total(prior,'gmv'),'m')+'。')
                result.append('还需核对同类商品、活动与往年同期变化，不能仅凭同时下滑断定季节性。')
            for r in reversed(rs):
                if sku and r.get('sku')!=sku or r.get('comparable') not in ('是','true','1') or not r.get('rival_price'):continue
                v=next((u for u in reversed(prev) if u.get('rival')==r.get('rival') and u.get('sku')==r.get('sku') and u.get('comparable') in ('是','true','1')),None)
                price=next((s.get('price') for s in cur['stock'] if s['sku']==r.get('sku') and s['date']==r['date']),None)
                result.append(f"{r.get('sku','')} 同规格参照价 "+(fmt(v.get('rival_price'),'m')+' → ' if v else '')+fmt(r['rival_price'],'m')+'，本店 '+fmt(price,'m')+('，本店高出 '+fmt(price-r['rival_price'],'m') if price is not None and price>r['rival_price'] else '')+'。需复核领券条件，不直接跟价。')
                evidence.insert(0,ref(r));break
    if key in ('care','action') or key=='overview' and (delta(x['refund'],y['refund']) or 0)>0:
        rs,_=tool('care');rs=[i for i in rs if not explicit or i.get('sku')==explicit]
        if key!='action':
            result.append(('退款率 '+dated_change(x,y,'refund','%')+'。' if 'store' not in ctx['blocked'] else '退款记录不完整。'))
            if rs:
                r=max(rs,key=lambda v:v.get('broken',0));result.append(r['sku']+' '+r.get('warehouse','')+' 破损工单 '+fmt(r.get('broken'))+'，评价主题 '+r.get('complaint','未知')+'。不能由工单直接推断所有退款原因。');evidence.insert(0,ref(r))
            else:result.append('缺少售后工单明细，无法定位物流原因。')
    if key=='market' and re.search('评[分价]|服务|口碑',q):
        rows=[r for r in cur['market'] if (not explicit or r.get('sku')==explicit) and r.get('comparable') in ('是','true','1') and r.get('rival_rating') is not None and r.get('rating') is not None]
        if rows:
            r=next((s for s in reversed(rows) if s.get('sku')==sku),rows[-1])
            result.insert(0,r.get('sku','')+' 本店评分 '+fmt(r['rating'])+'，竞品评分 '+fmt(r['rival_rating'])+'。'+(r.get('rival_service') or '')+' 需核对评分周期与样本量，不能由分差推断流失。')
            evidence.insert(0,ref(r))
        else:result.insert(0,'缺少可比的双方评分，请先核实评价样本和周期。')
    if key=='overview' and re.search('利润|复购',q):result.insert(0,'贡献利润 '+fmt(x['profit'],'m')+'，复购人数占比 '+fmt(x['repeat'],'%')+'。')
    match=next((i for i in issues if i['key']==key and (not sku or sku==i['sku'])),None)
    if key in ('overview','action','compare') and issues:match=issues[0]
    if key=='overview' and re.search('roi|roas|投产',q.lower()):match=next((i for i in issues if i['key']=='ads'),None)
    if focus and match and match.get('plan')!=focus['id']:match=None
    if key=='history' and not plans:result.insert(0,'未导入计划明细，无法确认首次投放日期。')
    if key=='action' and issues:result.insert(0,issues[0]['title']+' '+issues[0]['proof'])
    if match:
        result.append((match['answer']+' ' if key not in ('product','stock') else '')+match['action']);evidence=match['refs']+evidence
    if key=='product' and len(result)>1:
        result[0],result[1]=result[1],result[0]
    if key=='market' and not re.search('评[分价]|服务|口碑|竞品|降价|竞对|对手|别家|便宜|隔壁店|价格优势',q):
        result.sort(key=lambda t:0 if '类目' in t or '季节' in t else 1)
    if key=='market' and not re.search('评[分价]|服务|口碑',q) and re.search('竞品|降价|竞对|对手|别家|便宜|隔壁店|价格优势',q):
        result.sort(key=lambda t:0 if '参照价' in t else 1)
        if not any('参照价' in t for t in result):result.insert(0,'没有同规格的可比竞品价格记录，无法确认是否降价。')
    if key=='action' and match:result=[match['action'],match['proof']]
    if key=='history':
        result.sort(key=lambda m:0 if '首投' in m or '缺报' in m or '复投' in m else 1)
    if key=='compare':
        result.sort(key=lambda m:0 if '归因可能重叠' in m else 1 if m.startswith(('直播成交 ','广告 ROAS','暂无可信','缺少直播')) else 2)
    if key=='ads':
        for pat,f,label,style in [('点击成本|点击单价|cpc','cpc','点击成本','m'),('点击率|ctr','ctr','广告点击率','%'),('客单价','aov','广告客单价','m'),('转化率','cvr','广告支付转化率','%')]:
            if not re.search(pat,q.lower()):continue
            m,n=(focus['now'],focus['old']) if focus else (x,y)
            if n is not None and m.get(f) is not None and n.get(f) is not None and (focus or 'ads' not in ctx['blocked']):
                hint='。'
                if re.search('涨|上升|提高|变高',q) and m[f]<=n[f]:hint='。这个周期没有上升，先核对提问所指的日期和计划。'
                if re.search('下降|跌|降低|变低',q) and m[f]>=n[f]:hint='。这个周期没有下降，先核对提问所指的日期和计划。'
                result.insert(0,(focus['name'] if focus else '整体')+label+' '+dated_change(m,n,f,style)+hint)
            else:result.insert(0,label+'缺少完整可比数据。')
            break
    tr.append('检索经营知识与本店复盘记录')
    if key=='care' and re.search('差评|控评|口碑|好评',q):
        result.insert(0,'先核对订单、评价主题与履约批次，为真实问题拟定补救方案。仅整理申诉依据，不诱导改评。')
    if key=='live' and re.search('每个|价值|UV|uv|人均',q):
        result.insert(0,'本期每位观看用户对应直播成交 '+fmt(x['uv'],'m')+'。跨场次观看人数未去重。')
    if key=='ads' and re.search('获客|新客成本',q):
        result.insert(0,'新客成本 '+dated_change(x,y,'cac','m')+'。' if 'ads' not in ctx['blocked'] and x['cac'] is not None and y['cac'] is not None else '缺少可比的新客成本，请核对新客数、消耗和回填状态。')
    if key=='product' and '排行' in q and items:
        top=sorted(items,key=lambda t:t['now']['gmv'] or 0,reverse=True)
        result.insert(0,'本期按成交金额排列，'+ '、'.join(t['name']+' '+fmt(t['now']['gmv'],'m') for t in top[:5])+'。')
    if key=='ads' and re.search('预算',q):
        result.insert(0,'广告消耗 '+fmt(x['spend'],'m')+'，预算进度 '+fmt(x['pace'],'%')+'。缺日预算时不推算进度。')
    if key=='product' and re.search('最好|最高|最大增长|最多成交',q) and items:
        top=max(items,key=lambda t:t['now']['gmv'] or 0)
        result=['按全渠道可用记录，'+top['name']+' 成交 '+fmt(top['now']['gmv'],'m')+'，在本期商品中最高。']+(['当前缺少商品卡单独口径，不能用全渠道数据判断商品卡排名。'] if '商品卡' in q else [])
        evidence=[top['source']];match=None
    if not result:result.append('可用记录不足以确定优先行动。请先检查数据覆盖与经营目标。')
    hits=retrieve(q,key,p,str(today()))
    if p.get('notes'):hits.append(dict(kind='preference',title='本店偏好 · '+p['goal'],text=p['notes']))
    # A related past incident can trigger one more read. It cannot set a factual conclusion.
    if key in ('overview','product','ads','care','history','market') and model and choice:
        oldhits=[h for h in hits if h['kind']=='memory']
        if oldhits:
            next_tool=suggest(oldhits[0]['text'])
            tr.append('本机千问复核相似案例，候选 '+LABELS[NAMES.index(next_tool)] if next_tool else '经验检索结束')
            for src,pat in [('stock','缺货|库存'),('care','售后|破损'),('live','直播'),('market','竞品')]:
                if src!=next_tool or src in seen or not re.search(pat,oldhits[0]['text']):continue
                findings=[s for s in tool(src)[0] if not sku or s.get('sku')==sku]
                if findings:
                    evidence.append(ref(findings[-1]))
                    r=findings[-1]
                    f={'stock':'stock','care':'broken','live':'views','market':'rival_price'}[src]
                    if r.get(f) is not None:result.append('根据历史案例补查 '+r['date']+' '+r.get('sku','')+' '+FIELDS[f].split('|')[0]+' '+fmt(r[f])+'。仅作线索。')
                break
    return dict(route=key,period=period,answer=' '.join(result[:3])[:600],extra=result[3:],evidence=list(dict.fromkeys(evidence))[:9],knowledge=hits,trace=tr,model=choice,issue=match,goal=p['goal'])
def question_period(q,period):
    b=period[1]
    for label,mode in [('前天','day'),('上周同日','weekday'),('周环比','week'),('月同比','monthY'),('月环比','month'),('季度同比','quarterY'),('季同比','quarterY'),('季环比','quarter'),('季度环比','quarter'),('今年','year'),('年度','year'),('本月','month'),('本周','week'),('本季度','quarter')]:
        if label in q:return dates(b,mode)
    if '七天' in q:return dates(b,'7')
    for days in (7,14,30,90):
        if re.search(r'(?:近|过去)\s*'+str(days)+r'\s*天',q):return dates(b,str(days))
    if '最近两周' in q:return dates(b,'14')
    if re.search('较上个?月|比上个?月|与上个?月比|和上个?月比',q):return dates(b,'month')
    if re.search('较上周|比上周|与上周比|和上周比',q):return dates(b,'week')
    if re.search('新计划|首投|计划.*(没有|缺|找不到)|上周.*(缺报|没有|无数据)',q):return period
    if '上周' in q:
        end=shift(b,-D(b).weekday()-1);return dates(end,'7')
    if '上月' in q or '上个月' in q:return dates(shift(b[:8]+'01',-1),'month')
    return period
