'use strict';
// A bounded planner. Each check can request more read-only calculations.
function investigate(x,y,parts,all){
 const tools=[],q=['coverage'],seen=new Set(),push=k=>q.push(k);
 const log=(name,detail)=>tools.push({name,detail});
 const checks={
  coverage(){
   if(x.roas==null||y.roas==null){
    log('检查可比性',x.paid_revenue==null||y.paid_revenue==null?'成交状态尚未确认，不能把空值当作零成交。':'至少一天消耗为零，无法用成交额除以消耗比较投产。')
    log('核对已知数据','消耗 '+money(x.spend)+' → '+money(y.spend)+'，点击 '+x.clicks+' → '+y.clicks+'。')
    return
   }
   log('核对投产',money(y.paid_revenue)+' ÷ '+money(y.spend)+' = '+decimal(y.roas)+'，按两天各自的消耗计算。');
   if(parts)push('impact')
  },
  impact(){
   const n=['点击成本',all?'订单与点击之比':'点击转化率','客单价'];
   log('拆解贡献',n.map((v,i)=>v+' '+(parts[i]>=0.005?'+':'')+(Math.abs(parts[i])<0.005?'≈ 0':decimal(parts[i]))).join('，')+'。');
   if(y.roas>x.roas*.99||x.roas-y.roas<.005)return;
   [...parts.keys()].sort((i,j)=>parts[i]-parts[j]).forEach(i=>{if(parts[i]<-.0001)push(['cost','pay','cart'][i])})
  },
  cost(){
   log('核对流量成本','千次曝光成本 '+money(x.cpm)+' → '+money(y.cpm)+'，点击率 '+pct(x.ctr)+' → '+pct(y.ctr)+'。');
   if(y.cpm>x.cpm*1.01)push('audience');
   if(y.ctr<x.ctr*.99)push('creative')
  },
  audience(){log('检查出价与人群','缺少分版位出价和人群明细。先固定相同人群和版位，核对出价变更时间与成本上涨时段是否吻合。')},
  creative(){log('检查素材','按相同人群与版位对比新旧素材的点击率，再看支付订单，避免只追求点击。')},
  pay(){
   log('检查支付表现',x.clicks+' 次点击、'+x.paid_orders+' 单，对比 '+y.clicks+' 次点击、'+y.paid_orders+' 单。订单成本从 '+money(x.cpa)+' 变为 '+money(y.cpa)+'。');
   push('supply')
  },
  supply(){log('核实商品承接','尚未提供分时库存和优惠券记录。不能将转化下滑归因于缺货，也不能据此认定人群质量变差。')},
  cart(){log('核对订单价值','订单数 '+x.paid_orders+' → '+y.paid_orders+'，客单价 '+money(x.aov)+' → '+money(y.aov)+'。还需 SKU 销售结构和折扣明细才能解释差异。')}
 };
 while(q.length){let k=q.shift();if(!seen.has(k)){seen.add(k);checks[k]()}}
 return tools
}
function present(x,y,parts,all,topic){
 const route=investigate(x,y,parts,all);
 $('steps').replaceChildren();$('stepLabel').textContent='查看调查过程 · '+route.length+' 步';
 for(const s of route){const line=node('div','');line.append(node('b',s.name),node('span',s.detail));$('steps').append(line)}
 const out=$('chart');out.replaceChildren();
 if(parts){
 const scale=Math.max(.000001,...parts.map(Math.abs));
 const names=['点击成本',all?'订单 / 点击':'点击转化率','客单价'];
 out.append(node('small','各项对投产比变化的贡献'));
 parts.forEach((v,i)=>{
 const row=node('div','');row.className='measure';
 let rail=node('div',''),bar=node('div','');rail.className='rail';bar.className=v<0?'neg':'pos';bar.style.width=Math.abs(v)<.005?'0%':Math.abs(v)/scale*50+'%';rail.append(bar);
 row.append(node('span',names[i]),rail,node('strong',Math.abs(v)<.005?'0.00':(v>0?'+':'')+decimal(v)));out.append(row)
 });
 }
 const response=$('reply');response.hidden=true;response.replaceChildren();
 $('ask').value='';$('asks').replaceChildren();
 const options=parts?[...new Set([topic,'可以加预算吗？','如何验证改善？'])]:[topic,'如何验证改善？'];
 function answer(t){
  let msg='';
  if(!parts)msg=/验证/.test(t)?'先确认两个日期都有实际消耗，金额和订单完整且已回填。再按同一口径重算，核对投产比是否恢复。':$('meaning').textContent+' '+$('act').textContent;
  else if(/预算|放量|加钱|提价|扩量/.test(t))msg='未提供毛利、退款、目标投产和增量回报，暂不建议直接加预算。先比较同人群、同版位下新增消耗带来的净成交。';
  else if(/人群|定向|出价|竞价/.test(t))msg='没有人群分组数据，不能认定定向失效。对比同版位的原人群与拓展人群，分别核对千次曝光成本、点击率和支付订单成本。';
  else if(/点击|流量|素材|cpc/i.test(t))msg='点击成本 '+money(x.cpc)+' → '+money(y.cpc)+'。千次曝光成本 '+money(x.cpm)+' → '+money(y.cpm)+'，点击率 '+pct(x.ctr)+' → '+pct(y.ctr)+'。'+(y.cpc<=x.cpc?'这两天点击没有变贵。':y.ctr<x.ctr*.99?'先比较同人群下各素材的点击率。':'先核对分版位曝光成本与出价变化。');
  else if(/复查|验证|实验|对照/.test(t))msg='固定人群、版位、商品和归因窗口，保留原策略做对照，每轮只改一项。回填后对比两组投产比和订单成本，并复查退款。两天的对比不能替代实验。';
  else if(/客单/.test(t))msg='每单金额 '+money(x.aov)+' → '+money(y.aov)+'。按规格拆分销量，先看低价款占比，再对同款核对每单件数和券后单价。目前没有订单明细，不能确认是哪一项影响。';
  else if(/转化/.test(t))msg=all?'全域订单和广告点击不一定来自同一批人。按渠道拆开后，再比较同款商品的访客、点击与支付。':'点击转化率 '+pct(x.cvr)+' → '+pct(y.cvr)+'。按小时对齐点击、下单和支付量。下单前流失先查库存和券，下单后流失先查运费及支付失败记录。';
  else if(/为什么|原因/.test(t))msg=$('meaning').textContent+' '+$('act').textContent;
  else if(/首|优先|先查|怎么办|建议|排查|投产/.test(t))msg=$('roas').textContent+'。'+$('act').textContent;
  else if(/转化|支付|退款|订单|库存|客单/.test(t))msg='支付订单 '+x.paid_orders+' → '+y.paid_orders+'，每单金额 '+money(x.aov)+' → '+money(y.aov)+'。缺少退款、库存和订单明细，无法确认具体原因。';
  else msg='当前支持投产变化、点击成本、出价与人群、预算、订单和验证方法。其他问题需要补充相应数据。';
  response.replaceChildren(node('b',t),node('p',msg));response.hidden=false;response.scrollIntoView?.({block:'nearest'});
 }
 for(let t of options){const b=node('button',t);b.onclick=()=>answer(t);$('asks').append(b)}
 $('send').onclick=()=>{const t=$('ask').value.trim();if(t)answer(t)};
 $('ask').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)$('send').click()};
}

// Only describe observed changes. Causes that need another data source stay in the next check.
function diagnosis(x,y,parts,all,status){
 const num=n=>n>0&&n<.005?'<0.01':Number(n.toFixed(2)).toLocaleString('zh-CN',{maximumFractionDigits:2})
 const cash=n=>'¥'+num(n),rate=n=>num(n*100)+'%'
 const metric=(label,key,format=num)=>({label,a:x[key],b:y[key],format})
 const spend=metric('消耗','spend',cash),clicks=metric('点击量','clicks'),orders=metric('订单数','paid_orders')
 const paid=metric(all?'整体成交额':'归因成交额','paid_revenue',cash)
 const roas=metric('投产比','roas',decimal)
 const drivers=[metric('点击成本','cpc',cash),metric(all?'订单点击比':'点击转化率','cvr',rate),metric('客单价','aov',cash)]
 const summary=m=>m.a===m.b?m.label+'保持在 '+m.format(m.b):m.label+'从 '+m.format(m.a)+' 变为 '+m.format(m.b)
 const result=(move,label,meaning,focus,others,next,topic)=>({move,label,meaning,focus,others,next,topic})
 if(status!=='complete')return result('投产比暂不可比',status==='pending'?'成交待回填':'回填状态未知',summary(clicks)+'，'+summary(spend)+'。成交未确认，不能按零成交计算。',spend,[clicks,metric('曝光量','impressions')],'先核对成交回填状态','回填前能看什么？')
 if(!x.spend||!y.spend)return result('投产比暂不可比','消耗为零',summary(spend)+'。消耗为零时，无法计算当天投产比。',spend,[clicks,paid],'先核实投放记录','还需要哪些数据？')
 const delta=y.roas-x.roas,down=delta<0
 const move=!x.roas?'上期投产为零':delta===0?'投产比持平':Math.abs(y.roas/x.roas-.5)<1e-8?'投产比减半':Math.abs(y.roas/x.roas-2)<1e-8?'投产比翻倍':'投产比'+(down?'下降 ':'上升 ')+num(Math.abs(delta/x.roas)*100)+'%'
 if(!parts)return result(move,'暂不拆解',summary(paid)+'，'+summary(spend)+'。有指标缺少有效基数。',roas,[orders,clicks],'核对零值与缺报','还需要哪些数据？')
 if(Math.abs(delta)<.005||Math.abs(delta/x.roas)<.01)return result('投产比变化很小','先观察',summary(paid)+'，'+summary(spend)+'。本次变化未达到提醒门槛。',roas,[drivers[0],drivers[1]],'保持当前设置','如何验证改善？')
 const biggest=(down?Math.min:Math.max)(...parts)
 const keys=[0,1,2].filter(i=>Math.abs(parts[i]-biggest)<1e-8)
 if(keys.length>1)return result(move,down?'多项共同拖累':'多项共同改善',keys.map(i=>summary(drivers[i])).join('，')+'。这几项对投产变化的贡献相同。',roas,keys.map(i=>drivers[i]),'逐项复核同一计划','如何验证改善？')
 const k=keys[0],m=drivers[k],others=drivers.filter((_,i)=>i!==k)
 const relative=m.b/m.a
 const verb=Math.abs(relative-2)<1e-8?'翻倍':Math.abs(relative-.5)<1e-8?'减半':relative>1?'上升':'下降'
 const examples=[
   '两天各有 '+num(y.clicks)+' 次点击，'+paid.label+'都是 '+cash(y.paid_revenue)+'。消耗却从 '+cash(x.spend)+' 涨到 '+cash(y.spend)+'。',
   '点击量保持在 '+num(y.clicks)+' 次，订单却从 '+num(x.paid_orders)+' 单减少到 '+num(y.paid_orders)+' 单。每单金额没有变化。',
   '两天都成交 '+num(y.paid_orders)+' 单，每单金额从 '+cash(x.aov)+' 降到 '+cash(y.aov)+'，消耗没有变化。'
 ]
 const matched=[x.clicks===y.clicks&&x.paid_revenue===y.paid_revenue,x.clicks===y.clicks&&x.aov===y.aov,x.paid_orders===y.paid_orders&&x.spend===y.spend][k]
 let meaning=down&&matched?examples[k]:summary(m)+'，在三项指标中对投产比的'+(down?'负向':'正向')+'贡献最大。'
 if(all&&k===1)meaning+='全域订单与点击之比只用于计算，不能视作广告转化率。'
 const next=down?(all?['核对渠道流量结构','分渠道核对下单表现','拆开规格与补贴'][k]:[y.ctr<x.ctr*.99?'定位点击率下降的素材':'先查哪个版位变贵了','查用户在哪一步放弃付款','对比规格销量和实际成交价'][k]):'复核这次改善能否持续'
 return result(move,m.label+verb,meaning,m,others,next,down?['点击为什么变贵？',all?'转化能直接比较吗？':'转化为什么下降？','客单价为什么下降？'][k]:'投产为什么上升？')
}
function drawFinding(d,a,b){
 $('move').textContent=d.move
 $('title').textContent=d.label
 $('meaning').textContent=d.meaning
 $('next').textContent=d.next
 $('focusName').textContent=d.focus.label
 const f=d.focus,max=Math.max(f.a,f.b)
 $('bars').replaceChildren()
 const sameYear=a.slice(0,4)===b.slice(0,4)
 for(const [date,value] of [[a,f.a],[b,f.b]]){
  const row=node('div',''),label=node('span',sameYear?date.slice(5).replace('-','/'):date),rail=node('div',''),bar=node('i','')
  row.className='barline';label.className='date';rail.className='track'
  bar.style.width=(max>0?100*value/max:0)+'%'
  rail.append(bar);row.append(label,rail,node('strong',f.format(value)));$('bars').append(row)
 }
 $('others').replaceChildren()
 for(const m of d.others){
  const v=node('span',m.label)
  v.append(node('b',m.a===m.b?m.format(m.b)+' 持平':m.format(m.a)+' → '+m.format(m.b)))
  $('others').append(v)
 }
}
