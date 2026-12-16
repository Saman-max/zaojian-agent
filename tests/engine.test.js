import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {analyze,loadCSV,parseCSV,DataError,FIELDS,dateValue} from '../engine.js';
const source=readFileSync(new URL('../sample.csv',import.meta.url),'utf8');
const dates={beforeStart:'2026-11-16',beforeEnd:'2026-11-22',afterStart:'2026-11-23',afterEnd:'2026-11-29'};
const run=(s=source,d=dates)=>analyze(s,d,{confirmed:true});
const csv=rows=>[FIELDS.join(','),...rows.map(r=>r.join(','))].join('\n');
const rows=()=>parseCSV(source).slice(1);
const rejected=(fn,field)=>assert.throws(fn,e=>e instanceof DataError&&e.issues.some(x=>x.field===field));
test('56行模拟样例：两周独立基准及合计比例',()=>{
  const r=run();assert.equal(r.source.rows,56);assert.equal(r.plans.length,4);
  assert.deepEqual([r.before.impressions,r.before.clicks,r.before.spend,r.before.paid_orders,r.before.paid_revenue],[360000,8000,16000,440,43560]);
  assert.deepEqual([r.after.impressions,r.after.clicks,r.after.spend,r.after.paid_orders,r.after.paid_revenue],[440000,8800,19840,480,47520]);
  assert.equal(r.before.roas,2.7225);assert.equal(r.after.roas,47520/19840);
  assert.equal(r.after.ctr,.02);assert.equal(r.before.ctr,8000/360000);
  const active=r.plans.filter(p=>p.before.impressions>0);
  assert.notEqual(r.before.ctr,active.reduce((s,p)=>s+p.before.ctr,0)/active.length);
});
test('P_A点击率减半，CVR不变；P_B转化下降；P_C提升；P_D零投放',()=>{
  const r=run(),[a,b,c,d]=r.plans;
  assert.equal(a.before.ctr,.02);assert.equal(a.after.ctr,.01);
  assert.equal(a.changes.ctr.absolute,-.01);assert.equal(a.changes.ctr.relative,-.5);
  assert.equal(a.before.cvr,a.after.cvr);assert.equal(a.diagnosis.status,'review');
  assert.ok(b.after.cvr<b.before.cvr);assert.equal(c.diagnosis.status,'improved');
  for(const k of ['ctr','cvr','cpa','roas'])assert.equal(d.after[k],null);
  assert.equal(d.diagnosis.status,'inactive');
});
test('支付金额对称分解严格还原总变化（仅算术，非因果）',()=>{
  const r=run(),d=r.decomposition;
  assert.ok(Math.abs(d.spend_effect+d.efficiency_effect-(r.after.paid_revenue-r.before.paid_revenue))<1e-8);
});
test('CSV兼容BOM、CRLF、引号内逗号/换行/转义双引号',()=>{
  assert.deepEqual(parseCSV('\uFEFFa,b\r\n"hello,world","line1\nline2"\r\n"a""b",c'),[['a','b'],['hello,world','line1\nline2'],['a"b','c']]);
});
for(const [name,input] of [['未闭合引号','a,b\n"a,b'],['非法结束引号','a,b\n"a"x,b'],['非法起始引号','a,b\na"b,c']])test(name,()=>rejected(()=>parseCSV(input),'CSV'));
test('未确认统计口径不生成复盘',()=>rejected(()=>analyze(source,dates),'统计口径'));
test('缺失值与零值区分',()=>{const a=rows();a[0][6]='';rejected(()=>run(csv(a)),'spend');});
test('重复键不能静默求和',()=>{const a=rows();a.push(a[0]);rejected(()=>run(csv(a)),'唯一键');});
test('同计划跨商品：明确拒绝首版不支持的混合比较',()=>{const a=rows();a[0][3]='SKU_OTHER';rejected(()=>run(csv(a)),'product_id');});
for(const [name,col,val] of [['负数消耗',6,'-1'],['Infinity',6,'Infinity'],['NaN',6,'NaN'],['科学记数法',6,'1e3'],['金额三位小数',6,'1.001'],['非整数点击',5,'1.5'],['不安全整数',5,'9007199254740992']])test(name,()=>{const a=rows();a[0][col]=val;rejected(()=>run(csv(a)),FIELDS[col]);});
test('金额按分合计：0.1+0.2不引入汇总误差',()=>{
  const a=rows().map((r,i)=>{r[6]=i%2===0?'0.10':'0.20';return r;});
  assert.equal(run(csv(a)).before.spend,4.2);
});
test('单行有效但金额合计溢出仍应拒绝',()=>{const a=rows();for(const r of a)r[6]='90071992547409.00';rejected(()=>run(csv(a)),'spend_cents');});
test('零订单却有支付金额应拒绝',()=>{const a=rows();a[0][7]='0';rejected(()=>run(csv(a)),'paid_revenue');});
test('有消耗无订单：ROAS=0、CPA=null，需排查而不是假装低CPA',()=>{
  const a=rows();for(const r of a)if(r[1]==='P_A'&&r[0]>='2026-11-23'){r[7]='0';r[8]='0';}
  const p=run(csv(a)).plans[0];assert.equal(p.after.roas,0);assert.equal(p.after.cpa,null);assert.match(p.diagnosis.title,/无归因支付订单/);
});
test('ROAS从零上升时，相对变化不适用且不能说基本持平',()=>{
  const a=rows();for(const r of a)if(r[1]==='P_A'&&r[0]<'2026-11-23'){r[7]='0';r[8]='0';}
  const p=run(csv(a)).plans[0];assert.equal(p.changes.roas.relative,null);assert.notEqual(p.diagnosis.status,'stable');
});
test('缺失某天不等于未投放',()=>{const a=rows();a.splice(0,1);rejected(()=>run(csv(a)),'覆盖完整性');});
test('计划名称变化只警告，仍按稳定ID汇总',()=>{const a=rows();a[0][2]='改名';const r=run(csv(a));assert.equal(r.plans.length,4);assert.ok(r.warnings.some(s=>s.includes('多个名称')));});
for(const bad of ['2026-02-30','2026-13-01','2026-2-01','bad'])test('拒绝非法日期 '+bad,()=>{assert.equal(dateValue(bad),null);const a=rows();a[0][0]=bad;rejected(()=>run(csv(a)),'date');});
test('重叠日期应拒绝',()=>rejected(()=>run(source,{...dates,afterStart:'2026-11-22'}),'比较期'));
test('不等长比较期应拒绝',()=>rejected(()=>run(source,{...dates,afterEnd:'2026-11-28'}),'比较期'));
test('空日期区间应拒绝',()=>rejected(()=>run(source,{beforeStart:'2025-11-17',beforeEnd:'2025-11-23',afterStart:'2025-11-24',afterEnd:'2025-11-30'}),'比较期'));
test('星期结构不一致应拒绝',()=>rejected(()=>run(source,{beforeStart:'2026-11-16',beforeEnd:'2026-11-16',afterStart:'2026-11-24',afterEnd:'2026-11-24'}),'比较期'));
test('重复表头应拒绝',()=>rejected(()=>loadCSV(source.replace('paid_revenue','spend')),'表头'));
test('错误列数应定位到记录',()=>rejected(()=>loadCSV(source.replace('2026-11-16,P_A','2026-11-16,EXTRA,P_A')),'CSV'));
test('额外字段只作警告，不参与指标',()=>{
  const a=parseCSV(source);const s=a.map((r,i)=>r.concat(i===0?'notes':'ignored').join(',')).join('\n');assert.equal(run(s).warnings.length,1);
});
