
const get=id=>document.getElementById(id);
function choose(k){for(let i=0;i<6;i++){get('s'+i).hidden=k!==i;get('tab'+i)?.setAttribute('aria-pressed',String((k===4?3:k)===i))}}
function recalc(){let [c,v,a]=['cpc','cvr','aov'].map(t=>Number(get(t).value));get('price').textContent=c.toFixed(2);get('rate').textContent=v.toFixed(1)+'%';get('amt').textContent=a;let r=a*v/(100*c);get('value').textContent=r.toFixed(2);get('explain').textContent=(r>=3?'达到目标。':'低于目标。')+'当前成本与客单价下，达到 3.00 所需的点击转化率约为 '+(300*c/a).toFixed(2)+'%。'}
function resetInputs(){document.querySelectorAll('input').forEach(el=>el.value=el.defaultValue);recalc()}
document.addEventListener('input',recalc);recalc();
function fromHash(){choose(({'#new':1,'#stock':3,'#refund':2,'#calc':5})[location.hash]||0)}
window.addEventListener('hashchange',fromHash);fromHash();

document.querySelectorAll('[data-case]').forEach(b=>b.addEventListener('click',()=>choose(Number(b.dataset.case))))
get('restore').onclick=resetInputs
