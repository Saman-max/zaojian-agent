'use strict';
const el=id=>document.getElementById(id)
const settings=[
 ['duration','开播时长',['180 分钟','40 分钟','未知']],
 ['overlap','直播缺货记录',['85 分钟','0 分钟']],
 ['stock','可售库存快照',['120 件','0 件','800 件']],
 ['filled','广告成交',['已回填','回填中']],
 ['market','类目增速',['+2.3%','−20%','+20%']],
 ['rival','竞品到手价',['¥79','¥89','¥69']]
]
const initial=()=>Object.fromEntries(settings.map(([id])=>[id,0]))
function assess(s){
 const [duration,overlap,stock,filled,market,rival]=[[180,40,null][s.duration],[85,0][s.overlap],[120,0,800][s.stock],!s.filled,[2.3,-20,20][s.market],[79,89,69][s.rival]]
 const conflict=overlap>0&&duration!==null&&overlap>duration
 const wait=overlap>0&&duration===null
 const sales='全店成交额从 ¥127,288 增至 ¥134,388（+5.6%），白啤 W01 成交却下滑 36.2%。'
 const ad=filled?'广告消耗增长 23.8%，归因成交下降 6.6%，投产比从 3.36 降到 2.54。全店还包含其他渠道，两个方向可以并存。':'消耗增长 23.8%，广告成交仍在回填。暂不计算投产变化，也不据此调整预算。'
 const live=conflict?'库存表标记重叠缺货 85 分钟，直播表只开播 40 分钟。重叠时间超过开播时长，两张表存在冲突。':wait?'库存表标记重叠缺货 85 分钟。缺少同款开播时长，暂时不能验证。':overlap?'180 分钟直播里，报表标记缺货 85 分钟。先对照商品讲解与下单时段。':'本次报表记录的直播重叠缺货为 0 分钟，缺乏用缺货解释成交下降的依据。'
 const inventory='可售库存快照 '+stock+' 件。'+(stock?'当前快照不能排除之前短时缺货。':'先核对补货及在售时间，当前快照不能证明直播全程缺货。')
 const trend='类目'+(market>0?'增长':'下降')+Math.abs(market)+'%，本店增速'+(market>5.6?'落后':'高于')+'类目 '+Math.abs(5.6-market).toFixed(1)+' 个百分点。'+(market<0?'仅凭这一期无法确定季节性。':'核对类目及渠道口径。')
 const price='同规格竞品由 ¥89 变为 ¥'+rival+'，本店 ¥89。'+(rival===89?'未观察到同款价差。':'差额 ¥'+(89-rival)+'，需再核对券、赠品和运费。')
 let pick
 if(conflict)pick=['时长冲突','先核对场次，暂停缺货归因',live,'核对两张表的商品编号、场次及日期，排查漏报或重复统计。','数据运营','补录后检查重叠分钟是否超过开播时长。']
 else if(wait)pick=['证据不足','先补齐直播记录',live,'按 W01 和日期补齐直播场次、开播分钟和讲解记录。','直播运营','重查同日同款开播总时长。']
 else if(!filled)pick=['成交待回填','先查回填，暂缓预算调整',ad,'核对平台归因窗口、导出时间与字段映射，回填完成后重新导入。','投放运营','确认两期回填完整再比较 ROAS。']
 else if(!stock)pick=['当前库存为零','开播前，先确认补货时间',inventory,'核对 W01 到仓时间及可售量，无法按时补货则准备替代规格。','仓配与直播运营','复查次日可售量和直播缺货分钟。']
 else if(overlap)pick=['优先核查','先查白啤在直播时是否有货',live,'开播前核对 W01 可售量，备好替代款。按讲解时段核对订单。','店铺与直播运营','次日对比缺货时长和同档转化率。']
 else if(rival<89)pick=['发现价差','先核实同款的实际到手价',price,'对齐相同规格、运费和领券条件，按相近流量时段验证转化变化，暂不跟价。','商品运营','对照同款到手价和支付转化率。']
 else if(market>5.6)pick=['落后类目','先查白啤在哪个渠道掉量',trend,'按直播、商品卡和广告分别对比同款访客与支付转化。','商品运营','复查同口径渠道的访客量与支付转化率。']
 else pick=['继续排查','先拆解白啤的支付转化',sales+' 已知证据不足以认定是缺货或竞品降价造成。','按同款、同时段核对流量来源和优惠券可用状态。','商品运营','跟踪白啤访客量与支付转化率。']
 const [badge,title,why,step,owner,review]=pick
 const facts=[['抖店成交',sales,'全店 +5.6%'],['千川投产',ad,filled?'3.36 → 2.54':'待回填'],
  ['直播与库存',live+inventory,conflict?'时长冲突':wait?'时长待核验':'重叠缺货 '+overlap+' 分钟'],
  ['类目趋势',trend,(market>0?'+':'')+market+'%'],['同规格竞品',price,rival===89?'同价':'低 ¥'+(89-rival)]]
 return {badge,title,why,step,owner,review,facts,filled,conflict}
}
function briefData(c){
 const [headline,why]=({
  '优先核查':['先核对白啤库存','直播 180 分钟，报表标记缺货 85 分钟。缺货对成交的影响仍需核实。'],
  '时长冲突':['先核对直播场次','开播 40 分钟，报表却标记缺货 85 分钟。两表相差 45 分钟，暂缓缺货归因。'],
  '证据不足':['先补齐开播时长','库存表标记直播缺货 85 分钟，缺少同款开播记录，暂时无法核实。'],
  '成交待回填':['先查回填，暂缓调预算','广告消耗增长 23.8%，成交仍在回填。等数据完整后再比较投产。'],
  '当前库存为零':['先确认白啤补货时间','白啤 W01 当前可售 0 件。库存快照无法说明上一场直播是否缺货。'],
  '发现价差':['先核实白啤到手价',c.why],
  '落后类目':['先查白啤的掉量渠道',c.why],
  '继续排查':['先查白啤的支付转化','仅凭现有数据，无法将白啤成交下降归因于缺货或竞品降价。']
 })[c.badge]||[c.title,c.why]
 return {brand:'麦岸精酿（模拟）',date:'12 月 15 日 · 较上周同日',headline,why,
  warning:!c.filled&&c.badge!=='成交待回填'?'广告成交待回填，暂缓调整预算。':null,
  metrics:[['全店成交','+5.6%'],['广告投产',c.filled?'−24.6%':'待回填',!c.filled],['白啤成交','−36.2%',true]],
  owner:c.owner,step:c.step,review:c.review,notes:c.facts,more:'查看数据与判断依据'}
}
if(typeof module!=='undefined')module.exports={assess,initial,settings,briefData}
else{
let state=initial(),current
for(const [key,label,vals] of settings){
 const row=document.createElement('div');row.className='row'
 row.innerHTML='<span>'+label+'</span><div class="switch" role="group" aria-label="'+label+'"></div>'
 vals.forEach((val,i)=>{
  const b=document.createElement('button');b.textContent=val;b.dataset.key=key;b.dataset.idx=i
  b.onclick=()=>{if(state[key]===i)return;state[key]=i;render(key,label+'改为'+val)}
  row.lastChild.append(b)
 })
 el(['duration','overlap','filled'].includes(key)?'choices':'more').append(row)
}
function render(key,label){
 const prev=current
 current=assess(state)
 const c=current
 document.querySelectorAll('[data-key]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.idx===state[b.dataset.key])))
 document.querySelector('.quick')?.remove()
 if(key){
   const q=document.createElement('a')
   q.className='quick';q.href='#decision'
   q.textContent=(prev.title===c.title?'优先级不变':c.badge)+' · '+c.title+'　查看依据'
   document.querySelector('[data-key="'+key+'"]').closest('.row').after(q)
 }
 el('badge').textContent=c.badge;el('badge').dataset.level=c.conflict?'bad':''
 el('call').textContent=c.title;el('why').textContent=c.why
 const factIndex={duration:2,overlap:2,stock:2,filled:1,market:3,rival:4}[key]
 el('delta').textContent=!label?'消耗增长 23.8%，归因成交减少 6.6%。':prev.title!==c.title?'已撤回「'+prev.title+'」。'+c.step:label+'，首要行动不变。'+(c.why===c.facts[factIndex][1]?'':c.facts[factIndex][1])
 el('facts').replaceChildren()
 for(const [name,fact,hint] of c.facts){
  const item=document.createElement('details'),p=document.createElement('p'),b=document.createElement('summary')
  const note=document.createElement('small')
  note.textContent=hint
  b.append(name,note);p.textContent=fact;item.append(b,p);el('facts').append(item)
 }
 document.querySelector('h1').innerHTML=c.filled?'成交涨了，<br><em>投产</em>怎么跌了？':'成交涨了，<br><em>投产</em>能算了吗？'
 el('paperValue').textContent=c.filled?'−24.6%':'待回填'
 el('paperValue').setAttribute('font-size',c.filled?'39':'31')
 el('paperLine').style.display=c.filled?'':'none'
 el('print').setAttribute('aria-label','模拟经营小票，店铺成交上升 5.6%，'+(c.filled?'广告投产下降 24.6%':'成交待回填'))
}
el('reset').onclick=()=>{state=initial();el('chain').open=false;el('extra').open=false;render()}
el('write').onclick=()=>showMeetingBrief(briefData(current))
el('rays').setAttribute('d',Array.from({length:36},(_,i)=>{
 const angle=i*Math.PI/18,rad=i%2?44:57
 return (i?'L':'M')+Math.cos(angle)*rad+' '+Math.sin(angle)*rad
}).join('')+'Z')
if(matchMedia('(prefers-reduced-motion:no-preference) and (pointer:fine)').matches){
 const sun=el('sun')
 window.addEventListener('pointermove',e=>{
  const box=sun.getBoundingClientRect()
  el('eyes').style.transform='translate('+Math.tanh((e.clientX-box.x-box.width/2)/180)*4+'px,'+Math.tanh((e.clientY-box.y-box.height/2)/180)*4+'px)'
 },{passive:true})
}
render()
}
