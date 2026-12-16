// Optional columns are evidence supplied with the export. Never infer a deadline
// from a day label, or substitute advertising revenue for total store GMV.
export const OPTIONAL=['attribution_status','available_stock','category_gmv_change','store_gmv_change'];
export const PAID=['paid_orders','paid_revenue'];
const statuses=['unknown','pending','complete'];
export function validateOptional(r,at,issues){
  for(const k of OPTIONAL){
    const raw=r[k];
    if(!raw)continue;
    if(k==='attribution_status'){
      if(!statuses.includes(raw))issues.push({row:at,field:k,message:'状态仅支持 unknown、pending、complete'});
    }else if(k==='available_stock'){
      if(!/^\d+$/.test(raw)||!Number.isSafeInteger(Number(raw)))issues.push({row:at,field:k,message:'库存须为非负整数，未知时留空'});
    }else if(!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(raw)||!Number.isFinite(Number(raw)*100)||Number(raw)<-1){
      issues.push({row:at,field:k,message:'变化率用小数表示，例如下降 20% 填 -0.2，最小值为 -1'});
    }
  }
}
const reasons={
  unknown:'未取得回填状态。先在平台核对归因窗口、数据更新时间和报表截止时间，仅凭零值或空值无法判断延迟。',
  pending:'已标记回填中。先核对导出时点是否早于归因窗口结束时间。若已过平台更新时间，核对后台同计划、同日期的订单与金额，重新导出并检查筛选条件和字段映射。',
  missing:'成交字段为空。若后台有数，检查导出列、筛选条件和字段映射。若后台也为空，核对归因窗口、数据更新时间及支付事件记录。空值不按零计算。'
};
export function inspectPayments(rows,fallback){
  if(!statuses.includes(fallback))throw new Error('无效的回填状态');
  const problems=[],codes=new Set();
  for(const r of rows){
    const status=r.attribution_status||fallback;
    const missing=PAID.filter(k=>r[k]==='');
    if(status==='complete'&&!missing.length)continue;
    if(missing.length)codes.add('missing');
    if(status!=='complete')codes.add(status);
    problems.push({row:r.csvRow,plan_id:r.plan_id,date:r.date,status,missing,source:r.attribution_status?'CSV':'manual'});
  }
  return {total:rows.length,affected:problems.length,problems,checks:[...codes].map(c=>reasons[c])};
}
export function issueText(r){
  const fields=r.missing.map(k=>k==='paid_orders'?'支付订单':'支付金额').join('、');
  return '第 '+r.row+' 条 · '+r.date+' · '+r.plan_id+' · '+(r.source==='CSV'?'报表':'手动设置')+
    ({unknown:'未确认',pending:'回填中',complete:'已完成'})[r.status]+(fields?' · '+fields+'为空':'');
}
export function maskUnverified(rows,inspection){
  const excluded=new Set(inspection.problems.map(r=>r.row));
  return rows.map(r=>excluded.has(r.csvRow)?{...r,paid_orders:null,paid_revenue:null,paid_revenue_cents:null}:r);
}
export function pendingDiagnosis(id,b,a){
  const which=[b.paid_orders===null?'上期':'',a.paid_orders===null?'本期':''].filter(Boolean).join('和');
  return {plan_id:id,status:'pending',title:which+'成交待核验',evidence:['消耗 ¥'+b.spend.toFixed(2)+' → ¥'+a.spend.toFixed(2),'点击 '+b.clicks+' → '+a.clicks],
    hypotheses:[],checks:['按成交核验清单排查受影响的记录，重新导入完整报表后复算。'],scope:'仅比较曝光、点击和消耗等投放指标。'};
}
const signed=n=>(n>0?'+':'')+Number((n*100).toFixed(2))+'%';
function periodRate(rows,key,warnings){
  const values=new Set(rows.filter(r=>r[key]).map(r=>Number(r[key])));
  if(values.size>1)warnings.push(key+' 存在多个本期变化率。请提供同一比较期的整体变化率，暂不判断该趋势。');
  return values.size===1?[...values][0]:null;
}
export function businessContext(rows,warnings){
  const category=periodRate(rows,'category_gmv_change',warnings),store=periodRate(rows,'store_gmv_change',warnings);
  const evidence=[],checks=[];
  if(category!==null)evidence.push('类目成交额变化 '+signed(category));
  if(store!==null)evidence.push('本店成交额变化 '+signed(store));
  if(category!==null&&store!==null){
    const gap=Number(((store-category)*100).toFixed(2));
    evidence.push((Math.sign(store)===Math.sign(category)?'店铺与类目趋势一致':'店铺与类目走势有别')+'，本店增速'+(gap===0?'持平':(gap>0?'高于':'低于')+'类目 '+Math.abs(gap)+' 个百分点'));
    if(store<0&&category<0)checks.push('本店与类目同步下降。对照去年同期、同类商品和促销节奏验证季节性，不能据此断言换季是原因。');
    if(gap<0)checks.push('本店落后类目，优先定位拖累成交的商品，核对流量、价格、可售库存与支付转化。');
    if(gap>=0)checks.push('本店增速不低于类目，结合利润和商品结构复核，避免仅凭行业趋势调整预算。');
  }else if(category!==null){
    checks.push((category<0?'类目下行，核对去年同期与季节性。':category>0?'类目增长，核对本店是否跟上增长。':'类目持平，核对店铺自身变化。')+'请补充同周期本店成交额变化率，广告归因支付额不能替代店铺成交额。');
  }else if(store!==null)checks.push('请补充同周期类目变化率，暂不能判断行业趋势。');
  if(evidence.length)checks.push('以上趋势来自导入值，请核对时间范围、商品范围及退款口径。');
  return {category,store,evidence,checks};
}
export function withStock(d,rows){
  const samples=rows.filter(r=>r.available_stock);
  if(!samples.length)return d;
  const zero=samples.filter(r=>Number(r.available_stock)===0).map(r=>r.date).sort();
  const evidence=zero.length?'本期库存快照为零 '+zero.length+' 天（'+zero.slice(0,3).join('、')+(zero.length>3?' 等':'')+'）':'本期 '+samples.length+' 条库存快照均大于零，最低 '+Math.min(...samples.map(r=>Number(r.available_stock)));
  const check=zero.length?'优先核对零库存快照对应的缺货起止时间、直播及投放时段。快照不能证明整日缺货或成交下降的原因。':'现有快照未见零库存，仍需核对关键时段库存与在售规格，不能排除短时缺货。';
  return {...d,evidence:[...d.evidence,evidence],checks:[check,...d.checks]};
}
