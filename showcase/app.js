class DataError extends Error {constructor(issues){super('数据校验未通过');this.issues=issues;}}
const issue=(row,field,message)=>({row,field,message});
function parseCSV(text){
  const rows=[];let row=[],cell='',quoted=false,closed=false;
  text=text.replace(/^\uFEFF/,'');
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quoted){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}else cell+=c;continue;}
    if(c==='"'){if(cell||closed)throw new DataError([issue(rows.length+1,'CSV','引号位置不合法')]);quoted=true;}
    else if(c===','||c==='\n'||c==='\r'){
      row.push(cell);cell='';closed=false;
      if(c!==','){if(c==='\r'&&text[i+1]==='\n')i++;rows.push(row);row=[];}
    }else {if(closed)throw new DataError([issue(rows.length+1,'CSV','结束引号后应为分隔符')]);cell+=c;}
  }
  if(quoted)throw new DataError([issue(rows.length+1,'CSV','引号未闭合')]);
  if(cell||closed||row.length){row.push(cell);rows.push(row);}
  return rows.filter(r=>r.some(c=>c.trim()!==''));
}
function dateValue(s){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return null;
  const n=Date.parse(s+'T00:00:00Z');
  return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===s?n:null;
}
const ratio=(a,b)=>a==null||b==null||b===0?null:a/b;
function aggregate(rows){
  const sum=k=>rows.reduce((s,r)=>s+r[k],0);
  const unverified=rows.some(r=>!Number.isFinite(r.paid_orders)||!Number.isFinite(r.paid_revenue_cents)||['pending','unknown'].includes(r.attribution_status));
  const impressions=sum('impressions'),clicks=sum('clicks'),spend=sum('spend_cents')/100,paid_orders=unverified?null:sum('paid_orders'),paid_revenue=unverified?null:sum('paid_revenue_cents')/100;
  return {impressions,clicks,spend,paid_orders,paid_revenue,ctr:ratio(clicks,impressions),cpc:ratio(spend,clicks),cpm:ratio(spend*1000,impressions),cvr:ratio(paid_orders,clicks),cpa:ratio(spend,paid_orders),roas:ratio(paid_revenue,spend),aov:ratio(paid_revenue,paid_orders)};
}
const $=id=>document.getElementById(id);
const fields=['日期','曝光量','点击量','消耗（元）','支付订单数','成交额（元）'];
const scenarios=[[20000,500,2000,30,3000],[20000,500,1000,15,1500],[20000,500,1000,30,1500],[20000,500,1000,'','']];
const nav=[...document.querySelectorAll('nav button')],cells=[];
let bridgeTicket=0,plans=[]
let example=true, rev=0, selected=0, saved, draft, originLabel="", sourceMode="file"
function snapshot(){
 return {selected,example,originLabel,scope:$('scope').value,status:$('status').value,values:cells.map(c=>c.value),confirmed:$('confirm').checked}
}
function restore(s){
 setOrigin(s.originLabel)
 $('scope').value=s.scope;$('status').value=s.status;scopeLabel()
 cells.forEach((c,i)=>c.value=s.values[i]);example=s.example;select(s.selected)
 $('confirm').checked=s.confirmed;$('check').hidden=example
}
function editor(own){
 invalid();$('editor').hidden=false;$('fileNote').textContent=''
 if(own){
  if(draft)restore(draft)
  else preset(4)
 }else restore(saved)
 $('intro').textContent=workspace?'选店铺、计划和两天的日期，直接读取已导入的报表。也可以粘贴两行表格。':'同一商品、同一计划，比较两天。只用脱敏汇总数据。'
 $('formTitle').textContent=example?'核对示例数据':'分析我的数据'
 chooseSource(!own||draft?'manual':workspace?'store':'file')
 if($('editor').getBoundingClientRect().top<0)$('editor').scrollIntoView({block:'start'})
}
function remember(){if(!$('editor').hidden&&!example&&cells.some(c=>c.value))draft=snapshot()}
$('change').onclick=()=>editor(false)
$('back').onclick=()=>{bridgeTicket++;remember();restore(saved);run()}

for(let i=0;i<12;i++){
 const lab=document.createElement('label'),inp=document.createElement('input'),k=i%6;
 const caption=(k===0?(i?'本期':'上期'):'')+fields[k];
 lab.append(node('span',caption),inp); inp.setAttribute('aria-label',(i<6?'上期':'本期')+fields[k]);inp.autocomplete='off';inp.placeholder=k?'—':'YYYY-MM-DD'; inp.maxLength=22;
 inp.addEventListener('input',()=>edit());cells.push(inp);$('grid').append(lab);
}
const headings=['指标','上期','本期'];
headings.forEach(v=>{const h=node('span',v);h.className='col';$('grid').append(h)});
const axes=[];
for(let k=0;k<6;k++){
 const h=node('div','');h.className='axis';axes.push(h);$('grid').append(h,cells[k].parentElement,cells[k+6].parentElement)
}
function node(t,v){let el=document.createElement(t);el.textContent=v;return el}
function select(i){selected=i;nav.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)))}
function invalid(){$('flow').open=false;rev++;$('answer').hidden=true;$('inline').textContent='';$('proof').open=false}
function setOrigin(label){originLabel=label;$('origin').textContent=label}
function edit(){if(originLabel){setOrigin('');$('confirm').checked=false}if(example)$('confirm').checked=false;example=false;$('formTitle').textContent='分析我的数据';$('fileNote').textContent='';select(4);invalid();$('check').hidden=false}
function scopeLabel(){
 const all=$('scope').value==='all';
 $('hint').textContent=all?'全域使用整体口径的五项数据，不能混入净成交或广告归因数据。':'同一计划、同一商品，填广告归因订单与金额，限获准使用的脱敏汇总数。';
 const labels=all?['整体展示次数','整体点击次数','整体消耗（元）','整体成交订单数','整体成交金额（元）']:['曝光量','点击量','消耗（元）','归因支付订单数','归因成交额（元）'];
 axes.forEach((h,i)=>h.textContent=i===0?'日期':labels[i-1]);cells.forEach((c,i)=>{if(i%6){c.previousElementSibling.textContent=labels[i%6-1];c.setAttribute('aria-label',(i<6?'上期':'本期')+labels[i%6-1])}})
}
$('scope').onchange=()=>{edit();scopeLabel();$('confirm').checked=false};
function preset(i){bridgeTicket++;setOrigin('');if(i!==4)$('scope').value='ads';scopeLabel();invalid();select(i);example=i!==4;$('confirm').checked=false;$('check').hidden=example;$('file').value='';$('load').open=false;
 const vals=example?['2026-12-08',20000,500,1000,30,3000,'2026-12-15',...scenarios[i]]:[];
 cells.forEach((c,j)=>c.value=vals[j]??'');$('status').value=i===3?'pending':i===4?'unknown':'complete';
 if(example)run();else{$('formTitle').textContent='分析我的数据';$('fileNote').textContent='';$('editor').hidden=false}
}
nav.forEach((b,i)=>b.onclick=()=>{remember();if(i===4)editor(true);else preset(i)})
$('clear').onclick=()=>{draft=null;preset(4);$('pasteBox').value='';chooseSource('manual');cells[0].focus()}
$('submit').onclick=async()=>{
 await run()
 if(!$('answer').hidden)$('answer').scrollIntoView({block:'start'})
 else $('inline').scrollIntoView({block:'nearest'})
}
$('status').onchange=()=>{const label=originLabel;edit();setOrigin(label);$('confirm').checked=false};$('confirm').onchange=invalid;
const check=(v,s)=>{if(!v)throw Error(s)};
function normalizeDate(s){
 return s.replace(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/,(_,year,m,d)=>[year,m.padStart(2,'0'),d.padStart(2,'0')].join('-'))
}
function readRow(i){
 const raw=cells.slice(i*6,i*6+6).map(c=>c.value.trim()),pre=i?'本期':'上期',date=normalizeDate(raw[0]);
 check(dateValue(date)!==null,pre+'日期请按 YYYY-MM-DD 填写。');
 const nums=raw.slice(1).map((s,k)=>{
   if(k>=3&&$('status').value!=='complete'&&!s)return null;
   const unit=k===2||k===4;
   let val=unit?s.replace(/^[¥￥]/,''):s;
   check((unit?/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/:/^(?:\d+|\d{1,3}(?:,\d{3})+)$/).test(val),pre+fields[k+1]+'请填非负'+(unit?'金额，最多两位小数。':'整数。')+' 未回填时请选择相应状态。');
   const n=Number(val.replaceAll(',',''));check(n<=1e11,'数字过大，请核实单位。');return n
 });
 const [im,cl,sp,ord,amt]=nums;check(cl<=im,pre+'点击数高于曝光量，请核实口径。');
 check(!(ord===0&&amt>0),pre+'支付订单为零，但有成交金额，请先核对。');
 return [date,...nums]
}
$('file').onchange=()=>importRows($('file').files[0])
async function importRows(f,pasted=false){
 if(!f)return;const prior=snapshot();invalid();$('file').value='';$('fileNote').textContent='正在核对文件…';const ticket=rev;
 try{
 check(f.size<256000,'请仅保留表头和两行汇总数据。');
 if(!pasted)check(!f.name||/\.csv$/i.test(f.name),'请导入 CSV。Excel 可直接复制两行到「粘贴表格」。')
 const bytes=await f.arrayBuffer();if(ticket!==rev)return;let text;
 try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{text=new TextDecoder('gb18030',{fatal:true}).decode(bytes)}
 const rows=pasted&&text.includes('\t')?text.replace(/\r/g,'').split('\n').filter(r=>r.trim()).map(r=>r.split('\t').map(t=>t.trim())):parseCSV(text).map(row=>row.map(v=>v.trim()))
 if(pasted&&rows.length===2&&rows.every(row=>row.length===6)){
  for(const row of rows)row[0]=normalizeDate(row[0])
  rows.sort((a,b)=>a[0].localeCompare(b[0]))
  fillReview(rows.flat(),'ads','unknown','粘贴表格 · 六列','请另行核对成交口径和回填状态。')
  return
 }
 const [head,...rs]=rows;
 const all=head?.includes('整体成交金额');$('scope').value=all?'all':'ads';scopeLabel();
 const keys=all?['日期','商品ID','计划ID','整体展示次数','整体点击次数','整体消耗','整体成交订单数','整体成交金额','回填状态']:['日期','商品ID','计划ID','曝光','点击','消耗','归因支付订单','归因支付金额','回填状态'];
 check(head&&head.length===9&&keys.every(k=>head.includes(k)),'表头不符。请按模板保留 9 列，不要导入订单明细或用户信息。');
 check(rs.length===2&&rs.every(r=>r.length===9),'请仅保留同一商品、同一计划的两个日期，各一行。');
 const [a,b]=rs.map(r=>keys.map(k=>k==='日期'?normalizeDate(r[head.indexOf(k)]):r[head.indexOf(k)])).sort((a,b)=>a[0].localeCompare(b[0]));
 check(a[1]&&a[2]&&a[1]===b[1]&&a[2]===b[2],'商品或计划编号缺失或不同，不能直接比较。');
 const state=r=>['已回填','已完成','complete'].includes(r[8])?'complete':['回填中','pending'].includes(r[8])?'pending':'unknown';
 const vals=[a,b].flatMap(r=>[r[0],...r.slice(3,8)])
 fillReview(vals,all?'all':'ads',state(a)==='complete'?state(b):'unknown',pasted?'粘贴表格 · 模板':'CSV · 两日汇总','请核对口径并勾选确认。')
 }catch(e){if(ticket!==rev)return;restore(prior);$('fileNote').textContent=(e.issues?'CSV 格式有误，请按模板导出。':e.message)+' 原输入已保留。'}
};
function calc(r){let [,impressions,clicks,spend,paid_orders,paid]=r;return aggregate([{impressions,clicks,spend_cents:Math.round(spend*100),paid_orders,paid_revenue_cents:paid===null?null:Math.round(paid*100),attribution_status:$('status').value}])}
function decompose(x,y){
 const parts=[0,0,0],v=([p,q,r])=>q*r/p;
 for(const order of [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]){
 const cur=[...x];for(const i of order){const prev=v(cur);cur[i]=y[i];parts[i]+=(v(cur)-prev)/6}}
 return parts
}
const decimal=n=>n==null?'—':n.toFixed(2),money=n=>n===null?'—':'¥'+decimal(n),pct=n=>n===null?'—':decimal(n*100)+'%';
async function run(){
 invalid();const ticket=rev;
 try{
 const a=readRow(0),b=readRow(1);
 check(a[0]<b[0],'上期日期须早于本期，两天不能重复。');check(example||$('confirm').checked,'请先确认两期数据可比，且已经脱敏。');
 const x=calc(a),y=calc(b),names=['点击成本','点击转化率','客单价'],fmt=[money,pct,money],vals=z=>[z.cpc,z.cvr,z.aov],u=vals(x),v=vals(y);
 let title,why,action,warning=true,parts=null;const all=$('scope').value==='all';if(all)names[1]='订单点击比';
 const proof=$('details');proof.replaceChildren();
 if($('status').value!=='complete'){
 title='先等成交回填，再比较投产';why='消耗 '+money(x.spend)+' → '+money(y.spend)+'，点击 '+x.clicks+' → '+y.clicks+'。支付数据尚未核实，不能当作零成交。';action='检查归因窗口、导出时间和回填标记，确认两天都回填后再算。'
 }else if(!x.spend||!y.spend){
 title='有一天消耗为零，无法比较投产';why='上期消耗 '+money(x.spend)+'，本期消耗 '+money(y.spend)+'。';action='先核对是否停投、漏报或选错了计划。'
 }else{
 title='投产比 '+decimal(x.roas)+' → '+decimal(y.roas);
 why=($('scope').value==='all'?'整体成交金额 ':'归因成交额 ')+''+money(x.paid_revenue)+' → '+money(y.paid_revenue)+'，消耗 '+money(x.spend)+' → '+money(y.spend)+'。';
 action='核实零点击、零订单或零金额的日期。缺少有效基数，暂不拆解。';
 if([...u,...v].every(k=>k>0)){
  warning=false;parts=decompose(u,v);const change=y.roas-x.roas;
  if(Math.abs(change)<0.005||Math.abs(change/x.roas)<0.01){title+='，变动较小';action='先观察下一个可比日，不凭这次波动调整预算。'}
  else{
   const down=change<0,extreme=(down?Math.min:Math.max)(...parts),idx=parts.findIndex(k=>k===extreme);
   const drivers=names.filter((_,i)=>Math.abs(parts[i]-extreme)<1e-8);title+='，'+drivers.join('、')+(down?'拖累最大':'贡献最大');
   why=names.map((n,i)=>n+' '+fmt[i](u[i])+' → '+fmt[i](v[i])).join('，')+'。';
   action=(down?[(y.ctr!=null&&x.ctr!=null&&y.ctr<x.ctr*.99)?'按素材和人群找出点击率下滑的组，保留原素材作对照。':'对照相同人群的出价和千次曝光成本，按版位复查点击成本。','按素材和落地页拆开点击到支付的漏斗，核对同款可售时段和优惠券状态。','把每单件数和券后单价分开看，核实是否由优惠或低价规格占比变化引起。']:['核对低成本版位的订单质量和后续退款。','对比同人群、同素材下的支付转化，检查活动结束后能否保持。','复核高价规格占比、每单件数和退款后的毛利。'])[idx];
  }
 }
 }
 if(ticket!==rev)return;
 if(x.roas!==null&&y.roas!==null){
 proof.append(node('p','上期 '+money(x.paid_revenue)+' ÷ '+money(x.spend)+' = '+decimal(x.roas)+'　 本期 '+money(y.paid_revenue)+' ÷ '+money(y.spend)+' = '+decimal(y.roas)));
 }
 if(parts){
 const table=node('table','');let hdr=table.insertRow();for(let t of ['指标','上期','本期','对投产比的贡献'])hdr.append(node('th',t));
 names.forEach((n,i)=>{let row=table.insertRow();for(let z of [n,fmt[i](u[i]),fmt[i](v[i]),(parts[i]>=.005?'+':'')+(Math.abs(parts[i])<.005?'≈ 0':decimal(parts[i]))])row.insertCell().textContent=z});
 proof.append(table,node('p','投产比 =（订单数 ÷ 点击数）× 客单价 ÷ 点击成本。依次替换三个指标，取六种顺序的平均贡献。各项合计为投产比的变化值，显示时有舍入。'))
 }
 if(all){
 proof.append(node('p','以上按全域整体口径试算。订单数 ÷ 点击数仅用于算术拆分，不等于广告点击后的真实转化率。'));
 if(parts&&y.roas<x.roas*.99&&x.roas-y.roas>=.005)action=['分开核对各流量来源的消耗和点击，检查流量结构是否变化。','分渠道核对商品访客、点击与下单，先排除流量构成变化。','按规格核对每单件数、券后价和补贴口径。'][parts.indexOf(Math.min(...parts))];
}
proof.append(node('p','仅有两天的汇总数据，无法确认库存、竞品或活动的影响。两天的数据也无法证明因果或利润变化。'));
 if(all&&parts&&y.roas>=x.roas*1.01&&y.roas-x.roas>=.005)action='按渠道复核流量构成与退款后的毛利，确认这次改善能否保持。';
 const finding=diagnosis(x,y,parts,all,$('status').value)
 $('src').textContent='千川投放诊断 · '+(example?'模拟数据':originLabel||'我的数据')+' / '+(all?'全域整体成交':'广告归因成交')
 $('roas').textContent=title
 $('why').textContent=why
 if(parts&&finding.next==='先查哪个版位变贵了'){
  action='千次曝光成本从 '+money(x.cpm)+' 变为 '+money(y.cpm)+'，点击率'+(x.ctr===y.ctr?'保持在 '+pct(y.ctr):'从 '+pct(x.ctr)+' 变为 '+pct(y.ctr))+'。固定人群，按版位对照两天的消耗和点击，再查出价调整记录。'
 }
 if(finding.label==='多项共同拖累'||finding.label==='多项共同改善')action='先核实这几项的统计口径，再按商品、版位分别对照两天的变化。当前无法选出唯一主因。'
 $('compare').textContent=x.roas!==null&&y.roas!==null?'投产比 '+decimal(x.roas)+' → '+decimal(y.roas):'仅比较已确认数据'
 $('act').textContent=action
 drawFinding(finding,a[0],b[0])
 present(x,y,parts,all,finding.topic)
 $('answer').classList.toggle('warn',warning);$('answer').hidden=false
 $('editor').hidden=true;saved=snapshot()
 if(!example)draft=saved
 }catch(e){if(ticket===rev){$('editor').hidden=false;$('inline').textContent=e.message}}
}
const workspace=typeof window!=='undefined'&&document.documentElement.dataset.workspace==='local'
preset(0)
if(typeof window!=='undefined')initEvidence()

function fillReview(values,scope,status,label,note){
 $('scope').value=scope;scopeLabel();$('status').value=status
 cells.forEach((c,i)=>c.value=values[i]??'')
 const a=readRow(0),b=readRow(1)
 check(a[0]<b[0],'两行日期必须不同，且上期早于本期。')
 edit();setOrigin(label);$('confirm').checked=false;$('load').open=false
 $('preview').hidden=false;$('fileNote').textContent='已导入两行。'+note
 if(typeof window!=='undefined'&&window.innerWidth<=740)$('preview').scrollIntoView({block:'start'})
}


function chooseSource(mode){
 sourceMode=mode;bridgeTicket++;rev++
 for(const b of document.querySelectorAll('[data-source]')){
  const on=b.dataset.source===mode
  b.setAttribute('aria-pressed',String(on));$('src-'+b.dataset.source).hidden=!on
 }
 $('fileNote').textContent=''
 $('preview').hidden=mode!=='manual'
 if(mode==='store'&&workspace)loadStores()
 if(mode==='paste')$('pasteBox').focus()
}
async function requestLocal(op,fields={}){
 const session=await fetch('/session',{cache:'no-store'})
 if(!session.ok)throw Error('工作台暂时不可用，请重新打开本机版。')
 const {token}=await session.json()
 const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json','X-Local-Session':token},body:JSON.stringify({op,...fields})})
 const data=await r.json()
 if(!r.ok)throw Error(data.error||'读取失败，请重试。')
 return data
}
async function loadStores(){
 const id=++bridgeTicket
 $('setup').hidden=true;$('storeFields').hidden=true;$('storeInfo').textContent='正在连接本机工作台…'
 try{
  const {shops,available}=await requestLocal('mcp_sources')
  if(id!==bridgeTicket)return
  if(!available)throw Error('当前 Python 环境未安装 MCP。可先导入 CSV，或按说明安装后重启工作台。')
  $('merchant').replaceChildren(...shops.map(s=>new Option(s.name+(s.id==='demo'?'（模拟）':''),s.id)))
  if(shops.some(s=>s.id===localStorage.shopid))$('merchant').value=localStorage.shopid
  $('storeFields').hidden=false
  await loadPlans()
 }catch(e){if(id===bridgeTicket){$('setup').hidden=false;$('storeInfo').textContent=e.message}}
}
async function loadPlans(){
 const id=++bridgeTicket
 $('preview').hidden=true;$('fileNote').textContent=''
 plans=[];$('plan').replaceChildren();setDates()
 $('storeInfo').textContent='只读 MCP 正在查询已有计划…'
 try{
  const data=await requestLocal('mcp_plans',{shop:$('merchant').value})
  if(id!==bridgeTicket)return
  plans=data.plans
  $('plan').replaceChildren(...plans.map((p,i)=>new Option(p.sku+' / '+p.plan_id+' · '+p.name,i)))
  setDates()
 }catch(e){if(id===bridgeTicket)$('storeInfo').textContent=e.message}
}
function setDates(){
 const p=plans[$('plan').value],days=p?.dates||[]
 for(const key of ['previous','current'])$(key).replaceChildren(...days.map(d=>new Option(d,d)))
 if(days.length>1){
  const week=new Date(Date.parse(days[0])-7*86400000).toISOString().slice(0,10)
  $('previous').value=days.includes(week)?week:days[1]
  $('storeInfo').textContent=days.includes(week)?'只读 MCP · 默认对比上周同日。':'上周同日无记录，已选最近两个有数据的日期。'
 }else $('storeInfo').textContent=p?'本计划仅有一天记录，暂不能对比。可更换计划或补录。':'本店尚无广告报表，请先在工作台导入。'
 $('readPlan').disabled=days.length<2
}
async function fetchPlan(){
 const p=plans[$('plan').value]
 if(!p)return
 const previous=$('previous').value,current=$('current').value
 if(previous>=current){$('storeInfo').textContent='请将上期设为早于本期的日期。';return}
 const id=++bridgeTicket,ticket=rev,shop=$('merchant').value,prior=snapshot()
 $('readPlan').disabled=true;$('storeInfo').textContent='正在读取两天的汇总数据…'
 try{
  const {rows}=await requestLocal('mcp_pair',{shop,sku:p.sku,plan_id:p.plan_id,previous,current})
  if(id!==bridgeTicket||ticket!==rev)return
  const values=rows.flatMap(r=>[r.date,r.impressions,r.clicks,r.spend,r.paid_orders,r.paid_revenue])
  const status=rows[0].status==='complete'?rows[1].status:'unknown'
  fillReview(values,'ads',status,'MCP · '+$('merchant').selectedOptions[0].text+' / '+p.sku+' / '+p.plan_id,'请核对后生成诊断。')
  $('storeInfo').textContent='已从本机工作台读取，未连接千川后台。'
 }catch(e){if(id===bridgeTicket&&ticket===rev){restore(prior);$('storeInfo').textContent=e.message}}
 finally{if(id===bridgeTicket)$('readPlan').disabled=false}
}
if(typeof window!=='undefined'){
 for(const b of document.querySelectorAll('[data-source]'))b.onclick=()=>chooseSource(b.dataset.source)
 $('merchant').onchange=loadPlans
 $('plan').onchange=()=>{bridgeTicket++;$('preview').hidden=true;$('fileNote').textContent='';setDates()}
 for(const k of ['previous','current'])$(k).onchange=()=>{bridgeTicket++;$('preview').hidden=true;$('fileNote').textContent='';$('readPlan').disabled=(plans[$('plan').value]?.dates.length||0)<2;$('storeInfo').textContent='点击读取以更新预览。'}
 $('readPlan').onclick=fetchPlan
 $('pasteBox').oninput=()=>{$('fileNote').textContent='';$('preview').hidden=true;rev++}
 document.addEventListener('paste',e=>{
  if($('editor').hidden)return
  const text=e.clipboardData?.getData('text/plain')||''
  if(!text.includes('\t')||!text.trim().includes('\n'))return
  e.preventDefault()
  if(sourceMode!=='paste')chooseSource('paste')
  $('preview').hidden=true
  if(text.length>12000){$('fileNote').textContent='请只复制两行脱敏汇总数据。';return}
  $('pasteBox').value=text
  importRows(new Blob([text]),true)
 })
 $('parsePaste').onclick=()=>importRows(new Blob([$('pasteBox').value]),true)
 $('drop').ondragover=e=>{e.preventDefault();$('drop').classList.add('over')}
 $('drop').ondragleave=()=>$('drop').classList.remove('over')
 $('drop').ondrop=e=>{
  e.preventDefault();$('drop').classList.remove('over')
  if(e.dataTransfer.files.length!==1){$('fileNote').textContent='一次请拖入一份 CSV。';return}
  importRows(e.dataTransfer.files[0])
 }
 if(location.hash==='#data')editor(true)
}
