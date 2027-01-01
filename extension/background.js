chrome.action.onClicked.addListener(tab => chrome.sidePanel.open({windowId:tab.windowId}))
if(typeof importScripts==='function' && chrome.runtime.getManifest().version_name) importScripts('dev.worker.js')
// No window messages or page-callable extension API. Treat the result as untrusted.
function playback(){
  const state=window.__INITIAL_STATE__?.videoData
  const info=window.__playinfo__?.data
  const rights=state?.rights
  if(info?.is_drm || info?.drm_type) return {blocked:'drm'}
  if(info?.is_preview) return {blocked:'preview'}
  if(rights?.is_charging_arc) return {blocked:'charging'}
  if(rights?.pay || rights?.arc_pay) return {blocked:'paid'}
  const id=location.pathname.split('/')[2]
  const part=Number(new URL(location.href).searchParams.get('p')||1)
  const cid=state?.pages?.[part-1]?.cid
  if(!Number.isSafeInteger(part) || part<1 ||
      !(typeof cid==='string' || Number.isSafeInteger(cid)) || !/^[1-9][0-9]*$/.test(String(cid)) ||
      !info || (state.bvid!==id && 'av'+state.aid!==id) ||
      (info.cid!=null && info.cid!==cid)) return null
  if(!Array.isArray(info.dash?.audio)) return null
  let matched=false,selected
  const duration=info.timelength/1000
  for(const track of info.dash.audio.slice(0,16)){
    const url=track.baseUrl || track.base_url
    if(typeof url!=='string' || url.length>=8192) continue
    const entry=performance.getEntriesByName(url,'resource').at(-1)
    if(entry && [401,403].includes(entry.responseStatus)) return {blocked:'refused'}
    // Check all current DASH candidates for refusals, but never switch
    // away from the first matching track used by the player.
    if(selected || !new URL(url).pathname.match(/[0-9]+/g)?.includes(String(cid))) continue
    matched=true
    if(!entry) continue
    if(!entry.responseStatus) selected={missing:'unavailable',duration}
    else if(![200,206].includes(entry.responseStatus)) selected={blocked:'resource'}
    else selected={url,duration}
  }
  return selected??{missing:matched?'unused':'path',duration}
}
chrome.runtime.onMessage.addListener((m,s,reply)=>{
  if(m!=='playback' || s.id!==chrome.runtime.id || !s.tab?.active || s.frameId!==0 ||
    !s.documentId || !/^https:\/\/www\.bilibili\.com\/video\/(BV\w+|av\d+)(?:[/?#]|$)/.test(s.url)) return
  chrome.scripting.executeScript({target:{tabId:s.tab.id,documentIds:[s.documentId]},
    world:'MAIN',func:playback}).then(r=>reply(r[0]?.result??null),()=>reply({blocked:'metadata'}))
  return true
})
chrome.runtime.onMessage.addListener((msg,{tab,id,frameId},reply)=>{
  if(msg !== 'open' || id!==chrome.runtime.id || frameId!==0 || !tab?.active) return
  chrome.sidePanel.open({windowId:tab.windowId}).then(()=>reply(true),()=>reply(false))
  return true
})
