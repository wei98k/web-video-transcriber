import { chromium } from 'playwright'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const file=process.argv[2]
assert(file,'Provide a short Mandarin speech file')
const ext=resolve(process.argv[3] || 'extension')
const context=await chromium.launchPersistentContext('',{
  channel:'chromium',headless:true,
  args:['--disable-extensions-except='+ext,'--load-extension='+ext]
})
try {
  const sw=context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker',{timeout:10000})
  const external=[]
  context.on('request',r=>{
    if(/^https?:/.test(r.url())) external.push(new URL(r.url()).origin)
  })
  context.on('websocket',()=>external.push('socket'))
  const opened=context.waitForEvent('page')
  const tabId=await sw.evaluate(async()=>(
    await chrome.tabs.create({url:chrome.runtime.getURL('panel.html')})
  ).id)
  const page=await opened
  page.on('websocket',()=>external.push('socket'))
  await page.waitForSelector('#pick')
  await context.setOffline(true)
  await page.setInputFiles('#file',file)
  await page.click('#cancel')
  assert.equal(await page.innerText('article'),'')
  await page.setInputFiles('#file',file)
  await page.waitForSelector('article button',{timeout:60000})
  await page.waitForSelector('#cancel',{state:'hidden'})
  await page.locator('article button').last().click()
  assert(await page.locator('video').evaluate(v=>v.currentTime>=0))
  for(const type of ['txt','srt']){
    const event=page.waitForEvent('download')
    await page.click('#'+type)
    assert.equal((await event).suggestedFilename(),'transcript.'+type)
  }
  await page.reload()
  await page.waitForSelector('#pick')
  assert.equal(await page.innerText('article'),'')
  assert.deepEqual(external,[])
  await sw.evaluate(id=>chrome.tabs.remove(id),tabId)
} finally {
  await context.close()
  assert.equal(context.pages().length,0)
}
