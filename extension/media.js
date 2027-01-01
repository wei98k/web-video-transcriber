import {Input,CustomSource,MP4,WEBM,AudioBufferSink} from './media-lib.js'

export function allowed(url,platform){
  return preflightIssue(url,platform)===''
}
// Return fixed labels only. Never echo a rejected host, path or signed source.
export function preflightIssue(url,platform){
  if(!url) return '未取得当前音轨地址'
  const invalid='媒体地址格式不支持'
  if(typeof url!=='string'||url.length>8192||/[\s\\#]/.test(url)) return invalid
  try{
    const u=new URL(url)
    if(u.protocol==='blob:') return '播放器使用临时 blob 地址'
    if(u.href!==url || u.protocol!=='https:' || u.username || u.password) return invalid
    if(u.port) return '媒体端口不在允许范围'
    const bili=platform==='bili'
    const hostAllowed=bili ? /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.bilivideo\.com$/.test(u.hostname)
      : platform==='douyin' && /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.douyinvod\.com$/.test(u.hostname)
    if(!hostAllowed) return '媒体域名不在允许范围'
    const pathAllowed=bili ? /\.m4s$/.test(u.pathname) : u.pathname.includes('/video/')
    return pathAllowed?'':'媒体路径不在允许范围'
  }catch{return invalid}
}
export class MediaStop extends Error {
  constructor(reason){super('快速模式 · '+reason+'，已停止')}
}
export class NetworkFallback extends Error {}
function temporary(status){
  return [408,502,503,504].includes(status)
}
const knownTypes=new Set(['audio/mp4','video/mp4','application/mp4','application/octet-stream',
  'audio/webm','video/webm','audio/mpeg','audio/aac','audio/ogg','video/ogg','text/html',
  'application/json','text/plain','video/iso.segment','audio/iso.segment'])
const missing='未取得'
function pageBlock(j,start){
  if(!j.port) throw new MediaStop('页面读取通道不可用')
  const signal=j.controller.signal
  const sequence=j.sequence=(j.sequence??0)+1
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(cancel,20000)
    function clear(){
      clearTimeout(timer)
      signal.removeEventListener('abort',cancel)
      j.port.onMessage.removeListener(receive)
    }
    function cancel(){
      clear()
      reject(new MediaStop('页面读取中断或超时'))
    }
    function receive(message){
      if(!message?.block) return
      clear()
      if(message.sequence!==sequence || Object.keys(message).length!==2) return cancel()
      resolve(message.block)
    }
    if(signal.aborted) return cancel()
    j.port.onMessage.addListener(receive)
    signal.addEventListener('abort',cancel,{once:true})
    try{j.port.postMessage({range:start,sequence})}catch{cancel()}
  })
}
export function mediaDetails(info){
  return '域名：'+(info?.host??missing)+' · 端口：'+(info?.port??missing)+
    ' · HTTP 状态码：'+(info?.status??missing)+' · 媒体类型：'+(info?.type??missing)
}
function source(url,j){
  let size,recent
  let serial=Promise.resolve(),failure
  // decode() already checked the original HTTPS URL. Never retain its path in diagnostics.
  const {hostname,port}=new URL(url)
  const chunk=512*1024
  async function load(start){
    // CustomSource may issue overlapping reads. Keep only one port request in flight.
    const result=serial.then(()=>{
      if(failure) throw failure
      return loadOne(start)
    })
    serial=result.then(()=>{},error=>{failure=error})
    return result
  }
  async function loadOne(start){
    j.controller.signal.throwIfAborted()
    const info={host:hostname,port:port||'443'}
    try{
      const result=await request(start,info)
      j.lastMedia=info
      return result
    }catch(error){
      j.failedMedia??=info
      throw error
    }
  }
  async function request(start,info){
    const last=Math.min(start+chunk,size??Infinity)-1
    if(j.platform==='bili'){
      const msg=await pageBlock(j,start)
      if(Number.isInteger(msg.status)&&msg.status>=100&&msg.status<=599) info.status=msg.status
      if(knownTypes.has(msg.type)) info.type=msg.type
      if(msg.failure){
        if(msg.failure==='network' && msg.status==null)
          throw new NetworkFallback('页面读取失败（网络、跨域或重定向）')
        if(msg.status==null || msg.status===206){
          if(msg.failure==='timeout') throw new NetworkFallback('音轨读取超时')
          if(msg.failure==='offline') throw new NetworkFallback('浏览器处于离线状态')
          if(msg.failure==='interrupted' && msg.status===206) throw new NetworkFallback('音轨响应传输中断')
        }
        if(msg.failure==='temporary' && temporary(msg.status)) throw new NetworkFallback('媒体服务暂时不可用（HTTP '+msg.status+'）')
        if([401,403].includes(msg.status)) throw new MediaStop('媒体请求被拒绝（HTTP '+msg.status+'）')
        const reasons={status:'页面请求未获有效分段响应',source:'媒体来源或类型不符',
          range:'返回的分段范围或总长度不符',
          unavailable:'未取得分段范围（服务器未提供或跨域不可见）',
          index:'分段范围不可见且 MP4 索引或音频片段未通过校验',
          initLayout:'MP4 初始化布局未通过校验（ftyp/moov/sidx）',
          initTrack:'MP4 音轨或数据引用未通过校验',
          initTable:'MP4 初始化样本表未通过校验',
          initCodec:'MP4 音频编码配置未通过校验',
          sidxTrack:'sidx 版本、音轨或时间基未通过校验',
          sidxOffset:'sidx 起始时间或偏移未通过校验',
          sidxEntries:'sidx 分段数量、大小或时长未通过校验',
          sidxDuration:'sidx 总时长与播放器未通过一致性校验',
          fragmentLayout:'音频片段边界或 moof/mdat 布局未通过校验',
          fragmentSequence:'音频片段结构或序号未通过校验（mfhd）',
          fragmentTrack:'音频片段轨道结构未通过校验（traf）',
          fragmentTime:'音频片段解码时间未通过校验（tfdt）',
          fragmentHeader:'音频片段轨道头未通过校验（tfhd）',
          fragmentRun:'音频样本偏移或列表未通过校验（trun）',
          fragmentTotals:'音频片段样本表长度、总时长或载荷大小未通过校验',
          malformed:'返回的分段范围格式无效',
          length:'分段大小不符'}
        throw new MediaStop(Object.hasOwn(reasons,msg.failure)?reasons[msg.failure]:'页面请求无效')
      }
      const length=Math.min(msg.size-start,chunk)
      const indexed=msg.indexed===true
      if(msg.status!==206 || !info.type || /^(text\/|application\/json)/.test(info.type) ||
        Object.keys(msg).length!==(indexed?6:4) || !Number.isSafeInteger(msg.size) || msg.size>2**34 ||
        msg.size<=start || (size!=null && msg.size!==size) || typeof msg.data!=='string' ||
        (size!=null && indexed!==j.indexed) || (indexed && typeof msg.complete!=='boolean') ||
        msg.data.length>4*Math.ceil(length/3)) throw new MediaStop('页面分段信息无效')
      j.indexed=indexed
      j.indexComplete=msg.complete
      let raw
      try{raw=atob(msg.data)}catch{throw new MediaStop('页面分段编码无效')}
      if(!raw.length || raw.length>length || (!indexed && raw.length!==length)) throw new MediaStop('页面分段长度无效')
      const bytes=new Uint8Array(raw.length)
      for(let i=0;i<raw.length;i++) bytes[i]=raw.charCodeAt(i)
      if(protectedBox(bytes)) throw new MediaStop('检测到受保护媒体')
      size=msg.size
      recent={offset:start,block:bytes}
      return recent
    }
    const timeout=AbortSignal.timeout(15000)
    const res=await fetch(url,{signal:AbortSignal.any([j.controller.signal,timeout]),
      headers:{Range:'bytes='+start+'-'+last},redirect:'error',credentials:'omit',
      cache:'no-store',referrerPolicy:'no-referrer'}).catch(error=>{
        j.controller.signal.throwIfAborted()
        if(timeout.aborted || error?.name==='TimeoutError') throw new NetworkFallback('音轨读取超时')
        if(navigator.onLine===false) throw new NetworkFallback('浏览器处于离线状态')
        // Fetch does not distinguish a forbidden redirect from a network failure.
        throw new NetworkFallback('媒体读取失败（网络、跨域或重定向）')
      })
    if(Number.isInteger(res.status) && res.status>=100 && res.status<=599) info.status=res.status
    const mime=res.headers.get('content-type')?.split(';',1)[0].trim().toLowerCase()
    if(knownTypes.has(mime)) info.type=mime
    if(temporary(res.status) && res.url===url && !res.redirected && (!mime ||
      (knownTypes.has(mime) && /^(audio\/|video\/|application\/(mp4|octet-stream)$)/.test(mime))))
      throw new NetworkFallback('媒体服务暂时不可用（HTTP '+res.status+'）')
    if(res.status===200 && /^(audio|video)\//i.test(mime)) throw Error('range')
    if(res.status!==206) throw new MediaStop('媒体请求未获有效分段响应（HTTP '+(info.status??missing)+'）')
    if(res.url!==url || res.redirected) throw new MediaStop('媒体地址发生变化')
    if(!/^(?:audio|video)\/[a-z0-9.+_-]+$/.test(mime) &&
        mime!=='application/mp4' && mime!=='application/octet-stream')
      throw new MediaStop('响应不是支持的媒体类型')
    const match=/^bytes (\d+)-(\d+)\/(\d+)$/i.exec(res.headers.get('content-range'))
    size??=Number(match?.[3])
    const length=Math.min(size-start,chunk)
    if(!match||!Number.isSafeInteger(size)||size>2**34||size<=start||+match[1]!==start||
      +match[2]!==start+length-1||+match[3]!==size) throw new MediaStop('媒体分段范围不一致')
    const bytes=new Uint8Array(length),reader=res.body.getReader()
    let pos=0
    while(true){
      const {value,done}=await reader.read().catch(()=>{
        j.controller.signal.throwIfAborted()
        throw new NetworkFallback(timeout.aborted?'音轨读取超时':'音轨响应传输中断')
      })
      if(done) break
      bytes.set(value,pos)
      pos+=value.length
    }
    if(pos!==length) throw Error('short read')
    if(protectedBox(bytes)) throw new MediaStop('检测到受保护媒体')
    recent={offset:start,block:bytes}
    return recent
  }
  return new CustomSource({
    maxCacheSize:1024*1024,
    async getSize(){await load(0);return size},
    async read(start,end){
      if(end-start>16*1024*1024) throw Error('metadata')
      const bytes=new Uint8Array(end-start)
      for(let p=start;p<end;){
        const {offset,block}=p>=recent.offset && p<recent.offset+recent.block.length
          ? recent : await load(p)
        const part=block.subarray(p-offset,end-offset)
        bytes.set(part,p-start)
        p+=part.length
      }
      if(protectedBox(bytes)) throw new MediaStop('检测到受保护媒体')
      return bytes
    }
  })
}

// Common ISO BMFF encryption signals, including in initialization segments.
export function protectedBox(bytes){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  for(let i=4;i<=bytes.length-4;i++){
    if(![101,112,116,115].includes(bytes[i])) continue
    const size=view.getUint32(i-4)
    if(size<8 || size>16777216) continue
    switch(view.getUint32(i)){
      case 0x656e6361: // enca
      case 0x656e6376: // encv
      case 0x70737368: // pssh
      case 0x74656e63: // tenc
      case 0x73656e63: return true // senc
    }
  }
  return false
}

export async function decode(j,url,send){
  if(!allowed(url,j.platform)) throw Error('unsupported')
  const input=new Input({formats:[MP4,WEBM],source:source(url,j)})
  try{
    const track=await input.getPrimaryAudioTrack()
    if(!track || !await track.canDecode()) throw Error('codec')
    const duration=await track.computeDuration()
    if(!Number.isFinite(duration)||Math.abs(duration-j.duration)>1) throw new MediaStop('音轨时长与当前视频不符')
    let rate,chunk,used=0,time=0
    async function flush(){
      const ctx=new OfflineAudioContext(1,Math.round(used*16000/rate),16000)
      const node=ctx.createBufferSource()
      node.buffer=ctx.createBuffer(1,used,rate)
      node.buffer.copyToChannel(chunk.subarray(0,used),0)
      node.connect(ctx.destination)
      node.start()
      await send((await ctx.startRendering()).getChannelData(0).slice())
      used=0
    }
    for await(const {buffer,timestamp,duration} of new AudioBufferSink(track).buffers()){
      j.controller.signal.throwIfAborted()
      if(Math.abs(timestamp-time)>.25 || buffer.numberOfChannels>2 || buffer.sampleRate>96000)
        throw Error('discontinuity')
      time=timestamp+duration
      rate??=buffer.sampleRate
      if(rate!==buffer.sampleRate) throw Error('rate')
      chunk??=new Float32Array(5*rate)
      const a=speechChannel(buffer)
      for(let i=0;i<a.length;){
        const n=Math.min(chunk.length-used,a.length-i)
        chunk.set(a.subarray(i,i+n),used)
        used+=n
        i+=n
        if(used===chunk.length) await flush()
      }
    }
    if(Math.abs(duration-time)>.25) throw Error('incomplete')
    if(j.indexed && !j.indexComplete) throw new MediaStop('未验证所有索引片段')
    if(used) await flush()
  }finally{input.dispose()}
}
