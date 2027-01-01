import {chromium} from 'playwright'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'

// Isolated local experiment only. Never set a website player's speed.
const ext=resolve('extension')
const c=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,
  args:['--disable-extensions-except='+ext,'--load-extension='+ext,
    '--autoplay-policy=no-user-gesture-required','--host-resolver-rules=MAP * ~NOTFOUND']})
try{
  const sw=c.serviceWorkers()[0]??await c.waitForEvent('serviceworker')
  const opened=c.waitForEvent('page')
  const id=await sw.evaluate(async()=> (await chrome.tabs.create({url:chrome.runtime.getURL('panel.html')})).id)
  const page=await opened
  await page.waitForSelector('#pick')
  await c.setOffline(true)
  await page.setInputFiles('#file',process.argv[3])
  await page.waitForFunction(()=>document.querySelector('[role=status]').textContent.includes('没检测到人声'))
  assert.match(await page.innerText('[role=status]'),/简体中文.*语音语言.*切换/)
  assert(await page.locator('#lang').isEnabled())
  assert.equal(await page.innerText('article'),'')
  console.log(await page.innerText('[role=status]'))
  const input=readFileSync(process.argv[2]).toString('base64')
  for(const rate of [1,2]){
    const result=await page.evaluate(async({rate,input})=>{
      const video=document.createElement('video')
      const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(input),c=>c.charCodeAt(0))],{type:'video/mp4'}))
      video.src=url
      await new Promise(resolve=>video.onloadedmetadata=resolve)
      video.playbackRate=rate
      const stream=video.captureStream()
      const ctx=new AudioContext({sampleRate:16000})
      const node=ctx.createScriptProcessor(4096,2,1)
      ctx.createMediaStreamSource(stream).connect(node).connect(ctx.destination)
      const worker=new Worker('worker.js',{type:'module'})
      const words=[]
      const times=await new Promise((resolve,reject)=>{
        let start,end
        const timeout=setTimeout(()=>reject(Error('experiment timeout')),60000)
        worker.onmessage=({data})=>{
          if(data.ready){
            node.onaudioprocess=e=>{if(!video.paused) worker.postMessage({audio:speechChannel(e.inputBuffer).slice()})}
            video.onended=()=>{end=performance.now();worker.postMessage({finish:true})}
            start=performance.now()
            video.play().catch(reject)
          }
          if(data.error) reject(Error('ASR failed'))
          if(data.rows) words.push(...data.rows.map(r=>r.text))
          if(data.done){
            clearTimeout(timeout)
            resolve({playMs:Math.round(end-start),totalMs:Math.round(performance.now()-start)})
          }
        }
        worker.postMessage({lang:'en'})
      })
      worker.terminate()
      stream.getTracks().forEach(t=>t.stop())
      await ctx.close()
      URL.revokeObjectURL(url)
      return {...times,text:words.join(' ')}
    },{rate,input})
    console.log(rate,result)
  }
  await sw.evaluate(tabId=>chrome.tabs.remove(tabId),id)
}finally{
  await c.close()
  assert.equal(c.pages().length,0)
}
