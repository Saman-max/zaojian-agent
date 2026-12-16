import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..');
const out=path.resolve(root,'test-results/经典版');
await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||undefined,headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1100},deviceScaleFactor:1});
const errors=[],checks=[];
page.on('pageerror',e=>errors.push(e.message));
async function check(name,fn){await fn();checks.push({name,status:'passed'});}
try{
  await page.goto('http://127.0.0.1:8766/classic.html');
  await check('无文件时阻止生成',async()=>{await page.getByRole('button',{name:'校验并生成复盘'}).click();await page.locator('#errors').waitFor({state:'visible'});assert.match(await page.locator('#errors').textContent(),/先导入CSV/);});
  await page.getByRole('button',{name:'载入模拟样例'}).click();
  await check('未确认口径时阻止生成',async()=>{await page.getByRole('button',{name:'校验并生成复盘'}).click();assert.match(await page.locator('#errors').textContent(),/请先确认/);});
  await page.locator('#confirmed').check();await page.locator('#run').click();
  await check('样例端到端：4张指标卡与4条诊断',async()=>{assert.equal(await page.locator('.kpi').count(),4);assert.equal(await page.locator('.diagnosis').count(),4);assert.match(await page.locator('#kpis').textContent(),/19,840.00/);assert.match(await page.locator('#kpis').textContent(),/2.395x/);});
  await page.screenshot({path:path.join(out,'desktop-full.png'),fullPage:true});
  await page.locator('.results-head').evaluate(el=>scrollTo(0,el.getBoundingClientRect().top+scrollY-20));
  await page.screenshot({path:path.join(out,'01-总体复盘.png')});
  await page.locator('#plan').selectOption('P_A');
  await check('计划筛选展示正确证据',async()=>{assert.equal(await page.locator('.diagnosis').count(),1);assert.match(await page.locator('#diagnoses').textContent(),/CTR变化 -1.00个百分点/);assert.match(await page.locator('#diagnoses').textContent(),/不能断言素材疲劳/);});
  await page.locator('#diagnoses').screenshot({path:path.join(out,'02-计划A证据与假设.png')});
  await check('JSON导出含准确数值和规则版本',async()=>{
    const promise=page.waitForEvent('download');await page.locator('#export-json').click();const download=await promise;await download.saveAs(path.join(out,'样例复盘.json'));
    const r=JSON.parse(await fs.readFile(path.join(out,'样例复盘.json'),'utf8'));assert.equal(r.engine,'rules-only');assert.equal(r.after.spend,19840);assert.equal(r.plans.length,4);
  });
  await check('文本导出包含事实、假设、检查三层',async()=>{
    const promise=page.waitForEvent('download');await page.locator('#export-report').click();const download=await promise;await download.saveAs(path.join(out,'样例复盘.txt'));const s=await fs.readFile(path.join(out,'样例复盘.txt'),'utf8');assert.ok(s.includes('观察：')&&s.includes('待验证：')&&s.includes('检查：'));
  });
  await check('改比较条件立即隐藏旧结果',async()=>{await page.locator('#afterEnd').fill('2026-11-28');assert.equal(await page.locator('#result').isVisible(),false);await page.locator('#run').click();assert.match(await page.locator('#errors').textContent(),/天数必须一致/);});
  const source=await fs.readFile(path.join(root,'sample.csv'),'utf8');
  const bad=source.replace('20000,400,800,20,1980','20000,400,-800,20,1980');
  await page.locator('#file').setInputFiles({name:'负数消耗.csv',mimeType:'text/csv',buffer:Buffer.from(bad)});
  await page.locator('#confirmed').check();await page.locator('#run').click();
  await check('异常CSV显示字段与记录位置，不生成结论',async()=>{assert.match(await page.locator('#errors').textContent(),/spend/);assert.equal(await page.locator('#result').isVisible(),false);});
  await page.locator('#errors').screenshot({path:path.join(out,'03-数据校验拦截.png')});
  let release;const gate=new Promise(resolve=>release=resolve);
  await page.route('**/sample.csv',async route=>{await gate;await route.continue();});
  await page.locator('#sample').click();
  await check('载入未完成时禁用生成，防止使用旧数据',async()=>{assert.equal(await page.locator('#run').isDisabled(),true);assert.equal(await page.locator('#result').isVisible(),false);});
  release();await page.locator('#confirmed').check();await page.locator('#run').click();await page.unroute('**/sample.csv');
  await page.setViewportSize({width:390,height:844});await page.evaluate(()=>scrollTo(0,0));
  await page.screenshot({path:path.join(out,'mobile-top.png'),fullPage:false});
  await check('390px手机视图无整页横向溢出',async()=>{const dims=await page.evaluate(()=>({view:innerWidth,doc:document.documentElement.scrollWidth}));assert.ok(dims.doc<=dims.view,JSON.stringify(dims));});
  await page.locator('#plan').selectOption('P_B');await page.locator('#diagnoses').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(out,'mobile-review.png')});
  const malicious=source.replaceAll('计划A 展示款','<img src=x onerror=alert(1)>');
  await page.locator('#file').setInputFiles({name:'转义测试.csv',mimeType:'text/csv',buffer:Buffer.from(malicious)});await page.locator('#confirmed').check();await page.locator('#run').click();
  await check('用户文本按文本展示，不能插入HTML',async()=>{assert.equal(await page.locator('#chart img').count(),0);assert.match(await page.locator('#chart').textContent(),/<img src=x/);});
  await check('导入未核实报表仅观察投放指标，手动确认后可复算',async()=>{
    assert.match(await page.locator('#preflight').textContent(),/未取得回填状态/);
    assert.match(await page.locator('#kpis').textContent(),/待核验/);
    await page.selectOption('#backfill','complete');
    assert.equal(await page.locator('#result').isVisible(),false);
    await page.click('#run');
    assert.match(await page.locator('#kpis').textContent(),/2.395x/);
  });
  const contextual=source.trim().split(/\r?\n/).map((line,i)=>{
    if(!i)return line+',attribution_status,available_stock,category_gmv_change,store_gmv_change';
    const pending=line.startsWith('2026-11-29,P_B');
    return (pending?line.slice(0,line.lastIndexOf(',')+1):line)+','+(pending?'pending,0':'complete,800')+',-0.2,-0.1';
  }).join('\n');
  await fs.writeFile(path.join(out,'经营核验演示_模拟.csv'),contextual);
  await check('单日待核验、库存快照和行业走势在手机端可追溯',async()=>{
    await page.locator('#file').setInputFiles({name:'经营核验演示_模拟.csv',mimeType:'text/csv',buffer:Buffer.from(contextual)});
    await page.locator('#confirmed').check();await page.click('#run');
    await page.locator('#preflight summary').click();
    assert.match(await page.textContent('#preflight'),/2026-11-29 · P_B.*支付金额为空/);
    assert.match(await page.textContent('#context'),/高于类目 10 个百分点/);
    assert.match(await page.textContent('#diagnoses'),/零库存快照/);
    assert.match(await page.textContent('#decomposition'),/成交待核验/);
    assert.doesNotMatch(await page.textContent('#result'),/¥不适用|NaN|Infinity/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.locator('#preflight').screenshot({path:path.join(out,'04-待核验定位.png')});
    await page.setViewportSize({width:1440,height:1080});
    await page.locator('.controls').screenshot({path:path.join(out,'05-导入核验.png')});
  });
  await check('文本和JSON保留待核验清单，完整报表重新导入后恢复',async()=>{
    for(const type of ['json','report']){
      const promise=page.waitForEvent('download');await page.click('#export-'+type);
      const data=await fs.readFile(await (await promise).path(),'utf8');
      if(type==='json'){const r=JSON.parse(data);assert.equal(r.after.roas,null);assert.equal(r.payments.affected,1);}
      else {assert.match(data,/支付金额 待核验/);assert.match(data,/P_B.*支付金额为空/);assert.match(data,/本店增速高于/);}
    }
    await page.click('#sample');await page.locator('#confirmed').check();await page.click('#run');
    assert.match(await page.textContent('#kpis'),/2.395x/);
    assert.equal(await page.locator('#context').isVisible(),false);
  });
  assert.deepEqual(errors,[]);
  await fs.writeFile(path.join(out,'browser-checks.json'),JSON.stringify({checks,page_errors:errors,viewport_checked:[1440,390],status:'passed'},null,2));
  console.log(JSON.stringify({passed:checks.length,page_errors:errors}));
}finally{await browser.close();}
