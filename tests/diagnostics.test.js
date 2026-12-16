import {test} from 'node:test';
import assert from 'node:assert/strict';
import {analyze,preflight,DataError,FIELDS} from '../engine.js';
const dates={beforeStart:'2026-11-16',beforeEnd:'2026-11-16',afterStart:'2026-11-23',afterEnd:'2026-11-23'};
const line=(d,id)=>({date:d,plan_id:id,plan_name:id,product_id:'SKU',impressions:10000,clicks:500,spend:1000,paid_orders:20,paid_revenue:2000});
function csv(extra={},extraB={},prev={}){
  const headers=[...new Set([...FIELDS,...Object.keys(extra),...Object.keys(extraB),...Object.keys(prev)])];
  const rows=[{...line(dates.beforeStart,'A'),...prev},line(dates.beforeStart,'B'),{...line(dates.afterStart,'A'),...extra},{...line(dates.afterStart,'B'),...extraB}];
  return [headers.join(','),...rows.map(r=>headers.map(k=>r[k]??'').join(','))].join('\n');
}
const run=(extra={},options={},extraB={},prev={})=>analyze(csv(extra,extraB,prev),dates,{confirmed:true,...options});
const diag=(...args)=>run(...args).plans[0].diagnosis;
test('未确认不等于平台回填中，预检不依赖口径勾选',()=>{
  const p=preflight(csv(),dates);assert.equal(p.affected,4);
  assert.deepEqual([...new Set(p.problems.map(r=>r.status))],['unknown']);
  assert.match(p.checks[0],/无法判断延迟/);
});
test('未知状态和回填中均不显示假成交，保留投放指标',()=>{
  for(const backfill of ['unknown','pending']){
    const r=run({paid_orders:0,paid_revenue:0},{backfill});
    assert.equal(r.after.spend,2000);assert.equal(r.after.ctr,0.05);
    for(const k of ['roas','cpa','cvr','aov','paid_revenue','paid_orders'])assert.equal(r.after[k],null);
    assert.equal(r.decomposition,null);assert.equal(r.plans[0].diagnosis.status,'pending');
  }
});
test('明细状态优先于人工确认，仅屏蔽相应计划和期间及其汇总',()=>{
  const r=run({attribution_status:'pending'});
  assert.equal(r.payments.problems[0].row,4);assert.equal(r.before.roas,2);assert.equal(r.after.roas,null);
  assert.equal(r.plans[1].after.roas,2);assert.equal(r.plans[0].after.roas,null);
  assert.equal(r.changes.paid_revenue.absolute,null);assert.equal(r.payments.affected,1);
});
for(const field of ['paid_orders','paid_revenue'])test('成交列空白需核实 '+field,()=>{
  const r=run({[field]:'',attribution_status:'complete'});
  assert.deepEqual(r.payments.problems[0].missing,[field]);assert.equal(r.after.paid_orders,null);assert.equal(r.after.roas,null);
  assert.equal(r.plans[1].after.roas,2);assert.match(r.payments.checks[0],/字段映射/);
});
test('真实零成交与未知分开',()=>assert.match(diag({paid_revenue:0,paid_orders:0}).title,/无归因支付订单/));
test('1分钱降低只观察，门槛可以调整',()=>{
  assert.equal(diag({paid_revenue:1999.99}).status,'observe');
  assert.equal(diag({paid_revenue:1999.99},{threshold:{percent:0,yuan:0}}).status,'review');
  assert.throws(()=>run({},{threshold:{percent:-1,yuan:1}}),DataError);
});
test('ROAS同跌50%，区分点击成本与客单价',()=>{
  const cost=diag({spend:2000}),price=diag({paid_revenue:1000});
  assert.match(cost.title,/点击成本上升/);assert.match(price.title,/客单价下降/);
  assert.notDeepEqual(cost.checks,price.checks);
});
test('库存快照改变排查路径，不据此确认缺货时段',()=>{
  const zero=diag({available_stock:0}),large=diag({available_stock:800});
  assert.match(zero.checks[0],/缺货起止时间/);assert.match(large.checks[0],/不能排除短时缺货/);
});
test('只有类目趋势时必须追问本店口径，不能用计划支付额替代',()=>{
  const ctx=n=>run({category_gmv_change:n}).context;
  assert.match(ctx(-0.2).checks[0],/季节性/);assert.match(ctx(0.2).checks[0],/类目增长/);assert.equal(ctx(-0.2).store,null);
});
test('两种行业趋势引发不同排查路径',()=>{
  const ctx=n=>run({category_gmv_change:n,store_gmv_change:-0.1}).context;
  assert.match(ctx(-0.2).evidence.at(-1),/高于类目 10 个百分点/);
  assert.match(ctx(0.2).evidence.at(-1),/低于类目 30 个百分点/);
  assert.match(ctx(0.2).checks[0],/本店落后/);
});
test('整体变化率冲突时停止该项比较',()=>{
  const r=run({category_gmv_change:-0.2},{},{category_gmv_change:0.2});
  assert.equal(r.context.category,null);assert.match(r.warnings[0],/多个本期变化率/);
});
test('拒绝非法可选值',()=>{for(const col of [{attribution_status:'yes'},{available_stock:-10},{category_gmv_change:'20%'}])assert.throws(()=>run(col),DataError);});
