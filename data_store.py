"""Local, tenant-scoped business ledger. No raw files or customer identifiers are retained."""
import sqlite3, datetime as dt, json, re, csv, io, math, hashlib, uuid, os, zipfile, functools, contextlib
from pathlib import Path
BASE=Path(__file__).resolve().parent
STATE=Path(os.environ.get('SHOP_STATE',BASE/'.local-data'))
DB=STATE/'shops.sqlite3'
def today():return dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date()
def iso(v):
    if isinstance(v,dt.datetime):return str(v.date())
    t=str(v).strip().split(' ')[0].replace('/','-')
    return str(dt.date.fromisoformat(t))
def dump(x):return json.dumps(x,ensure_ascii=False,allow_nan=False,separators=(',',':'))
def new_id():return uuid.uuid4().hex
def connect():
    STATE.mkdir(mode=0o700,parents=True,exist_ok=True)
    db=sqlite3.connect(DB,timeout=12)
    db.row_factory=sqlite3.Row
    return db
def profile(name):
    return dict(name=name,goal='投产效率',target=2.5,percent=1,amount=1,notes='',memory=[],maps={},history=[])
def create(db,name):
    shop=new_id()
    db.execute('insert into shops values(?,?)',(shop,dump(profile(name))))
    return shop
def fetch(db,shop):
    r=db.execute('select profile from shops where id=?',(shop,)).fetchone()
    if not r:raise ValueError('找不到该店铺')
    return json.loads(r[0])
def save(db,shop,p):db.execute('update shops set profile=? where id=?',(dump(p),shop))
def init():
    with contextlib.closing(connect()) as db,db:
        db.executescript('''
        CREATE TABLE IF NOT EXISTS shops(id text primary key,profile text);
        CREATE TABLE IF NOT EXISTS facts(shop text,kind text,day text,item text,doc text,src text,line int,primary key(shop,kind,day,item));
        CREATE TABLE IF NOT EXISTS tasks(shop text,id text,doc text,primary key(shop,id));
        CREATE TABLE IF NOT EXISTS batches(shop text,id text,doc text,primary key(shop,id));
        ''')
        if not db.execute('select 1 from shops where id="demo"').fetchone():
            p=profile('麦岸精酿旗舰店')
            p['notes']='优先关注投产和成交。广告预算由投手确认。'
            p['memory']=[{'date':str(today()-dt.timedelta(days=36)),'text':'上次小麦白啤直播缺货后，运营在开播前核对可售库存，并准备同系列替代规格。'},{'date':str(today()-dt.timedelta(days=53)),'text':'运输破损集中在玻璃瓶组合装，售后曾尝试增加隔板。复查时按仓库和批次分组。'}]
            db.execute('insert into shops values(?,?)',('demo',dump(p)))
            seed(db)
def catalog(db,shop):
    return {r['kind']:dict(r) for r in db.execute('select kind,min(day) start,max(day) end,count(*) n,count(distinct day) days from facts where shop=? group by kind',(shop,))}
def ledger(db,shop,start,end,kinds=None):
    kinds=kinds or list(TYPES)
    result={k:[] for k in TYPES}
    q='SELECT kind,day,item,doc,src,line FROM facts WHERE shop=? AND day BETWEEN ? AND ? AND kind IN ('+','.join('?'*len(kinds))+') ORDER BY day,item'
    for k,d,i,doc,src,line in db.execute(q,[shop,start,end,*kinds]):
        result[k].append(dict(json.loads(doc),date=d,_key=i,_src=src,_line=line))
    return result
def tasks(db,shop):
    return [json.loads(r[0]) for r in db.execute('select doc from tasks where shop=? order by rowid desc',(shop,))]
def task_save(db,shop,t):db.execute('insert or replace into tasks values(?,?,?)',(shop,t['id'],dump(t)))
TYPES={'store':'抖店商品','ads':'千川计划','live':'百应直播','stock':'库存与活动','market':'行业与竞品','care':'售后与评价'}
FIELDS={
'date':'日期|统计日期|时间|day','sku':'商品ID|商品id|product_id|sku_id|商品编号','name':'商品名称|商品名|商品标题|product_name',
'gmv':'成交金额|支付GMV|店铺GMV|商品成交金额|支付金额','orders':'订单量|订单数|成交订单数|支付订单数','visitors':'访客数|商品访客数|访客量|UV','buyers':'支付人数|成交人数','refunds':'退款订单数|退款单量','repeat':'复购人数','profit':'贡献利润|利润',
'plan_id':'计划ID|广告计划ID|计划编号','plan_name':'计划名称|广告计划名称','spend':'消耗|总消耗|广告消耗|花费|stat_cost','impressions':'曝光|展示次数|展现数|展示数','clicks':'点击|点击次数|点击数','paid_orders':'归因支付订单|支付订单|广告支付订单','paid_revenue':'归因支付金额|广告成交金额|广告支付金额','new_customers':'新客数|新增客户数','budget':'预算|日预算','created':'创建日期|计划创建时间','first':'首次投放日期|首投日期','status':'投放状态|计划状态','attribution_status':'回填状态|归因回填状态','objective':'推广目标|投放目标','channel':'渠道|投放场景','audience':'人群|目标人群',
'session':'场次ID|直播间ID|场次','views':'场观|观看人数|直播间观看人数','stay':'平均停留时长|平均停留秒数','live_gmv':'直播成交金额|直播GMV|GPV','live_clicks':'商品点击人数|商品点击数','live_orders':'直播订单数|直播支付订单','duration':'开播分钟|直播时长分钟','host':'主播',
'stock':'当前库存|可售库存|库存|available_stock','out_minutes':'缺货分钟|缺货分钟数','overlap':'直播缺货分钟|直播重叠缺货分钟','event':'活动|促销活动','price':'本店到手价|到手价','coupon':'优惠券状态','out_range':'缺货时段',
'category':'类目成交金额|行业成交金额|类目指数','rival':'竞品名称|竞品','rival_price':'竞品到手价','rating':'本店评分','rival_rating':'竞品评分','comparable':'同规格可比|同口径','reference':'数据来源|来源','rival_service':'竞品服务',
'broken':'破损工单量|破损工单','tickets':'售后工单|售后工单量','bad':'差评数','reviews':'评价数','complaint':'高频问题|评价主题','response':'客服响应秒数','score':'体验分','warning':'违规提醒','warehouse':'仓库'}
SCHEMAS={k:v.split() for k,v in dict(store='date sku name gmv orders visitors buyers refunds repeat profit',ads='date sku plan_id plan_name impressions clicks spend paid_orders paid_revenue attribution_status new_customers budget created first status objective channel audience',live='date sku session views stay live_gmv live_clicks live_orders duration host',stock='date sku stock out_minutes overlap out_range price coupon event',market='date sku category rival rival_price rating rival_rating comparable reference rival_service',care='date sku broken tickets bad reviews complaint response score warning warehouse').items()}
REQUIRED={k:v.split() for k,v in dict(store='date sku gmv orders',ads='date sku plan_id impressions clicks spend',live='date session views live_gmv',stock='date sku',market='date',care='date sku').items()}
TEXT='sku name plan_id plan_name session event status objective channel audience coupon out_range rival comparable reference complaint warning warehouse host rival_service'.split()
COUNTS='orders visitors buyers refunds repeat impressions clicks paid_orders new_customers views live_clicks live_orders stock broken tickets bad reviews'.split()
def norm(s):return re.sub(r'[\s_\-（(](元[)）])?','',str(s)).lower().strip()
def preview(headers,kind='',custom=None):
    if kind and kind not in TYPES:raise ValueError('未知报表类型')
    matches=[]
    for k in [kind] if kind else TYPES:
        cols={norm(x):f for f in SCHEMAS[k] for x in [f,*FIELDS[f].split('|')]}
        if k=='ads':cols.update({'支付金额':'paid_revenue','成交金额':'paid_revenue','支付订单数':'paid_orders'})
        if k=='live':cols.update({'成交金额':'live_gmv','支付金额':'live_gmv'})
        m=[(custom or {}).get(h,cols.get(norm(h),'')) for h in headers]
        if any(x and x not in SCHEMAS[k] for x in m):raise ValueError('映射字段不属于本报表')
        matches.append((len(set(m)-{''})+2*len(set(m)&set(REQUIRED[k]))-3*len(set(REQUIRED[k])-set(m)),k,m))
    _,k,m=max(matches)
    return k,m
def readfile(name,data):
    if name.lower().endswith('.xlsx'):
        if not zipfile.is_zipfile(io.BytesIO(data)):raise ValueError('无效 Excel 文件')
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            if sum(i.file_size for i in z.infolist())>48000000:raise ValueError('工作簿解压后过大')
        try:import openpyxl
        except ImportError:raise ValueError('当前解释器缺少 openpyxl，请使用启动助手或改用 CSV')
        book=openpyxl.load_workbook(io.BytesIO(data),read_only=True,data_only=True,keep_links=False)
        sheet=book.active
        if (sheet.max_row or 0)>50001 or (sheet.max_column or 0)>150:raise ValueError('工作表超过 50000 行或 150 列')
        rows=[list(r) for r in sheet.values];book.close()
    else:
        try:s=data.decode('utf-8-sig')
        except UnicodeDecodeError:s=data.decode('gb18030')
        rows=list(csv.reader(io.StringIO(s),delimiter='\t' if '\t' in s.split('\n')[0] else ','))
    if not 2<=len(rows)<=50001:raise ValueError('需含表头及 1 至 50000 行数据')
    headers=[str(h or '').strip() for h in rows[0]]
    if len(headers)>150 or any(not h or len(h)>100 for h in headers) or len(set(headers))!=len(headers):raise ValueError('请检查空表头、重复表头或过多列')
    return headers,rows[1:]
def parse(kind,m,rows,fill):
    if len([v for v in m if v])!=len(set(m)-{''}):raise ValueError('多个原始列指向同一字段，请只保留一列')
    missing=set(REQUIRED[kind])-set(m)
    if missing:raise ValueError('请映射必需字段 '+'、'.join(sorted(missing)))
    out=[];keys=set()
    for line,row in enumerate(rows,2):
        if not any(str(x or '').strip() for x in row):continue
        try:
            if len(row)!=len(m):raise ValueError('列数与表头不一致')
            r={}
            for key,raw in zip(m,row):
                if not key or raw is None or str(raw).strip() in ('','--','—','N/A'):continue
                v=str(raw).strip()
                if key in ['date','created','first']:r[key]=iso(raw)
                elif key in TEXT:
                    if len(v)>160:raise ValueError('文本过长，请勿导入个人信息')
                    r[key]=v
                elif key=='attribution_status':r[key]={'已完成':'complete','已回填':'complete','未核实':'unknown','回填中':'pending'}.get(v,v.lower())
                else:
                    n=float(v.replace('¥','').replace('￥','').replace(',',''))
                    if not math.isfinite(n) or abs(n)>1e13 or (n<0 and key!='profit') or (key in COUNTS and not n.is_integer()):raise ValueError(key+' 数字无效')
                    r[key]=int(n) if key in COUNTS else n
            if any(x not in r for x in REQUIRED[kind]):raise ValueError('缺少必填值')
            if kind=='ads':
                if r.setdefault('attribution_status',fill) not in ('complete','unknown','pending'):raise ValueError('回填状态无效')
                if r.get('paid_orders')==0 and r.get('paid_revenue'):raise ValueError('零单有成交金额')
                if r.get('first') and r.get('created','')>r['first']:raise ValueError('首投早于创建时间')
                if (r['spend'] or r['clicks'] or r['impressions']) and max(r.get('first',''),r.get('created',''))>r['date']:raise ValueError('投放早于创建或首投时间')
            if kind=='stock' and (r.get('out_minutes',0)>1440 or r.get('overlap',0)>r.get('out_minutes',1440)):raise ValueError('请核对缺货分钟数')
            if kind=='market' and len(r)<2:raise ValueError('缺少市场数据')
            if kind in ['care','stock'] and len(r)<3:raise ValueError('没有可识别的业务列')
            key=item(kind,r);date=r.pop('date')
            if (date,key) in keys:raise ValueError('同日同维度数据重复，请先核对')
            keys.add((date,key));out.append((kind,date,key,dump(r),line))
        except (ValueError,OverflowError) as e:raise ValueError('第 '+str(line)+' 行 '+str(e)) from None
    if not out:raise ValueError('无有效行')
    return out
def item(k,r):
    return dump([r.get('sku',''),r.get('plan_id',''),r.get('session',''),r.get('rival','')])
def seed(db):
    pack=[]
    def add(k,**r):
        pack.append(('demo',k,str(day),item(k,r),dump(r),'模拟 · '+TYPES[k],len(pack)+2))
    end=today()-dt.timedelta(days=1)
    for offset in range(799,-1,-1):
        day=end-dt.timedelta(days=offset);i=day.toordinal()
        w=1+.15*(day.weekday()>=5)+.05*math.sin(i/13)+.15*math.sin((day.month-3)*math.pi/6)
        for j,(sku,name) in enumerate([('W01','小麦白啤 12 罐装'),('L02','经典拉格 24 罐装'),('G03','琥珀艾尔礼盒')]):
            last=offset==0
            vis=round((9600-1800*j)*w*(1.18 if last and j==1 else 1))
            buyers=round(vis*(.046+.003*j)*([.62,1.11,1.07][j] if last else 1))
            orders=buyers+5;amount=orders*[89,135,169][j]
            add('store',sku=sku,name=name,gmv=amount,orders=orders,visitors=vis,buyers=buyers,refunds=round(orders*(.096 if last and j==2 else .034)),profit=round(amount*.23),repeat=round(buyers*.16))
            add('stock',sku=sku,stock=[120,855,520][j],price=[89,135,169][j],out_minutes=85 if last and j==0 else 0,overlap=85 if last and j==0 else 0,out_range='20:15–21:40' if last and j==0 else '',event='双十二' if day.month==12 and day.day==12 else '',coupon='正常')
            add('care',sku=sku,broken=19 if last and j==2 else 2,tickets=25 if last and j==2 else 6,reviews=67,bad=10 if last and j==2 else 1,complaint='包装破损' if j==2 else '配送时效',warehouse='嘉兴仓' if j==2 else '杭州仓',response=24,score=4.8)
            add('market',sku=sku,category=round(880000*w),rival='同规格参照款',rival_price=[79 if offset<3 else 89,139,179][j],comparable='是',rating=4.6,rival_rating=4.8,reference='行业模拟样本')
            add('live',sku=sku,session='S'+str(i)+'-'+sku,views=round(4200*w),stay=56,live_gmv=round(amount*.34),live_clicks=900,live_orders=round(orders*.3),host='小麦',duration=180)
        for j,pid in enumerate(['A','B','C','D','E']):
            age=[690,620,530,240,2][j]
            if offset>age:continue
            sku=['W01','L02','G03','W01','W01'][j];n=round([3600,2900,1600,1850,2100][j]*w)
            click=round(n/1.65);qty=round(click*(.048 if pid!='E' else .034)*(.52 if last and j in (0,3) else 1))
            add('ads',sku=sku,plan_id=pid,plan_name=['白啤自播','拉格放量','礼盒推广','白啤复购','冬季新客'][j],spend=n,impressions=click*40,clicks=click,paid_orders=qty,paid_revenue=qty*[89,135,169,89,89][j],attribution_status='complete',new_customers=round(qty*.65),budget=4500 if j==0 else 3200,created=str(end-dt.timedelta(days=age)),first=str(end-dt.timedelta(days=age)),objective='支付',channel='直播',audience='新客' if j in (0,4) else '全量')
    db.executemany('insert into facts values(?,?,?,?,?,?,?)',pack)
