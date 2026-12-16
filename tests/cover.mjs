import {chromium} from 'playwright'
import {createServer} from 'node:http'
import assert from 'node:assert/strict'
import {mkdir,readFile} from 'node:fs/promises'
import {once} from 'node:events'
const server=createServer(async(req,res)=>{
 const file=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html'
 const ext=file.split('.').pop()
 const type={html:'text/html',css:'text/css',js:'text/javascript'}[ext]
 try{
  if(!type||!/^[a-z.]+$/.test(file))throw Error()
  const body=await readFile(new URL('../showcase/'+file,import.meta.url))
  res.setHeader('Content-Type',type+';charset=utf-8');res.end(body)
 }catch{res.writeHead(404);res.end()}
})
server.listen(0,'127.0.0.1')
await once(server,'listening')
const url='http://127.0.0.1:'+server.address().port+'/'
let browser
try{
 await mkdir('test-results',{recursive:true})
 browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||undefined,headless:true})
 for(const [width,height] of [[1466,782],[1280,720],[1024,650],[768,1024],[390,844],[320,618],[360,740],[430,932],[820,430]]){
  const p=await browser.newPage({viewport:{width,height},reducedMotion:width===1466?'no-preference':'reduce'})
  p.setDefaultTimeout(3500)
  await p.goto(url+'#try')
  await p.waitForSelector('#call:not(:empty)')
  const cue=p.locator('.next-section')
  const pos=await p.locator('#check').boundingBox()
  const hint=await cue.boundingBox()
  console.log(width,height,'section starts',pos.y,'arrow ends',hint.y+hint.height)
  assert(pos.y>=height-.5)
  if(height>500)assert(hint.y+hint.height<=height+1)
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  const animation=await cue.locator('svg').evaluate(el=>getComputedStyle(el).animationName)
  assert.equal(animation,width===1466?'hint-down':'none')
  if(width===1466)await p.locator('#slip').evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)))
  await p.screenshot({path:'test-results/cover-'+width+'.png'})
  await cue.click()
  await p.waitForFunction(()=>document.querySelector('#check-title').getBoundingClientRect().top<innerHeight/2)
  assert.equal(new URL(p.url()).hash,'#check')
  await p.getByRole('button',{name:'40 分钟',exact:true}).click()
  await p.waitForSelector('#badge:text("时长冲突")')
  await p.close()
 }
}finally{await browser?.close();server.close()}
