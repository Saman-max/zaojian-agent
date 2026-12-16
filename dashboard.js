const $=s=>document.getElementById(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),html=(id,s)=>$(id).innerHTML=s;
let token,shop=localStorage.shopid||'demo',state,r,page='home',chats=[],files=[],previews=[],expanded=false,epoch=0,custom=null,asking=false;
const tabs={home:'经营晨报',products:'商品与投放',tasks:'行动跟踪',data:'数据中心',eval:'评测实验室'}
const icons={home:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',products:'M4 19V9m6 10V4m6 15v-7m5 8H2',tasks:'M5 3h14v18H5zM8 9l2 2 5-5M8 16h7',data:'M3 6c0-5 18-5 18 0s-18 5-18 0v12c0 5 18 5 18 0V6M3 12c0 5 18 5 18 0',eval:'M9 3v6L3 19q-1 2 2 2h14q3 0 2-2L15 9V3M7 3h10M7 14h10',star:'M11 3l2.8 7L21 13l-7.2 2.8L11 23l-3-7.2L1 13l7-3zM19 1v6M16 4h6',settings:'M4 6h8m4 0h4M4 12h2m4 0h10M4 18h10m4 0h2M12 4v4h4V4zM6 10v4h4v-4zM14 16v4h4v-4z'}
const icon=(k,w=18)=>`<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${icons[k]}"/></svg>`
const btn=(label,act,id='',cl='')=>`<button type="button" data-act="${act}" data-id="${esc(id)}" class="${cl}">${label}</button>`
const tag=(label,cl='')=>`<span class="tag ${cl}">${esc(label)}</span>`
const table=(head,rows,cl='compact')=>`<div class="scroll"><table class="${cl}"><thead><tr>${head.map(s=>'<th>'+s+'</th>').join('')}</tr></thead><tbody>${rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`
const panel=(title,body,right='',pad=false)=>`<section class="panel"><div class="cardtop"><h2>${title}</h2>${right}</div>${pad?'<div class="pad" style="padding-top:0">'+body+'</div>':body}</section>`
const list=arr=>'<ul>'+arr.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>'
const opts=(obj,selected)=>Object.entries(obj).map(([k,v])=>`<option value="${esc(k)}" ${k===selected?'selected':''}>${esc(v)}</option>`).join('')
const keys={gmv:['店铺成交额','¥'],roas:['广告投产比','x'],spend:['广告消耗','¥'],refund:['退款率','%'],conversion:['支付转化率','%'],orders:['支付订单',''],price:['店铺客单价','¥'],cac:['新客成本','¥'],profit:['贡献利润','¥'],repeat:['复购人数占比','%'],ctr:['广告点击率','%'],cpm:['千次曝光成本','¥'],cpc:['点击成本','¥'],cvr:['广告支付转化率','%'],paid:['广告归因支付','¥'],aov:['广告客单价','¥'],pace:['预算进度','%'],live:['直播成交','¥'],views:['直播场观',''],stay:['平均停留','秒'],uv:['直播 UV 价值','¥'],live_cvr:['直播点击下单率','%'],broken:['破损工单',''],overlap:['直播缺货时长','分钟'],stock:['库存快照',''],pending:['待核验明细',''],gaps:['覆盖范围',''],out_minutes:['缺货时长','分钟']}
const fmt=(n,t='')=>n==null?'—':(t==='¥'?'¥':'')+(n*(t==='%'?100:1)).toLocaleString('zh-CN',{minimumFractionDigits:t==='x'?2:0,maximumFractionDigits:2})+(['%','分钟','秒'].includes(t)?t:'')
const delta=(x,y)=>x==null||!y?null:(x-y)/Math.abs(y)
const diff=(v,reverse=false)=>v==null?'<span class="sub">不可比</span>':Math.abs(v)<.0005?'<span class="sub">'+(v===0?'0.0%':'不足 0.1%')+'</span>':`<span class="${Math.abs(v)<.000001?'muted':(v>0)!==reverse?'positive':'negative'}">${v>0?'+':''}${(v*100).toFixed(1)}%</span>`
const scope=()=>({end:$('end').value,mode:$('mode').value,custom:custom||r?.period})
const range=()=>r.period[0]+(r.period[1]===r.period[0]?'':' 至 '+r.period[1])+' 对比 '+r.period[2]+(r.period[3]===r.period[2]?'':' 至 '+r.period[3])
async function api(op,body={}){
 const resp=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json','X-Local-Session':token},body:JSON.stringify({op,shop,...scope(),...(['task','ask'].includes(op)&&r?{mode:'custom',custom:r.period}:{}),...body})})
 const json=await resp.json();if(!resp.ok)throw Error(json.error||'会话已过期，请刷新页面');return json
}
function toast(msg){
 const id=$('dialog').open?'modalerr':'toast';$(id).textContent=msg;$(id).hidden=false
 if(id==='toast'){clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').hidden=true,4400)}
}
function dialog(title,content){html('dialog',`<div class="between"><h2>${esc(title)}</h2>${btn('×','close','','close')}</div><div class="warning" id="modalerr" hidden></div>${content}`);if(!$('dialog').open)$('dialog').showModal();$('dialog').scrollTop=0}
function close(){$('dialog').close()}
function spark(key,rev){
 let a=r.trends[key],vals=a.filter(x=>x!=null)
 if(vals.length<2)return ''
 const low=Math.min(...vals),span=Math.max(...vals)-low||1
 let d='',path='',last=false,px,py
 a.forEach((v,i)=>{if(v==null){last=false;return}const x=i*7+2,y=29-(v-low)/span*24;d+=(last?'L':'M')+x+' '+y;last=true;px=x;py=y})
 const c=rev?'#ca7245':'#16836b'
 return `<svg class="spark" viewBox="0 0 98 38"><title>截至所选日期的近 14 天，缺失留空</title><defs><linearGradient id="${key}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${c}" stop-opacity=".18"/><stop offset="100%" stop-color="${c}" stop-opacity="0"/></linearGradient></defs>${vals.length===14?`<path d="${d}L93 37 L2 37Z" fill="url(#${key})"/>`:''}<path d="${d}" fill="none" stroke="${c}" stroke-width="1.8" stroke-linejoin="round"/><circle cx="${px}" cy="${py}" r="2.6" fill="${c}"/></svg>`
}
function change(k){
 const source='gmv orders price conversion visitors refund profit repeat'.split(' ').includes(k)?'store':['live','views','uv','stay','live_cvr'].includes(k)?'live':k==='broken'?'care':'ads'
 return r.blocked.includes(source)?null:delta(r.x[k],r.y[k])
}
function cards(){
 const fields=['gmv','roas','spend','refund','live','views','broken'].filter(k=>r.x[k]!=null)
 for(const k of ['gmv','roas','spend','refund'])if(fields.length<4&&!fields.includes(k))fields.push(k)
 return '<div class="kpis">'+fields.slice(0,4).map(k=>`<div class="kpi"><div class="name">${keys[k][0]} <small>${k==='roas'?'ROAS':k==='gmv'?'GMV':''}</small></div><div class="numline"><strong>${fmt(r.x[k],keys[k][1])}</strong>${spark(k,k==='refund'||(k==='roas'&&change(k)<0))}</div><div class="sub">${$('mode').value==='weekday'?'较上周同日':'较对比期'} ${diff(change(k),['refund','spend'].includes(k))}</div></div>`).join('')+'</div>'
}
function priority(i){return tag(i.rank>=90?'P0':'P1',i.rank>=90?'high':'med')}
function signal(i){
 if(i.key==='ads'&&i.plan){
  const a=r.plans.find(p=>p.id===i.plan&&p.sku===i.sku)
  if(a&&a.change!=null)return i.answer+' · ROAS '+(a.change*100).toFixed(1)+'%'
 }
 if(i.key==='care'){
  const t=r.items.find(t=>t.sku===i.sku)
  if(t&&t.now.refund!=null&&t.old.refund!=null)return t.name+' 退款率 '+fmt(t.old.refund,'%')+' → '+fmt(t.now.refund,'%')
 }
 if(i.key==='stock')return i.confidence==='时长冲突'?'时长冲突，暂停缺货判断':i.answer.split('，')[0]
 return i.answer
}
function shortAction(i){
 if(i.key==='stock'&&i.confidence==='时长冲突')return '核对开播时长与场次'
 if(i.key==='stock'&&i.confidence==='待核验')return '补齐同款的直播记录'
 if(i.key==='stock'&&i.metric==='overlap')return '开播前核实可售量'
 if(i.key==='care')return '按仓库和物流批次抽检'
 if(i.key==='ads'&&i.plan&&i.answer.includes('支付转化率下降'))return '核对在售时段和券后价'
 return i.action.split(/[。，]/)[0]
}
function questions(){
 const a=r.issues.slice(0,expanded?undefined:3)
 return panel('优先处理的问题',a.length?table(['经营问题','关键信号','下一步',''],a.map(i=>[priority(i)+' <strong>'+esc(i.title)+'</strong>',esc(signal(i)),esc(shortAction(i)),btn('查依据','detail',i.key,'link')]),'issue')+(r.issues.length>3?'<div class="footrow">'+btn(expanded?'收起其他问题':'另有 '+(r.issues.length-3)+' 个问题','expand','','link')+'</div>':''):'<div class="pad">没有需要优先提醒的已知问题。</div>',`<div class="row">${tag('按'+r.goal+'排序','green')}${btn('排序说明','priority','','link')}</div>`)
}
function askbox(){
 return `<section class="panel pad" id="askbox"><div class="between"><h2>继续问经营助手</h2><small>${state.model?'本机千问 · 辅助选工具':'离线检索与规则分析'}</small></div><form id="ask" class="askbar">${icon('star',20)}<input name="q" aria-label="提问" maxlength="260" required autocomplete="off" placeholder="比如，为什么成交增长了，投产却在下降？"><button class="primary" ${asking?'disabled':''}>${asking?'查询中…':'提问'}</button></form><div class="chips">${['哪个商品拖累了成交？','是直播还是投放的问题？','今天只做一件事呢？','新计划和谁比？','有没有竞品降价？'].map(x=>btn(x,'ask',x)).join('')}</div><div id="chatbox">${chatHTML()}</div></section>`
}
function chatHTML(){return chats.map(({q,a})=>`<div class="chat"><h3>${esc(q)}</h3><p>${esc(a.answer)}</p>${a.period&&a.period.join()!==r.period.join()?'<small>本次查询 '+a.period.join(' / ')+'</small>':''}<details><summary>${a.model?'千问语义匹配 + 规则校验':'本地规则'} · 查看取数过程与来源</summary>${list(a.extra||[])}${list(a.trace)}${list(a.evidence)}<small>检索到的经验只提供排查线索</small>${a.knowledge.map(m=>`<p><b>${esc(m.title)}</b>　${esc(m.text)}</p>`).join('')}</details>${a.issue&&a.period?.join()===r.period.join()?btn('查看定位与行动','detail',a.issue.key,'link'):''}</div>`).join('')}
function metricTable(){
 return panel('经营指标',table(['指标','本期','对比期','相对变化','绝对变化'],Object.entries(keys).filter(([k])=>r.x[k]!=null||r.y[k]!=null).map(([k,[n,u]])=>[n,fmt(r.x[k],u),fmt(r.y[k],u),diff(change(k),['refund','cpc','cac','broken','spend'].includes(k)),change(k)==null?'—':u==='%'?((r.x[k]-r.y[k])*100).toFixed(2)+' 个百分点':fmt(r.x[k]-r.y[k],u)])),tag('分母为零时不计算增幅'))+
 '<div class="sub">店铺、直播、广告口径独立，金额不相加。转化按商品支付人数与商品访客数汇总，跨商品未去重。退款按所导入的同口径退款单量计算。趋势线为近 14 天。'+esc(r.warn.join(' '))+'</div>'
}
function home(){
 if(!Object.keys(state.catalog).length)return empty('这家店还没有数据','先导入报表。历史记录和复盘经验只在当前店铺使用。','进入数据中心','data')
 return `<div class="hero"><div class="mark">${icon('star',23)}</div><div><h2>${esc(r.headline)}</h2><p>${esc(r.summary)}</p></div><div class="actions">${btn('早会简报','brief','','primary')}${btn('导出晨报','export')}</div></div>`+(r.gaps.length||r.pendingCount||r.warn.length?`<div class="warning">${esc([...r.gaps,...r.warn,...(r.pendingCount?[r.pendingCount+' 条成交待核验']:[])].join(' · '))}　${btn('查看覆盖','coverage','','link')}</div>`:'')+cards()+questions()+askbox()+'<details class="metrics"><summary>查看全部经营指标和口径</summary>'+metricTable()+'</details>'
}
function empty(title,desc,label,go){return `<div class="panel empty"><h2>${esc(title)}</h2><p class="muted">${esc(desc)}</p>${btn(label,'go',go,'primary')}</div>`}
function products(){
 const z=r.split
 return panel('商品成交贡献',r.items.length?table(['商品','本期成交','上期成交','变化金额','支付转化率','客单价','退款率'],r.items.map(i=>[esc(i.name)+'<small>'+esc(i.sku)+'</small>',fmt(i.now.gmv,'¥'),fmt(i.old.gmv,'¥'),fmt(i.diff,'¥'),fmt(i.now.conversion,'%'),fmt(i.now.price,'¥'),fmt(i.now.refund,'%')])):'<div class="pad">请导入商品报表。</div>',tag('按可比成交增减排序'))+
 panel('广告计划与比较基准',r.plans.length?`<div class="pad" style="padding-top:0"><div class="row">${tag('原有计划变化 '+fmt(z.existing,'¥'))}${tag('新增计划贡献 '+fmt(z.new,'¥'),'green')}${z.unknown?tag(z.unknown+' 项未纳入','high'):''}</div><p class="sub">仅统计完整记录。新增计划为账面贡献，无法据此确认实际增量。</p></div>`+table(['计划 / 商品','状态','消耗','ROAS','较上期','诊断与参照'],r.plans.map((i,j)=>[esc(i.name)+'<small>'+esc(i.id)+' / '+esc(i.sku)+'</small>',tag(i.state,i.state.includes('缺')?'high':i.state.includes('新增')?'green':''),fmt(i.now.spend,'¥'),fmt(i.now.roas,'x'),diff(i.change),btn(esc(i.drivers.join('、')||(i.bench?'首投 '+i.bench.days+' 天参照':'查看依据'))+'','plan',j,'link')])):'<div class="pad">请导入计划报表。</div>')+panel('其他经营记录',Object.entries(r.rows).filter(([k])=>!['store','ads'].includes(k)).map(([k,v])=>`<details><summary>${state.types[k]} · 最近 ${v.length} 条</summary>${list(v.map(i=>Object.entries(i).filter(([k,x])=>!k.startsWith('_')&&x!=='').map(([k,x])=>(state.labels[k]||k)+' '+x).join(' / ')))}</details>`).join(''),'本期样本',true)+askbox()
}
function detail(i){
 if(!i)return
 dialog(i.title,`<div class="row">${priority(i)}${tag(i.confidence,['待核验','时长冲突'].includes(i.confidence)?'high':'green')}${tag(i.owner)}</div><div class="callout"><h3>问题定位</h3><p>${esc(i.answer)}</p>${esc(i.proof)}</div><details><summary>这条证据能说明什么？</summary><p>${esc(i.limit||'仅针对已导入的可用记录，需重新核对实际业务情况。')}</p></details><details><summary>查看来源与数据日期</summary>${list(i.refs.length?i.refs:r.gaps)}</details>${investigation(i)}<div class="note"><h3>建议行动</h3>${esc(i.action)}<p>复查指标　${esc(keys[i.metric]?.[0]||i.metric)}</p></div><div class="actions">${btn('确认并编辑待办','newtask',i.key,'primary')}${btn('生成协作消息','message',i.key)}${btn('继续排查','deep',i.key)}</div>`)
}
function plan(i){
 let h=i.bench
 dialog(i.name+' · '+i.state,`<p>${esc(i.source)}</p>${table(['指标','本期','同计划上期'],['spend','paid','roas','ctr','cpc','cvr','aov','cac'].map(k=>[keys[k][0],fmt(i.now[k],keys[k][1]),fmt(i.old?.[k],keys[k][1])]))}<p>${esc(i.reason)} ${esc(i.drivers.join(' · '))}</p>${i.missing.length?'<div class="warning">缺失日期示例 '+esc(i.missing.join('、'))+'</div>':''}${i.previous?'<p>上一次有消耗 '+esc(i.previous.date)+'　'+fmt(i.previous.spend,'¥')+'</p>':''}${h?`<div class="callout">首投起 ${h.days} 天 ROAS ${fmt(h.current,'x')}，${h.n} 个历史计划中位数 ${fmt(h.median,'x')}。同商品、同推广目标及场景，已知预算相差不超过两倍。人群可能不同，仅作参考。</div>${table(['计划','首次投放','ROAS','人群匹配'],h.peers.map(x=>[esc(x.id),x.start,fmt(x.roas,'x'),x.match?'相同':'待核对']))}`:i.state.includes('新增')?'缺少合适参照，使用目标值 '+state.profile.target+' 作为辅助判断。':''}`)
}
function tasks(){
 return (state.tasks.length?state.tasks.map((t,i)=>panel(esc(t.title),`<div class="between">${tag(t.owner)}<small>截至 ${t.due}　原始期间 ${t.start} 至 ${t.end}</small></div><p class="note">${esc(t.action)}</p><p>${esc(t.proof)}</p><small>复查指标　${esc(keys[t.metric]?.[0]||t.metric)}　补录相关数据后自动复查，也可按页面所选日期手动复查</small>${t.review?'<div class="callout">'+esc(t.review)+'</div>':''}<details><summary>来源与处理记录</summary>${list([...t.refs,...t.log])}</details><div class="actions">${(['驳回','完成'].includes(t.status)?['待处理']:['执行中','复查','完成','驳回']).map(s=>btn(s==='复查'?'复查最新数据':s==='待处理'?'重新打开':s,'update',i+'|'+s,s==='复查'?'primary':'')).join('')}</div>`,tag(t.status,t.status==='完成'?'green':'med'),true)).join(''):empty('当前没有行动','在晨报中查看问题依据，确认后创建本地待办。','查看经营晨报','home'))+
 panel('本店复盘记忆',`<form id="memory" class="stack"><textarea name="text" placeholder="记录验证过的原因、处理结果或新的经营背景…" maxlength="480" required></textarea><div><button>保存到本店</button></div></form>${list(state.profile.memory.slice(-10).reverse().map(m=>m.date+'　'+m.text))}`,tag('仅本机'),true)
}
function taskForm(i){
 dialog('确认经营行动',`<form id="task" class="stack"><input type="hidden" name="key" value="${i.key}"><strong>${esc(i.answer)}</strong><label>处理动作<textarea name="action" required maxlength="500">${esc(i.action)}</textarea></label><div class="grid"><label>负责人<input name="owner" required maxlength="48" value="${esc(i.owner)}"></label><label>截止日期<input type="date" name="due" required value="${state.today}"></label></div><small>仅记录本地待办，不向他人发消息，不修改投放设置。</small><button class="primary">保存待办</button></form>`)
}
function settings(){
 const p=state.profile
 dialog('经营目标与偏好',`<form class="stack" id="save"><label>当前优先目标<select name="goal">${opts(Object.fromEntries(['投产效率','成交增长','售后体验'].map(v=>[v,v])),p.goal)}</select></label><label>目标 ROAS<input name="target" type="number" step="any" min="0" required value="${p.target}"></label><div class="grid"><label>投产降幅门槛（%）<input type="number" name="percent" step="any" min="0" max="100" required value="${p.percent}"></label><label>回报差额门槛（元）<input type="number" name="amount" step="any" min="0" required value="${p.amount}"></label></div><small>降幅与按本期消耗折算的差额都低于门槛时，只观察。初始值为演示配置。</small><label>店铺背景备忘<textarea name="notes" maxlength="480">${esc(p.notes)}</textarea></label><button class="primary">保存设置</button></form><details><summary>目标修改记录</summary>${list(p.history.slice(-6).map(t=>t.date+' '+t.goal+' / ROAS '+t.target))}</details>`)
}
function data(){
 return panel('导入经营数据',`<p>${shop==='demo'?'当前为独立模拟店铺。新建本地店铺后可导入自己的数据，也可下载下方模拟报表试用。':'按日期、商品、计划或场次保存。下次只需导入增量数据。'}</p>${shop==='demo'?'':`<label class="uploader" id="drop"><strong>选择文件，或拖到这里</strong><small>CSV、TSV ${state.excel?'或 XLSX（活动工作表）':''} · 可一次导入多份 · 仅导入映射列</small><input type="file" id="files" multiple accept=".csv,.tsv,.xlsx" hidden></label><div id="previews">${previewHTML()}</div>`}<div class="sub">请使用脱敏汇总表，不导入个人信息。自有报表保存在本机 SQLite。所有店铺由同一台电脑的当前用户管理。</div>`,btn('＋ 新建店铺','create','','primary'),true)+panel('历史数据与导入模板',table(['来源','本地日期范围','天数','记录数','样表'],Object.entries(state.types).map(([k,v])=>{let c=state.catalog[k];return [v,c?c.start+' 至 '+c.end:'未导入',c?.days||0,fmt(c?.n||0),`<a href="/templates/${k}.csv" download="${v}_模拟.csv">下载 CSV ↓</a>`]}))+`<div class="pad sub">每个模板含演示店铺两周的模拟记录。抖店按商品日汇总，千川按计划、商品与日期，百应按场次，类目指数为同口径日值。仅使用已授权导出的本地数据，未连接平台。${btn('查看覆盖与待核验','coverage','','link')}</div>`)+panel('导入记录',state.batches.length?list(state.batches.map(b=>b.date+'　'+b.files.join('、')+' · '+b.rows+' 行，覆盖 '+b.overlap+' 行'+(b.reviewed?'，已复查 '+b.reviewed+' 项':''))):'暂无本店文件导入记录。','',true)
}
function previewHTML(){
 if(!previews.length)return ''
 return previews.map((v,i)=>`<div class="file"><div class="between"><strong>${esc(v.name)}</strong>${btn('移除','remove',i,'link')}</div><div class="row"><select data-kind="${i}" aria-label="报表类型">${opts(state.types,v.kind)}</select>${v.kind==='ads'?`<select data-fill="${i}" aria-label="没有逐行状态时的处理">${opts({unknown:'回填未核实',complete:'已核实回填完成',pending:'回填中'},files[i].fill)}</select>`:''}${tag(v.n+' 行') }${v.remembered?tag('沿用映射','green'):''}</div>${v.error?'<div class="warning">'+esc(v.error)+'</div>':`<p class="sub">${v.start} 至 ${v.end} · 将覆盖 ${v.overlap} 行</p>`}<details ${v.error?'open':''}><summary>核对字段对应关系</summary><div class="grid">${v.headers.map((h,j)=>`<label>${esc(h)}<select data-map="${i}" data-col="${j}">${opts({'':'忽略',...Object.fromEntries(state.schemas[v.kind].map(k=>[k,(state.required[v.kind].includes(k)?'* ':'')+state.labels[k]+' / '+k]))},v.mapping[j])}</select></label>`).join('')}</div></details></div>`).join('')+`<div class="stack"><label class="row"><input type="checkbox" id="confirm">确认同一店铺、人民币、同归因窗口及转化口径，允许保存映射并复查相关待办</label>${previews.some(i=>i.overlap)?'<label class="row"><input type="checkbox" id="replace">用本次导入行完整替换同日同维度旧记录</label>':''}<div class="actions">${btn('重新核验','preview')}${btn('导入并分析','import','','primary')}</div></div>`
}
async function ingest(selected){
 if(!selected.length)return
 if(selected.length>12||[...selected].some(f=>f.size>10000000)||[...selected].reduce((n,i)=>n+i.size,0)>25000000)throw Error('一次至多 12 份，单份 10 MB，总计 25 MB。')
 const scopeShop=shop;const data=await Promise.all([...selected].map(f=>new Promise((res,rej)=>{let reader=new FileReader();reader.onerror=rej;reader.onload=()=>res({name:f.name,data:reader.result.split(',')[1],fill:'unknown'});reader.readAsDataURL(f)})))
 if(scopeShop!==shop)return;files=data;await preview()
}
async function preview(){
 let s=shop,source=files,values=await api('preview',{files})
 if(shop!==s||source!==files||page!=='data')return
 previews=values;html('previews',previewHTML())
}
function coverage(){dialog('数据覆盖与核验',`<p>${esc(range())}</p>${table(['数据源','本期行数','上期行数'],Object.entries(r.sources).map(([k,v])=>[state.types[k],v.n,v.before]))}${list([...r.gaps,...r.warn])}<h3>待核验的成交记录 · ${r.pendingCount} 条</h3><small>最多展示 100 条。先核对后台回填窗口、导出时点和字段映射，再补录。</small>${list(r.pending)}<details><summary>源文件示例</summary>${list(Object.values(r.sources).flatMap(x=>x.examples))}</details>`)}
async function lab(){
 const res=await fetch('/eval.json')
 if(!res.ok)return '<div class="note">尚无评测记录。</div>'
 const e=await res.json()
 return panel('离线场景回放',`<div class="callout"><h2>${e.passed} / ${e.cases.length} 项断言通过</h2>${esc(e.desc)}</div><div class="chips">${Object.entries(e.groups).map(([k,v])=>tag(k+' '+v)).join('')}</div>`,'模拟数据 · '+esc(e.date),true)+await routingPanel()+panel('评测明细',table(['编号','任务','预期','实际','结果'],e.cases.map(t=>[esc(t.id),esc(t.task),esc(t.expect),esc(t.actual),tag(t.ok?'通过':'需改进',t.ok?'green':'high')]),'eval'))
}
function download(format){
 const json=format==='json',data=json?JSON.stringify(r,null,2):[state.profile.name+(shop==='demo'?'（模拟店铺）':''),range(),r.headline,r.summary,...r.gaps,...r.warn,...r.issues.flatMap(i=>['',i.title,i.answer,i.proof,i.action,i.limit,...i.refs]),'','指标\\t本期\\t上期',...Object.keys(r.x).map(k=>(keys[k]?.[0]||k)+'　'+fmt(r.x[k],keys[k]?.[1])+'　'+fmt(r.y[k],keys[k]?.[1])),'','仅按本地导入资料分析，渠道成交不可叠加。'].join('\n')
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:json?'application/json':'text/plain;charset=utf-8'}));a.download='经营晨报_'+r.period[1]+(json?'.json':'.txt');a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
async function draw(){
 const ver=epoch,page0=page
 const n=state.tasks.filter(t=>!['完成','驳回'].includes(t.status)).length
 html('nav',Object.entries(tabs).map(([k,v])=>btn(icon(k)+v+(k==='tasks'&&n?'<b>'+n+'</b>':''),'go',k,k===page?'on':'')).join(''))
 html('shop',opts(Object.fromEntries(state.shops.map(s=>[s.id,s.name])),shop))
 html('shopinfo',(shop==='demo'?'模拟店铺':'本地店铺')+' · '+esc(state.profile.goal));html('settings',icon('settings')+'经营偏好');$('settings').title='经营偏好'
 html('status','● 本机运行 · 数据留在本地');$('dates').hidden=['data','eval'].includes(page);$('custom').hidden=$('dates').hidden||$('mode').value!=='custom';$('end').disabled=$('mode').value==='custom'
 $('title').textContent=page==='home'&&r.period[0]!==r.period[1]?'经营复盘':tabs[page]
 $('kicker').textContent=(shop==='demo'?'模拟数据　':'本地数据　')+($('dates').hidden?state.profile.name:range())
 const content=page==='eval'?await lab():({home,products,tasks,data})[page]()
 if(ver!==epoch||page!==page0)return
 html('view',content);html('footer',(shop==='demo'?'演示店铺使用人工模拟数据。':'本机店铺，未连接外部平台。')+' 结论按导入记录生成。　'+btn('导出分析 JSON','json','','link'))
 const drop=$('drop');if(drop){drop.ondragover=e=>e.preventDefault();drop.ondrop=e=>{e.preventDefault();ingest(e.dataTransfer.files).catch(e=>toast(e.message))}}
}
async function refresh(reset=false){
 const ver=++epoch;asking=false
 let s=await api('state')
 if(ver!==epoch)return
 if(reset){$('mode').value='weekday';$('end').value=s.catalog.store?.end||s.catalog.ads?.end||Object.values(s.catalog)[0]?.end||s.today;custom=null;chats=[];files=[];previews=[];expanded=false}
 let rep=await api('report');if(ver!==epoch)return;state=s;r=rep;await draw()
}
async function ask(q){
 if(asking||!q.trim())return
 const n=epoch;asking=true;const field=$('ask')?.querySelector('button')
 if(field){field.disabled=true;field.textContent='查询中…'}
 try{const a=await api('ask',{q,prior:chats[0]?.q||''});if(n!==epoch)return
 chats=[{q,a},...chats].slice(0,8)
 if($('chatbox')){html('chatbox',chatHTML());$('chatbox').scrollTop=0;$('ask').reset();$('chatbox').scrollIntoView({block:'nearest',behavior:'smooth'})}
 else dialog(q,chatHTML())
 }finally{asking=false;if(field){field.disabled=false;field.textContent='提问'}}
}
async function update(id,status,note=''){let res=await api('update',{id,status,note});close();await refresh();toast(status==='复查'?res.review:'行动已更新')}
async function command(act,id,el){
 const issue=r.issues.find(x=>x.key===id)
 if(act==='brief'||act==='message')showBrief(act==='message'?issue:null)
 if(act==='close')close()
 if(act==='go'){page=id;await draw();window.scrollTo(0,0)}
 if(act==='export'||act==='json')download(act)
 if(act==='expand'){expanded=!expanded;await draw()}
 if(act==='ask')await ask(id)
 if(act==='deep'){close();const topic=({stock:'检查库存和活动',ads:'查广告投产与点击成本',care:'查售后破损和评价',product:'哪个商品拖累了表现',market:'查询行业与竞品价格',live:'看看直播间表现',gap:'历史计划缺报',pending:'查看广告投放',target:'广告投产达标了吗'})[id]||'经营情况如何';await ask([topic,issue?.sku||'',issue?.plan?'计划'+issue.plan:''].join(' ').trim())}
 if(act==='detail')detail(issue)
 if(act==='plan')plan(r.plans[Number(id)])
 if(act==='newtask')taskForm(issue)
 if(act==='priority')dialog('优先级说明','<p>先看违规提醒、直播缺货和待核验数据，再按经营目标提高相关问题的顺序。投放排查参考折算差额，商品按成交减少金额排序。</p><p>这套优先级用于离线试用，尚未经过商家验证。P0 表示建议先处理，P1 表示需要跟进。</p>')
 if(act==='coverage')coverage()
 if(act==='create')dialog('新建本地店铺','<form id="create" class="stack"><label>店铺名称<input name="name" maxlength="36" required placeholder="例如，品牌自营店"></label><small>本地工作区按店铺分开查询，不提供多用户身份鉴权。</small><button class="primary">创建并导入</button></form>')
 if(act==='remove'){files.splice(+id,1);if(files.length)await preview();else{previews=[];html('previews','')}}
 if(act==='preview')await preview()
 if(act==='import'){
  const s=shop,rec=await api('import',{files,confirmed:$('confirm').checked,replace:$('replace')?.checked||false})
  if(shop!==s)return
  page='home';await refresh(true);toast('已保存 '+rec.rows+' 条记录'+(rec.reviewed?'，已复查 '+rec.reviewed+' 项，请到行动跟踪核对。':''))
 }
 if(act==='update'){
  const [j,status]=id.split('|'),t=state.tasks[j]
  if(['完成','驳回'].includes(status))dialog(status+'行动',`<form class="stack" id="update"><input type="hidden" name="id" value="${t.id}"><input type="hidden" name="status" value="${status}"><label>结果或理由<textarea name="note" required maxlength="400"></textarea></label><small>记录会存入本店复盘记忆。</small><button class="primary">确认${status}</button></form>`)
  else await update(t.id,status)
 }
}
document.addEventListener('click',async e=>{const b=e.target.closest('[data-act]');if(!b)return;b.disabled=true;try{await command(b.dataset.act,b.dataset.id,b)}catch(e){toast(e.message)}finally{b.disabled=false}})
document.addEventListener('submit',async e=>{
 e.preventDefault();const f=e.target,v=Object.fromEntries(new FormData(f)),op=f.getAttribute('id')
 try{
  if(op==='ask')return await ask(v.q)
  if(op==='update')return await update(v.id,v.status,v.note)
  if(op==='custom'){
   const prev=custom,last=$('end').value
   custom=[v.a,v.b,v.c,v.d];$('end').value=v.b;chats=[]
   try{await refresh()}catch(err){custom=prev;$('end').value=last;throw err}
   return
  }
  const res=await api(op,v);close()
  if(op==='create'){shop=res.id;localStorage.shopid=shop;page='data'}
  if(op==='task')page='tasks'
  await refresh(op==='create');toast('已保存')
 }catch(e){toast(e.message)}
})
document.addEventListener('change',async e=>{
 const t=e.target,v=t.value,ds=t.dataset
 try{
  if(t.id==='shop'){shop=v;localStorage.shopid=shop;page='home';html('view','切换店铺…');await refresh(true)}
  if(t.id==='files')await ingest(t.files)
  if(ds.kind!=null){files[+ds.kind].kind=v;delete files[+ds.kind].mapping;await preview()}
  if(ds.fill!=null)files[+ds.fill].fill=v
  if(ds.map!=null){const f=files[+ds.map],p=previews[+ds.map];p.mapping[+ds.col]=v;f.kind=p.kind;f.mapping=Object.fromEntries(p.headers.map((h,i)=>[h,p.mapping[i]]))}
  if(t.id==='end'||t.id==='mode'){
   if($('mode').value==='custom'){$('end').disabled=true;$('custom').hidden=false;['a','b','c','d'].forEach((k,i)=>$('custom').elements[k].value=r.period[i]);return}
   chats=[];await refresh()
  }
 }catch(e){toast(e.message)}
})
$('settings').onclick=()=>settings()
$('refresh').onclick=()=>{chats=[];refresh().catch(e=>toast(e.message))}
try{
 token=(await(await fetch('/session')).json()).token
 try{await refresh(true)}catch(e){if(shop==='demo')throw e;shop='demo';localStorage.shopid=shop;await refresh(true)}
}catch(e){html('view','<div class="warning">读取本地服务失败。请通过“启动助手.command”打开。'+esc(e.message)+'</div>')}


function investigation(i){
 if(!i.checks?.length)return ''
 return `<h3>同商品排查 · ${esc(i.sku)}</h3><div class="crosscheck">${i.checks.map(v=>`<details><summary>${esc(v.topic)}</summary><p>${esc(v.fact)}</p><p>${esc(v.action)}</p>${list(v.refs)}</details>`).join('')}</div><small>以上仅为同期线索，不能由相关变化认定原因或估算损失。</small>`
}
async function routingPanel(){
 const runs=['routes-baseline','routes','routes-round1','routes-holdout','routes-before','routes-new','routes-unseen','routes-final']
 const arr=await Promise.all(runs.map(a=>fetch('/'+a+'.json').then(r=>r.ok?r.json():[]).catch(()=>[])))
 if(arr.some(t=>!t.length))return ''
 const score=t=>t.filter(x=>x.passed).length+' / '+t.length
 const lab={product:'商品',ads:'广告',live:'直播',care:'售后',market:'市场',stock:'库存',overview:'经营概况',history:'历史对照',action:'优先行动',compare:'渠道比较',unknown:'未识别'}
 return panel('提问后，选对了分析工具吗？',table(['手写问题组','初次记录','修正后复跑'],['基础问法','口语改写','补充问法','末轮新问法'].map((n,i)=>[n,score(arr[2*i]),score(arr[2*i+1])]))+
 `<div class="pad sub">千问语义匹配与规则协同。初次记录保留各轮调整前的结果，复跑使用相同题目。仅验证选工具，不能代表答案质量、因果判断或真实商家使用效果。<details><summary>查看末轮初测选错的问题</summary>${list(arr[6].filter(t=>!t.passed).map(t=>t.q+'　预期 '+lab[t.expected]+'，当时选择 '+lab[t.actual]))}</details></div>`)
}

function showBrief(issue){
 const brand=state.profile.name+(shop==='demo'?'（模拟）':'')
 const first=issue||r.issues[0]
 const notes=[]
 const metrics=['gmv','roas','spend'].map(k=>{
   const n=change(k)
   const val=n==null?'不可比':Math.abs(n)<.0005&&n!==0?'<0.1%':(n>0?'+':'')+(n*100).toFixed(1)+'%'
   notes.push([keys[k][0],fmt(r.y[k],keys[k][1])+' → '+fmt(r.x[k],keys[k][1])+'（'+val+'）'])
   return [keys[k][0],val,n!=null&&n<-.0005&&k!=='spend']
 })
 if(first)notes.unshift(['判断依据',[first.proof,first.limit].filter(Boolean).join(' ')])
 if(!issue){
  if(first)notes.push(['经营概况',r.headline+' '+r.summary])
  for(const i of r.issues.slice(1,3))notes.push([i.title,i.answer+' '+i.proof+' '+i.owner+'跟进。'+i.action])
 }
 if(issue)close()
 showMeetingBrief({
  brand,date:range(),name:issue?'协作消息':'早会简报',copyLabel:issue?'复制消息':'复制简报',
  headline:first?shortAction(first):r.headline,why:first?first.title+' '+first.answer:r.summary,
  warning:[...r.gaps,...r.warn].join(' ')||null,metrics:issue?[]:metrics,notes,more:issue?'查看判断依据':'查看依据与其他经营问题',
  owner:first?.owner,step:first?.action,review:first&&('核对'+(keys[first.metric]?.[0]||first.metric)+'的变化。'),
  onTask:first&&((draft)=>taskForm({...first,owner:draft.owner,action:draft.step}))
 })
}
