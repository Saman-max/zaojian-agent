import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
const url=new URL('../showcase/diagnose.html',import.meta.url)
await mkdir('test-results',{recursive:true})
const b=await chromium.launch({headless:true,channel:process.env.CHROME_CHANNEL||undefined})
try{
 const p=await b.newPage()
 p.setDefaultTimeout(3000)
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 await p.goto(url.href)
 const click=sel=>p.locator(sel).click()
 const change=i=>click('[data-i="'+i+'"]')
 const widthCheck=async()=>assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
 for(const width of [1466,390,320,768,1024]){
  await p.setViewportSize({width,height:width===1466?782:860})
  await change(0)
  assert.ok(await p.locator('#editor').isHidden())
  await p.screenshot({path:'test-results/diagnose-'+width+'.png'})
  for(const [i,term] of ['点击成本','转化率','客单价','回填'].entries()){
   await change(i);await widthCheck()
   assert.ok((await p.innerText('#title')).includes(term))
   if(i===3)assert.doesNotMatch(await p.innerText('#move'),/减半/)
   await click('#asks button:first-child')
   assert.ok(await p.locator('#reply').isVisible())
   await click('#flow summary');await click('#proof summary');await widthCheck()
  }
  await change(4);await widthCheck()
  await click('#back');assert.match(await p.innerText('#title'),/回填/)
 }
 await p.setViewportSize({width:390,height:844})
 await change(0);await click('#change');await p.screenshot({path:'test-results/diagnose-form.png',fullPage:true})
 const cost=p.getByLabel('本期消耗（元）',{exact:true})
 await cost.fill('1500')
 await click('#submit');assert.match(await p.innerText('#inline'),/确认/)
 await p.check('#confirm');await click('#submit');assert.match(await p.innerText('#compare'),/2.00/)
 await change(2);await change(4);assert.equal(await cost.inputValue(),'1500')
 await click('[data-source=file]');await p.setInputFiles('#file',fileURLToPath(new URL('../showcase/overall.csv',import.meta.url)))
 await p.waitForSelector('#fileNote:text("已导入")')
 await p.check('#confirm');await click('#submit');assert.match(await p.innerText('#title'),/客单价/)
 await click('#change')
 await click('[data-source=file]');await p.setInputFiles('#file',{name:'bad.csv',mimeType:'text/csv',buffer:Buffer.from('bad')})
 await p.waitForSelector('#fileNote:text("原输入已保留")')
 assert.equal(await p.locator('#scope').inputValue(),'all')
 await click('#back');await widthCheck()
 assert.deepEqual(errors,[])
 console.log('5 viewport widths, 4 cases, evidence, guided questions, edits and CSV passed')
}finally{await b.close()}
