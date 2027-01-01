import {Input,CustomSource,MP4,WEBM,AudioBufferSink} from './media-lib.js'

export function allowed(url,platform){
  if(typeof url!=='string'||url.length>8192||/[\s\\#]/.test(url)) return false
  try{
    const u=new URL(url)
    return u.href===url && u.protocol==='https:' && !u.port && !u.username && !u.password &&
      (platform==='bili' ? /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.bilivideo\.com$/.test(u.hostname) &&
        /\.m4s$/.test(u.pathname) :
        platform==='douyin' && /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.douyinvod\.com$/.test(u.hostname) &&
        u.pathname.includes('/video/'))
  }catch{return false}
}
export const restricted='访问限制、重定向或媒体来源无法确认，已停止'
function source(url,j){
  let size,recent
  const chunk=512*1024
  async function load(start){
    const last=Math.min(start+chunk,size??Infinity)-1
    const res=await fetch(url,{signal:AbortSignal.any([j.controller.signal,AbortSignal.timeout(15000)]),
      headers:{Range:'bytes='+start+'-'+last},redirect:'error',credentials:'omit',
      cache:'no-store',referrerPolicy:'no-referrer'}).catch(()=>{
        // Fetch does not distinguish a forbidden redirect from a network failure.
        throw Error(restricted)
      })
    if(res.status===200 && /^(audio|video)\//i.test(res.headers.get('content-type'))) throw Error('range')
    if(res.status!==206 || res.url!==url || res.redirected ||
        !/^(audio\/|video\/|application\/octet-stream)/i.test(res.headers.get('content-type'))) throw Error(restricted)
    const match=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(res.headers.get('content-range'))
    size??=Number(match?.[3])
    const length=Math.min(size-start,chunk)
    if(!match||!Number.isSafeInteger(size)||size>2**34||size<=start||+match[1]!==start||
      +match[2]!==start+length-1||+match[3]!==size) throw Error(restricted)
    const bytes=new Uint8Array(length),reader=res.body.getReader()
    let pos=0
    while(true){
      const {value,done}=await reader.read()
      if(done) break
      bytes.set(value,pos)
      pos+=value.length
    }
    if(pos!==length) throw Error('short read')
    if(protectedBox(bytes)) throw Error(restricted)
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
      if(protectedBox(bytes)) throw Error(restricted)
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
    if(!Number.isFinite(duration)||Math.abs(duration-j.duration)>1) throw Error(restricted)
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
    if(used) await flush()
  }finally{input.dispose()}
}
