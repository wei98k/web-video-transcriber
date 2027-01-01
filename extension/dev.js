// No WAR, message handler, DOM commands or network bridge.
const runtime=chrome.runtime
const loaded=runtime.getManifest()
const build=loaded.version_name
const [command,target,challenge]=location.hash.slice(1).split('/')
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
  if(command==='status') return document.title='WVT:'+challenge+':'+build
  if(command!=='reload') return
  const disk=await (await fetch(runtime.getURL('manifest.json'),{cache:'no-store'})).json()
  if(!build || disk.version_name!==target || policy(loaded)!==policy(disk))
    return document.title='WVT:'+challenge+':blocked'
  if(build===target) return document.title='WVT:'+challenge+':current'
  document.title='WVT:'+challenge+':accepted'
  setTimeout(()=>runtime.reload(),500)
}
run().catch(()=>{document.title='Error'})
