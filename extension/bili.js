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
  async function read(url,start,total,signal){
    if(!accepts(url)||!Number.isSafeInteger(start)||start<0||start>=(total??max)||
      (total==null && start!==0)) return {failure:'invalid'}
    const last=Math.min(total??max,start+block)-1
    const res=await fetch(url,{mode:'cors',credentials:'omit',redirect:'error',cache:'no-store',
      headers:{Range:'bytes='+start+'-'+last},signal:AbortSignal.any([signal,AbortSignal.timeout(15000)])})
    const status=res.status
    const mime=res.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    const type=types.has(mime)||['text/html','text/plain','application/json'].includes(mime)?mime:null
    const fail=failure=>({failure,status,type})
    if(status!==206) return fail('status')
    if(res.url!==url || res.redirected || !types.has(type)) return fail('source')
    const range=res.headers.get('content-range')
    if(range===null) return fail('unavailable')
    const match=/^bytes (\d+)-(\d+)\/(\d+)$/i.exec(range)
    if(!match) return fail('malformed')
    const size=Number(match[3]),end=Math.min(size,last+1)
    if(!Number.isSafeInteger(size)||size>max||size<=start||(total!=null&&size!==total)||
      Number(match[1])!==start||Number(match[2])!==end-1) return fail('range')
    const reader=res.body.getReader()
    let raw=''
    for(;;){
      const {done,value}=await reader.read()
      if(done) break
      if(raw.length+value.length>end-start) return fail('length')
      for(let i=0;i<value.length;i+=8192) raw+=String.fromCharCode(...value.subarray(i,i+8192))
    }
    if(raw.length!==end-start) return fail('length')
    return {status,type,size,data:btoa(raw)}
  }
  return {read,accepts}
})()
