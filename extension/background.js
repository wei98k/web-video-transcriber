chrome.action.onClicked.addListener(tab => chrome.sidePanel.open({windowId:tab.windowId}))
// No window messages or page-callable extension API. Treat the result as untrusted.
function playback(){
  const state=window.__INITIAL_STATE__?.videoData
  const info=window.__playinfo__?.data
  const rights=state?.rights
  if(info?.is_preview || info?.is_drm || info?.drm_type || rights?.pay || rights?.is_charging_arc || rights?.arc_pay)
    return {blocked:true}
  const id=location.pathname.split('/')[2]
  const part=Number(new URL(location.href).searchParams.get('p')||1)
  const cid=state?.pages?.[part-1]?.cid
  if(!cid || !info || (state.bvid!==id && 'av'+state.aid!==id) ||
      (info.cid!=null && info.cid!==cid)) return null
  if(!Array.isArray(info.dash?.audio)) return null
  for(const track of info.dash.audio.slice(0,16)){
    const url=track.baseUrl || track.base_url
    if(typeof url!=='string' || url.length>=8192 || !new URL(url).pathname.includes('/'+cid+'-')) continue
    const entry=performance.getEntriesByName(url,'resource').at(-1)
    if(!entry) continue
    if(![200,206].includes(entry.responseStatus)) return {blocked:true}
    return {url,duration:info.timelength/1000}
  }
  return null
}
chrome.runtime.onMessage.addListener((m,s,reply)=>{
  if(m!=='playback' || s.id!==chrome.runtime.id || !s.tab?.active || s.frameId!==0 ||
    !s.documentId || !/^https:\/\/www\.bilibili\.com\/video\/(BV\w+|av\d+)(?:[/?#]|$)/.test(s.url)) return
  chrome.scripting.executeScript({target:{tabId:s.tab.id,documentIds:[s.documentId]},
    world:'MAIN',func:playback}).then(r=>reply(r[0]?.result??null),()=>reply({blocked:true}))
  return true
})
chrome.runtime.onMessage.addListener((msg,{tab,id,frameId},reply)=>{
  if(msg !== 'open' || id!==chrome.runtime.id || frameId!==0 || !tab?.active) return
  chrome.sidePanel.open({windowId:tab.windowId}).then(()=>reply(true),()=>reply(false))
  return true
})
