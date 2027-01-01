import {clock,format,estimate} from './core.js'
import {preflightIssue,decode,MediaStop,NetworkFallback,mediaDetails} from './media.js'
const $=s=>document.querySelector(s)
const player=$('video'), status=$('[role=status]'), progress=$('progress')
let job
function release(j) {
  j.busy=false
  j.fast=null
  j.controller?.abort()
  j.ack?.()
  j.worker?.terminate()
  j.stream?.getTracks().forEach(t=>t.stop())
  j.ctx?.close()
  j.ctx=null
  $('#finish').hidden=$('#cancel').hidden=true
  $('#start').disabled=$('#pick').disabled=$('#lang').disabled=false
}
function reset(msg='已取消') {
  $('#diagnosis').hidden=true
  $('#diagnosis').textContent=''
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
  if(j.fast) j.port.postMessage({stop:true})
  release(j)
  progress.value=1
  status.textContent=j.rows.length?'完成 100% · '+j.rows.length+' 段 · 点击文字定位':
    '没检测到人声 · 当前语言：'+$('#lang').selectedOptions[0].textContent+
    '，可在「语音语言」切换后重试 · '+(j.diagnostic||'未收到可用声音或字幕')
}
function report(j,ratio){
  if(!Number.isFinite(ratio)||ratio<=0) return
  progress.value=Math.min(.99,ratio)
  const eta=j.live?(1-ratio)*j.duration:(performance.now()-j.started)/1000*(1/ratio-1)
  status.textContent=(j.paused?'已暂停 · ':'')+Math.floor(progress.value*100)+'% · 预计剩余 '+estimate(eta)
}
function showEstimate(j,overlay=false){
  j.paused=true
  j.estimate=' · 需要播放，约等于视频时长 · 预计用时 '+estimate(j.rewind?j.duration:j.duration-j.position)
  $('#source').textContent=(overlay?'平台字幕 · 屏幕文字':'播放器音频 · tinyasr')+j.estimate+(j.hint||'')
}
function realtime(j,overlay=false){
  j.live=true
  j.fast=null
  showEstimate(j,overlay)
  status.textContent='正在准备边播边转…'
  j.port.postMessage({prepare:true,rewind:j.rewind})
}
function diagnose(j,reason,stop=true){
  const info=j.failedMedia??j.lastMedia
  const label=j.failedMedia?'失败请求':j.lastMedia?'最近媒体响应':'请求信息'
  if(stop) reset(reason)
  const el=$('#diagnosis')
  el.textContent=reason+' · '+label+' · '+mediaDetails(info)
  el.hidden=false
}
async function fast(j,w){
  try{
    await decode(j,j.fast,audio=>new Promise((resolve,reject)=>{
      if(!j.busy) return reject(Error())
      j.ack=resolve
      w.postMessage({audio},[audio.buffer])
    }))
    if(j.busy) w.postMessage({finish:true})
  }catch(e){
    if(!j.busy) return
    j.controller.abort()
    if(e instanceof MediaStop) return diagnose(j,e.message)
    if(j.indexed && !(e instanceof NetworkFallback)) return diagnose(j,'索引音轨未完整解码，已停止')
    if(/encrypt|drm|protect/i.test(e.message)) return diagnose(j,'检测到受保护媒体，已停止')
    const reason={range:'不支持分段读取',codec:'音轨或编码不支持',metadata:'媒体索引过大',
      'short read':'分段数据不完整',discontinuity:'音轨不连续或规格不支持',
      rate:'采样率发生变化',incomplete:'音轨末段不完整'}
    const cause=e instanceof NetworkFallback?e.message:
      Object.hasOwn(reason,e.message)?reason[e.message]:'媒体读取或解码失败'
    diagnose(j,'快速模式 · '+cause+'，改为边播边转',false)
    j.worker=null
    w.terminate()
    j.ack=null
    j.pending=0
    j.diagnostic=null
    $('article').replaceChildren()
    j.rows=[]
    progress.value=0
    realtime(j)
  }
}
function engine(j,audio) {
  status.textContent='加载本地模型…'
  const w=j.worker=new Worker('worker.js',{type:'module'})
  const failed=()=>{if(job===j && j.busy && j.worker===w){
    if(j.fast) diagnose(j,'本地识别引擎失败')
    else reset('本地识别引擎失败')
  }}
  w.onerror=failed
  w.onmessage=({data:d})=>{
    if(job!==j || !j.busy || j.worker!==w) return
    if(d.error) return failed()
    if(d.ready){
      j.started=performance.now()
      if(audio) w.postMessage({audio,finish:true},[audio.buffer])
      else if(j.fast){
        status.textContent='读取完整音轨…'
        fast(j,w)
      }
      else {
        status.textContent='正在读取播放器音频…'
        $('#finish').hidden=false
        j.port.postMessage({listen:true})
      }
    }
    if(d.rows) append(j,d.rows)
    if(d.progress) report(j,d.progress)
    if(d.ack){j.ack?.();j.ack=null;j.pending=Math.max(0,(j.pending||0)-1)}
    if(d.diagnostic) j.diagnostic=d.diagnostic
    if(d.done) done(j)
  }
  w.postMessage({lang:$('#lang').value,total:audio?.length||(j.fast?j.duration*16000:0)})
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
    engine(j,speechChannel(data).slice())
  } catch { if(job===j) reset('无法解码，请选择浏览器支持的文件（≤256 MiB）') }
}
function push(j,audio,start){
  j.pending=(j.pending||0)+1
  if(j.pending>80) return reset('识别速度跟不上播放，请稍后重试')
  j.worker.postMessage({audio,start},[audio.buffer])
}
async function capture(j) {
  $('#source').textContent='标签页全部声音'+j.estimate+(j.hint||'')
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
    const node=ctx.createScriptProcessor(4096,2,1)
    src.connect(node).connect(ctx.destination)
    node.onaudioprocess=e=>{
      if(job===j && j.busy && !j.ending && !j.paused) push(j,speechChannel(e.inputBuffer).slice(),j.time)
    }
    stream.getAudioTracks()[0].onended=()=>{if(job===j && j.busy) finish()}
    await ctx.resume()
    if(ctx.state!=='running') throw Error()
    if(job===j && !j.ending) j.port.postMessage({tabReady:true})
  } catch {if(job===j && !j.ending) reset('播放器不可读。请点工具栏扩展图标授权标签页声音，再重新转写。'+(j.hint||''))}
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
  j.rewind=$('#rewind').checked
  j.id=id
  const port=j.port=chrome.tabs.connect(id,{name:'listen',frameId:0})
  port.onDisconnect.addListener(()=>{
    void chrome.runtime.lastError
    if(job===j) reset('请在支持的视频页播放，切换后重新转写。若从首页进入且无按钮，请刷新详情页。')
  })
  port.onMessage.addListener(d=>{
    if(job!==j || !j.busy || j.ending) return
    if(d.error) return reset(d.error)
    if(d.duration){j.duration=d.duration;j.position=d.position??0}
    if(d.realtime){
      if(d.ccOff) j.hint=' · 字幕未开启，可手动打开字幕后重新转写'
      return realtime(j)
    }
    if(d.overlay){
      realtime(j,true)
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
      j.platform=d.platform
      const issue=d.missing==='unavailable'?'未取得当前音轨响应状态':
        d.missing==='path'?'当前音轨路径与分段标识不匹配':
        d.missing==='unused'?'未找到匹配音轨的播放器请求记录':preflightIssue(d.url,j.platform)
      if(issue){
        diagnose(j,'快速模式未发起请求 · '+issue,false)
        return realtime(j)
      }
      j.fast=d.url
      j.controller=new AbortController()
      $('#source').textContent=(j.platform==='bili'?'快速 · 页面分段读取':'快速 · 当前完整音轨')+' · tinyasr'
      engine(j)
    }
    if(d.ready){
      if(Number.isFinite(d.position)){
        j.position=d.position
        showEstimate(j)
      }
      engine(j)
    }
    if(d.manual) status.textContent='取声已就绪，请点击视频播放'
    if(d.time!=null) j.time=d.time
    if(d.paused!=null) j.paused=d.paused
    if(d.time!=null && j.live) report(j,d.time/j.duration)
    if(d.audio) push(j,new Float32Array(d.audio),d.start)
    if(d.fallback) capture(j)
    if(d.finish) finish()
  })
}
const win=await chrome.windows.getCurrent()
chrome.runtime.onMessage.addListener((m,{tab,id,frameId},reply)=>{
  if(m==='start' && id===chrome.runtime.id && frameId===0 && tab?.windowId===win.id && tab.active){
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
