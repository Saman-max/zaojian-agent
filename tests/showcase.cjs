const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const js=fs.readFileSync('showcase/inspect.js','utf8')+'\n'+fs.readFileSync('showcase/app.js','utf8');
class E{
 set value(v){this.val=String(v)} get value(){return this.val} constructor(){this.style={};this.children=[];this.value='';this.textContent='';this.classList={toggle(){}}}
 append(...xs){for(let x of xs){if(typeof x==='object')x.parentElement=this,x.previousElementSibling=this.children.at(-1);this.children.push(x)}}
 insertRow(){const r=new E;this.append(r);return r}
 insertCell(){return this.insertRow()}
 focus(){} setAttribute(){} replaceChildren(...a){this.children=a}addEventListener(){}
}
const es={},els=()=>new E();
const ctx={TextDecoder,document:{createElement:els,getElementById:id=>es[id]??=els(),querySelectorAll:()=>Array.from({length:5},els)}};
vm.createContext(ctx);vm.runInContext(js,ctx);
async function verify(){
for(const [i,key] of ['点击成本','点击转化率','客单价','回填'].entries()){
 ctx.preset(i); console.log(es.inline.textContent);assert(es.title.textContent.includes(key));console.log(es.title.textContent,es.stepLabel.textContent);
es.asks.children[1].onclick();assert(!es.reply.hidden);
}
for(const [f,key] of [['ads','点击成本'],['overall','客单价']]){
 es.file.files=[new Blob([fs.readFileSync('showcase/'+f+'.csv')])];await es.file.onchange();
 assert.equal(es.inline.textContent,'');assert.equal(es.confirm.checked,false);es.confirm.checked=true;await ctx.run();
 console.log(f,es.title.textContent,es.src.textContent,es.inline.textContent);assert(!es.answer.hidden);assert(es.title.textContent.includes(key));
}
ctx.preset(1);vm.runInContext('cells[10]',ctx).value='0';await ctx.run();assert(es.answer.hidden);assert(es.inline.textContent.includes('订单'));
ctx.preset(0);vm.runInContext('cells[9]',ctx).value='1500';ctx.edit();es.confirm.checked=true;await ctx.run();assert(es.roas.textContent.includes('2.00'));
for(const [field,val,expected] of [[9,'0','消耗为零'],[9,'1000','先观察'],[9,'500','点击成本减半'],[11,'0','暂不拆解']]){
 ctx.preset(0);vm.runInContext('cells['+field+']',ctx).value=val;ctx.edit();es.confirm.checked=true;await ctx.run()
 assert.equal(es.title.textContent,expected)
}
ctx.preset(3);assert(!es.compare.textContent.includes('1.50'))
console.log('offline checks passed')
}
verify();
const {assess,settings,initial,briefData}=require('../showcase/morning.js')
let total=0
function walk(v,n=0){
 if(n<settings.length){const [id,,options]=settings[n];return options.forEach((_,i)=>walk({...v,[id]:i},n+1))}
 const a=assess(v)
 const brief=briefData(a)
 assert(brief.headline&&brief.why&&brief.step===a.step&&brief.owner===a.owner)
 assert.equal(brief.metrics[1][1],v.filled?'待回填':'−24.6%')
 if(a.conflict)assert(brief.why.includes('45 分钟'))
 if(!a.filled)assert(!JSON.stringify(brief).includes('24.6%'))
 assert(a.step&&a.owner&&a.review&&a.title&&a.facts.length===5)
 if(v.overlap===0&&v.duration===1)assert(a.conflict&&a.badge==='时长冲突')
 else assert(!a.conflict)
 if(v.overlap===0&&v.duration===2)assert.equal(a.badge,'证据不足')
 if(v.filled)assert(!JSON.stringify(a).includes('2.54'))
 if(v.overlap===1&&!v.filled&&v.stock===1)assert.equal(a.badge,'当前库存为零')
 total++
}
walk(initial());assert.equal(total,324);console.log(total,'scenario combinations passed')
