from local_model import *
from operations import route
import json
inputs=[('哪个商品拖累了成交？','product'),('是直播还是投放的问题？','compare'),('今天只做一件事呢？','action'),('新计划和谁比？','history'),('有没有竞品降价？','market'),('为什么成交增长了，投产却在下降？','overview'),('这款啤酒库存还剩多少','stock'),('如何减少退款','care'),('为什么点击成本上涨了','ads'),('直播场观趋势','live'),('货还够卖几天','stock'),('对手比我们便宜多少','market'),('钱都花在哪里了','ads'),('最近谁在掉量','product'),('酒瓶碎了怎么办','care')]
result=[]
for q,key in inputs:
    m=suggest(q);out=route(q,m)
    result.append(dict(q=q,expected=key,model=m,actual=out,passed=out==key));print(q,m,out,flush=True)
assert all(i['model'] for i in result)
path=Path(__file__).resolve().parent/'routes.json'
path.write_text(json.dumps(result,ensure_ascii=False))
additional=[('我该先抓哪个问题','action'),('新投的推广组效果和以前的比呢','history'),('昨天卖货成交金额多少','overview'),('本周直播进房的人多了么','live'),('退款的人集中在哪件货上','care'),('谁家到手价更低','market'),('付费引流和主播哪边有问题','compare'),('付费流量越来越贵的原因','ads'),('哪个单品贡献了最多的负增长','product'),('主推款还能撑几场','stock'),('买家说快递送来时罐子瘪了','care'),('我们比同类目落后了多少','market'),('过去七天销售趋势','overview'),('仓里还剩几箱','stock'),('投放预算花到什么程度了','ads'),('让运营马上处理哪个异常','action'),('把以前相似的投放组找出来','history'),('商品卡表现最好的是谁','product'),('每个看播用户带来多少钱','live'),('广告下单和直播成交能直接合计吗','compare')]
more=[]
for q,key in additional:
    m=suggest(q);out=route(q,m)
    more.append(dict(q=q,expected=key,model=m,actual=out,passed=out==key))
assert all(i['model'] for i in more)
path.with_name('routes-holdout.json').write_text(json.dumps(more,ensure_ascii=False))
print('新问法',sum(x['passed'] for x in more),'/',len(more))
blind=[('单品成交排行可以看一下吗','product'),('运输过程中压坏的多不多','care'),('这次获客代价是不是更大了','ads'),('上个月生意整体有起色吗','overview'),('我跟隔壁店相比有没有价格优势','market'),('直播的流量和广告引流哪边更弱','compare'),('断货波及了几分钟','stock'),('刚起量的推广有没有类似案例','history'),('手上事情太多先干哪件','action'),('看播观众停留得久不久','live'),('我们店的营业额和上月比怎么样','overview'),('跑量花销近七天高了多少','ads'),('近期出库后漏液严重吗','care'),('主播带货时人均成交如何','live'),('同行卖得好还是我们好','market'),('新的推广计划冷启动参考哪个好','history'),('大促开始前还有货吗','stock'),('先处理售后还是广告','action'),('拉低总额的单品是哪几个','product'),('付费推广和直播能叠加计算吗','compare')]
out=[]
for q,key in blind:
    m=suggest(q);out.append(dict(q=q,expected=key,model=m,actual=route(q,m),passed=route(q,m)==key))
assert all(i['model'] for i in out)
path.with_name('routes-new.json').write_text(json.dumps(out,ensure_ascii=False))
print('补充检验',sum(x['passed'] for x in out),'/',len(out))
final=[('这几天直播间平均能留住观众多久','live'),('哪个SKU表现最让人担心','product'),('新品首投没基数怎么判断','history'),('本周点击单价有变化吗','ads'),('类目大盘跟店里走势一样吗','market'),('今天第一件工作是什么','action'),('断货时间跟开播时间重合了吗','stock'),('看看月同比整体订单','overview'),('看播人数比之前低吗','live'),('包裹寄到客户手上有碎瓶','care'),('对比一下投流和直播间的成交','compare'),('本季度利润及复购表现','overview'),('跟去年比市场有没有变冷','market'),('之前暂停的推广现在重新跑了','history'),('配送服务影响评分了吗','care'),('人手不够只能先解决一个','action'),('这周是哪个商品卖得少了','product'),('优惠券还能用么','stock'),('老客推广花出去的费用变多了吗','ads'),('直播间销售额跟投放回报能合并吗','compare')]
tests=[]
for q,key in final:
    m=suggest(q);actual=route(q,m)
    tests.append(dict(q=q,expected=key,model=m,actual=actual,passed=key==actual))
assert all(i['model'] for i in tests)
path.with_name('routes-final.json').write_text(json.dumps(tests,ensure_ascii=False))
print('最终新增问法',sum(t['passed'] for t in tests),[t for t in tests if not t['passed']])
