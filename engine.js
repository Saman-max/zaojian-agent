import {OPTIONAL,PAID,validateOptional,inspectPayments,maskUnverified,pendingDiagnosis,businessContext,withStock} from './diagnostics.js';
/** Pure calculation and evidence layer. No network or model calls. */
export const FIELDS=['date','plan_id','plan_name','product_id','impressions','clicks','spend','paid_orders','paid_revenue'];
const COUNTS=['impressions','clicks','paid_orders'];
const MONEY=['spend','paid_revenue'];
const DAY=86400000;
export class DataError extends Error {constructor(issues){super('数据校验未通过');this.issues=issues;}}
const issue=(row,field,message)=>({row,field,message});
export function parseCSV(text){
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
export function dateValue(s){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return null;
  const n=Date.parse(s+'T00:00:00Z');
  return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===s?n:null;
}
export function loadCSV(text){
  const table=parseCSV(text),issues=[],warnings=[];
  if(table.length<2)throw new DataError([issue(1,'CSV','需要表头和至少一行明细')]);
  if(table.length>20001)throw new DataError([issue(0,'CSV','首版最多支持20,000行明细，请缩小报表范围')]);
  const headers=table[0].map(s=>s.trim());
  if(new Set(headers).size!==headers.length)issues.push(issue(1,'表头','字段名重复'));
  for(const k of FIELDS)if(!headers.includes(k))issues.push(issue(1,k,'缺少必需字段'));
  if(issues.length)throw new DataError(issues);
  const extra=headers.filter(k=>!FIELDS.includes(k)&&!OPTIONAL.includes(k));
  if(extra.length)warnings.push('忽略额外字段：'+extra.join('、'));
  const keys=new Set(),rows=[];
  for(let i=1;i<table.length;i++){
    const cells=table[i],at=i+1;
    if(cells.length!==headers.length){issues.push(issue(at,'CSV','列数与表头不一致'));continue;}
    const r=Object.fromEntries(headers.map((k,j)=>[k,cells[j].trim()]));
    r.csvRow=at;
    validateOptional(r,at,issues);
    for(const k of FIELDS)if(!r[k]&&!PAID.includes(k))issues.push(issue(at,k,'必填值缺失，不能按0计算'));
    if(dateValue(r.date)===null)issues.push(issue(at,'date','日期必须为有效的YYYY-MM-DD'));
    for(const k of ['plan_id','plan_name','product_id'])if(r[k].length>200)issues.push(issue(at,k,'文本长度超过200字符'));
    for(const k of COUNTS){
      if(k==='paid_orders'&&r[k]==='')continue;
      const n=Number(r[k]);
      if(!/^\d+$/.test(r[k])||!Number.isSafeInteger(n))issues.push(issue(at,k,'必须为非负安全整数'));
      else r[k]=n;
    }
    for(const k of MONEY){
      if(k==='paid_revenue'&&r[k]==='')continue;
      if(!/^\d+(\.\d{1,2})?$/.test(r[k])){issues.push(issue(at,k,'金额必须为非负数，最多2位小数'));continue;}
      const [whole,fraction='']=r[k].split('.');
      const cents=Number(whole)*100+Number(fraction.padEnd(2,'0'));
      if(!Number.isSafeInteger(cents))issues.push(issue(at,k,'金额超过安全计算范围'));
      else {r[k+'_cents']=cents;r[k]=cents/100;}
    }
    if(r.paid_orders===0&&typeof r.paid_revenue==='number'&&r.paid_revenue!==0)issues.push(issue(at,'paid_revenue','零支付订单却有支付金额，请核对口径'));
    const key=JSON.stringify([r.date,r.plan_id,r.product_id]);
    if(keys.has(key))issues.push(issue(at,'唯一键','日期＋计划ID＋商品ID重复；禁止静默去重或求和'));
    keys.add(key);rows.push(r);
  }
  if(issues.length)throw new DataError(issues.slice(0,100));
  if(new Set(rows.map(r=>r.product_id)).size!==1)throw new DataError([issue(0,'product_id','首版仅支持单商品报表，请按商品拆分后导入')]);
  for(const k of [...COUNTS,'spend_cents','paid_revenue_cents'])if(!Number.isSafeInteger(rows.reduce((s,r)=>s+(r[k]||0),0)))throw new DataError([issue(0,k,'汇总超过安全计算范围')]);
  const names=new Map();
  for(const r of rows){if(names.has(r.plan_id)&&names.get(r.plan_id)!==r.plan_name)warnings.push(`计划${r.plan_id}出现多个名称，按ID汇总`);names.set(r.plan_id,r.plan_name);}
  return {rows,warnings:[...new Set(warnings)]};
}
const ratio=(a,b)=>a==null||b==null||b===0?null:a/b;
export function aggregate(rows){
  const sum=k=>rows.reduce((s,r)=>s+r[k],0);
  const unverified=rows.some(r=>!Number.isFinite(r.paid_orders)||!Number.isFinite(r.paid_revenue_cents)||['pending','unknown'].includes(r.attribution_status));
  const impressions=sum('impressions'),clicks=sum('clicks'),spend=sum('spend_cents')/100,paid_orders=unverified?null:sum('paid_orders'),paid_revenue=unverified?null:sum('paid_revenue_cents')/100;
  return {impressions,clicks,spend,paid_orders,paid_revenue,ctr:ratio(clicks,impressions),cpc:ratio(spend,clicks),cpm:ratio(spend*1000,impressions),cvr:ratio(paid_orders,clicks),cpa:ratio(spend,paid_orders),roas:ratio(paid_revenue,spend),aov:ratio(paid_revenue,paid_orders)};
}
export const relative=(a,b)=>a===0||a===null||b===null?null:(b-a)/a;
function period(start,end){
  const a=dateValue(start),b=dateValue(end);
  if(a===null||b===null||a>b)throw new DataError([issue(0,'比较期','请提供有效的起止日期，开始不能晚于结束')]);
  if((b-a)/DAY>365)throw new DataError([issue(0,'比较期','单个比较期最多366天')]);
  return {start,end,a,b,days:(b-a)/DAY+1};
}
const inPeriod=(r,p)=>r.date>=p.start&&r.date<=p.end;
function compare(before,after){
  return Object.fromEntries(Object.keys(before).map(k=>[k,{before:before[k],after:after[k],absolute:before[k]===null||after[k]===null?null:after[k]-before[k],relative:relative(before[k],after[k])}]));
}
const pct=n=>(n*100).toFixed(2)+'%';
const money=n=>'¥'+n.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
const times=n=>n===null?'不适用':n.toFixed(3)+'x';
function evidence(b,a,k,label,fmt){return `${label}：${fmt(b[k])} → ${fmt(a[k])}`;}
function diagnose(id,b,a,threshold){
  const base={plan_id:id,evidence:[evidence(b,a,'spend','消耗',money),evidence(b,a,'roas','ROAS',times)],hypotheses:[],checks:[],scope:'观察与排查建议；未证明因果，不构成自动调预算指令'};
  if([b,a].every(m=>m.impressions===0&&m.clicks===0&&m.spend===0&&m.paid_orders===0&&m.paid_revenue===0))return {...base,status:'inactive',title:'两期无投放',checks:['确认计划是否预期停投；零分母指标不记为0。']};
  if(a.spend>0&&a.paid_orders===0)return {...base,status:'review',title:'本期有消耗、无归因支付订单',evidence:[...base.evidence,`本期支付订单 ${a.paid_orders} 笔；CPA不适用`],hypotheses:['已有消耗且报表记录为零单，需区分流量未转化、支付异常和归因遗漏。'],checks:['核对归因窗口与回填状态，再检查点击、支付埋点、商品库存及落地页。']};
  if(b.roas===null||a.roas===null)return {...base,status:'limited',title:'ROAS缺少可比较分母',checks:['核对是否为新投或停投计划；不要将不适用当作0计算增长率。']};
  if(b.roas===0&&a.roas>0)return {...base,status:'limited',title:'ROAS从零上升，相对变化不适用',checks:['使用绝对值描述恢复情况，核对归因回填与转化；不能计算相对增长百分比。']};
  const ctr=relative(b.ctr,a.ctr),cvr=relative(b.cvr,a.cvr),r=relative(b.roas,a.roas);
  base.evidence.push(evidence(b,a,'ctr','CTR',n=>n===null?'不适用':pct(n)),evidence(b,a,'cvr','支付CVR',n=>n===null?'不适用':pct(n)));
  if(r!==null&&r< -1e-10){
    const gap=(b.roas-a.roas)*a.spend;
    base.evidence.push('ROAS相对变化 '+pct(r),'按本期消耗折算的回报差额 '+money(gap)+'（非实际损失）');
    if(-r*100<threshold.percent&&gap<threshold.yuan){
      return {...base,status:'observe',title:'轻微波动，继续观察',checks:['变化同时低于设定的降幅和金额门槛，暂不优先提醒。仍需关注后续趋势。']};
    }
    const drivers=[];
    if(a.cpc!==null&&b.cpc!==null&&a.cpc>b.cpc){
      drivers.push('点击成本上升');
      base.evidence.push(evidence(b,a,'cpc','单次点击成本',money));
      base.checks.push('先对照千次曝光成本与点击率，再核对出价、流量位置和人群变化。');
    }
    if(a.aov!==null&&b.aov!==null&&a.aov<b.aov){
      drivers.push('客单价下降');
      base.evidence.push(evidence(b,a,'aov','客单价',money));
      base.checks.push('先检查到手价、优惠券、件单量和高低价商品成交占比。');
    }
    if(cvr!==null&&cvr< -1e-10)drivers.push('支付转化率下降');
    if(ctr!==null&&ctr< -1e-10){base.hypotheses.push('点击环节效率下降可能与素材、展示位置或流量结构变化有关。');base.checks.push('按素材、位置和人群拆分CTR，核对频次；现有报表没有这些维度，不能断言素材疲劳。');}
    if(cvr!==null&&cvr< -1e-10){base.hypotheses.push('点击后支付转化下降可能与价格、库存、落地页、支付链路或归因回填有关。');base.checks.push('核对价格和促销、库存、页面加载、支付埋点及归因回填。');}
    if(!base.checks.length)base.checks.push('继续拆解CPM、CVR和AOV，检查价格、商品结构及计费口径。');
    return {...base,status:'review',title:drivers.length?'ROAS下降 · '+drivers.join('、'):'ROAS下降，优先排查变化环节'};
  }
  if(r!==null&&r>1e-10)return {...base,status:'improved',title:'ROAS提升，继续核对规模与利润约束',checks:['核对退款、毛利和边际成本；若考虑加量，应先设计有预算上限的验证实验。']};
  return {...base,status:'stable',title:'ROAS基本持平',checks:['结合消耗、订单规模和业务目标判断，不使用统一合格阈值。']};
}
export function preflight(text,dates,backfill='unknown'){
  const {rows}=loadCSV(text);
  return inspectPayments(rows.filter(r=>(r.date>=dates.beforeStart&&r.date<=dates.beforeEnd)||(r.date>=dates.afterStart&&r.date<=dates.afterEnd)),backfill);
}
// Legacy confirmed:true includes a manual confirmation of completed attribution.
// The UI always supplies the independent backfill choice.
export function analyze(text,dates,{confirmed=false,backfill='complete',sample=false,threshold={percent:1,yuan:1}}={}){
  const data=loadCSV(text),warnings=data.warnings,p=period(dates.beforeStart,dates.beforeEnd),q=period(dates.afterStart,dates.afterEnd);
  if(!confirmed)throw new DataError([issue(0,'统计口径','请先确认商品、币种、归因窗口与转化动作在两期一致')]);
  if(![threshold?.percent,threshold?.yuan].every(n=>Number.isFinite(n)&&n>=0)||threshold.percent>100)throw new DataError([issue(0,'提醒门槛','请输入有效的非负金额和 0 到 100 之间的百分数')]);
  const selected=data.rows.filter(r=>inPeriod(r,p)||inPeriod(r,q));
  const payments=inspectPayments(selected,backfill),rows=maskUnverified(selected,payments);
  if(!(p.b<q.a||q.b<p.a))throw new DataError([issue(0,'比较期','两个比较期不能重叠')]);
  if(q.a<p.a)throw new DataError([issue(0,'比较期','本期应晚于上期')]);
  if(p.days!==q.days)throw new DataError([issue(0,'比较期','两个比较期天数必须一致')]);
  const weekdays=x=>Array.from({length:x.days},(_,i)=>new Date(x.a+i*DAY).getUTCDay()).reduce((a,k)=>(a[k]++,a),Array(7).fill(0));
  if(JSON.stringify(weekdays(p))!==JSON.stringify(weekdays(q)))throw new DataError([issue(0,'比较期','两期星期结构不同，请选择相同星期结构的区间')]);
  const b=rows.filter(r=>inPeriod(r,p)),a=rows.filter(r=>inPeriod(r,q));
  if(!b.length||!a.length)throw new DataError([issue(0,'比较期','至少一个比较期没有记录')]);
  const ids=[...new Set([...b,...a].map(r=>r.plan_id))].sort(),missing=[];
  const coverage=new Set(rows.map(r=>JSON.stringify([r.plan_id,r.date])));
  for(const id of ids)for(const x of [p,q])for(let t=x.a;t<=x.b;t+=DAY){const day=new Date(t).toISOString().slice(0,10);if(!coverage.has(JSON.stringify([id,day])))missing.push(`${id} ${day}`);}
  if(missing.length)throw new DataError([issue(0,'覆盖完整性',`缺少${missing.length}条日记录（如${missing.slice(0,3).join('、')}）。缺失不代表未投放；请核实后补齐。`)]);
  const context=businessContext(a,warnings);
  const before=aggregate(b),after=aggregate(a),plans=ids.map(id=>{
    const currentRows=a.filter(r=>r.plan_id===id);
    const prev=aggregate(b.filter(r=>r.plan_id===id)),curr=aggregate(currentRows);
    const diagnosis=prev.paid_orders===null||curr.paid_orders===null?pendingDiagnosis(id,prev,curr):diagnose(id,prev,curr,threshold);
    return {id,name:a.find(r=>r.plan_id===id).plan_name,before:prev,after:curr,changes:compare(prev,curr),diagnosis:withStock(diagnosis,currentRows)};
  });
  // Exact symmetric decomposition of revenue = spend × ROAS; contributions sum to total change.
  const decomposition=before.roas===null||after.roas===null?null:{
    spend_effect:(after.spend-before.spend)*(before.roas+after.roas)/2,
    efficiency_effect:(after.roas-before.roas)*(before.spend+after.spend)/2,
    meaning:'对支付金额变化做对称算术分解；消耗项与ROAS项的贡献之和等于总变化。这是恒等式，不是因果归因。'
  };
  return {version:'0.2.0',engine:'rules-only',threshold,payments,context,generated_at:new Date().toISOString(),source:{backfill_fallback:backfill,sample,rows:data.rows.length,selected_rows:b.length+a.length,product_id:rows[0].product_id,confirmed_same_scope:true},periods:{before:{start:p.start,end:p.end},after:{start:q.start,end:q.end}},warnings,before,after,changes:compare(before,after),plans,decomposition,limitations:['CSV无法自证归因窗口、回填和退款口径；本次一致性由使用者确认。',...(sample?['样例为人工模拟数据。']:[]),'未做显著性检验，不能从描述性变化证明因果。','ROAS不是净利润；缺少毛利、退款、平台费及物流成本，不自动调整预算。']};
}
