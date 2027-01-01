function canvasPlayback(v,r,heldVideo){
  if(location.hostname!=='www.tiktok.com' || getComputedStyle(v).opacity!=='0' ||
    (v.paused && v!==heldVideo) || !Number.isFinite(v.duration)) return false
  const feed=v.closest('section[data-e2e="feed-video"]')
  if(!feed || feed.querySelectorAll('video').length!==1 || !visible(feed)) return false
  return [...feed.querySelectorAll('canvas')].some(canvas=>{
    const box=canvas.getBoundingClientRect()
    return visible(canvas) && ['left','top','width','height'].every(k=>Math.abs(r[k]-box[k])<=3)
  })
}
function current(heldVideo) {
  if(!videoPage()) return
  return [...document.querySelectorAll('video')].filter(v=>{
    if(site?.detail && (!v.closest(site.detail) || v.closest('.feeds-container,.recommend-list,.note-item'))) return false
    const r=v.getBoundingClientRect()
    return r.width>120 && r.height>80 && r.bottom>0 && r.top<innerHeight &&
      r.left<innerWidth && r.right>0 && v.currentSrc && (!site || visible(v) || canvasPlayback(v,r,heldVideo))
  }).sort((a,b)=>(site && visibleArea(b)-visibleArea(a)) ||
    Number(a.paused)-Number(b.paused)||b.clientWidth-a.clientWidth)[0]
}

const playerSelector=site?.player??'#bilibili-player,.bpx-player-container,xg-player,.xgplayer'
const playerFor=v=>v.closest(playerSelector)??(site?v.parentElement:null)
const verifyModal='.geetest_panel,.geetest_box,.captcha-verify-container,#captcha_container'+
  (site?',#captcha-verify-container,[data-e2e="captcha"]':'')
const loginModal='.bili-mini-login,.login-modal,.login-dialog,.login-panel-popover,.login-pannel-popover,[data-e2e="login-modal"]'+
  (site?',.login-container,.login-modal-wrapper,.login-modal-container':'')
const modalSelector=[verifyModal,loginModal,'.bili-mini-mask','dialog[open]','[role="dialog"]',
  '[role="alertdialog"]','[aria-modal="true"]',
  ...(site?['[data-e2e="login-container"]','[data-e2e="video-unavailable"]','[data-e2e="age-gate"]']:[])].join(',')
const playerLayer=['[role="alert"]','[role="status"]','[class*="mask"]','[class*="overlay"]',
  '[class*="toast"]','[class*="prompt"]','[class*="dialog"]','[class*="tip"]','[class*="trial"]',
  '[class*="preview"]','[class*="paywall"]','.bpx-player-ending-wrap','.bpx-player-error-wrap','xg-error'].join(',')
const unrelated=['[class*="comment"]','[class*="danmu"]','[class*="danmaku"]','[class*="subtitle"]',
  '[class*="recommend"]','[class*="video-desc"]','[class*="caption"]','#comment','#v_desc','bili-comments','xg-text-track'].join(',')
const reasons={
  live:'暂不支持直播',age:'检测到年龄限制',ad:'请等待广告结束',
  drm:'播放信息标记为 DRM',encrypted:'检测到加密媒体',preview:'播放信息标记为试看',
  paid:'播放信息标记为付费',charging:'播放信息标记为充电专属',
  login:'检测到登录弹层',verify:'检测到安全验证弹层',trial:'播放器显示试看提示',
  purchase:'播放器显示付费观看提示',member:'播放器显示会员观看限制',support:'播放器显示充电专属提示',
  metadata:'无法核实当前播放信息',duration:'播放信息与播放器时长不符',
  refused:'当前音轨请求被拒绝（401 或 403）',
  resource:'当前音轨响应状态异常（非 200 或 206）'
}
function visible(el){
  if(!el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})) return false
  const r=el.getBoundingClientRect()
  return r.width>0 && r.height>0 && r.right>0 && r.bottom>0 && r.left<innerWidth && r.top<innerHeight
}
function layerReason(layer,inPlayer){
  if(layer.closest(unrelated) || !visible(layer)) return
  if(layer.matches(verifyModal)) return 'verify'
  if(layer.matches(loginModal)) return 'login'
  if(site && layer.matches('[data-e2e="age-gate"]')) return 'age'
  if(site && layer.matches('[data-e2e="login-container"]')) return 'login'
  // Inspect only visible prompt text, including labels split across spans.
  const nodes=document.createTreeWalker(layer,NodeFilter.SHOW_TEXT)
  let label=''
  while(nodes.nextNode()){
    const el=nodes.currentNode.parentElement
    if(!el.closest(unrelated) && visible(el)) label+=nodes.currentNode.data.trim()
  }
  if(site){
    if(/captcha|verify.*human|not a bot|security check|验证身份/i.test(label)) return 'verify'
    if(/age.restricted|confirm.*age|over 18|18 years|18\+|年龄限制|年齡限制|年满18/i.test(label)) return 'age'
    if(/sign\s*in|log\s*in|登入|登录/i.test(label)) return 'login'
    if(/members?[- ]only|subscribers?[- ]only|join this channel|会员|會員|订阅后/i.test(label)) return 'member'
    if(/purchase|rent or buy|buy or rent|paid content|付费|付費|购买/i.test(label)) return 'purchase'
    if(/DRM|encrypted|加密/i.test(label)) return 'drm'
    if(/live stream|直播中/i.test(label)) return 'live'
    if(/试看|preview only/i.test(label)) return 'trial'
  }
  if(/验证码|安全验证|请完成验证|验证后继续|滑动验证|人机验证/.test(label)) return 'verify'
  if(/登录后观看|登录观看|登录后继续|登录解锁|扫码登录|请先登录|请登录|密码登录|账号登录/.test(label)) return 'login'
  if(!inPlayer) return
  if(/试看/.test(label)) return 'trial'
  if(/充电专属/.test(label)) return 'support'
  if(/会员专享|大会员观看/.test(label)) return 'member'
  if(/付费观看|付费解锁|购买本片|购买后观看/.test(label)) return 'purchase'
}
function restriction(v){
  if(v.mediaKeys || protectedMedia.has(v)) return 'encrypted'
  const player=(site?.detail && v.closest(site.detail)) || playerFor(v)
  if(site){
    if(v.duration===Infinity || player?.matches(site.live) ||
      [...player?.querySelectorAll(site.live)??[]].some(visible)) return 'live'
    if(player?.matches('.ad-showing')) return 'ad'
    for(const layer of document.querySelectorAll('ytd-player-error-message-renderer,.ytp-error,.ytp-offline-slate,.ytp-paid-content-overlay,[id*="captcha"],iframe[src*="captcha"]')){
      if(!visible(layer)) continue
      if(layer.matches('[id*="captcha"],iframe')) return 'verify'
      const reason=layerReason(layer,true)
      if(reason) return reason
    }
  }
  for(const layer of document.querySelectorAll(modalSelector)){
    const reason=layerReason(layer,player?.contains(layer))
    if(reason) return reason
  }
  for(const layer of player?.querySelectorAll(playerLayer)??[]){
    const reason=layerReason(layer,true)
    if(reason) return reason
  }
}

const protectedMedia=new WeakSet()
if(site) document.addEventListener('encrypted',e=>protectedMedia.add(e.target),true)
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
  if(!v && site?.detail && videoPage() && [...document.querySelectorAll('video')].some(el=>
    el.closest(site.detail) && visible(el) && el.srcObject instanceof MediaStream && !el.currentSrc)){
    port.postMessage({error:'当前视频笔记为流式播放器，无法确认非直播，暂不支持'})
    return
  }
  if(!v) return port.disconnect()
  const url=location.href, src=v.currentSrc
  let stream,ctx,timer,overlay,lastLine='',running=true
  let live=false,rewind=false,held=false,previous=0
  const controller=new AbortController()
  let indexState={}
  let audioUrl,total,pending=false,sequence=0
  const send=d=>{if(running) port.postMessage(d)}
  function deny(reason){
    held=false
    send({error:(Object.hasOwn(reasons,reason)?reasons[reason]:reasons.metadata)+'，已停止'})
    stop()
  }
  function blocked(){
    const reason=restriction(v)
    if(!reason) return false
    deny(reason)
    return true
  }
  const encrypted=()=>deny('encrypted')
  v.addEventListener('encrypted',encrypted)
  function stop(){
    running=false
    indexState=null
    controller.abort()
    audioUrl=null
    v.removeEventListener('encrypted',encrypted)
    if(held && valid()){held=false;v.play().catch(()=>{})}
    stream?.getTracks().forEach(t=>t.stop())
    stream=null
    ctx?.close()
    ctx=null
    v.removeEventListener('seeking',onSeek)
    v.removeEventListener('ratechange',invalidate)
    v.removeEventListener('ended',finish)
  }
  function invalidate(){
    lifetime.abort()
    stop()
    clearInterval(timer)
    port.disconnect()
  }
  function finish(){send({finish:true});stop()}
  const lifetime=new AbortController()
  port.onDisconnect.addListener(()=>{lifetime.abort();clearInterval(timer);stop()})
  const valid=()=>url===location.href && current(v)===v && v.currentSrc===src
  if(site){
    const options={signal:lifetime.signal}
    v.addEventListener('emptied',invalidate,options)
    navigation.addEventListener('currententrychange',()=>{if(!valid()) invalidate()},options)
    window.addEventListener('pagehide',invalidate,options)
  }
  timer=setInterval(()=>{
    if(!valid()) return invalidate()
    if(running && blocked()) return
    if(site && running && live){
      if(previous>v.duration-.6 && v.currentTime<previous-.2) return finish()
      previous=v.currentTime
    }
    if(running && live) send({time:v.currentTime,paused:v.paused})
    if(running && live && overlay && !v.paused){
      const line=overlay()
      if(line && line!==lastLine) send({line,time:v.currentTime})
      lastLine=line
    }
  },200)
  async function play(){
    if(!running || !valid()) return
    if(blocked()) return
    held=false
    previous=v.currentTime
    v.addEventListener('seeking',onSeek)
    v.addEventListener('ratechange',invalidate)
    v.addEventListener('ended',finish)
    live=true
    send({time:v.currentTime,paused:false})
    try{await v.play()}catch{send({manual:true})}
  }
  function onSeek(){
    if(site && v.loop && previous>v.duration-.6 && v.currentTime<.3 && valid()) return finish()
    invalidate()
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
    if(blocked()) return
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
      }catch{reply={failure:'invalid'}}
      pending=false
      if(!running || !valid()) return invalidate()
      if(blocked()) return
      if(reply.failure) controller.abort()
      else total=reply.size
      send({block:reply,sequence})
      return
    }
    if(m.prepare){
      // A gate can appear while fast mode is decoding. Recheck before playing.
      if(bili){
        const latest=await chrome.runtime.sendMessage('playback').catch(()=>({blocked:'metadata'}))
        if(!running || !valid() || blocked()) return
        if(latest?.blocked) return deny(latest.blocked)
        if((info && !latest) || (latest && !Number.isFinite(latest.duration))) return deny('metadata')
        if(latest && Math.abs(latest.duration-v.duration)>1) return deny('duration')
        if(audioUrl){
          if(latest?.url!==audioUrl && latest?.missing!=='unavailable') return deny('metadata')
          const status=performance.getEntriesByName(audioUrl,'resource').at(-1)?.responseStatus
          if([401,403].includes(status)) return deny('refused')
        }
      }
      indexState=null
      controller.abort()
      audioUrl=null
      rewind=m.rewind===true
      await hold()
      if(!valid()||!running) return
      if(overlay) return play()
      return send({ready:true,position:v.currentTime})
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
    v.removeEventListener('seeking',onSeek)
    live=false
    await hold()
    if(running && valid() && !blocked()) send({fallback:true,time:v.currentTime})
  }
  if(blocked()) return
  if(!Number.isFinite(v.duration)||v.duration<=0) return send({error:'请等待普通视频加载完成'})
  const bili=location.hostname==='www.bilibili.com'
  const info=bili?await chrome.runtime.sendMessage('playback').catch(()=>({blocked:'metadata'})):null
  if(!running || !valid()) return
  if(blocked()) return
  if(info?.blocked) return deny(info.blocked)
  if(info && !Number.isFinite(info.duration)) return deny('metadata')
  if(info && Math.abs(info.duration-v.duration)>1) return deny('duration')
  const track=[...v.textTracks].find(t=>t.mode==='showing' && ['subtitles','captions'].includes(t.kind) && t.cues?.length)
  if(track){
    send({captions:Array.from(track.cues,c=>({start:c.startTime,end:c.endTime,text:c.getCueAsHTML().textContent}))})
    stop()
  } else {
    const player=playerFor(v)
    const line=()=>[...(player?.querySelectorAll(site?.captions??'.bpx-player-subtitle-panel-text,.subtitle-item-text,xg-text-track') || [])]
      .filter(el=>site?visible(el):el.getClientRects().length && getComputedStyle(el).visibility==='visible')
      .map(el=>el.innerText.trim()).filter(Boolean).join(' ')
    if(line()){
      overlay=line
      send({overlay:true,duration:v.duration,position:v.currentTime})
    } else if(site){
      const cc=player?.querySelector('.ytp-subtitles-button[aria-pressed="false"]:not([disabled])')
      send({realtime:true,duration:v.duration,position:v.currentTime,ccOff:!!cc})
    } else if(!bili){
      send({prepare:true,platform:'douyin',url:src,duration:v.duration,position:v.currentTime})
    } else {
      const candidate=Number.isFinite(info?.duration)?info.url:null
      if(biliReader.accepts(candidate)){
        const status=performance.getEntriesByName(candidate,'resource').at(-1)?.responseStatus
        if([401,403].includes(status)) return deny('refused')
        if(!status) return send({prepare:true,platform:'bili',missing:'unavailable',duration:v.duration,position:v.currentTime})
        if(![200,206].includes(status)) return deny('resource')
        audioUrl=candidate
        indexState.pageDuration=info.duration
      }
      send({prepare:true,platform:'bili',url:candidate,missing:info?.missing,duration:v.duration,position:v.currentTime})
    }
  }
})
