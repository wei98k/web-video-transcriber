import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { runInNewContext } from 'node:vm'
import {clock,format,group,estimate} from './extension/core.js'
import {allowed,protectedBox,decode,MediaStop,NetworkFallback,mediaDetails,preflightIssue} from './extension/media.js'
test('preflight gives fixed reasons without disclosing untrusted addresses',()=>{
  for(const [url,reason] of [[null,/未取得/],['blob:https://secret.invalid/id',/blob/],
    ['https://secret.invalid/video/file?private=key',/域名/],
    ['https://mock.douyinvod.com:8443/video/secret',/端口/],
    ['https://mock.douyinvod.com/secret',/路径/],['https://secret@mock.douyinvod.com/video/id',/格式/]]){
    const issue=preflightIssue(url,'douyin')
    assert.match(issue,reason)
    assert.doesNotMatch(issue,/secret|private|key|8443|https|douyinvod/)
    assert(!allowed(url,'douyin'))
  }
})
test('only sanitized request fields survive failure',async t=>{
  const url='https://mock.douyinvod.com/video/private/123-1.m4s?token=secret'
  const fetch=t.mock.method(globalThis,'fetch')
  for(const [type,expected] of [['TEXT/HTML; private=secret','text/html'],['audio/secret','未取得'],[null,'未取得']]){
    const job={platform:'douyin',controller:new AbortController()}
    fetch.mock.mockImplementation(async()=>{
      if(!type) throw Error('Cookie: secret '+url)
      return new Response(null,{status:403,headers:{'Content-Type':type}})
    })
    await assert.rejects(decode(job,url,()=>assert.fail()),type?MediaStop:NetworkFallback)
    assert.equal(mediaDetails(job.failedMedia),'域名：mock.douyinvod.com · 端口：443 · HTTP 状态码：'+(type?'403':'未取得')+' · 媒体类型：'+expected)
    assert.doesNotMatch(JSON.stringify(job.failedMedia),/private|secret|Cookie|https:|token|m4s/)
  }
  assert.equal(mediaDetails(),'域名：未取得 · 端口：未取得 · HTTP 状态码：未取得 · 媒体类型：未取得')
})
test('media refusals remain terminal and never echo the source',async t=>{
  const url='https://mock.douyinvod.com/video/123-1.m4s?private=fixture'
  const job={platform:'douyin',controller:new AbortController()}
  const fetch=t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:403}))
  for(const [reason,kind] of [[/HTTP 403/,MediaStop],[/重定向/,NetworkFallback],[/分段范围/,MediaStop]]){
    await assert.rejects(decode(job,url,()=>assert.fail()),e=>
      e instanceof kind && reason.test(e.message) && !e.message.includes('private'))
    if(fetch.mock.callCount()===1) fetch.mock.mockImplementation(async()=>{throw Error(url)})
    else fetch.mock.mockImplementation(async()=>({status:206,url,headers:new Headers({'content-type':'video/mp4'})}))
  }
  assert.equal(fetch.mock.callCount(),3)
})
import './extension/signal.js'
import './extension/bili.js'

test('playback distinguishes mismatched CID paths, unused tracks and refusal without choosing a backup',()=>{
  const source=readFileSync('extension/background.js','utf8')
  const hook={addListener(){}}
  const track={baseUrl:'https://mock.bilivideo.com/prefix123-1.m4s'}
  let response=206
  const context={URL,location:new URL('https://www.bilibili.com/video/BV1mock/'),
    chrome:{action:{onClicked:hook},runtime:{onMessage:hook}},
    performance:{getEntriesByName:()=>response===null?[]:[{responseStatus:response}]},
    window:{__INITIAL_STATE__:{videoData:{bvid:'BV1mock',pages:[{cid:123}]}},
      __playinfo__:{data:{timelength:5000,dash:{audio:[track]}}}}}
  const playback=runInNewContext(source+'\nplayback',context)
  const path=value=>{track.baseUrl='https://mock.bilivideo.com/'+value}
  for(const value of ['123/audio.m4s','123-1.m4s','audio123x.m4s','a.123.m4s','prefix_123_2.m4s']){
    path(value)
    assert.equal(playback().url,track.baseUrl)
  }
  for(const value of ['1234/1.m4s','0123-1.m4s','91234.m4s','file.m4s?cid=123','file.m4s#123']){
    path(value)
    assert.equal(playback().missing,'path')
  }
  response=403
  assert.equal(playback().blocked,'refused')
  track.baseUrl='https://mock.bilivideo.com/123-1.m4s'
  response=null
  assert.equal(playback().missing,'unused')
  response=0
  assert.equal(playback().missing,'unavailable')
  assert.equal(playback().url,undefined)
  response=200
  assert.equal(playback().url,track.baseUrl)
  context.location.search='?p=2'
  context.window.__INITIAL_STATE__.videoData.pages.push({cid:456})
  assert.equal(playback().missing,'path')
  path('456/audio.m4s')
  assert.equal(playback().url,track.baseUrl)
  const info=context.window.__playinfo__.data
  info.cid=123
  assert.equal(playback(),null)
  info.cid=456
  info.dash.audio.push({baseUrl:'https://mock.bilivideo.com/456-other.m4s'})
  context.performance.getEntriesByName=url=>[{responseStatus:url===track.baseUrl?0:206}]
  assert.equal(playback().missing,'unavailable')
  for(const code of [401,403]){
    context.performance.getEntriesByName=url=>[{responseStatus:url===track.baseUrl?0:code}]
    assert.equal(playback().blocked,'refused')
  }
})

test('ambiguous fetch and transient errors permit live playback but not refusals or retries',async t=>{
  const fetch=t.mock.method(globalThis,'fetch')
  const url='https://mock.bilivideo.com/123-1.m4s'
  for(const [status,type,failure,live] of [
    [0,'timeout','timeout',true],[0,'unknown','network',true],
    [206,'audio/mp4','interrupted',true],[408,'audio/mp4','temporary',true],
    [502,'audio/mp4','temporary',true],[503,'text/html','status',false],
    [504,'audio/mp4','temporary',true],[401,'audio/mp4','status',false],[403,'audio/mp4','status',false]
  ]){
    fetch.mock.mockImplementation(async source=>{
      if(!status) throw new DOMException('secret',type==='timeout'?'TimeoutError':'NetworkError')
      return {url:source,status,type:'cors',headers:new Headers({'content-type':type,'content-range':'bytes 0-0/1'}),
        body:{getReader:()=>({read:async()=>{throw TypeError('secret')}})}}
    })
    const controller=new AbortController()
    const block=await biliReader.read(url,0,null,controller.signal)
    assert.equal(block.failure,failure)
    assert.doesNotMatch(JSON.stringify(block),/secret/)
    let listener
    const port={onMessage:{addListener(fn){listener=fn},removeListener(){}},
      postMessage({sequence}){listener({sequence,block})}}
    await assert.rejects(decode({platform:'bili',controller,port},url,()=>assert.fail()),
      live?NetworkFallback:MediaStop)
    await assert.rejects(decode({platform:'douyin',controller},'https://mock.douyinvod.com/video/test.mp4',()=>assert.fail()),
      live?NetworkFallback:MediaStop)
  }
  assert.equal(fetch.mock.callCount(),18)
})

test('unavailable, malformed and mismatched ranges stop before reading media',async t=>{
  const url='https://mock.bilivideo.com/123-1.m4s'
  const fetch=t.mock.method(globalThis,'fetch')
  for(const [range,reason] of [[null,'unavailable'],['invalid','malformed'],['bytes 1-2/3','range']]){
    const headers=new Headers({'content-type':'application/octet-stream'})
    if(range!==null) headers.set('content-range',range)
    fetch.mock.mockImplementation(async()=>({status:206,url,headers,get body(){assert.fail()}}))
    assert.deepEqual(await biliReader.read(url,0,null,new AbortController().signal),
      {failure:reason,status:206,type:'application/octet-stream'})
  }
  assert.equal(fetch.mock.callCount(),3)
})

test('live estimates round up without shifting transcript timestamps',()=>{
  assert.equal(estimate(601.42),'00:10:02')
  assert.equal(estimate(492.8),'00:08:13')
  assert.equal(estimate(-.01),'00:00:00')
  assert.equal(clock(492.8),'00:08:12')
})

test('page reader caps ranges and uses only anonymous native Range requests',async t=>{
  const url='https://mock.bilivideo.com/123-1.m4s'
  const signal=new AbortController().signal
  const fetch=t.mock.method(globalThis,'fetch',async(u,opts)=>{
    assert.equal(u,url)
    assert.equal(opts.mode,'cors')
    assert.equal(opts.credentials,'omit')
    assert.equal(opts.redirect,'error')
    assert.equal(opts.cache,'no-store')
    assert.equal(opts.referrer,undefined)
    assert.deepEqual(opts.headers,{Range:'bytes=0-524287'})
    return {url,status:206,headers:new Headers({'content-type':'audio/mp4','content-range':'bytes 0-0/1'}),
      body:new Response(new Uint8Array(2)).body}
  })
  for(const start of [-1,NaN,1,2**34]) assert.equal((await biliReader.read(url,start,null,signal)).failure,'invalid')
  assert.equal((await biliReader.read('https://example.org/1.m4s',0,null,signal)).failure,'invalid')
  assert.equal(fetch.mock.callCount(),0)
  assert.equal((await biliReader.read(url,0,null,signal)).failure,'length')
  assert.equal(fetch.mock.callCount(),1)
})

test('wrong sequence, excessive data and cancellation never fall back to panel fetch',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',()=>assert.fail())
  for(const mode of ['sequence','length','abort']){
    let listener
    const controller=new AbortController()
    const port={onMessage:{addListener:f=>listener=f,removeListener:()=>listener=null},
      postMessage(m){
        assert.deepEqual(m,{range:0,sequence:1})
        if(mode==='abort') return controller.abort()
        listener({sequence:mode==='sequence'?2:1,block:{status:206,type:'audio/mp4',size:1,data:'AAAAAA=='}})
      }}
    await assert.rejects(decode({platform:'bili',controller,port},'https://a.bilivideo.com/123-1.m4s',()=>assert.fail()),MediaStop)
    assert.equal(listener,null)
  }
  assert.equal(fetch.mock.callCount(),0)
})

test('unknown hosts and ports do not fetch; non-media or shifted ranges stop without retry',async t=>{
  const job={platform:'bili',controller:new AbortController()}
  const fetch=t.mock.method(globalThis,'fetch',async()=>assert.fail())
  for(const url of ['https://mock.bilivideo.cn/123-1.m4s','https://mock.bilivideo.com:8443/123-1.m4s'])
    await assert.rejects(decode(job,url,()=>assert.fail()),/unsupported/)
  assert.equal(fetch.mock.callCount(),0)
  await assert.rejects(decode(job,'https://mock.bilivideo.com/123-1.m4s',()=>assert.fail()),MediaStop)
  assert.equal(fetch.mock.callCount(),0)
  job.platform='douyin'
  job.controller=new AbortController()
  const url='https://mock.douyinvod.com/video/123-1.m4s'
  for(const [type,reason] of [['application/octet-stream-fake',/媒体类型/],['text/html',/媒体类型/],
    ['application/mp4',/分段范围/],['audio/mp4',/分段范围/]]){
    fetch.mock.mockImplementation(async()=>({url,status:206,headers:new Headers({
      'content-type':type,'content-range':'Bytes 1-10/11'
    })}))
    await assert.rejects(decode(job,url,()=>assert.fail()),e=>e instanceof MediaStop && reason.test(e.message))
  }
  assert.equal(fetch.mock.callCount(),4)
})

test('strict media origins and paths',()=>{
  assert(allowed('https://a.bilivideo.com/123-1.m4s?x=1','bili'))
  assert(allowed('https://a.b.douyinvod.com/video/a','douyin'))
  for(const url of ['https://a.bilivideo.com.evil.org/x.m4s','http://a.bilivideo.com/x.m4s',
    'https://user@a.bilivideo.com/x.m4s','https://a.bilivideo.com:8443/x.m4s',
    'https://a.bilivideo.com/x.m4s#test','https://a.bilivideo.com/info',
    'https://a.douyinvod.com/video/a','blob:https://a.bilivideo.com/x.m4s',null,{}])
    assert(!allowed(url,'bili'))
  assert(!allowed('https://a.douyinvod.com/user/1','douyin'))
  assert(protectedBox(Uint8Array.from([0,0,0,32,112,115,115,104])))
})
test('phase cancellation and short pauses',()=>{
  const a=new Float32Array([.1,-.1]),b=a.map(n=>-n)
  assert.deepEqual(speechChannel({numberOfChannels:2,getChannelData:i=>i?b:a}),a)
  const words=[{start:0,end:.3,text:'Hi.'},{start:.4,end:1,text:'Again'},{start:2,end:3,text:'Later'}]
  assert.equal(format(group(words,0)),'Hi. Again\nLater')
})

test('rounding carries to the next minute',()=>{
  assert.equal(clock(59.9999,true),'00:01:00,000')
  assert.equal(clock(3601),'01:00:01')
})
test('mixed script and offset',()=>{
  const rows=group([{text:'你好',start:0,end:.5},{text:'！',join:true,start:.5,end:1},
    {text:'Hello',start:2,end:3},{text:'world',start:3,end:4}],6)
  assert.equal(format(rows),'你好！\nHello world')
  assert.equal(format(rows,true),'1\n00:00:06,000 --> 00:00:07,000\n你好！\n\n2\n00:00:08,000 --> 00:00:10,000\nHello world')
})
test('bundled artifacts match reviewed revision',()=>{
  for(const [name,hash] of Object.entries({
    'zh.tzf.gz':'5c381dab6ed388ac485c957835e3fe0d67edaebf00c98163b0666dabab478eea',
    'en-ru-uk.tzf.gz':'5215d4e6c90b9c119f1267862d83833ba5b6ea9c28c5df4ebefe4265e26f2f53',
    'silero_vad.onnx.gz':'4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13',
    'tinyasr.wasm':'feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7'
  })) assert.equal(createHash('sha256').update(readFileSync('extension/'+name)).digest('hex'),hash)
})
