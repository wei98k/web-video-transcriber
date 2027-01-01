function current() {
  if (!/^\/video\//.test(location.pathname) &&
      !(location.hostname==='www.douyin.com' && new URL(location.href).searchParams.has('modal_id'))) return
  return [...document.querySelectorAll('video')].filter(v=>{
    const r=v.getBoundingClientRect()
    return r.width>120 && r.height>80 && r.bottom>0 && r.top<innerHeight &&
      r.left<innerWidth && r.right>0 && v.currentSrc && !v.mediaKeys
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
  if(!await chrome.runtime.sendMessage('open')) {
    button.textContent='请点扩展图标'
    return
  }
  for(let i=0;i<20;i++){
    try { if(await chrome.runtime.sendMessage('start')) return } catch {}
    await new Promise(r=>setTimeout(r,120))
  }
}

chrome.runtime.onConnect.addListener(port=>{
  if(port.name!=='listen') return
  const v=current()
  if(!v) return port.disconnect()
  const url=location.href, src=v.currentSrc
  let stream,ctx,timer,overlay,lastLine='',running=true
  const send=d=>port.postMessage(d)
  function stop(){
    running=false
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
  function finish(){stop();send({finish:true})}
  port.onDisconnect.addListener(()=>{clearInterval(timer);stop()})
  const valid=()=>url===location.href && current()===v && v.currentSrc===src
  timer=setInterval(()=>{
    if(!valid()) return invalidate()
    if(running) send({time:v.currentTime,paused:v.paused})
    if(running && overlay && !v.paused){
      const line=overlay()
      if(line && line!==lastLine) send({line,time:v.currentTime})
      lastLine=line
    }
  },200)
  port.onMessage.addListener(m=>{
    if(!valid()) return invalidate()
    if(m.stop) stop()
    if(m.seek!=null && !running) v.currentTime=m.seek
    if(m.listen){
      if(v.paused || v.playbackRate!==1) return send({error:'请用正常速度播放视频后重试'})
      v.addEventListener('seeking',invalidate)
      v.addEventListener('ratechange',invalidate)
      v.addEventListener('ended',finish)
      try {
        stream=v.captureStream()
        if(!stream.getAudioTracks().length) throw Error()
        ctx=new AudioContext({sampleRate:16000})
        const node=ctx.createScriptProcessor(4096,1,1)
        ctx.createMediaStreamSource(stream).connect(node).connect(ctx.destination)
        let silent=0, heard=false
        node.onaudioprocess=e=>{
          if(!running || !stream || v.paused || !valid()) return
          const a=e.inputBuffer.getChannelData(0)
          heard ||= a.some(n=>Math.abs(n)>.0001)
          if(!heard && ++silent>12) return fallback()
          send({audio:Array.from(a),start:Math.max(0,v.currentTime-a.length/16000)})
        }
        ctx.resume().then(()=>{if(ctx?.state!=='running') fallback()})
        setTimeout(()=>{if(stream && !silent && !heard) fallback()},4000)
      } catch { fallback() }
    }
  })
  function fallback(){
    stream?.getTracks().forEach(t=>t.stop())
    stream=null
    ctx?.close()
    ctx=null
    if(running) send({fallback:true,time:v.currentTime})
  }
  const track=[...v.textTracks].find(t=>t.mode==='showing' && ['subtitles','captions'].includes(t.kind) && t.cues?.length)
  if(track){
    stop()
    send({captions:Array.from(track.cues,c=>({start:c.startTime,end:c.endTime,text:c.getCueAsHTML().textContent}))})
  } else {
    const player=v.closest('#bilibili-player,.bpx-player-container,xg-player,.xgplayer')
    const line=()=>[...(player?.querySelectorAll('.bpx-player-subtitle-panel-text,.subtitle-item-text,xg-text-track') || [])]
      .filter(el=>el.getClientRects().length && getComputedStyle(el).visibility==='visible')
      .map(el=>el.innerText.trim()).filter(Boolean).join(' ')
    if(line() && !v.paused){
      overlay=line
      v.addEventListener('seeking',invalidate)
      v.addEventListener('ended',finish)
      send({overlay:true})
    } else send({prepare:true})
  }
})
