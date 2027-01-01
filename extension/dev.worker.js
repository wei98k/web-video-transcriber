{
  const boot=crypto.randomUUID()
  let event='wake'
  chrome.runtime.onInstalled.addListener(({reason})=>{event=reason})
  chrome.runtime.onMessage.addListener((message,sender,reply)=>{
    if(message!=='dev-health' || sender.id!==chrome.runtime.id || sender.frameId!==0 ||
      sender.url?.split('#')[0]!==chrome.runtime.getURL('dev.html')) return
    reply({boot,event,build:chrome.runtime.getManifest().version_name})
  })
}
