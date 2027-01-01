import {clock,format} from './core.js'
const $=s=>document.querySelector(s)
const player=$('video'), status=$('[role=status]'), progress=$('progress')
let job
function release(j) {
  j.busy=false
  j.worker?.terminate()
  j.stream?.getTracks().forEach(t=>t.stop())
  j.ctx?.close()
  j.ctx=null
  $('#finish').hidden=$('#cancel').hidden=true
  $('#start').disabled=$('#pick').disabled=$('#lang').disabled=false
}
function reset(msg='已取消') {
  const old=job
  job=null
  if(old){
    release(old)
    old.port?.disconnect()
    if(old.url){
      player.pause()
      player.removeAttribute('src')
      player.load()
      URL.revokeObjectURL(old.url)
      player.hidden=true
    }
  }
  $('article').replaceChildren()
  $('#source').textContent='仅处理有权使用的公开视频'
  progress.value=0
  status.textContent=msg
}
function begin(source) {
  reset('准备中…')
  $('#source').textContent=source
  progress.removeAttribute('value')
  $('#cancel').hidden=false
  $('#start').disabled=$('#pick').disabled=$('#lang').disabled=true
  return job={rows:[],busy:true}
}
function append(j,rows) {
  for(const row of rows){
    const b=document.createElement('button'), t=document.createElement('time')
    t.textContent=clock(row.start)
    b.append(t,row.text)
    b.onclick=()=>{
      if(j.busy){status.textContent='请先结束转写再跳转';return}
      if(j.port) j.port.postMessage({seek:row.start})
      else player.currentTime=row.start
    }
    $('article').append(b)
    j.rows.push(row)
  }
}
function done(j) {
  release(j)
  progress.value=1
  status.textContent=j.rows.length?'完成 · '+j.rows.length+' 段 · 点击文字定位':'未识别到语音'
}
function engine(j,audio) {
  status.textContent='加载本地模型…'
  const w=j.worker=new Worker('worker.js',{type:'module'})
  w.onerror=()=>{if(job===j) reset('识别引擎加载失败')}
  w.onmessage=({data:d})=>{
    if(job!==j || !j.busy) return
    if(d.error) return reset(d.error)
    if(d.ready){
      if(audio) w.postMessage({audio,finish:true},[audio.buffer])
      else {
        status.textContent='正在读取播放器音频…'
        $('#finish').hidden=false
        j.port.postMessage({listen:true})
      }
    }
    if(d.rows) append(j,d.rows)
    if(d.progress){
      progress.value=d.progress
      status.textContent='识别中 '+Math.floor(d.progress*100)+'%'
    }
    if(d.seconds) status.textContent='实时转写 · '+clock(d.seconds)
    if(d.done) done(j)
  }
  w.postMessage({lang:$('#lang').value,total:audio?.length})
}
async function local(file) {
  const j=begin('本地文件 · tinyasr')
  try {
    if(file.size>256*1024*1024) throw Error()
    player.src=j.url=URL.createObjectURL(file)
    player.hidden=false
    status.textContent='解码音频…'
    const buf=await file.arrayBuffer()
    if(job!==j) return
    const data=await new OfflineAudioContext(1,1,16000).decodeAudioData(buf)
    if(job!==j) return
    const mix=new OfflineAudioContext(1,data.length,16000)
    const src=mix.createBufferSource()
    src.buffer=data
    src.connect(mix.destination)
    src.start()
    const mono=await mix.startRendering()
    if(job===j) engine(j,mono.getChannelData(0).slice())
  } catch { if(job===j) reset('无法解码，请选择浏览器支持的文件（≤256 MiB）') }
}
async function capture(j) {
  $('#source').textContent='标签页全部声音 · tinyasr'
  try {
    const id=await chrome.tabCapture.getMediaStreamId({targetTabId:j.id})
    if(job!==j || j.ending) return
    const stream=await navigator.mediaDevices.getUserMedia({audio:{mandatory:{
      chromeMediaSource:'tab',chromeMediaSourceId:id
    }},video:false})
    if(job!==j || j.ending) return stream.getTracks().forEach(t=>t.stop())
    j.stream=stream
    const ctx=j.ctx=new AudioContext({sampleRate:16000})
    const src=ctx.createMediaStreamSource(stream)
    src.connect(ctx.destination)
    const node=ctx.createScriptProcessor(4096,1,1)
    src.connect(node).connect(ctx.destination)
    node.onaudioprocess=e=>{
      if(job===j && j.busy && !j.ending && !j.paused) j.worker.postMessage({audio:e.inputBuffer.getChannelData(0),start:j.time})
    }
    stream.getAudioTracks()[0].onended=()=>{if(job===j && j.busy) finish()}
    await ctx.resume()
    if(ctx.state!=='running') throw Error()
  } catch {if(job===j) reset('播放器不可读。请点工具栏扩展图标授权标签页声音，再重新转写。')}
}
function finish(){
  if(!job?.busy || job.ending) return
  job.ending=true
  job.port.postMessage({stop:true})
  if(!job.worker) return done(job)
  job.worker.postMessage({finish:true})
  $('#finish').hidden=true
  status.textContent='整理文字…'
}
function web(id){
  const j=begin('检查显示中的字幕…')
  j.id=id
  const port=j.port=chrome.tabs.connect(id,{name:'listen'})
  port.onDisconnect.addListener(()=>{
    void chrome.runtime.lastError
    if(job===j) reset('请在 B 站或抖音视频页播放，切换后重新转写。')
  })
  port.onMessage.addListener(d=>{
    if(job!==j || !j.busy || j.ending) return
    if(d.error) return reset(d.error)
    if(d.overlay){
      $('#source').textContent='平台字幕 · 屏幕文字'
      status.textContent='正在记录可见字幕…'
      $('#finish').hidden=false
    }
    if(d.line){
      const prev=j.rows.at(-1)
      if(prev) prev.end=Math.min(prev.end,d.time)
      append(j,[{start:d.time,end:d.time+3,text:d.line}])
    }
    if(d.captions){
      $('#source').textContent='平台字幕 · 当前显示轨道'
      append(j,d.captions)
      done(j)
    }
    if(d.prepare){
      $('#source').textContent='播放器音频 · tinyasr'
      engine(j)
    }
    if(d.time!=null) j.time=d.time
    if(d.paused!=null) j.paused=d.paused
    if(d.audio) j.worker.postMessage({audio:new Float32Array(d.audio),start:d.start})
    if(d.fallback) capture(j)
    if(d.finish) finish()
  })
}
const win=await chrome.windows.getCurrent()
chrome.runtime.onMessage.addListener((m,{tab},reply)=>{
  if(m==='start' && tab?.windowId===win.id && tab.active){
    reply(true)
    if(!job?.busy) web(tab.id)
  }
})
chrome.tabs.onActivated.addListener(({tabId,windowId})=>{
  if(job?.id && windowId===win.id && tabId!==job.id) reset('已切换标签页')
})
$('#start').onclick=async()=>web((await chrome.tabs.query({active:true,currentWindow:true}))[0].id)
$('#pick').onclick=()=>$('#file').click()
$('#file').onchange=e=>{
  if(e.target.files.length) local(e.target.files[0])
  e.target.value=''
}
$('#cancel').onclick=()=>reset()
$('#finish').onclick=finish
for(const type of ['copy','txt','srt']) $('#'+type).onclick=async()=>{
  if(!job?.rows.length) return
  const text=format(job.rows,type==='srt')
  if(type==='copy'){
    try {await navigator.clipboard.writeText(text);status.textContent='已复制全文'}
    catch {status.textContent='复制失败，请导出 TXT'}
    return
  }
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}))
  a.download='transcript.'+type
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
