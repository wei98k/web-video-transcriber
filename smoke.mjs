import { chromium } from 'playwright'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import {readFile,stat} from 'node:fs/promises'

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
  if(process.argv[4]==='en') await page.selectOption('#lang','en')
  await page.setInputFiles('#file',file)
  await page.click('#cancel')
  assert.equal(await page.innerText('article'),'')
  await page.setInputFiles('#file',file)
  await page.waitForSelector('article button',{timeout:60000})
  await page.waitForSelector('#cancel',{state:'hidden'})
  const lines=await page.locator('article button').evaluateAll(bs=>bs.map(b=>b.lastChild.textContent))
  if(process.argv[4]==='en') assert.match(lines.join(' '),/weather/i)
  await page.locator('article button').last().click()
  assert(await page.locator('video').evaluate(v=>v.currentTime>=0))
  for(const type of ['txt','srt']){
    const event=page.waitForEvent('download')
    await page.click('#'+type)
    const download=await event
    assert.equal(download.suggestedFilename(),'transcript.'+type)
    const path=await download.path()
    const output=await readFile(path,'utf8')
    if(type==='txt') assert.equal(output,lines.join('\n'))
    else{
      const cues=output.split('\n\n')
      assert.equal(cues.length,lines.length)
      const seconds=t=>t.split(/[:,]/).reduce((sum,n,i)=>sum*[1,60,60,1000][i]+Number(n),0)
      let last=-1
      for(const [i,cue] of cues.entries()){
        const [id,time,line,...extra]=cue.split('\n')
        assert.equal(+id,i+1)
        assert.deepEqual(extra,[])
        assert.equal(line,lines[i].trim())
        assert.match(time,/^\d\d:\d\d:\d\d,\d{3} --> \d\d:\d\d:\d\d,\d{3}$/)
        const [start,end]=time.split(' --> ').map(seconds)
        assert(start>=last && end>start)
        last=start
      }
    }
    console.log(type,(await stat(path)).size,'bytes',lines.length,'rows')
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
