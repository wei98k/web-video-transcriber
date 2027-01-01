import assert from 'node:assert/strict'

// Do not persist raw protocol events. Retain only counters by target and origin.
export async function audit(context,panel,page,root){
  const totals={},unexpected=[],enabled=new Set()
  const allowed=new Set([root,'https://mock.douyinvod.com','https://mock.bilivideo.com',
    'https://www.bilibili.com','https://www.douyin.com'])
  function monitor(type){
    const pending=new Map()
    return (method,d)=>{
      if(method==='Network.webSocketCreated') unexpected.push(type+':socket')
      if(method==='Network.requestWillBeSent'){
        const u=new URL(d.request.url)
        const origin=u.protocol+'//'+u.hostname
        if(u.pathname==='/other') unexpected.push('redirect followed')
        if((!allowed.has(origin)&&u.protocol!=='data:')||d.request.method!=='GET'||d.request.hasPostData)
          unexpected.push(type+':'+u.hostname)
        const key=type+' '+(origin===root?'package':origin)
        const item=totals[key]??={requests:0,bytes:0}
        item.requests++
        pending.set(d.requestId,item)
      }
      if(method==='Network.loadingFinished'){
        const item=pending.get(d.requestId)
        if(item) item.bytes+=d.encodedDataLength
        pending.delete(d.requestId)
      }
    }
  }
  for(const [type,p] of [['panel',panel],['page',page]]){
    const session=await context.newCDPSession(p)
    const emit=monitor(type)
    for(const event of ['Network.requestWillBeSent','Network.loadingFinished','Network.webSocketCreated'])
      session.on(event,d=>emit(event,d))
    await session.send('Network.enable')
    if(type!=='panel') continue
    const children=new Map()
    session.on('Target.receivedMessageFromTarget',({sessionId,message})=>{
      const {method,params,id,error}=JSON.parse(message)
      const child=children.get(sessionId)
      if(child && id===1 && !error) enabled.add(child.type)
      if(method) child?.emit(method,params)
    })
    session.on('Target.attachedToTarget',async({sessionId,targetInfo,waitingForDebugger})=>{
      children.set(sessionId,{type:targetInfo.type,emit:monitor(targetInfo.type)})
      const send=(id,method)=>session.send('Target.sendMessageToTarget',{
        sessionId,message:JSON.stringify({id,method})})
      try{
        await send(1,'Network.enable')
        if(waitingForDebugger) await send(2,'Runtime.runIfWaitingForDebugger')
      }catch{unexpected.push('monitor interrupted')}
    })
    const {targetInfos}=await session.send('Target.getTargets')
    const sw=targetInfos.find(t=>t.type==='service_worker'&&t.url===root+'/background.js')
    assert(sw)
    await session.send('Target.attachToTarget',{targetId:sw.targetId,flatten:false})
    await session.send('Target.setAutoAttach',{autoAttach:true,waitForDebuggerOnStart:true,
      flatten:false,filter:[{type:'worker'}]})
  }
  return ()=>{
    console.log('Network',totals)
    assert(enabled.has('service_worker') && enabled.has('worker'))
    assert(Object.keys(totals).some(k=>k.startsWith('worker ')))
    assert.deepEqual(unexpected,[])
  }
}
