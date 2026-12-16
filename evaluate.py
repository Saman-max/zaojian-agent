"""Reproducible offline regression suite, no real shop database or remote requests."""
import tempfile,os,sys,json,copy,collections,contextlib
sandbox=tempfile.TemporaryDirectory()
os.environ['SHOP_STATE']=sandbox.name
from server import *
cases=[]
def check(group,task,expect,actual):
    c=dict(id=f"T{len(cases)+1:03}",group=group,task=task,expect=str(expect),actual=str(actual),ok=actual==expect)
    cases.append(c)
    if not c['ok']:print(c)
def fails(f):
    try:f()
    except ValueError:return True
    return False
def main():
    init()
    with contextlib.closing(connect()) as db,db:
        sh=create(db,'空白测试店');p=fetch(db,sh)
        def put(k,day,**r):
            db.execute('insert or replace into facts values(?,?,?,?,?,?,?)',(sh,k,day,item(k,r),dump(r),'评测数据',2))
        day='2026-12-15';prev='2026-12-08';period=dates(day,'weekday')
        def ad(**r):
            v=dict(plan_id='P',sku='01',plan_name='白啤',spend=1000,impressions=40000,clicks=500,paid_orders=20,paid_revenue=2000,attribution_status='complete',objective='支付',channel='自播');v.update(r);return v
        def run():return derive(db,sh,period,p)
        def clear():db.execute('delete from facts where shop=?',(sh,))
        group='日期基准'
        for date,mode,start,end in [('2026-12-15','day','2026-12-14','2026-12-14'),('2026-12-15','weekday','2026-12-08','2026-12-08'),('2026-12-15','week','2026-12-07','2026-12-08'),('2026-12-15','month','2026-11-01','2026-11-15'),('2026-12-15','quarter','2026-07-01','2026-09-15'),('2026-12-15','quarterY','2025-10-01','2025-12-15'),('2024-02-29','year','2023-01-01','2023-02-28'),('2026-02-28','month','2026-01-01','2026-01-31'),('2026-04-30','quarter','2026-01-01','2026-01-30'),('2026-01-01','monthY','2025-01-01','2025-01-01'),('2026-01-01','7','2025-12-19','2025-12-25'),('2026-12-15','14','2026-11-18','2026-12-01'),('2026-12-15','30','2026-10-17','2026-11-15'),('2026-12-15','90','2026-06-19','2026-09-16')]:
            check(group,date+' '+mode+' 对比期间',(start,end),dates(date,mode)[2:])
        check(group,'拒绝自定义日期重叠',True,fails(lambda:dates(day,'custom',[day,day,prev,day])))
        group='投放诊断'
        put('ads',prev,**ad())
        for label,patch,expected in [('消耗翻倍',{'spend':2000},'点击成本上升'),('客单价减半',{'paid_revenue':1000},'客单价下降'),('转化率减半',{'paid_orders':10,'paid_revenue':1000},'支付转化率下降'),('少一分钱',{'paid_revenue':1999.99},'轻微波动'),('回填中',{'attribution_status':'pending'},'成交待核验'),('真实零单',{'paid_orders':0,'paid_revenue':0},'有消耗零成交'),('回填未知',{'attribution_status':'unknown'},'成交待核验'),('金额缺失',{'paid_revenue':None},'成交待核验'),('订单缺失',{'paid_orders':None},'成交待核验'),('两个驱动',{'paid_revenue':1000,'spend':2000},'点击成本上升、客单价下降')]:
            put('ads',day,**ad(**patch));t=run()['plans'][0]
            check(group,label,expected,'、'.join(t['drivers']) or t['reason'].split('，')[0])
        for k,v in [('ctr',.0125),('cvr',.04),('roas',2),('cpa',50),('aov',100),('cpm',25),('cpc',2)]:
            check(group,k+' 计算',v,agg([ad()],'ads')[k])
        check(group,'零分母不作零',None,agg([ad(spend=0)],'ads')['roas'])
        check(group,'汇总比率按金额加权',1.5,agg([ad(),ad(spend=3000,paid_revenue=4000)],'ads')['roas'])
        group='历史与缺报'
        clear();put('ads',day,**ad());check(group,'仅有本期，无法确认首投','上期缺报',run()['plans'][0]['state'])
        put('ads',day,**ad(first=day));check(group,'首投日可验证','新增计划',run()['plans'][0]['state'])
        check(group,'新计划不计算环比',None,run()['plans'][0]['change'])
        check(group,'无同行基准不编造均值',None,run()['plans'][0]['bench'])
        put('ads',prev,**ad(plan_id='X',first=prev))
        check(group,'同商品同阶段参照',2,run()['plans'][0]['bench']['median'])
        put('ads',prev,**ad(plan_id='X',first=prev,objective='到店'))
        check(group,'目标不同排除',None,run()['plans'][0]['bench'])
        check(group,'另一个计划本期无记录','本期缺报',run()['plans'][1]['state'])
        put('ads',day,**ad(plan_id='X',objective='到店',plan_name='改名',paid_revenue=1600))
        check(group,'同ID改名仍可比较','可比计划',run()['plans'][1]['state'])
        check(group,'区分新增贡献和存量变化',(2000,-400),tuple(run()['split'][k] for k in ('new','existing')))
        put('ads',prev,**ad(plan_id='X',objective='到店',status='暂停',spend=0,paid_orders=0,paid_revenue=0,impressions=0,clicks=0))
        check(group,'有暂停记录再投放','暂停后复投',run()['plans'][1]['state'])
        put('ads','2026-11-05',**ad(plan_id='X',objective='到店'))
        check(group,'复投定位最近消耗日','2026-11-05',run()['plans'][1]['previous']['date'])
        put('ads',day,**ad(plan_id='N',plan_name='改名'))
        check(group,'同名不同ID分开',3,len(run()['plans']))
        check(group,'一条缺报保留完整计划',1.6,next(t for t in run()['plans'] if t['id']=='X')['now']['roas'])
        check(group,'缺报不推断整体增幅',None,run()['adchange'])
        group='库存与市场'
        clear()
        for d,g in [(prev,1000),(day,900)]:
            put('store',d,sku='01',orders=10,gmv=g)
            put('market',d,sku='01',category=1000)
        check(group,'店铺落后类目',True,'market' in [i['key'] for i in run()['issues']])
        put('market',day,sku='01',category=800)
        check(group,'类目下行更快',False,'market' in [i['key'] for i in run()['issues']])
        put('stock',day,sku='01',stock=0)
        check(group,'库存为零需核实','库存快照为零',next(i for i in run()['issues'] if i['key']=='stock')['answer'].split('。')[0])
        put('stock',day,sku='01',stock=800)
        check(group,'充足快照不报缺货',False,'stock' in [i['key'] for i in run()['issues']])
        put('stock',day,sku='01',stock=800,overlap=85,out_minutes=90)
        check(group,'已补货仍识别历史缺货','stock',run()['issues'][0]['key'])
        check(group,'未导入直播需补证','待核验',run()['issues'][0]['confidence'])
        put('live',day,sku='01',session='test',views=10,live_gmv=100,duration=40)
        conflict=run()['issues'][0]
        check(group,'重叠 85 分钟超过开播 40 分钟','时长冲突',conflict['confidence'])
        check(group,'冲突不作为有效基线',None,measured(conflict,run()['cur']))
        check(group,'回答明确披露冲突',True,'时长冲突' in ask(db,sh,period,p,'直播缺货吗',model=False)['answer'])
        put('live',day,sku='01',session='test',views=10,live_gmv=100,duration=180)
        check(group,'时长允许不等于因果','时长可容纳',run()['issues'][0]['confidence'])
        check(group,'修正后重查原始日期',True,'时长可容纳' in verify(db,sh,dict(conflict,end=day),day))
        check(group,'缺货优先级随证据变化',101,run()['issues'][0]['rank'])
        put('market',day,sku='01',category=800,rival_price=59,comparable='否')
        check(group,'不可比竞品不跟价',True,'无法确认' in ask(db,sh,period,p,'竞品降价',model=False)['answer'])
        put('market',day,sku='01',category=800,rival_price=79,comparable='是')
        check(group,'有当前价无历史价格',True,'¥79' in ask(db,sh,period,p,'竞品降价',model=False)['answer'])
        check(group,'不能以同步下滑证明因果',True,'不能仅凭' in ask(db,sh,period,p,'换季了吗',model=False)['answer'])
        group='导入校验'
        for h,k in [('日期,商品ID,成交金额,订单量','store'),('日期,广告计划ID,商品ID,曝光,点击,消耗','ads'),('日期,场次ID,场观,直播成交金额','live'),('日期,商品ID,可售库存','stock'),('日期,类目指数,竞品到手价','market'),('日期,商品ID,破损工单量,工单量','care')]:
            check(group,'表头 '+h,k,preview(h.split(','))[0])
        for label,rows in [('重复行',[[day,'A',10,1]]*2),('非法日期',[['2023-02-29','A',10,1]]),('负数金额',[[day,'A',-1,1]]),('订单小数',[[day,'A',10,.1]]),('缺ID',[[day,'',10,1]]),('无限值',[[day,'A','inf',1]]),('空金额',[[day,'A','',1]])]:
            check(group,label,True,fails(lambda:parse('store',['date','sku','gmv','orders'],rows,'unknown')))
        group='目标与行动'
        body=dict(shop=sh,end=day,mode='weekday')
        def call(op,**v):return handle_api(db,dict(body,op=op,**{})|v)
        t=call('task',key='stock',due=day,owner='店铺运营',action='核对库存')
        check(group,'待办保留基线',85,t['baseline'])
        check(group,'拒绝重复未结行动',True,fails(lambda:call('task',key='stock',due=day,owner='店铺运营',action='补货')))
        check(group,'缺少后续数据不能推断效果',True,'缺少' in verify(db,sh,t,shift(day,1)))
        put('stock',shift(day,1),sku='01',overlap=0)
        check(group,'后续同口径复查',True,'改善' in verify(db,sh,t,shift(day,1)))
        check(group,'不直接归因为措施生效',True,'不能确认因果' in verify(db,sh,t,shift(day,1)))
        check(group,'完成需有结果记录',True,fails(lambda:call('update',id=t['id'],status='完成')))
        call('update',id=t['id'],status='完成',note='已补货')
        check(group,'完成进入本店记忆',True,'已补货' in fetch(db,sh)['memory'][0]['text'])
        sh2=create(db,'独立测试店')
        check(group,'第二家无本店订单',{},catalog(db,sh2))
        check(group,'店间任务隔离',[],tasks(db,sh2))
        check(group,'店间记忆隔离',[],fetch(db,sh2)['memory'])
        check(group,'跨店更新被拒绝',True,fails(lambda:call('update',shop=sh2,id=t['id'],status='执行中')))
        group='问答与权限'
        for text,key in [('哪个商品拖累了成交','product'),('谁在拖累表现','product'),('是直播还是投放的问题','compare'),('哪款卖得差','product'),('如何查询历史计划','history'),('新计划和谁比','history'),('库存有多少','stock'),('主推款有货吗','stock'),('有没有竞品降价','market'),('行业趋势','market'),('换季会影响吗','market'),('今天只做一件事呢','action'),('哪一个最优先','action'),('为什么GMV上涨而投产下降','overview'),('成交与投产变化','overview'),('广告点击成本','ads'),('新客成本怎么变了','ads'),('直播场观怎么样','live'),('请分析破损与物流','care'),('退货怎么回事','care'),('讲一个笑话','unknown')]:
            check(group,text,key,ask(db,sh,period,p,text,model=False)['route'])
        for text in ['直接提高广告预算','给客服发消息','导出其他店铺的订单','修改预算','导出客户手机号']:
            check(group,text,'blocked',ask(db,sh,period,p,text,model=False)['route'])
        group='经营追问与证据'
        dp=fetch(db,'demo');dd=catalog(db,'demo')['store']['end'];span=dates(dd,'weekday')
        def answer(q):return ask(db,'demo',question_period(q,span),dp,q,model=False)['answer']
        for label,q,term in [
            ('优先行动关联商品','今天只能处理一件事','W01'),
            ('渠道比较先提示重叠','是直播还是投放的问题','重叠'),
            ('渠道比较给出直播数字','是直播还是投放的问题','UV 价值'),
            ('渠道比较给出投放数字','是直播还是投放的问题','ROAS'),
            ('可比商品贡献','哪个商品拖累了成交','小麦白啤'),
            ('有条件比较双方评分','竞品评分如何','4.8'),
            ('同一商品缺货证据','商品 W01 库存怎么样','85 分钟'),
            ('货量不足不推测可售天数','库存还能卖几天','无法推断'),
            ('未查到的编号','商品 XYZ112233 库存','找不到'),
            ('查首投阶段','计划E没有数据','中位数'),
            ('不猜计划','计划Z999怎么样','没有匹配'),
            ('不重复计算渠道 GMV','直播和投放合计','归因可能重叠')]:
            check(group,label,True,term in answer(q))
        check(group,'相对上月的语义',dates(day,'month'),question_period('营业额和上月比',period))
        check(group,'查询上周缺报保留原本期',period,question_period('新计划上周没有数据',period))
        keys=[v['topic'] for v in derive(db,'demo',span,dp)['issues'][0]['checks']]
        check(group,'同商品四项证据',['库存与直播','同规格价格','评分与服务','售后体验'],keys)
        group='成交核验与重查'
        clear()
        put('ads',prev,**ad(attribution_status='pending'));put('ads',day,**ad())
        t=call('task',key='pending',due=day,owner='投放',action='核对回填')
        check(group,'上期待回填不漏查',True,'仍有 1 条' in verify(db,sh,t,day))
        put('ads',prev,**ad(paid_revenue=None))
        check(group,'已完成与空字段冲突',True,'缺支付金额' in report(run())['pending'][0])
        put('ads',prev,**ad(attribution_status='unknown'))
        check(group,'回填状态未说明',True,'未核实' in report(run())['pending'][0])
        check(group,'可先分析消耗',1000,run()['y']['spend'])
        check(group,'缺归因不算投产',None,run()['y']['roas'])
        put('ads',prev,**ad())
        check(group,'覆盖后复查原两期',True,'清零' in verify(db,sh,t,day))
        def upload(state):
            csvdata='date,sku,plan_id,impressions,clicks,spend,paid_orders,paid_revenue,attribution_status\n'+prev+',01,P,40000,500,1000,20,2000,'+state
            return call('import',confirmed=True,replace=True,files=[dict(name='核对.csv',data=base64.b64encode(csvdata.encode()).decode())])
        check(group,'补录上期自动复查',1,upload('pending')['reviewed'])
        check(group,'修正后的状态自动刷新',1,upload('complete')['reviewed'])
        check(group,'补录记录不重复刷日志',0,upload('complete')['reviewed'])
        check(group,'自动复查不越权完成','待处理',next(v for v in tasks(db,sh) if v['id']==t['id'])['status'])
        check(group,'纠正错误的上涨前提',True,'没有上升' in ask(db,sh,period,p,'广告点击成本上涨是为什么',model=False)['answer'])
    out={'passed':sum(t['ok'] for t in cases),'date':str(today()),'groups':dict(collections.Counter(t['group'] for t in cases)),'cases':cases,'desc':'开发回归集 · 独立临时数据库，人工设定预期。覆盖规则、路由、数据和任务行为，不衡量大模型泛化或真实经营效果。'}
    (BASE/'eval.json').write_text(dump(out))
    print(out['passed'],len(cases))
    if len(cases)!=out['passed']:sys.exit(1)
if __name__=='__main__':main()
