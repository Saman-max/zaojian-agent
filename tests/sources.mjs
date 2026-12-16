import {chromium} from 'playwright'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {tmpdir} from 'node:os'
import {mkdtemp,mkdir,rm} from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'

const tmp=await mkdtemp(path.join(tmpdir(),'review-mcp-'))
const svc=spawn(process.env.PYTHON||'python3',['server.py','--port','8772'],{
 env:{...process.env,SHOP_STATE:tmp,SHOP_NO_MODEL:'1'},stdio:['ignore','pipe','inherit']})
let browser
try{
 await Promise.race([once(svc.stdout,'data'),once(svc,'exit').then(()=>{throw Error('server stopped')})])
 await mkdir('test-results',{recursive:true})
 browser=await chromium.launch({headless:true,channel:process.env.CHROME_CHANNEL||undefined})
 const p=await browser.newPage({viewport:{width:1320,height:830}})
 p.setDefaultTimeout(5000)
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 const url=new URL('../showcase/diagnose.html',import.meta.url).href
 const shot=async name=>p.screenshot({path:'test-results/diagnose-'+name+'.png'})
 const widthCheck=async()=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 const confirm=async()=>{await p.check('#confirm');await p.click('#submit');await p.waitForSelector('#answer')}
 await p.goto(url+'#data')
 await p.waitForSelector('#drop')
 await shot('entry')
 await p.setViewportSize({width:375,height:820})
 await widthCheck()
 await shot('mobile-entry')
 const t='2026/12/15\t20000\t500\t2000\t30\t3000\n2026/12/8\t20000\t500\t1000\t30\t3000'
 await p.evaluate(text=>{
  const clipboardData=new DataTransfer()
  clipboardData.setData('text/plain',text)
  document.body.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,clipboardData}))
 },t)
 await p.waitForSelector('#preview')
 assert.equal(await p.inputValue('#status'),'unknown')
 await p.selectOption('#status','complete')
 await confirm()
 assert.match(await p.innerText('#title'),/点击成本/)
 await p.click('#reasonLink')
 assert.equal(p.url(),url+'#data')
 assert.match(await p.innerText('#figures'),/2026-12-08/)
 await p.click('#dismiss')
 await p.goto(url+'#cost/traffic')
 await p.waitForSelector('#evidence')
 await widthCheck()
 assert.match(await p.innerText('#figures'),/千次曝光成本/)
 await shot('proof')
 assert.equal(await p.getAttribute('#handoff a','href'),'https://qianchuan.jinritemai.com/')
 await p.click('#dismiss')
 await p.click('#flow summary')
 const links=p.locator('#steps .evidence-link')
 assert.equal(await links.count(),4)
 for(let i=0;i<4;i++){
  await links.nth(i).click()
  await p.waitForSelector('#evidence')
  assert.match(p.url(),/#cost\//)
  await p.click('#dismiss')
  await p.waitForFunction(()=>!location.hash)
 }
 await p.goto(url+'#conversion/stock')
 assert.match(await p.getAttribute('#handoff a','href'),/fxg.jinritemai.com/)
 await p.keyboard.press('Escape')
 console.log('Two-row paste, calendar sorting, evidence links, return path and portals passed')
 await p.setViewportSize({width:1320,height:830})
 await p.goto('http://127.0.0.1:8772/showcase/diagnose.html#data')
 await p.waitForSelector('#readPlan:enabled',{timeout:22000})
 await shot('mcp')
 assert.equal(await p.inputValue('#merchant'),'demo')
 await p.click('#readPlan')
 await p.waitForSelector('#preview',{timeout:22000})
 assert.match(await p.innerText('#origin'),/MCP/)
 await confirm()
 assert.match(await p.innerText('#src'),/MCP/)
 await p.click('#guide')
 await p.click('[data-source=store]')
 await p.waitForSelector('#readPlan:enabled',{timeout:22000})
 await p.selectOption('#previous',await p.inputValue('#current'))
 await p.click('#readPlan')
 assert.match(await p.innerText('#storeInfo'),/早于/)
 assert.ok(await p.isHidden('#preview'))
 assert.deepEqual(errors,[])
 console.log('Isolated local MCP to diagnosis, data source and date guard passed')
}finally{
 if(browser)await browser.close()
 svc.kill()
 await rm(tmp,{recursive:true,force:true})
}
