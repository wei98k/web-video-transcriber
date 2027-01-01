function current() {
  if (location.hostname==='www.bilibili.com'
    ? !/^\/video\/(BV\w+|av\d+)\/?$/.test(location.pathname)
    : !/^\/video\/\d+\/?$/.test(location.pathname) &&
      !/^\d+$/.test(new URL(location.href).searchParams.get('modal_id'))) return
  return [...document.querySelectorAll('video')].filter(v=>{
    const r=v.getBoundingClientRect()
    return r.width>120 && r.height>80 && r.bottom>0 && r.top<innerHeight &&
      r.left<innerWidth && r.right>0 && v.currentSrc
  }).sort((a,b)=>Number(a.paused)-Number(b.paused)||b.clientWidth-a.clientWidth)[0]
}

const button=document.createElement('button')
button.textContent='转文字'
button.style.cssText='position:fixed;right:22px;bottom:110px;background:#164b40;color:white;border:1px solid #acdace;padding:10px 18px;border-radius:24px;z-index:2147483646;cursor:pointer;font:600 14px sans-serif'
button.hidden=true
document.body.append(button)
setInterval(()=>button.hidden=!current(),500)
button.onclick=async e=>{
  if(!e.isTrusted) return
  const v=current(),url=location.href,src=v?.currentSrc
  if(!v) return
  if(!await chrome.runtime.sendMessage('open')) {
    button.textContent='请点扩展图标'
    return
  }
  for(let i=0;i<20;i++){
    if(url!==location.href || v!==current() || v.currentSrc!==src) return
    try { if(await chrome.runtime.sendMessage('start')) return } catch {}
    await new Promise(r=>setTimeout(r,120))
  }
}

chrome.runtime.onConnect.addListener(async port=>{
  if(port.name!=='listen' || port.sender?.id!==chrome.runtime.id ||
    port.sender.url!==chrome.runtime.getURL('panel.html') || window!==top) return
  const v=current()
  if(!v) return port.disconnect()
  const url=location.href, src=v.currentSrc
  let stream,ctx,timer,overlay,lastLine='',running=true
  let live=false,rewind=false,held=false
  const controller=new AbortController()
  let indexState={}
  let audioUrl,total,pending=false,sequence=0
  const send=d=>{if(running) port.postMessage(d)}
  const blocked=()=>v.mediaKeys || /试看|付费观看|付费解锁|会员专享|大会员观看|登录后观看|登录观看|登录后继续|登录解锁|扫码登录|验证码|安全验证|请完成验证|验证后继续|充电专属|购买本片|购买后观看/.test(document.body.innerText)
  function deny(){
    held=false
    send({error:'检测到访问限制、验证、试看或受保护媒体，已停止'})
    stop()
  }
  v.addEventListener('encrypted',deny)
  function stop(){
    running=false
    indexState=null
    controller.abort()
    audioUrl=null
    v.removeEventListener('encrypted',deny)
    if(held && valid()){held=false;v.play().catch(()=>{})}
    stream?.getTracks().forEach(t=>t.stop())
    stream=null
    ctx?.close()
    ctx=null
    v.removeEventListener('seeking',invalidate)
    v.removeEventListener('ratechange',invalidate)
    v.removeEventListener('ended',finish)
  }
  function invalidate(){
    stop()
    clearInterval(timer)
    port.disconnect()
  }
  function finish(){send({finish:true});stop()}
  port.onDisconnect.addListener(()=>{clearInterval(timer);stop()})
  const valid=()=>url===location.href && current()===v && v.currentSrc===src
  timer=setInterval(()=>{
    if(!valid()) return invalidate()
    if(running && blocked()) return deny()
    if(running && live) send({time:v.currentTime,paused:v.paused})
    if(running && live && overlay && !v.paused){
      const line=overlay()
      if(line && line!==lastLine) send({line,time:v.currentTime})
      lastLine=line
    }
  },200)
  async function play(){
    if(!running || !valid()) return
    if(blocked()) return deny()
    held=false
    v.addEventListener('seeking',invalidate)
    v.addEventListener('ratechange',invalidate)
    v.addEventListener('ended',finish)
    live=true
    send({time:v.currentTime,paused:false})
    try{await v.play()}catch{send({manual:true})}
  }
  async function hold(){
    held ||= !v.paused
    v.pause()
    if(rewind || v.ended) v.currentTime=0
    if(v.seeking) await new Promise(resolve=>v.addEventListener('seeked',resolve,{once:true}))
  }
  port.onMessage.addListener(async m=>{
    if(!valid()) return invalidate()
    if(m.stop) stop()
    if(m.seek!=null && !running) v.currentTime=m.seek
    if(!running) return
    if(blocked()) return deny()
    if(m.range!=null){
      if(!audioUrl || pending || live || controller.signal.aborted ||
        Object.keys(m).length!==2 || m.sequence!==sequence+1 ||
        !Number.isSafeInteger(m.range) || m.range<0 || m.range>=(total??1)) return invalidate()
      pending=true
      sequence++
      let reply
      try{
        indexState.duration=v.duration
        reply=await biliReader.read(audioUrl,m.range,total,controller.signal,indexState)
      }catch{reply={failure:'network'}}
      pending=false
      if(!running || !valid()) return invalidate()
      if(blocked()) return deny()
      if(reply.failure) controller.abort()
      else total=reply.size
      send({block:reply,sequence})
      return
    }
    if(m.prepare){
      indexState=null
      controller.abort()
      audioUrl=null
      rewind=m.rewind===true
      await hold()
      if(!valid()||!running) return
      if(overlay) return play()
      return send({ready:true})
    }
    if(m.tabReady) return play()
    if(m.listen){
      if(v.playbackRate!==1) return send({error:'请用正常速度播放视频后重试'})
      try {
        stream=v.captureStream()
        if(!stream.getAudioTracks().length) throw Error()
        ctx=new AudioContext({sampleRate:16000})
        const node=ctx.createScriptProcessor(4096,2,1)
        ctx.createMediaStreamSource(stream).connect(node).connect(ctx.destination)
        let silent=0, heard=false
        node.onaudioprocess=e=>{
          if(!running || !stream || v.paused || !valid()) return
          const a=speechChannel(e.inputBuffer)
          heard ||= a.some(n=>Math.abs(n)>.0001)
          if(!heard){
            if(++silent>12) return fallback()
            return
          }
          send({audio:Array.from(a),start:Math.max(0,v.currentTime-a.length/16000)})
        }
        await ctx.resume()
        if(ctx?.state!=='running') return fallback()
        await play()
        setTimeout(()=>{if(stream && !v.paused && !silent && !heard) fallback()},4000)
      } catch { fallback() }
    }
  })
  async function fallback(){
    stream?.getTracks().forEach(t=>t.stop())
    stream=null
    ctx?.close()
    ctx=null
    if(!running||!valid()) return
    v.removeEventListener('seeking',invalidate)
    live=false
    await hold()
    send({fallback:true,time:v.currentTime})
  }
  if(blocked()) return deny()
  if(!Number.isFinite(v.duration)||v.duration<=0) return send({error:'请等待普通视频加载完成'})
  const bili=location.hostname==='www.bilibili.com'
  const info=bili?await chrome.runtime.sendMessage('playback').catch(()=>({blocked:true})):null
  if(!running || !valid()) return
  if(blocked() || info?.blocked || (info && Math.abs(info.duration-v.duration)>1)) return deny()
  const track=[...v.textTracks].find(t=>t.mode==='showing' && ['subtitles','captions'].includes(t.kind) && t.cues?.length)
  if(track){
    send({captions:Array.from(track.cues,c=>({start:c.startTime,end:c.endTime,text:c.getCueAsHTML().textContent}))})
    stop()
  } else {
    const player=v.closest('#bilibili-player,.bpx-player-container,xg-player,.xgplayer')
    const line=()=>[...(player?.querySelectorAll('.bpx-player-subtitle-panel-text,.subtitle-item-text,xg-text-track') || [])]
      .filter(el=>el.getClientRects().length && getComputedStyle(el).visibility==='visible')
      .map(el=>el.innerText.trim()).filter(Boolean).join(' ')
    if(line()){
      overlay=line
      send({overlay:true,duration:v.duration,position:v.currentTime})
    } else if(!bili){
      send({prepare:true,platform:'douyin',url:src,duration:v.duration,position:v.currentTime})
    } else {
      const candidate=Number.isFinite(info?.duration)?info.url:null
      if(biliReader.accepts(candidate)){
        if(![200,206].includes(performance.getEntriesByName(candidate,'resource').at(-1)?.responseStatus)) return deny()
        audioUrl=candidate
        indexState.pageDuration=info.duration
      }
      send({prepare:true,platform:'bili',url:candidate,duration:v.duration,position:v.currentTime})
    }
  }
})
