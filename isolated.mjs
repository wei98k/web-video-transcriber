import {chromium} from 'playwright'
import {resolve} from 'node:path'
import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {audit} from './audit.mjs'

const media=readFileSync(process.argv[2])
const ext=resolve('extension')
const c=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,
  args:['--disable-extensions-except='+ext,'--load-extension='+ext,'--autoplay-policy=no-user-gesture-required',
    '--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking']})
let timer
try{
  const sw=c.serviceWorkers()[0]??await c.waitForEvent('serviceworker',{timeout:10000})
  const root=sw.url().split('/background')[0]
  const indexed=process.argv[3]==='indexed'
  const bili=indexed || process.argv[3]==='bili'
  const target=bili?'https://www.bilibili.com/video/BV1mock/':'https://www.douyin.com/video/123456789'
  const asset=bili?'https://mock.bilivideo.com/audio/123-1.m4s':'https://mock.douyinvod.com/video/test.mp4'
  const unsupportedPath='https://mock.douyinvod.com/rejected-file.mp4'
  let mode=indexed?'opaque':'normal'
  const unexpected=[]
  const counts={}
  c.on('request',r=>{
    const u=r.url()
    if(!u.startsWith(root+'/') && !u.startsWith('blob:') &&
        (![target,asset,unsupportedPath].includes(u)||r.method()!=='GET'||
          (u===unsupportedPath && r.resourceType()!=='media')))
      unexpected.push(new URL(u).hostname)
  })
  c.on('page',p=>{
    p.on('websocket',()=>unexpected.push('socket'))
    p.on('pageerror',e=>console.error(e.message))
  })
  await c.route('**/*',async route=>{
    const r=route.request()
    if(r.url().startsWith(root+'/')) return route.continue()
    if(r.url()===target) return route.fulfill({contentType:'text/html',
      body:'<video crossorigin="anonymous" width="600" height="360" controls src="'+asset+'"></video>'})
    if(r.url()!==asset && r.url()!==unsupportedPath) return route.abort()
    if(r.resourceType()==='fetch'&&mode==='refused')
      return route.fulfill({status:403,contentType:'text/html; charset=utf-8',body:'private-fixture'})
    if(r.resourceType()==='fetch'&&mode==='redirect')
      return route.fulfill({status:302,headers:{location:'https://mock.bilivideo.com/other'}})
    if(r.resourceType()==='fetch'&&mode==='unsupported')
      return route.fulfill({status:200,contentType:'video/mp4',body:media})
    const [,a,b]=/^bytes=(\d+)-(\d*)$/.exec(await r.headerValue('range')||'bytes=0-')
    const last=Math.min(media.length-1,b?+b:Infinity)
    const body=media.subarray(+a,last+1)
    const key=r.resourceType()
    counts[key]??={requests:0,bytes:0}
    counts[key].requests++
    counts[key].bytes+=body.length
    const dash=bili && r.resourceType()==='fetch'
    if(dash && mode==='corrupt' && +a>0){
      const bad=Buffer.from(body)
      const marker=bad.indexOf('mfhd')
      assert(marker>=0)
      bad[marker+11]^=1
      return route.fulfill({status:206,contentType:'application/octet-stream',body:bad,
        headers:{'Access-Control-Allow-Origin':'*'}})
    }
    return route.fulfill({status:206,contentType:dash?'application/mp4; codecs=opus':'video/mp4',body,headers:{
      'Access-Control-Allow-Origin':'*','Timing-Allow-Origin':'*','Access-Control-Expose-Headers':['opaque','corrupt'].includes(mode)?'':'Content-Range',
      'Accept-Ranges':'bytes','Content-Range':(dash?'Bytes ':'bytes ')+a+'-'+last+'/'+media.length}})
  })
  async function open(){
    const next=c.waitForEvent('page')
    const id=await sw.evaluate(async()=> (await chrome.tabs.create({url:'about:blank'})).id)
    return {id,page:await next}
  }
  const panel=await open(),p=panel.page
  await p.goto(root+'/panel.html')
  await p.selectOption('#lang','en')
  const tab=await open(),v=tab.page
  const check=await audit(c,p,v,root)
  await v.goto(target)
  await v.waitForSelector('button')
  if(bili) await v.evaluate(async()=>{
    const video=document.querySelector('video')
    await (await fetch(video.currentSrc,{headers:{Range:'bytes=0-0'}})).arrayBuffer()
    await new Promise(resolve=>setTimeout(resolve,100))
    window.__INITIAL_STATE__={videoData:{bvid:'BV1mock',pages:[{cid:123}]}}
    window.__playinfo__={data:{dash:{audio:[{baseUrl:video.currentSrc}]},timelength:video.duration*1000}}
  })
  // Descendants of this dedicated Node runner only. No process names or arguments.
  function rss(){
    const rows=execFileSync('ps',['-axo','pid=,ppid=,rss='],{encoding:'utf8'}).trim()
      .split('\n').map(s=>s.trim().split(/\s+/).map(Number))
    const sum=pid=>rows.reduce((n,[id,parent,k])=>parent===pid?n+k+sum(id):n,0)
    const children=rows.filter(([,ppid])=>ppid===process.pid)
    const psPid=Math.max(...children.map(([pid])=>pid))
    return Math.round((sum(process.pid)-children.find(([pid])=>pid===psPid)[2])/1024)
  }
  const start=Date.now(),base=rss()
  let peak=base,n=0
  timer=setInterval(async()=>{
    const current=rss()
    peak=Math.max(peak,current)
    if(++n%20===0) console.log(n,current,await p.innerText('[role=status]'))
  },500)
  await p.locator('#start').evaluate(b=>b.click())
  await p.waitForTimeout(1800)
  console.log('initial',base,await p.innerText('#source'),await p.innerText('[role=status]'),counts)
  assert.match(await p.innerText('#source'),/快速/)
  await p.waitForSelector('#cancel',{state:'hidden',timeout:1200000})
  clearInterval(timer)
  const text=await p.innerText('article')
  console.log({ms:Date.now()-start,base,peak,end:rss(),counts,unexpected,rows:await p.locator('article button').count(),
    first:text.slice(0,160),last:text.slice(-160)})
  assert.match(text,/weather/i)
  if(await v.locator('video').evaluate(x=>x.duration===3000)) assert.match(text,/00:49:/)
  if(bili){
    if(media.length>524288) assert(counts.fetch.bytes>524289)
    for(const [key,pattern] of [[indexed?'corrupt':'opaque',indexed?/mfhd/:/初始化布局/],['refused',/403/],['redirect',/跨域|重定向/]]){
      mode=key
      await p.locator('#start').evaluate(b=>b.click())
      await p.waitForSelector('#diagnosis',{timeout:20000})
      assert.match(await p.innerText('#diagnosis'),pattern)
      assert.equal(await p.innerText('article'),'')
      assert.equal(await v.locator('video').evaluate(x=>x.currentTime),0)
    }
    mode='normal'
    await p.locator('#start').evaluate(b=>b.click())
    await p.waitForFunction(()=>document.querySelector('#source').innerText.includes('页面分段'))
    await v.evaluate(()=>history.pushState(null,'','/video/BV2mock/'))
    await p.waitForSelector('#cancel',{state:'hidden'})
    assert.equal(await p.innerText('article'),'')
  }
  assert.equal(await v.locator('video').evaluate(x=>x.currentTime),0)
  if(process.argv[3]==='regress'){
    const start=()=>p.locator('#start').evaluate(b=>b.click())
    const status=()=>p.innerText('[role=status]')
    const wait=()=>p.waitForSelector('#cancel',{state:'hidden',timeout:30000})
    await p.locator('article button').last().evaluate(b=>b.click())
    await v.waitForFunction(()=>document.querySelector('video').currentTime>1)
    mode='refused'
    await start()
    await wait()
    assert.match(await p.innerText('#diagnosis'),/失败请求 · 域名：mock\.douyinvod\.com · 端口：443 · HTTP 状态码：403 · 媒体类型：text\/html$/)
    assert.doesNotMatch(await p.innerText('body'),/private-fixture|charset|https:|test\.mp4/)
    mode='redirect'
    await start()
    await wait()
    assert.match(await status(),/访问限制/)
    assert.match(await p.innerText('#diagnosis'),/端口：443 · HTTP 状态码：未取得 · 媒体类型：未取得$/)
    mode='normal'
    await start()
    await p.locator('#cancel').evaluate(b=>b.click())
    assert.equal(await status(),'已取消')
    assert.equal(await p.textContent('#diagnosis'),'')
    await start()
    await p.waitForFunction(()=>document.querySelector('#source').innerText.includes('快速'))
    await v.evaluate(()=>history.pushState(null,'','/video/123456781'))
    await wait()
    assert.equal(await p.innerText('article'),'')
    const changeSource=src=>v.locator('video').evaluate((video,url)=>new Promise(resolve=>{
      video.onloadedmetadata=()=>resolve()
      video.src=url
    }),src)
    await changeSource(unsupportedPath)
    await start()
    await p.waitForSelector('#diagnosis')
    assert.match(await p.innerText('#diagnosis'),/未发起请求 · 媒体路径不在允许范围.*域名：未取得.*端口：未取得.*HTTP 状态码：未取得.*媒体类型：未取得/)
    assert.doesNotMatch(await p.innerText('#diagnosis'),/rejected-file|douyinvod/)
    await p.locator('#cancel').evaluate(b=>b.click())
    await changeSource(asset)
    mode='unsupported'
    await start()
    await p.waitForFunction(()=>document.querySelector('#source').innerText.includes('需要播放'))
    assert.match(await p.innerText('#source'),/预计用时 \d\d:\d\d:\d\d/)
    await wait()
    console.log('live',await status(),await p.innerText('article'))
    assert.match(await p.innerText('#diagnosis'),/不支持分段读取.*HTTP 状态码：200 · 媒体类型：video\/mp4$/)
    assert.match(await p.innerText('article'),/weather/i)
    await v.evaluate(()=>{
      const t=document.querySelector('video').addTextTrack('subtitles')
      t.addCue(new VTTCue(1,3,'Original captions'))
      t.mode='showing'
    })
    await v.locator('button').click()
    await p.waitForSelector('article button:has-text("Original captions")',{timeout:5000})
    await v.evaluate(()=>history.pushState(null,'','/video/2'))
    await p.waitForSelector('article button',{state:'hidden'})
    await v.evaluate(()=>document.body.append('会员专享'))
    await start()
    await wait()
    assert.match(await status(),/访问限制/)
    console.log('fallback, seek, subtitles, navigation, redirect and gate passed')
  }
  assert.deepEqual(unexpected,[])
  check()
}finally{
  clearInterval(timer)
  await c.close()
  assert.equal(c.pages().length,0)
}
