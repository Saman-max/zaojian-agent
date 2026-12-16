import {mkdir} from 'node:fs/promises'
await mkdir('test-results',{recursive:true})
import {chromium} from 'playwright';
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||undefined,headless:true});
try{
 const p=await browser.newPage({viewport:{width:1380,height:1000}})
 p.on('pageerror',e=>console.log('err',e.message))
 await p.goto('http://127.0.0.1:8766/')
 await p.waitForSelector('.issue',{timeout:4500})
 await p.screenshot({path:'test-results/晨报.png'})
 await p.locator('[data-act=ask]').first().click()
 await p.waitForSelector('.chat',{timeout:30000})
 console.log((await p.locator('.chat').innerText()).slice(0,450))
 await p.setViewportSize({width:390,height:844})
 await p.evaluate(()=>window.scrollTo(0,0))
 await p.screenshot({path:'test-results/手机.png'})
}finally{await browser.close()}
