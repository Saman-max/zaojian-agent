'use strict';
// A bounded planner. Each check can request more read-only calculations.
function investigate(x,y,parts,all){
 const tools=[],q=['coverage'],seen=new Set(),push=k=>q.push(k);
 const log=(name,detail)=>tools.push({name,detail});
 const checks={
  coverage(){
   if(x.roas==null||y.roas==null){log('检查可比性','缺少已确认的成交数据或有效消耗，停止投产拆解。');return}
   log('核对投产',money(y.paid_revenue)+' ÷ '+money(y.spend)+' = '+decimal(y.roas)+'，按两天各自的消耗计算。');
   if(parts)push('impact')
  },
  impact(){
   const n=['点击成本',all?'订单与点击之比':'点击转化率','客单价'];
   log('拆解贡献',n.map((v,i)=>v+' '+(parts[i]>=0.005?'+':'')+(Math.abs(parts[i])<0.005?'≈ 0':decimal(parts[i]))).join('，')+'。');
   if(y.roas>=x.roas*.99||x.roas-y.roas<.005)return;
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
function present(x,y,parts,all){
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
 const options=['今天该先查什么？','可以加预算吗？','点击为什么变贵？','如何验证改善？'];
 function answer(t){
  let msg='';
  if(!parts)msg='当前数据不足以完整拆解投产。'+$('act').textContent;
  else if(/预算|放量|加钱|提价|扩量/.test(t))msg='未提供毛利、退款、目标投产和增量回报，暂不建议直接加预算。先比较同人群、同版位下新增消耗带来的净成交。';
  else if(/人群|定向|出价|竞价/.test(t))msg='没有人群分组数据，不能认定定向失效。对比同版位的原人群与拓展人群，分别核对千次曝光成本、点击率和支付订单成本。';
  else if(/点击|流量|素材|cpc/i.test(t))msg='点击成本 '+money(x.cpc)+' → '+money(y.cpc)+'。千次曝光成本 '+money(x.cpm)+' → '+money(y.cpm)+'，点击率 '+pct(x.ctr)+' → '+pct(y.ctr)+'。'+(y.cpc<=x.cpc?'这两天点击没有变贵。':y.ctr<x.ctr*.99?'先比较同人群下各素材的点击率。':'先核对分版位曝光成本与出价变化。');
  else if(/复查|验证|实验|对照/.test(t))msg='固定人群、版位、商品和归因窗口，保留原策略做对照，每轮只改一项。回填后对比两组投产比和订单成本，并复查退款。两天的对比不能替代实验。';
  else if(/首|优先|先查|怎么办|为什么|原因|建议|排查|投产/.test(t))msg=$('title').textContent+'。'+$('act').textContent;
  else if(/转化|支付|退款|订单|库存|客单/.test(t))msg='支付订单 '+x.paid_orders+' → '+y.paid_orders+'，每单金额 '+money(x.aov)+' → '+money(y.aov)+'。缺少退款、库存和订单明细，无法确认具体原因。';
  else msg='当前支持投产变化、点击成本、出价与人群、预算、订单和验证方法。其他问题需要补充相应数据。';
  response.replaceChildren(node('b',t),node('p',msg));response.hidden=false;
 }
 for(let t of options){const b=node('button',t);b.onclick=()=>answer(t);$('asks').append(b)}
 $('send').onclick=()=>{const t=$('ask').value.trim();if(t)answer(t)};
 $('ask').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)$('send').click()};
}
