import {clamp,pad,stamp,parseTime,locate,fromSPX,validate,editEdge,editWord,split,merge,serialize} from './project.mjs'

import {ass} from './ass.mjs'
const $ = id => document.getElementById(id)
const make = (type, cls='', text='') => {
  const el=document.createElement(type)
  el.className=cls
  el.textContent=text
  return el
}
const icon = key => '<svg aria-hidden="true" class="icon"><use href="/icons.svg#'+key+'"/></svg>'
for (const el of document.querySelectorAll('[data-i]')) el.insertAdjacentHTML('afterbegin',icon(el.dataset.i))
const media=$('media'), scroll=$('scroll'), strip=$('strip')
const colors=['#c1a2ff','#ffdb71','#63ebcb','#ffffff']
let duration=0, file, source, pcm, frames=[], rows=[], selected=0, position=0
let meta={}, color=colors[0], ready=false, snapping=true, captions=true, looping=false
let dragging, endpoint, active=-1, wordIndex=-1, undo=[], redo=[], dirty=false
let timer, anim, frameJob=0
const row=()=>rows[selected]
const clone=x=>structuredClone(x)
function toast(s){
  $('toast').textContent=s
  $('toast').style.opacity=1
  clearTimeout(timer)
  timer=setTimeout(()=>$('toast').style.opacity=0,2700)
}
function snapshot(){return {rows:clone(rows),selected,position,meta:{...meta}}}
function buttons(){
  $('undo').disabled=!undo.length
  $('redo').disabled=!redo.length
  for(const id of ['split','remove','export','merge']) $(id).disabled=!row()
  $('merge').disabled=selected>=rows.length-1
}
function record(before){
  undo.push(before)
  if(undo.length>70) undo.shift()
  redo=[]
  dirty=true
  buttons()
}
function restore(state){
  rows=state.rows
  selected=state.selected
  meta=state.meta
  seek(state.position)
  draw()
}
function change(action){
  const before=snapshot()
  try{
    action()
    validate(rows,duration)
    record(before)
    draw()
  }catch(e){restore(before);toast(e.message)}
}
for(const id of ['undo','redo']) $(id).onclick=()=>{
  const [from,to]=id==='undo'?[undo,redo]:[redo,undo]
  if(!from.length) return
  pause()
  to.push(snapshot())
  restore(from.pop())
  dirty=true
}
function renderList(){
  const query=$('filter').value.toLowerCase().trim()
  const list=$('list')
  list.replaceChildren()
  rows.forEach((r,i)=>{
    if(!r.t.toLowerCase().includes(query)) return
    const btn=make('button','row')
    btn.dataset.i=i
    btn.id='r'+i
    const body=make('div')
    body.append(make('time','',stamp(r.s)+'  –  '+stamp(r.e)),make('div','caption',r.t))
    btn.append(make('span','num',pad(i+1)),body)
    btn.insertAdjacentHTML('beforeend',icon('audio-lines'))
    btn.title=r.t
    btn.onmousedown=e=>{if(e.button===0)e.preventDefault()}
    btn.onclick=()=>{document.activeElement?.blur();pick(i)}
    btn.ondblclick=()=>playRange(r.s,r.e)
    list.append(btn)
  })
  if(!list.childElementCount) list.append(make('div','empty',query?'没有匹配的字幕':'点击「智能对齐」导入原稿'))
  $('count').textContent=rows.length
}
function displaySelection(follow=true){
  for(const b of $('list').children) b.classList.toggle('selected',Number(b.dataset.i)===selected)
  if(follow) $('r'+selected)?.scrollIntoView({block:'nearest'})
  for(const b of $('blocks').children) b.classList.toggle('selected',Number(b.dataset.i)===selected)
  for(const b of $('units').children) b.classList.toggle('sel',Number(b.dataset.i)===selected)
  const r=row()
  $('empty').hidden=!!r
  $('properties').hidden=!r
  $('index').textContent=r?'#'+pad(selected+1):'—'
  buttons()
  if(!r) return
  if(document.activeElement!==$('edit'))$('edit').value=r.t
  $('start').value=stamp(r.s)
  $('end').value=stamp(r.e)
  $('wordCount').textContent=r.w.length?r.w.length+' 个字词':'待重新对齐'
  $('words').replaceChildren()
  r.w.forEach((w,j)=>{
    const btn=make('button','',w.t)
    btn.title='试听 '+w.t+' · '+stamp(w.s)+' – '+stamp(w.e)
    btn.onclick=()=>playRange(w.s,w.e)
    btn.onmouseenter=()=>wordLabel(w)
    btn.onmouseleave=()=>wordLabel(row()?.w[wordIndex])
    $('words').append(btn)
  })
  wordIndex=-2
  paintWord()
}
function wordLabel(w){
  if(!row()) return
  $('wordInfo').replaceChildren()
  if(w) $('wordInfo').textContent=stamp(w.s)+' → '+stamp(w.e)+' · '+(w.e-w.s)+' ms'
  else $('wordInfo').append(make('span','',row().w.length?'点击字词试听，拖动下方字词边缘微调':'文字已修改，重新对齐后可逐字试听'))
}
function paintWord(){
  if(!row()) return
  const k=row().w.findIndex(w=>w.s<=position && position<w.e)
  if(k===wordIndex) return
  wordIndex=k
  for(const [j,btn] of [...$('words').children].entries()) btn.classList.toggle('active',j===k)
  wordLabel(row().w[k])
  $('units').querySelector('.active')?.classList.remove('active')
  $('w'+selected+'-'+k)?.classList.add('active')
}
function draw(){
  $('units').querySelector('.active')?.classList.remove('active')
  renderList()
  renderClips()
  displaySelection()
  $('stats').textContent=rows.length+' 条字幕  ·  '+rows.reduce((n,r)=>n+r.w.length,0)+' 个字词'+(meta.quality?'  ·  '+meta.quality[0].toUpperCase()+meta.quality.slice(1):'')
  update()
}
function pick(i, t=rows[i]?.s){
  if(!rows[i]) return
  pause()
  selected=i
  displaySelection()
  seek(t)
  reveal()
}
$('filter').oninput=()=>{renderList();displaySelection(false)}
$('edit').oninput=()=>{
  const r=row()
  if(r) paintSubtitle({...r,t:$('edit').value,w:[]})
}
$('edit').onfocus=pause
$('edit').onchange=()=>{
  const t=$('edit').value.trim()
  if(!row() || row().t===t) {displaySelection(); update();return}
  change(()=>{
    const r=row()
    r.t=t
    r.w=locate(t,r.w)
    if(!r.w.length && t) toast('字幕已修改 · 重新对齐可更新字词时间')
  })
}
for(const [id,side] of [['start','s'],['end','e']]){
  $(id).onkeydown=e=>{if(e.key==='Enter')e.target.blur()}
  $(id).onchange=()=>{
    const t=parseTime($(id).value)
    change(()=>{
      if(!Number.isFinite(t)) throw Error('时间格式应为 00:00.000')
      editEdge(rows,selected,side,t,duration)
      if(t!==row()[side])throw Error('不能越过相邻字幕或剪掉完整字词')
    })
  }
}
$('split').onclick=()=>{
  pause()
  change(()=>{const time=split(rows,selected,position);selected++;seek(time);toast('已拆分字幕')})
}
$('merge').onclick=()=>{pause();change(()=>merge(rows,selected))}
$('remove').onclick=()=>{pause();change(()=>{rows.splice(selected,1);selected=clamp(selected,0,Math.max(0,rows.length-1))})}
$('new').onclick=()=>{
  pause()
  change(()=>{
    let i=rows.findIndex(r=>r.s>position)
    if(i<0)i=rows.length
    const e=Math.min(position+2000,rows[i]?.s??duration)
    if((rows[i-1]?.e??0)>position||e-position<40)throw Error('请在两句之间的空白处新增字幕')
    rows.splice(i,0,{s:position,e,t:'新字幕',w:[]})
    selected=i
    $('filter').value=''
  })
  if(row()?.t==='新字幕')$('edit').select()
}
function paintSubtitle(r){
  const el=$('subtitle')
  el.replaceChildren()
  if(!captions||!r) return
  const w=$('karaoke').checked && r.w.find(x=>x.s<=position && position<x.e)
  if(!w){el.textContent=r.t;return}
  const mark=make('span','',w.t)
  mark.style.color=color
  el.append(r.t.slice(0,w.a),mark,r.t.slice(w.b))
}
function paintStyle(){
  $('subtitle').style.fontSize=($('font').value/6.4)+'cqw'
  $('fontValue').textContent=$('font').value
  for(const btn of $('colors').children) btn.classList.toggle('active',btn.dataset.color===color)
  update()
}
colors.forEach((val,i)=>{
  const btn=make('button')
  btn.style.background=val
  btn.dataset.color=val
  btn.title=['薰衣草','琥珀','薄荷','白色'][i]
  btn.onclick=()=>{color=val;$('karaoke').checked=true;paintStyle();dirty=true}
  $('colors').append(btn)
})
$('font').oninput=$('karaoke').onchange=()=>{paintStyle();dirty=true}
$('cc').onclick=()=>{$('cc').classList.toggle('on',captions=!captions);update()}
function update(follow=false){
  $('now').textContent=$('counter').textContent=stamp(position)
  $('head').style.left=position/(duration||1)*100+'%'
  active=rows.findIndex(r=>position>=r.s && position<r.e)
  if(follow && active>=0 && active!==selected && document.activeElement!==$('edit')){
    selected=active
    displaySelection()
  }
  paintWord()
  if(document.activeElement!==$('edit')) paintSubtitle(rows[active])
}
function reveal(){
  const x=position/duration*strip.clientWidth
  if(x<scroll.scrollLeft || x>scroll.scrollLeft+scroll.clientWidth-2) scroll.scrollLeft=x-scroll.clientWidth*.32
}
function seek(t,follow=false){
  position=clamp(Math.round(t),0,duration)
  if(source) media.currentTime=position/1000
  update(follow)
}
function pause(){
  if(!media.paused)position=Math.min(duration,Math.round(media.currentTime*1000))
  endpoint=null
  media.pause()
  cancelAnimationFrame(anim)
  $('play').innerHTML=icon('play')
  update()
}
function tick(){
  position=Math.min(duration,Math.round(media.currentTime*1000))
  if(endpoint!=null && position>=endpoint){
    const end=endpoint
    pause()
    seek(end)
    return
  }
  if(looping && row() && endpoint==null && position>=row().e) seek(row().s)
  update(!looping && endpoint==null)
  reveal()
  if(!media.paused)anim=requestAnimationFrame(tick)
}
async function start(){
  if(!source)return
  try{
    await media.play()
    $('play').innerHTML=icon('pause')
    cancelAnimationFrame(anim)
    anim=requestAnimationFrame(tick)
  }catch(e){if(e.name!=='AbortError')toast('浏览器无法播放这段媒体')}
}
function playRange(s,e){pause();seek(s);endpoint=e;reveal();start()}
function toggle(){
  if(!media.paused)return pause()
  if(looping && row() && (position<row().s||position>=row().e)) seek(row().s)
  else if(position>=duration-10) seek(0)
  start()
}
media.onended=()=>{pause();seek(duration)}
$('stage').onclick=$('play').onclick=toggle
$('listen').onclick=()=>{if(row())playRange(row().s,row().e)}
$('previous').onclick=()=>pick(Math.max(0,selected-1))
$('next').onclick=()=>pick(Math.min(rows.length-1,selected+1))
$('mute').onclick=()=>{media.muted=!media.muted;$('mute').innerHTML=icon(media.muted?'volume-x':'volume-2')}
$('loop').onclick=()=>{
  $('loop').classList.toggle('on',looping=!looping)
  if(looping && row()){seek(row().s);endpoint=null}
}
$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():$('monitor').requestFullscreen()
$('speed').onchange=()=>{ media.playbackRate=+$('speed').value; $('speed').blur() }
// Only rasterize the visible portion, even at sample-level zoom.
function drawTracks(){
  if(!duration)return
  const width=strip.clientWidth, left=scroll.scrollLeft, visible=scroll.clientWidth
  const px=width/duration
  const steps=[5,10,20,50,100,200,500,1000,2000,5000,10000,15000,30000,60000,120000,300000]
  const step=steps.find(n=>n*px>=70)??300000
  const ticks=document.createDocumentFragment()
  for(let j=Math.floor(left/(step*px))*5;j*step/5<=duration && j*step*px/5<left+visible;j++){
    const time=Math.round(j*step/5)
    const tick=make('span','tick')
    tick.style.left=time*px+'px'
    if(j%5===0){
      tick.classList.add('big')
      tick.append(make('span','',stamp(time).slice(0,step>=1000?5:9)))
    }
    ticks.append(tick)
  }
  $('ruler').replaceChildren(ticks)
  function context(id){
    const el=$(id)
    if(!el.firstChild)el.append(make('canvas'))
    const c=el.firstChild
    c.style.left=left+'px'
    c.style.width=visible+'px'
    c.width=visible*2
    c.height=Math.max(2,(el.clientHeight-8)*2)
    const ctx=c.getContext('2d')
    ctx.scale(2,2)
    return [ctx,c.height/2]
  }
  const [ctx,h]=context('wave')
  if(pcm){
    // The video track may outlast its audio. Never stretch speech to fit the picture.
    const stride=duration*16/width
    ctx.fillStyle='#59d6b7'
    ctx.fillRect(0,h/2,visible,.6)
    for(let x=0;x<visible;x+=1.5){
      const a=Math.floor((left+x)*stride),b=Math.min(pcm.length,Math.ceil((left+x+1.5)*stride))
      let peak=0
      for(let k=a;k<b;k+=Math.max(1,Math.floor(stride/100)))peak=Math.max(peak,Math.abs(pcm[k]))
      const level=Math.min(.96,Math.pow(peak,.62)*1.2)*h
      ctx.fillRect(x,(h-level)/2,1.18,level)
    }
  }
  const [f,fh]=context('film')
  if(frames.length){
    const tile=fh*(media.videoWidth/media.videoHeight||16/9)
    for(let x=-(left%tile);x<visible;x+=tile){
      const index=Math.min(frames.length-1,Math.floor((left+x+tile*.5)/width*frames.length))
      f.drawImage(frames[index],x,0,tile+.5,fh)
    }
  }else{
    f.fillStyle='#878797'; f.font='12px Segoe UI'
    f.fillText(media.videoWidth?'正在提取画面…':'纯音频',14,fh*.6)
  }
}
function place(el,r){
  el.style.left=(r.s/duration*100)+'%'
  el.style.width='max(1px, calc('+(r.e-r.s)/duration*100+'% - 1px))'
}
function renderClips(){
  const blocks=document.createDocumentFragment(), units=document.createDocumentFragment()
  const px=strip.clientWidth/(duration||1)
  function clip(r,i,j){
    const isWord=j!=null
    const el=make('div',isWord?'unit':'block')
    el.dataset.i=i
    if(isWord){el.dataset.j=j;el.id='w'+i+'-'+j}
    place(el,r)
    el.title=r.t+'   '+stamp(r.s)+' – '+stamp(r.e)
    const start=make('div','handle'),end=make('div','handle')
    start.dataset.edge='s'
    end.dataset.edge='e'
    el.append(start,make('span','',isWord&&(r.e-r.s)*px<10?'':r.t),end)
    return el
  }
  rows.forEach((r,i)=>{
    const b=clip(r,i)
    b.id='b'+i
    blocks.append(b)
    r.w.forEach((w,j)=>units.append(clip(w,i,j)))
  })
  $('blocks').replaceChildren(blocks)
  $('units').replaceChildren(units)
}
function layout(center=true){
  const w=scroll.clientWidth
  if(!w||!duration)return
  const max=Math.max(8,duration*1.8/w)
  strip.style.width=Math.round(w*Math.pow(max,+$('zoom').value/100))+'px'
  if(center)scroll.scrollLeft=position/duration*strip.clientWidth-w/2
  $('gutter').style.height=scroll.clientHeight+'px'
  renderClips()
  displaySelection(false)
  drawTracks()
  update()
}
function sizePicture(){
  const aspect=media.videoWidth/media.videoHeight||16/9
  const w=Math.min($('stage').clientWidth,$('stage').clientHeight*aspect)
  $('picture').style.width=w+'px'
  $('picture').style.height=w/aspect+'px'
}
new ResizeObserver(sizePicture).observe($('stage'))
new ResizeObserver(()=>layout(false)).observe(scroll)
scroll.onscroll=drawTracks
$('zoom').oninput=()=>layout()
function zoom(v){$('zoom').value=clamp(v,0,100);layout()}
$('in').onclick=()=>zoom(+$('zoom').value+14)
$('out').onclick=()=>zoom(+$('zoom').value-14)
$('fit').onclick=()=>zoom(0)
scroll.addEventListener('wheel',e=>{
  if(e.ctrlKey||e.metaKey){e.preventDefault();zoom(+$('zoom').value-Math.sign(e.deltaY)*6)}
  else if(strip.clientWidth>scroll.clientWidth){e.preventDefault();scroll.scrollLeft+=e.deltaY+e.deltaX}
},{passive:false})
$('snap').onclick=()=>$('snap').classList.toggle('on',snapping=!snapping)
const hit=e=>clamp(Math.round((e.clientX-strip.getBoundingClientRect().left)/strip.clientWidth*duration),0,duration)
strip.onpointerdown=e=>{
  if(!duration||e.button!==0||dragging)return
  e.preventDefault()
  const clip=e.target.closest('.block,.unit')
  document.activeElement?.blur()
  pause()
  const t=hit(e)
  strip.setPointerCapture(e.pointerId)
  if(!clip){dragging={scrub:true};seek(t,true);return}
  const i=+clip.dataset.i, j=clip.dataset.j==null?null:+clip.dataset.j
  selected=i
  displaySelection()
  const side=e.target.dataset.edge||'move'
  dragging={i,j,side,x:e.clientX,before:snapshot(),t}
}
strip.onpointermove=e=>{
  const d=dragging
  if(!d)return
  if(d.scrub){seek(hit(e),true);return}
  if(!d.moved && Math.abs(d.x-e.clientX)<3)return
  if(d.j!=null && d.side==='move')return
  d.moved=true
  const r=rows[d.i]=clone(d.before.rows[d.i])
  const delta=Math.round((e.clientX-d.x)/strip.clientWidth*duration)
  const unit=d.j==null?r:r.w[d.j]
  let value=unit[d.side==='e'?'e':'s']+delta
  if(d.j==null){
    if(snapping&&!e.altKey){
      const targets=[position,rows[d.i-1]?.e??0,rows[d.i+1]?.s??duration]
      if(d.side==='move')targets.push(position-r.e+r.s)
      const near=targets.find(x=>Math.abs(value-x)*strip.clientWidth/duration<5)
      if(near!=null)value=near
    }
    editEdge(rows,d.i,d.side,value,duration)
  }else editWord(r,d.j,d.side,value)
  place($('b'+d.i),r)
  r.w.forEach((w,j)=>place($('w'+d.i+'-'+j),w))
  $('start').value=stamp(r.s)
  $('end').value=stamp(r.e)
  update()
  if(d.j!=null)wordLabel(r.w[d.j])
}
strip.onpointercancel=()=>{
  const previous=dragging?.before
  dragging=null
  if(previous)restore(previous)
}
strip.onpointerup=e=>{
  const d=dragging
  dragging=null
  if(!d || d.scrub)return
  if(d.moved){
    try{validate(rows,duration);record(d.before);draw()}
    catch(err){restore(d.before);toast(err.message)}
  }else if(d.j!=null){
    const w=row().w[d.j]
    playRange(w.s,w.e)
  }else seek(clamp(hit(e),row().s,row().e-1))
}
function once(el,event){
  return new Promise((resolve,reject)=>{
    const ctrl=new AbortController(),opts={once:true,signal:ctrl.signal}
    const timer=setTimeout(()=>{ctrl.abort();reject(Error('读取媒体超时'))},20000)
    function finish(err){clearTimeout(timer);ctrl.abort();err?reject(err):resolve()}
    el.addEventListener(event,()=>finish(),opts)
    el.addEventListener('error',()=>finish(Error('无法解码，请尝试 H.264 / AAC MP4 或 WAV')),opts)
  })
}
async function thumbnails(job,url){
  const tmp=make('video')
  tmp.muted=true
  tmp.preload='auto'
  tmp.src=url
  try{
    await once(tmp,'loadedmetadata')
    const count=Math.min(70,Math.max(18,Math.ceil(tmp.duration*2)))
    const result=[]
    for(let i=0;i<count;i++){
      if(job!==frameJob)return
      tmp.currentTime=(i+.5)*tmp.duration/count
      await once(tmp,'seeked')
      const canvas=make('canvas')
      canvas.width=180
      canvas.height=Math.min(300,Math.round(180*tmp.videoHeight/tmp.videoWidth))
      canvas.getContext('2d').drawImage(tmp,0,0,canvas.width,canvas.height)
      result.push(canvas)
    }
    if(job===frameJob){frames=result;drawTracks()}
  }finally{tmp.removeAttribute('src');tmp.load()}
}
async function prepare(blob){
  if(!blob.size || blob.size>512*1024*1024)throw Error('请选择小于 512 MB 的非空文件')
  const url=URL.createObjectURL(blob)
  const test=make('video')
  test.preload='metadata'
  test.src=url
  try{
    await once(test,'loadedmetadata')
    if(!Number.isFinite(test.duration)||test.duration>1800 || test.duration<.1)throw Error('请使用 0.1 秒至 30 分钟的音视频')
    const samples=await new OfflineAudioContext(1,1,16000).decodeAudioData(await blob.arrayBuffer())
    const wave=new Float32Array(samples.length)
    for(let channel=0;channel<samples.numberOfChannels;channel++){
      const data=samples.getChannelData(channel)
      for(let i=0;i<data.length;i++)wave[i]+=data[i]/samples.numberOfChannels
    }
    return {url,blob,wave,dur:Math.round(test.duration*1000)}
  }catch(err){URL.revokeObjectURL(url);throw Error(err.name==='EncodingError'?'无法读取音轨，请转换为 WAV 或带 AAC 的 MP4。':err.message)}
  finally{test.removeAttribute('src');test.load()}
}
async function mount(data,project){
  validate(project.rows,data.dur)
  pause()
  if(source)URL.revokeObjectURL(source)
  source=data.url;pcm=data.wave;duration=data.dur;file=data.blob
  frameJob++
  frames=[];undo=[];redo=[];dirty=false
  rows=project.rows;meta=project.meta??{}
  selected=clamp(project.selected??0,0,Math.max(0,rows.length-1))
  $('name').textContent=project.name
  $('filename').textContent=file.name
  $('filter').value=''
  $('zoom').value=0
  $('total').textContent=stamp(duration)
  $('font').value=project.font??22
  $('karaoke').checked=project.karaoke??true
  color=colors.includes(project.color)?project.color:colors[0]
  media.src=source
  await once(media,'loadedmetadata')
  media.playbackRate=+$('speed').value
  const isVideo=media.videoWidth>0
  $('resolution').textContent=isVideo?media.videoWidth+' × '+media.videoHeight:'Audio'
  $('sound').style.display=isVideo?'none':'flex'
  $('sound').lastElementChild.textContent=file.name
  if(isVideo) thumbnails(frameJob,source).catch(()=>toast('缩略图读取失败，仍可播放'))
  sizePicture()
  seek(project.position??0)
  draw()
  layout()
  paintStyle()
}
function download(blob,ext){
  const a=make('a')
  a.href=URL.createObjectURL(blob)
  a.download=$('name').textContent.replace(/[\\/:*?"<>|]/g,'_')+'.'+ext
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
function pack(obj){
  const bytes=new TextEncoder().encode(JSON.stringify(obj))
  const n=new DataView(new ArrayBuffer(4))
  n.setUint32(0,bytes.length,true)
  return [n,bytes]
}
$('save').onclick=()=>{
  if(!file)return
  const project={version:1,name:$('name').textContent,filename:file.name,mime:file.type,rows,meta,selected,position,
    color,font:+$('font').value,karaoke:$('karaoke').checked}
  download(new Blob(['SPX1',...pack(project),file]),'spx')
  dirty=false
  toast('已导出工程文件 · 可从「导入」重新打开')
}
async function unpack(f){
  const view=new DataView(await f.slice(0,8).arrayBuffer())
  const n=view.getUint32(4,true)
  if(view.getUint32(0)!==0x53505831||n>16000000||n+8>=f.size)throw Error('无法打开该工程文件')
  const p=JSON.parse(await f.slice(8,8+n).text())
  if(p.version!==1 || typeof p.name!=='string'||typeof p.filename!=='string'||!Number.isInteger(p.position)
    ||!Number.isInteger(p.selected)||!Array.isArray(p.rows)||typeof p.meta?.quality!=='string'&&p.meta?.quality!=null)
    throw Error('工程格式不正确')
  const blob=new File([f.slice(8+n)],p.filename,{type:p.mime})
  const data=await prepare(blob)
  try{await mount(data,p)}catch(e){URL.revokeObjectURL(data.url);throw e}
}
let submitting=false
function dialog(title,body,action,done){
  pause()
  $('fields').innerHTML=body
  $('dialogTitle').textContent=title
  $('error').textContent=''
  $('confirm').textContent=action
  $('cancel').hidden=!done
  $('dialog').showModal()
  $('form').onsubmit=async e=>{
    e.preventDefault()
    if(submitting)return
    submitting=true
    $('error').textContent=''
    $('confirm').disabled=true
    $('confirm').textContent=action==='开始对齐'?'正在对齐…':'处理中…'
    if($('script'))$('confirm').insertAdjacentHTML('afterbegin',icon('loader-circle'))
    $('fields').inert=true
    try{
      if(done)await done()
      $('dialog').close()
    }catch(err){$('error').textContent=err.message}
    finally{
      submitting=false;$('fields').inert=false
      $('confirm').disabled=false
      $('confirm').textContent=action
    }
  }
}
$('dialog').oncancel=e=>{if(submitting)e.preventDefault()}
$('close').onclick=$('cancel').onclick=()=>{if(!submitting)$('dialog').close()}
$('project').onclick=()=>{
  dialog('工程名称','<input id="rename" maxlength="100" required>','确定',()=>{
    const name=$('rename').value.trim()
    if(!name)throw Error('请填写工程名称')
    $('name').textContent=name;dirty=true
  })
  $('rename').value=$('name').textContent
  $('rename').select()
}
$('export').onclick=()=>{
  if(!rows.length)return
  dialog('导出字幕',`
    <label class="option"><input type="radio" name="format" value="srt" checked><strong>SRT</strong>通用字幕 · 剪辑软件</label>
    <label class="option"><input type="radio" name="format" value="ass"><strong>ASS</strong>样式字幕 · 保留逐字高亮</label>
    <label class="option"><input type="radio" name="format" value="vtt"><strong>WebVTT</strong>网页播放器字幕</label>
    <label class="option"><input type="radio" name="format" value="json"><strong>JSON</strong>字幕分段与字词起止时间（秒）</label>
    <p id="detail"></p>
    <p>ASS 会保留高亮颜色与字号。实际显示效果取决于播放器和字体。</p>`,'导出文件',()=>{
      const fmt=document.querySelector('input[name="format"]:checked').value
      const content=fmt==='ass'?ass(rows,duration,{font:+$('font').value,color,karaoke:$('karaoke').checked,
        aspect:media.videoWidth/media.videoHeight||16/9}):serialize(rows,fmt,duration)
      download(new Blob([content],{type:fmt==='json'?'application/json':'text/plain;charset=utf-8'}),fmt)
      toast('已导出 '+fmt.toUpperCase()+' · '+rows.length+' 条字幕')
    })
  const pending=rows.filter(r=>!r.w.length).length
  $('detail').textContent=rows.length+' 条字幕 · '+stamp(duration)+(pending?' · '+pending+' 条未对齐，JSON 仅保留句级时间。':'')
}
async function align(wave,dur){
  const text=$('script').value.trim()
  if(!text) throw Error('请粘贴与录音一致的原稿')
  const opts={text,quality:$('quality').value,language:$('language').value}
  const res=await fetch('/api/align',{method:'POST',body:new Blob([...pack(opts),wave],{type:'application/octet-stream'})})
  const data=await res.json()
  if(!res.ok)throw Error(data.error||'无法对齐')
  return {rows:fromSPX(data,dur),meta:{language:data.language,quality:data.quality,device:data.device}}
}
function alignDialog(importing=false,drop=null){
  let next=drop
  const pick=importing?`<input type="file" id="mediaFile" hidden accept="audio/*,video/*,.spx"><button type="button" id="pick">${icon('file-up')}<span id="picked">选择音视频或 .spx 工程</span></button><p>建议 MP4（H.264 / AAC）、WAV 或 MP3，最多 30 分钟 / 512 MB。</p>`:''
  dialog(importing?'导入媒体或工程':'SPX 智能对齐',pick+`
    <div id="options">
    <div class="line"><label for="script">配音原稿</label><div class="spacer"></div><button type="button" id="loadText" class="tiny">${icon('file-text')}读取 TXT</button>
    <input type="file" id="txt" accept=".txt" hidden></div>
    <textarea id="script" rows="7" maxlength="70000" placeholder="粘贴实际说出的文字，可按行划分字幕。"></textarea>
    <div class="times">
      <label>语言<select id="language"><option value="auto">自动判断</option><option value="zh">普通话</option><option value="en">英语</option><option value="mixed">中英混说</option></select></label>
      <label>对齐模式<select id="quality"><option value="fast">Fast · 快速</option><option value="balanced">Balanced · 均衡</option><option value="pro">Pro · 精细</option></select></label>
    </div>
    <p>${importing?'留空原稿可先导入媒体。':'重新对齐会替换当前时间轴，可用撤销恢复。'}仅在本机处理，首次加载模型需要一些时间。</p></div>
    ${importing&&dirty?'<p>导入将替换当前工程，请先保存未导出的修改。</p>':''}` ,importing?'导入':'开始对齐',async()=>{
      if(importing){
        if(!next)throw Error('请先选择文件')
        if(/\.spx$/i.test(next.name))return unpack(next)
        const d=await prepare(next)
        try{
          const result=$('script').value.trim()?await align(d.wave,d.dur):{rows:[]}
          await mount(d,{...result,name:next.name.replace(/\.[^.]+$/,'')})
          dirty=!!rows.length
          toast(rows.length?'对齐完成 · '+rows.length+' 条字幕':'媒体已导入 · 可点击智能对齐添加原稿')
        }catch(e){URL.revokeObjectURL(d.url);throw e}
      }else{
        const result=await align(pcm,duration)
        const old=snapshot()
        rows=result.rows;meta=result.meta
        $('filter').value=''
        record(old)
        seek(position,true)
        selected=active>=0?active:0
        draw()
        toast('对齐完成 · '+rows.length+' 条字幕 · '+rows.reduce((s,r)=>s+r.w.length,0)+' 个字词')
      }
    })
  if(!importing){
    $('script').value=rows.map(r=>r.t).join('\n')
    $('quality').value=meta.quality||'fast'
  }else{
    const show=()=>{
      if(!next)return
      $('picked').textContent=next.name
      $('options').hidden=/\.spx$/i.test(next.name)
    }
    $('pick').onclick=()=>$('mediaFile').click()
    $('mediaFile').onchange=e=>{next=e.target.files[0];show()}
    show()
  }
  $('loadText').onclick=()=>$('txt').click()
  $('txt').onchange=async e=>{if(e.target.files[0])$('script').value=await e.target.files[0].text()}
}
$('open').onclick=()=>alignDialog(true)
$('align').onclick=()=>alignDialog()
window.ondragover=e=>e.preventDefault()
window.ondrop=e=>{
  e.preventDefault()
  if(e.dataTransfer.files.length&&!$('dialog').open)alignDialog(true,e.dataTransfer.files[0])
}
$('keys').onclick=()=>dialog('键盘快捷键',[
  ['播放 / 暂停','Space'],['上一句 / 下一句','↑  ↓'],['前后移动 40 毫秒','←  →'],['前后移动 1 秒','Shift + ← / →'],
  ['拆分字幕 / 合并下一句','S / J'],['删除所选字幕','Delete'],['搜索字幕','Ctrl F'],['缩放时间轴','Ctrl + 滚轮'],
  ['保存工程','Ctrl S'],['撤销 / 重做','Ctrl Z / Ctrl Shift Z']
].map(([label,key])=>'<div class="line">'+label+'<div class="spacer"></div><kbd>'+key+'</kbd></div>').join(''),'知道了')
window.onkeydown=e=>{
  if($('dialog').open||!ready||dragging)return
  const mod=e.metaKey||e.ctrlKey, k=e.key.toLowerCase()
  if(e.target.matches('textarea,input,select')&&!(mod&&k==='s'))return
  if(mod){
    if(k==='f')$('filter').focus()
    else if(k==='s'){document.activeElement.blur();$('save').click()}
    else if(k==='z')$(e.shiftKey?'redo':'undo').click()
    else if(k==='y')$('redo').click()
    else return
  }else if(k==='arrowleft'||k==='arrowright'){
    pause();seek(position+(k==='arrowleft'?-1:1)*(e.shiftKey?1000:40),true);reveal()
  }else{
    const action={' ':'play',arrowup:'previous',arrowdown:'next',delete:'remove',s:'split',j:'merge',m:'mute','+':'in','-':'out'}[k]
    if(!action)return
    $(action).click()
  }
  e.preventDefault()
}
window.onbeforeunload=e=>{if(dirty){e.preventDefault();e.returnValue=true}}
async function init(){
  const [status,result,blob]=await Promise.all([fetch('/api/status').then(r=>r.json()),fetch('/aurora.json').then(r=>r.json()),fetch('/aurora.mp4').then(r=>r.blob())])
  $('status').textContent=status.ready?'SPX Aligner  ·  '+status.device.toUpperCase()+' 本地运行':'离线编辑 · 模型未配置'
  $('status').classList.toggle('off',!status.ready)
  const data=await prepare(new File([blob],'Aurora.mp4',{type:'video/mp4'}))
  await mount(data,{name:'南极光 · 轨道视角',rows:fromSPX(result,data.dur),selected:1,position:3410,meta:{quality:result.quality}})
  ready=true
}
init().catch(e=>{toast(e.message);$('status').textContent='示例载入失败 · 请在 Chrome 或 Edge 中打开';ready=true})
