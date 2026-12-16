import {tmpdir} from 'node:os'
import {chromium} from 'playwright'
import fs from 'node:fs/promises'
import path from 'node:path'
import {spawn,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import assert from 'node:assert/strict'
const tmp=await fs.mkdtemp(path.join(tmpdir(),'shopcheck-')),py=process.env.PYTHON||(process.platform==='win32'?'python':'python3'),base='http://127.0.0.1:8771'
const svc=spawn(py,['server.py','--port','8771'],{env:{...process.env,SHOP_STATE:tmp,SHOP_NO_MODEL:'1'},stdio:['ignore','pipe','inherit']})
let b,p
const out='test-results/',checks=[],errors=[],check=(s)=>{console.log(s);checks.push(s)}
try{
 await Promise.race([once(svc.stdout,'data'),once(svc,'exit').then(()=>{throw Error('service stopped')})])
 await fs.mkdir(out,{recursive:true})
 for(const f of ['/server.py','/.local-data/shops.sqlite3'])assert.equal((await fetch(base+f)).status,404)
 assert.equal((await fetch(base+'/api',{method:'POST'})).status,403);check('拦截数据库、源码直读及无令牌请求')
 b=await chromium.launch({channel:process.env.CHROME_CHANNEL||undefined,headless:true});p=await b.newPage({viewport:{width:1370,height:990}})
 p.setDefaultTimeout(6000);p.on('pageerror',e=>errors.push(e.message))
 const click=async(a,id)=>p.locator('[data-act="'+a+'"]'+(id!=null?'[data-id="'+id+'"]':'')).first().click()
 const nav=async(id)=>p.locator('#nav [data-id="'+id+'"]').click()
 await p.goto(base);await p.waitForSelector('.issue')
 await click('brief');assert.match(await p.innerText('#brief'),/白啤/)
 await p.click('#brief .mb-link');await p.fill('#brief input','本地测试人')
 await p.click('#brief .mb-primary');await p.click('#brief .mb-task')
 assert.equal(await p.inputValue('#task [name=owner]'),'本地测试人');await click('close')
 await click('detail','stock');await click('message');assert.match(await p.innerText('#brief'),/店铺运营/);await p.click('#brief .mb-exit');check('从晨报与问题生成可编辑早会材料和消息')
 await click('detail','stock');await p.waitForSelector('.crosscheck');await p.screenshot({path:out+'同商品排查.png'});await click('newtask');await p.click('#task button')
 await click('update','0|复查');await p.getByText('尚无更新日期',{exact:false}).first().waitFor()
 await click('update','0|完成');await p.fill('#update textarea','已核对模拟库存');await p.click('#update button');await p.waitForSelector('[data-id="0|待处理"]')
 await p.reload();await nav('tasks');assert.match(await p.innerText('#view'),/已核对模拟库存/);check('从缺货证据确认行动、复查、完成后重载记忆')
 await nav('products');await click('plan','4');assert.match(await p.innerText('#dialog'),/2.60/);await p.screenshot({path:out+'首投对照.png'});await click('close');check('首投计划同阶段参照')
 await nav('home')
 for(const m of ['7','month','quarter','year','weekday']){
  const r=p.waitForResponse(res=>res.url().endsWith('/api')&&res.request().postDataJSON()?.op==='report')
  await p.selectOption('#mode',m);assert.equal((await r).status(),200)
 }
 check('切换五种对比期间')
 await p.selectOption('#mode','custom')
 await p.fill('#custom [name=d]',await p.inputValue('#custom [name=b]'));await p.click('#custom button')
 await p.waitForFunction(()=>document.querySelector('#toast').textContent.includes('不能重叠'))
 await p.selectOption('#mode','day');await p.waitForFunction(()=>!document.querySelector('#end').disabled)
 check('拒绝自定义期间重叠并可继续分析')
 await nav('data');await click('create');await p.fill('#create input','核验样店');await p.click('#create button');await p.waitForSelector('#files',{state:'attached'})
 const files=[]
 for(const k of ['store','ads','care','market','stock','live']){
  let buf=Buffer.from(await (await fetch(base+'/templates/'+k+'.csv')).arrayBuffer())
  if(k==='store'){
   buf=execFileSync(py,['-c','import io,openpyxl,csv,sys;w=openpyxl.Workbook();[w.active.append(r) for r in csv.reader(io.StringIO(sys.stdin.buffer.read().decode("utf-8-sig")))];w.save(sys.stdout.buffer)'],{input:buf})
  }
  files.push({name:k+(k==='store'?'.xlsx':'.csv'),mimeType:k==='store'?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'text/csv',buffer:buf})
 }
 await p.setInputFiles('#files',files);await p.waitForSelector('#confirm')
 assert.equal(await p.locator('#previews .file').count(),6);assert.equal(await p.locator('#previews .warning').count(),0)
 await p.check('#confirm');await click('import');await p.waitForSelector('.issue')
 check('新建店铺并导入 1 份 XLSX 与 5 份 CSV')
 await nav('tasks');await p.waitForSelector('#memory');assert.doesNotMatch(await p.innerText('#view'),/已核对模拟库存/);check('跨店记忆隔离')
 await nav('data');await p.setInputFiles('#files',[files[1]]);await p.waitForSelector('#replace')
 assert.match(await p.innerText('#previews'),/沿用映射/)
 await p.check('#confirm');await click('import');await p.waitForFunction(()=>document.querySelector('#toast').textContent.includes('确认是否覆盖'))
 await p.check('#replace');await click('import');await p.waitForSelector('.issue');check('重复数据提醒、映射记忆、确认覆盖')
 await p.fill('#ask input','哪个商品拖累成交');await p.click('#ask button');await p.waitForSelector('.chat');assert.match(await p.innerText('.chat'),/白啤/);check('导入后查询商品')
 await click('detail','stock');await click('newtask');await p.click('#task button');await p.waitForSelector('#memory')
 const end=await p.inputValue('#end'),nextDate=new Date(Date.parse(end)+86400000).toISOString().slice(0,10)
 await nav('data');await p.setInputFiles('#files',[{name:'库存补录.csv',mimeType:'text/csv',buffer:Buffer.from('date,sku,stock,overlap,out_minutes\n'+nextDate+',W01,350,0,0\n')}])
 await p.check('#confirm');await click('import');await p.waitForSelector('.issue');await nav('tasks');await p.waitForSelector('#memory');assert.match(await p.innerText('#view'),/方向改善/);assert.match(await p.innerText('#view'),/待处理/);check('补录触发相关行动复查，保留人工确认')
 await nav('eval');await p.waitForSelector('.eval');await p.screenshot({path:out+'评测.png'})
 await p.setViewportSize({width:390,height:844})
 for(const page of ['home','products','data','tasks','eval']){await nav(page);await p.waitForTimeout(150);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390,page)}
 check('评测回放及五个页面移动宽度')
 assert.deepEqual(errors,[]);await fs.writeFile(out+'浏览器验证.json',JSON.stringify(checks,null,2))
} catch(e){if(p)console.log((await p.innerText('body')).slice(-480),errors);throw e}
finally{await b?.close();svc.kill('SIGTERM')}
