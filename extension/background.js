chrome.action.onClicked.addListener(tab => chrome.sidePanel.open({windowId:tab.windowId}))
chrome.runtime.onMessage.addListener((msg,{tab},reply)=>{
  if(msg !== 'open' || !tab) return
  chrome.sidePanel.open({windowId:tab.windowId}).then(()=>reply(true),()=>reply(false))
  return true
})
