// Runs in Chrome's isolated content world, never as a page message handler.
globalThis.biliReader=(()=>{
  const block=512*1024,max=2**34
  const types=new Set(['audio/mp4','video/mp4','application/mp4','application/octet-stream',
    'audio/iso.segment','video/iso.segment'])
  function accepts(url){
    if(typeof url!=='string'||url.length>8192||/[\s\\#]/.test(url)) return false
    try{
      const u=new URL(url)
      return u.href===url && u.protocol==='https:' && !u.port && !u.username && !u.password &&
        /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.bilivideo\.com$/.test(u.hostname) && u.pathname.endsWith('.m4s')
    }catch{return false}
  }
  async function read(url,start,total,signal,state={}){
    if(!accepts(url)||!Number.isSafeInteger(start)||start<0||start>=(total??max)||
      (total==null && start!==0)) return {failure:'invalid'}
    const requested=start
    let last=Math.min(total??max,start+block)-1
    let first=0,prefix=''
    if(state.index){
      const index=state.index
      if(!Number.isFinite(state.duration) || index.size!==total ||
        Math.abs(index.duration-state.duration)>.25) return {failure:'index'}
      if(start<index.init) return {...state.init,data:btoa(index.header.slice(start)),complete:index.checked.size===index.parts.length}
      first=index.parts.findIndex(p=>p.start<=start && p.end>start)
      if(first<0) return {failure:'index'}
      const base=index.parts[first].start
      // Index-aware reads may seek. Verify whole fragments even when the demuxer
      // asks for only the middle of one. Keep the initial partial fragment once.
      if(base===index.tailOffset) prefix=index.tail
      start=base+prefix.length
      let next=first
      while(index.parts[next+1]?.end<=base+block) next++
      last=index.parts[next].end-1
    }
    const timeout=AbortSignal.timeout(15000)
    let res
    try{
      res=await fetch(url,{mode:'cors',credentials:'omit',redirect:'error',cache:'no-store',
        headers:{Range:'bytes='+start+'-'+last},signal:AbortSignal.any([signal,timeout])})
    }catch(error){
      signal.throwIfAborted()
      if(timeout.aborted || error?.name==='TimeoutError') return {failure:'timeout'}
      if(navigator.onLine===false) return {failure:'offline'}
      return {failure:'network'}
    }
    const status=res.status
    const mime=res.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    const type=types.has(mime)||['text/html','text/plain','application/json'].includes(mime)?mime:null
    const fail=failure=>({failure,status,type})
    if(res.type==='opaque' || res.type==='opaqueredirect') return fail('status')
    if([408,502,503,504].includes(status) && res.url===url && !res.redirected &&
      (!mime || types.has(type))) return fail('temporary')
    if(status!==206) return fail('status')
    if(res.url!==url || res.redirected || !types.has(type)) return fail('source')
    const range=res.headers.get('content-range')
    let size=total,end=last+1
    if(range!==null){
      const match=/^bytes (\d+)-(\d+)\/(\d+)$/i.exec(range)
      if(!match) return fail('malformed')
      size=Number(match[3])
      end=Math.min(size,last+1)
      if(!Number.isSafeInteger(size)||size>max||size<=start||(total!=null&&size!==total)||
        Number(match[1])!==start||Number(match[2])!==end-1) return fail('range')
    }else if(!['cors','basic'].includes(res.type) ||
      (!state.index && (total!=null || !Number.isFinite(state.duration)))) return fail('unavailable')
    const reader=res.body.getReader()
    let raw=''
    for(;;){
      let packet
      try{packet=await reader.read()}catch{
        signal.throwIfAborted()
        return fail(timeout.aborted?'timeout':'interrupted')
      }
      const {done,value}=packet
      if(done) break
      if(raw.length+value.length>end-start) return fail('length')
      for(let i=0;i<value.length;i+=8192) raw+=String.fromCharCode(...value.subarray(i,i+8192))
    }
    if(!state.index && range!==null){
      if(raw.length!==end-start) return fail('length')
      return {status,type,size,data:btoa(raw)}
    }
    const audit={stage:'index'}
    try{
      raw=prefix+raw
      const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0))
      const initial=!state.index
      if(initial){
        const index=audioIndex.parse(bytes,state.duration,audit,state.pageDuration)
        // A short initial response is valid only if it contains the complete
        // indexed track, including the final verified mdat, with no extra bytes.
        if(raw.length!==Math.min(index.size,block)) return fail('length')
        index.duration=state.duration
        index.header=raw.slice(0,index.init)
        state.index=index
        state.init={status,type,size:index.size,indexed:true}
      }else if(raw.length-prefix.length!==end-start) return fail('length')
      const index=state.index,base=start-prefix.length
      let limit=initial?index.init:0
      for(let i=first;i<index.parts.length;i++){
        const part=index.parts[i]
        if(part.end>base+bytes.length) break
        audioIndex.verify(bytes.subarray(part.start-base,part.end-base),index,part,audit)
        limit=part.end-base
      }
      if(initial){
        index.tailOffset=limit
        index.tail=raw.slice(limit)
      }else if(limit!==raw.length) return fail('index')
      if(prefix) index.tail=''
      const offset=requested-base
      if(limit<=offset) return fail('index')
      return {status,type,size:index.size,indexed:true,complete:index.checked.size===index.parts.length,
        data:btoa(raw.slice(offset,limit))}
    }catch{return fail(audit.stage)}
  }
  return {read,accepts}
})()
