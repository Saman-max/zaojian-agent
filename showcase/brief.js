/* Shared by the simulated storefront and the private dashboard. */
(function(){
'use strict'
const text=(tag,cl,value)=>{
 const node=document.createElement(tag)
 node.className=cl
 if(value!=null){
  if(cl==='mb-why'||cl==='mb-val'){
   for(const part of String(value).split(/(\d+(?:\.\d+)? (?:分钟|件|个百分点))/g)){
    if(/^\d+(?:\.\d+)? (?:分钟|件|个百分点)$/.test(part))node.append(text('span','mb-unit',part))
    else node.append(part)
   }
  }else node.textContent=value
 }
 return node
}
const button=(label,cl,click)=>{
 const b=text('button',cl,label)
 b.type='button'; b.onclick=click
 return b
}
const sunrise='<svg viewBox="0 0 32 28" width="26" height="23" fill="none" aria-hidden="true"><path d="M2 25h28M16 2v4M5 6l3 3m19-3-3 3M1 15l4 1m26-1-4 1" stroke="currentColor" stroke-width="2.6"/><path d="M7 22a9 9 0 0 1 18 0" fill="#ffda4d" stroke="currentColor" stroke-width="2.6"/></svg>'
const pencil='<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="m3 13 10-10q1-1 2 0l2 2q1 1 0 2L7 17l-5 1zM11 5l4 4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>'
window.showMeetingBrief=function(data){
 const dlg=document.getElementById('brief')
 const {brand,date,headline,why,owner,step,review,metrics,notes,warning,onTask}=data
 let model={headline,why,owner,step,review}
 const name=data.name||'早会简报'
 const top=text('div','mb-top'), title=text('h2','mb-name',name)
 title.id='briefName';title.insertAdjacentHTML('afterbegin',sunrise)
 const exit=button('×','mb-exit',()=>dlg.close())
 exit.setAttribute('aria-label','关闭')
 const edit=button('编辑','mb-link',()=>render('edit'))
 edit.insertAdjacentHTML('afterbegin',pencil)
 const body=text('div','mb-body'), foot=text('div','mb-foot'), status=text('div','mb-status')
 status.setAttribute('role','status')
 dlg.replaceChildren(top,body,foot,status)
 dlg.setAttribute('aria-labelledby',title.id)
 const shortMetrics=metrics.map(([label,val])=>label+' '+val).join('  ·  ')
 const taskLines=()=>[model.headline,'跟进人　'+model.owner,'行动　'+model.step,'复查　'+model.review]
 const briefLines=()=>[brand+'｜'+name,date,'',model.headline,model.why,warning,shortMetrics,'',...(model.step?taskLines().slice(1):[])].filter(v=>v!=null).join('\n').trim()
 const evidence=notes.map(([key,desc])=>key+'\n'+desc).join('\n\n')
 let timer
 const tell=msg=>{
  clearTimeout(timer);status.textContent=msg
  timer=setTimeout(()=>{status.textContent=''},2400)
 }
 async function copy(value,success){
  try{await navigator.clipboard.writeText(value);tell(success)}
  catch{
   render('copy')
   const box=text('textarea','mb-manual');box.readOnly=true;box.value=value;box.setAttribute('aria-label','手动复制内容')
   body.append(text('p','mb-meta','浏览器未允许自动复制。请复制下方选中的文字。'),box)
   box.focus();box.select();foot.append(button('返回简报','mb-primary',()=>render('read')))
  }
 }
 function line(label,value){
  const row=text('div','mb-line')
  row.append(text('span','mb-key',label),text('div','mb-val',value))
  return row
 }
 function render(mode){
  clearTimeout(timer);status.textContent=''
  const read=mode==='read'
  const back=button('返回','mb-link',()=>render('read'))
  title.lastChild.textContent=mode==='task'?'待办草稿':mode==='copy'?'手动复制':mode==='edit'?'编辑简报':name
  top.replaceChildren(title,read?edit:back,exit)
  body.replaceChildren();foot.replaceChildren()
  if(mode==='copy')return
  if(mode==='edit'){
   const fields={}
   for(const [key,label,limit] of [['headline','首要事项',100],['why','判断依据',650],['owner','跟进人',48],['step','行动',500],['review','复查',300]]){
    if(!model[key])continue
    const wrap=text('label','mb-field',label)
    const box=text(key==='owner'?'input':'textarea','mb-input')
    box.value=model[key];box.maxLength=limit;box.required=true
    if(box.tagName==='TEXTAREA')box.rows=key==='headline'?2:3
    wrap.append(box);body.append(wrap);fields[key]=box
   }
   back.textContent='取消'
   foot.append(button('完成编辑','mb-primary',()=>{
    for(const box of Object.values(fields)){
     if(!box.value.trim()||box.value.length>box.maxLength){box.focus();tell('请填写内容，最多 '+box.maxLength+' 字');return}
    }
    for(const [key,box] of Object.entries(fields))model[key]=box.value.trim()
    render('read');tell('已更新本次简报')
   }))
   foot.append(text('small','mb-hint','仅修改本次简报'))
  }else{
   body.append(text('p','mb-meta',brand+'　/　'+date))
   const head=text('h3','mb-head',model.headline)
   body.append(head)
   if(read){
    body.append(text('p','mb-why',model.why))
    if(warning)body.append(text('p','mb-warn',warning))
    if(metrics.length){
     const list=text('dl','mb-kpis')
     for(const [label,val,accent] of metrics){
      const block=text('div','mb-figure')
      block.append(text('dt','',label),text('dd',accent?'mb-alert':'',val))
      list.append(block)
     }
     body.append(list)
    }
   }
   if(model.step){
    const follow=text('div','mb-follow')
    follow.append(line('跟进人',model.owner),line('行动',model.step),line('复查',model.review))
    body.append(follow)
   }
   if(read){
    if(notes.length){
     const more=text('details','mb-more'),summary=text('summary','',data.more||'查看判断依据')
     more.append(summary)
     for(const [label,fact] of notes)more.append(text('h4','',label),text('p','',fact))
     more.append(button('复制详细依据','mb-link',()=>copy(evidence,'已复制详细依据')))
     body.append(more)
    }
    foot.append(button(data.copyLabel||'复制简报','mb-primary',()=>copy(briefLines(),'已复制，可粘贴到飞书或钉钉')))
    if(model.step)foot.append(button(onTask?'编辑待办':'生成待办','mb-task',()=>{
     if(!onTask)return render('task')
     dlg.close();onTask(model)
    }))
   }else{
    body.append(text('p','mb-meta','仅生成草稿，不会自动发送。'))
    foot.append(button('复制待办','mb-primary',()=>copy(taskLines().join('\n'),'已复制待办')),button('返回简报','mb-task',()=>render('read')))
    back.hidden=true
   }
  }
  body.scrollTop=0
  if(dlg.open)(mode==='edit'?body.querySelector('.mb-input'):top.querySelector('button:not([hidden])')).focus({preventScroll:true})
 }
 render('read')
 dlg.showModal()
}
})()
