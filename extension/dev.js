// No WAR, message handler, DOM commands or network bridge.
const runtime=chrome.runtime
const loaded=runtime.getManifest()
const build=loaded.version_name
const [command,target,challenge,expectedBoot]=location.hash.slice(1).split('/')
const shape=value=>{
  if(Array.isArray(value)) return value.map(shape)
  if(value && typeof value==='object')
    return Object.fromEntries(Object.keys(value).sort().map(key=>[key,shape(value[key])]))
  return value
}
function policy({version,version_name,...manifest}){
  return JSON.stringify(shape(manifest))
}
async function run(){
  if(top!==window || window.opener || !/^[0-9a-f]{32}$/.test(challenge)) return
  const prefix='WVT:'+challenge+':'
  if(!build) return
  if(command==='status'){
    const state=await runtime.sendMessage('dev-health').catch(()=>null)
    if(state?.build===build && state.boot)
      return document.title=prefix+[build,state.boot,state.event].join(':')
    // The original installation has no worker probe. Allow a normal upgrade only.
    return document.title=prefix+(build==='0.2.0-dev-b15335aa3344e818'?build:'unavailable')
  }
  if(command!=='reload' && command!=='force') return
  if(command==='force'){
    const state=await runtime.sendMessage('dev-health')
    if(!expectedBoot || state?.build!==build || state.boot!==expectedBoot || build!==target)
      return document.title=prefix+'blocked'
  }
  const disk=await (await fetch(runtime.getURL('manifest.json'),{cache:'no-store'})).json()
  if(!build || disk.version_name!==target || policy(loaded)!==policy(disk))
    return document.title='WVT:'+challenge+':blocked'
  if(build===target && command!=='force') return document.title=prefix+'current'
  document.title='WVT:'+challenge+':accepted'
  setTimeout(()=>runtime.reload(),500)
}
run().catch(()=>{document.title='Error'})
