import {issueText} from './diagnostics.js';
import {analyze,DataError,preflight} from './engine.js';
const $=id=>document.getElementById(id);
let sourceText='',sourceName='',current=null,isSample=false;
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=(n,d=0)=>n===null?'不适用':n.toLocaleString('zh-CN',{minimumFractionDigits:d,maximumFractionDigits:d});
const money=n=>n===null?'待核验':'¥'+num(n,2),pct=n=>n===null?'不适用':num(n*100,2)+'%',times=n=>n===null?'不适用':num(n,3)+'x';
const change=n=>n===null?'不适用':(n>0?'+':'')+pct(n);
function invalidate(){current=null;$('result').hidden=true;$('errors').hidden=true;}
function busy(value){for(const id of ['run','sample','confirmed','file','backfill'])$(id).disabled=value;}
const dates=()=>Object.fromEntries(['beforeStart','beforeEnd','afterStart','afterEnd'].map(id=>[id,$(id).value]));
function inspect(){
  const el=$('preflight');el.hidden=true;
  if(!sourceText)return;
  try{
    const x=preflight(sourceText,dates(),$('backfill').value);
    if(!x.total)return;
    el.classList.toggle('attention',x.affected>0);
    el.innerHTML=x.affected?`<strong>成交待核验 · ${x.affected} / ${x.total} 条记录</strong>
      ${x.checks.map(s=>'<p>'+escape(s)+'</p>').join('')}
      <p>受影响计划和所属期间的成交指标暂停计算，其他指标仍可查看。重新导入核实后的完整报表即可复算。</p>
      <details><summary>定位受影响的计划、日期与字段</summary><ol>${x.problems.slice(0,100).map(r=>'<li>'+escape(issueText(r))+'</li>').join('')}</ol>${x.affected>100?'仅展示前 100 条，完整清单见 JSON。':''}</details>`:
      '<strong>成交字段齐全 · '+x.total+' 条</strong>　按报表状态或手动确认计算，未连接平台核验。';
    el.hidden=false;
  }catch(e){showError(e instanceof DataError?e.issues:[{field:'检查',message:e.message}]);}
}
for(const id of ['beforeStart','beforeEnd','afterStart','afterEnd','backfill'])$(id).addEventListener('change',()=>{
  invalidate();
  if(id!=='backfill'&&!isSample){$('backfill').value='unknown';$('confirmed').checked=false;}
  inspect();
});
for(const id of ['min-percent','min-yuan'])$(id).addEventListener('input',invalidate);
$('confirmed').addEventListener('change',invalidate);
$('sample').addEventListener('click',async()=>{
  invalidate();$('preflight').hidden=true;isSample=false;$('backfill').value='unknown';sourceText='';sourceName='';$('confirmed').checked=false;busy(true);$('source').textContent='正在载入模拟样例…';
  try{const res=await fetch('sample.csv');if(!res.ok)throw Error('无法读取样例');sourceText=await res.text();isSample=true;$('backfill').value='complete';sourceName='模拟样例 · 56行 · 4条计划';$('source').textContent=sourceName+'（人工构造，非真实投放）';$('file').value='';
  ['beforeStart','beforeEnd','afterStart','afterEnd'].forEach((id,i)=>$(id).value=['2026-11-16','2026-11-22','2026-11-23','2026-11-29'][i]);}
  catch(e){$('source').textContent='样例载入失败';showError([{field:'样例',message:e.message+'，请通过本地服务打开页面'}]);}
  finally{busy(false);inspect();}
});
$('file').addEventListener('change',async e=>{
  invalidate();$('preflight').hidden=true;isSample=false;$('backfill').value='unknown';sourceText='';sourceName='';$('confirmed').checked=false;
  const file=e.target.files[0];if(!file)return;
  if(file.size>3*1024*1024){$('source').textContent='文件未载入';showError([{field:'文件',message:'文件超过3MB，请按商品或日期拆分'}]);return;}
  busy(true);$('source').textContent='正在读取CSV…';
  try{sourceText=await file.text();sourceName=file.name;$('source').textContent='已载入：'+sourceName+'；请核对日期和统计口径。';}
  catch(e){$('source').textContent='CSV读取失败';showError([{field:'文件',message:e.message}]);}
  finally{busy(false);inspect();}
});
function showError(issues){$('errors').hidden=false;$('errors').innerHTML='<h2>请先修正数据或比较条件</h2><ul>'+issues.map(x=>`<li>${x.row?'第'+x.row+'条CSV记录 · ':''}${escape(x.field)}：${escape(x.message)}</li>`).join('')+'</ul><p>校验未通过时，不生成可能误导的复盘。</p>';}
$('run').addEventListener('click',()=>{
  invalidate();
  if(!sourceText){showError([{field:'报表',message:'请先导入CSV或载入模拟样例'}]);return;}
  try{
    current=analyze(sourceText,dates(),{confirmed:$('confirmed').checked,backfill:$('backfill').value,sample:isSample,
      threshold:{percent:$('min-percent').valueAsNumber,yuan:$('min-yuan').valueAsNumber}});
    render(current);
  }
  catch(e){showError(e instanceof DataError?e.issues:[{field:'分析',message:e.message}]);}
});
function render(r){
  $('result').hidden=false;$('period-note').textContent=`上期 ${r.periods.before.start} — ${r.periods.before.end}　/　本期 ${r.periods.after.start} — ${r.periods.after.end}　·　已校验${r.source.selected_rows}行`;
  $('context').hidden=!r.context.evidence.length;
  $('context').innerHTML='<h2>本店与类目趋势</h2>'+[...r.context.evidence,...r.context.checks].map(x=>'<p>'+escape(x)+'</p>').join('');
  const show=(metrics,key,fmt)=>metrics.paid_orders===null&&key!=='spend'?'待核验':fmt(metrics[key]);
  $('kpis').innerHTML=[['spend','广告消耗',money],['paid_orders','归因支付订单',num],['paid_revenue','归因支付金额',money],['roas','广告支出回报 ROAS',times]].map(([k,label,fmt])=>`<article class="kpi"><div class="label">${label}</div><div class="value">${show(r.after,k,fmt)}</div><div class="delta">相对变化 ${change(r.changes[k].relative)}</div><div class="sub">上期 ${show(r.before,k,fmt)}</div></article>`).join('');
  const max=Math.max(...r.plans.flatMap(p=>[p.before.roas??0,p.after.roas??0]),.01);
  $('chart').innerHTML=r.plans.map(p=>`<button class="chart-plan" data-id="${escape(p.id)}" aria-label="查看${escape(p.id)}复盘"><strong>${escape(p.id)} · ${escape(p.name)}</strong><div class="bars">${['before','after'].map((period,i)=>`<div class="bar ${i?'current':''}" style="height:${p[period].roas===null?0:(p[period].roas/max*90)}px"><span>${show(p[period],'roas',times)}</span></div>`).join('')}</div><span class="status">${escape(p.diagnosis.title)}</span></button>`).join('');
  $('plan').innerHTML='<option value="all">全部计划</option>'+r.plans.map(p=>`<option value="${escape(p.id)}">${escape(p.id)} · ${escape(p.name)}</option>`).join('');
  $('plan').value='all';renderDiagnoses();
  $('chart').querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{$('plan').value=b.dataset.id;renderDiagnoses();$('diagnoses').scrollIntoView({behavior:'smooth',block:'start'});}));
  $('table').innerHTML=[{id:'总体',before:r.before,after:r.after},...r.plans].flatMap(p=>['before','after'].map(k=>{const m=p[k];return `<tr><td>${escape(p.id)} / ${k==='before'?'上期':'本期'}</td><td>${num(m.impressions)}</td><td>${num(m.clicks)}</td><td>${money(m.spend)}</td><td>${show(m,'paid_orders',num)}</td><td>${money(m.paid_revenue)}</td><td>${pct(m.ctr)}</td><td>${show(m,'cvr',pct)}</td><td>${m.paid_orders===null?'待核验':m.cpa===null?'不适用':money(m.cpa)}</td><td>${show(m,'roas',times)}</td></tr>`;})).join('');
  $('decomposition').innerHTML=r.decomposition?`<p><strong>支付金额变化的算术分解</strong>：总变化 ${money(r.after.paid_revenue-r.before.paid_revenue)} ＝ 消耗项 ${money(r.decomposition.spend_effect)} ＋ ROAS项 ${money(r.decomposition.efficiency_effect)}。</p><p>${escape(r.decomposition.meaning)}</p>`:r.payments.affected?'<p>成交待核验，暂不分解支付金额变化。</p>':'<p>存在零分母，本次不展示支付金额变化分解。</p>';
  $('limitations').innerHTML=r.limitations.map(x=>'<li>'+escape(x)+'</li>').join('');$('warnings').textContent=r.warnings.join('；');
}
$('plan').addEventListener('change',renderDiagnoses);
function renderDiagnoses(){
  if(!current)return;const id=$('plan').value;
  $('diagnoses').innerHTML=current.plans.filter(p=>id==='all'||p.id===id).map(p=>{
    const d=p.diagnosis,c=p.changes;
    return `<article class="diagnosis"><div class="diag-top"><h3>${escape(p.id)} · ${escape(p.name)}</h3><span class="badge ${d.status}">${escape(d.title)}</span></div><div class="evidence">${d.evidence.map(s=>'<span>'+escape(s)+'</span>').join('')}<span>CTR变化 ${c.ctr.absolute===null?'不适用':num(c.ctr.absolute*100,2)+'个百分点'}</span><span>CVR变化 ${c.cvr.absolute===null?'不适用':num(c.cvr.absolute*100,2)+'个百分点'}</span></div><div class="reason-grid"><div><h4>待验证假设 · 不代表原因已确定</h4>${d.hypotheses.length?'<ul>'+d.hypotheses.map(s=>'<li>'+escape(s)+'</li>').join('')+'</ul>':'<p>当前数据不足以锁定原因，保留人工判断。</p>'}</div><div><h4>下一步检查</h4><ul>${d.checks.map(s=>'<li>'+escape(s)+'</li>').join('')}</ul></div></div></article>`;
  }).join('');
}
function download(content,name,type){const u=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}
$('export-json').addEventListener('click',()=>{if(current)download(JSON.stringify(current,null,2),'广告数据复盘.json','application/json;charset=utf-8');});
export function reportText(r){return ['广告数据复盘助手｜规则与证据报告',`上期 ${r.periods.before.start} 至 ${r.periods.before.end}；本期 ${r.periods.after.start} 至 ${r.periods.after.end}`,`本期消耗 ${money(r.after.spend)}（${change(r.changes.spend.relative)}），支付金额 ${money(r.after.paid_revenue)}（${change(r.changes.paid_revenue.relative)}），ROAS ${r.after.paid_orders===null?'待核验':times(r.after.roas)}（${change(r.changes.roas.relative)}）`,'观察门槛 · ROAS 降幅低于 '+r.threshold.percent+'% 且折算差额低于 '+r.threshold.yuan+' 元',
  '成交待核验 '+r.payments.affected+' / '+r.payments.total+' 条',...r.payments.checks,...r.payments.problems.map(issueText),
  ...r.context.evidence,...r.context.checks,...r.plans.flatMap(p=>['',p.id+'｜'+p.diagnosis.title,...p.diagnosis.evidence.map(x=>'观察：'+x),...p.diagnosis.hypotheses.map(x=>'待验证：'+x),...p.diagnosis.checks.map(x=>'检查：'+x)]),'',...r.limitations,...r.warnings].join('\n');}
$('export-report').addEventListener('click',()=>{if(current)download(reportText(current),'广告数据复盘.txt','text/plain;charset=utf-8');});
