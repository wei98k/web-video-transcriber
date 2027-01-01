import {chromium} from 'playwright'
import {resolve} from 'node:path'
import {readFileSync} from 'node:fs'

import assert from 'node:assert/strict'


const media=readFileSync(process.argv[2])
let fixture=media
const ext=resolve('extension')
const c=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,
  args:['--disable-extensions-except='+ext,'--load-extension='+ext,'--autoplay-policy=no-user-gesture-required',
    '--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking']})

try{
  const sw=c.serviceWorkers()[0]??await c.waitForEvent('serviceworker',{timeout:10000})
  const root=sw.url().split('/background')[0]
  const cases={
    xhs:['www.xiaohongshu.com','/explore/1234567890abcdef12345678','/discovery/item/1234567890abcdef12345679','note-container','video-subtitle'],
    tiktok:['www.tiktok.com','/@sample/video/123456789','/@sample/video/987654321','DivVideoContainer','DivSubtitle'],
    youtube:['www.youtube.com','/watch?v=abcdefghijk','/shorts/xyz12345678','html5-video-player','ytp-caption-segment'],
  }
  const name=process.argv[3]
  const [host,path,next,player,caption]=cases[name]
  const origin='https://'+host
  async function open(){
    const next=c.waitForEvent('page')
    const id=await sw.evaluate(async()=> (await chrome.tabs.create({url:'about:blank'})).id)
    return {id,page:await next}
  }
  const errors=[]
  c.on('page',p=>{
    p.on('pageerror',e=>errors.push(e.message))
    p.on('websocket',()=>errors.push('socket'))
  })
  await c.route('**/*',route=>{
    const r=route.request()
    if(r.url().startsWith(root+'/')) return route.continue()
    if(r.method()==='GET' && r.resourceType()==='document' && new URL(r.url()).hostname===host)
      return route.fulfill({contentType:'text/html; charset=utf-8',body:
        '<div class="'+player+'"><video width="600" height="340" src="/fixture.mp4"></video>'+
        '<div class="'+caption+'">sample caption</div><div role="alert"></div></div>'})
    if(r.method()==='GET' && r.resourceType()==='media' &&
      [origin+'/fixture.mp4',origin+':8443/fixture.mp4'].includes(r.url()))
      return route.fulfill({contentType:'video/mp4',body:fixture})
    errors.push(r.resourceType())
    return route.abort()
  })
  const panel=await open(),p=panel.page
  await p.goto(root+'/panel.html')
  await p.selectOption('#lang','en')
  const tab=await open(),v=tab.page
  const click=id=>p.locator('#'+id).evaluate(b=>b.click())
  const start=()=>click('start')
  const status=s=>p.locator('[role=status]').filter({hasText:s}).waitFor({timeout:15000})
  const empty=async()=>assert.equal(await p.innerText('article'),'')
  async function load(path){
    await v.goto(origin+path)
    await v.waitForSelector('button',{timeout:4000})
    await v.waitForFunction(()=>document.querySelector('video').readyState>=2)
  }
  async function exports(expected){
    const lines=await p.locator('article button').evaluateAll(rows=>rows.map(b=>b.lastChild.textContent))
    assert.match(lines.join(' '),expected)
    for(const type of ['txt','srt']){
      const event=p.waitForEvent('download')
      await click(type)
      const file=await event
      const raw=readFileSync(await file.path(),'utf8')
      if(type==='txt') assert.equal(raw,lines.join('\n'))
      else {
        const blocks=raw.split('\n\n')
        assert.equal(blocks.length,lines.length)
        let last=''
        blocks.forEach((block,i)=>{
          const [index,time,text]=block.split('\n')
          assert.equal(index,String(i+1))
          assert.equal(text,lines[i])
          assert.match(time,/^\d\d:\d\d:\d\d,\d{3} --> \d\d:\d\d:\d\d,\d{3}$/)
          const [a,b]=time.split(' --> ')
          assert(a>=last && b>a)
          last=a
        })
      }
      console.log(name,type,lines.length,Buffer.byteLength(raw))
    }
  }
  await v.goto(origin+'/')
  await v.evaluate(url=>history.pushState({},'',url),path)
  await start()
  await status('刷新详情页')
  await v.goto(origin+':8443'+path)
  await v.waitForTimeout(650)
  assert.equal(await v.locator('button:visible').count(),0)
  if(name==='youtube') await load('/watch?list=fixture&v=abcdefghijk')
  await load(path)
  if(name==='xhs'){
    await v.locator('video').evaluate(el=>{el.srcObject=new MediaStream()})
    await v.waitForFunction(()=>!document.querySelector('video').currentSrc)
    await start()
    await status('流式播放器')
    await load(path)
    await v.locator('.note-container').evaluate(el=>el.className='note-item')
    await v.waitForSelector('button',{state:'hidden',timeout:2000})
    await v.locator('.note-item').evaluate(el=>el.className='note-container')
    await v.waitForSelector('button',{timeout:2000})
  }
  await v.evaluate(()=>{
    const track=document.querySelector('video').addTextTrack('captions')
    track.mode='showing'
    track.addCue(new VTTCue(.5,2,'native track'))
  })
  await v.click('button')
  await status('完成 100%')
  assert.match(await p.innerText('#source'),/当前显示轨道/)
  await exports(/native track/)
  await v.evaluate(url=>history.pushState({},'',url),next)
  await status('切换后')
  await empty()
  await load(next)
  for(const [text,result] of [['Sign in to continue','登录'],['captcha','验证'],['age-restricted','年龄'],
    ['会员专享','会员'],['付费观看','付费'],['DRM','DRM'],['直播中','直播']]){
    await v.locator('[role=alert]').evaluate((el,t)=>el.textContent=t,text)
    await start()
    await status(result)
    await empty()
  }
  await v.locator('[role=alert]').evaluate(el=>el.textContent='')
  await start()
  await p.waitForSelector('article button',{timeout:4000})
  assert.match(await p.innerText('#source'),/屏幕文字/)
  await v.evaluate(()=>{
    const old=document.querySelector('video')
    const replacement=old.cloneNode()
    old.hidden=true
    old.after(replacement)
  })
  await status('切换后')
  await empty()
  await load(next)
  await start()
  await p.waitForSelector('article button',{timeout:4000})
  await v.evaluate(()=>document.querySelector('video').dispatchEvent(new Event('encrypted')))
  await status('加密')
  await empty()
  fixture=readFileSync(process.argv[4])
  await load(path)
  await v.locator('.'+caption).evaluate(el=>el.remove())
  if(name==='youtube') await v.locator('.html5-video-player').evaluate(el=>{
    el.insertAdjacentHTML('beforeend','<div class="ytp-subtitles-button" aria-pressed="false"></div>')
  })
  if(name==='tiktok'){
    await v.evaluate(async()=>{
      const video=document.querySelector('video')
      const section=document.createElement('section')
      section.dataset.e2e='feed-video'
      video.before(section)
      section.append(video)
      video.style.opacity='0'
      await video.play()
    })
    await v.waitForSelector('button',{state:'hidden',timeout:2000})
    await v.evaluate(()=>{
      const video=document.querySelector('video')
      const canvas=document.createElement('canvas')
      canvas.style.cssText='position:absolute;top:8px;left:8px;width:600px;height:340px'
      video.after(canvas)
    })
    await v.waitForSelector('button',{timeout:2000})
  }
  await start()
  await click('cancel')
  await status('已取消')
  await start()
  await status('加载本地模型')
  await p.waitForSelector('article button',{timeout:55000})
  assert.equal(await p.locator('#cancel').isVisible(),true)
  assert.match(await p.innerText('#source'),/播放器音频/)
  if(name==='youtube') assert.match(await p.innerText('#source'),/字幕未开启/)
  console.log(name,'live ASR rows before switch',await p.locator('article button').count())
  await v.evaluate(url=>history.replaceState({},'',url),next)
  await status('切换后')
  await empty()
  fixture=name==='youtube'?readFileSync(process.argv[5]):media
  await load(next)
  await v.locator('.'+caption).evaluate(el=>el.remove())
  if(name==='youtube'){
    await start()
    await status('授权标签页声音')
    await p.evaluate(()=>{
      chrome.tabCapture.getMediaStreamId=()=>new Promise((_,reject)=>window.rejectOld=reject)
    })
    await start()
    await p.waitForFunction(()=>!!window.rejectOld)
    await v.evaluate(url=>history.pushState({},'',url),path)
    await status('切换后')
    await empty()
    // Simulate only browser capture APIs; Web Audio, model and downloads are real.
    await p.evaluate(async bytes=>{
      const ctx=new AudioContext()
      const buffer=await ctx.decodeAudioData(Uint8Array.from(bytes).buffer)
      chrome.tabCapture.getMediaStreamId=async()=>'fixture'
      navigator.mediaDevices.getUserMedia=async()=>{
        const out=ctx.createMediaStreamDestination(),src=ctx.createBufferSource()
        src.buffer=buffer
        src.connect(out)
        src.start(ctx.currentTime+.1)
        return out.stream
      }
    },Array.from(media))
  }
  await start()
  if(name==='youtube'){
    await status('加载本地模型')
    await p.evaluate(()=>window.rejectOld(Error()))
  }
  await p.locator('[role=status]').filter({hasText:'完成 100%'}).waitFor({timeout:45000})
  assert.match(await p.innerText('#source'),name==='youtube'?/标签页全部声音/:/播放器音频/)
  await exports(/weather|park|window|book/i)
  await v.evaluate(()=>document.querySelector('video').load())
  await status('切换后')
  await empty()
  assert.deepEqual(errors,[])
}finally{
  await c.close()
  assert.equal(c.pages().length,0)
  console.log('closed')
}
