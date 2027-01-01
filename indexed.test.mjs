import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import './extension/indexed.js'
import './extension/bili.js'

// Generate the local, non-distributed AAC fixture as documented in VERIFICATION.md.
const file=readFileSync(process.env.TJ_INDEX_FIXTURE||'.qa/indexed-aac.mp4')
const duration=25.3
const index=audioIndex.parse(file,duration)
const url='https://mock.bilivideo.com/123-1.m4s'
const signal=new AbortController().signal
const chunk=524288
function mock(t,mutate=()=>{}){
  return t.mock.method(globalThis,'fetch',async(_,options)=>{
    const [,lo,hi]=/^bytes=(\d+)-(\d+)$/.exec(options.headers.Range)
    const start=+lo,end=Math.min(+hi+1,file.length)
    assert(end>start && end-start<=chunk)
    const response={url,status:206,type:'cors',headers:new Headers({'Content-Type':'application/octet-stream'}),
      bytes:Buffer.from(file.subarray(start,end))}
    mutate(response,start,end)
    response.body=new Response(response.bytes).body
    return response
  })
}
test('whole validated segments cover the reference file, including a split mdat',async t=>{
  const state={duration}
  const fetch=mock(t)
  let pos=0,total
  while(pos<file.length){
    const reply=await biliReader.read(url,pos,total,signal,state)
    assert.equal(reply.failure,undefined)
    assert.equal(reply.size,file.length)
    const block=Buffer.from(reply.data,'base64')
    assert(block.length>0 && block.length<=chunk)
    assert.deepEqual(block,file.subarray(pos,pos+block.length))
    total=reply.size
    pos+=block.length
    assert.equal(reply.complete,pos===file.length)
  }
  assert.equal(pos,file.length)
  assert.equal(fetch.mock.callCount(),2)
})
test('bounded free boxes between init boxes preserve all indexed boundaries',()=>{
  for(const name of ['moov','sidx']){
    const at=file.indexOf(name)-4
    const insert=padding=>Buffer.concat([file.subarray(0,at),padding,file.subarray(at)])
    const free=Buffer.from([0,0,0,12,102,114,101,101,0,0,0,0])
    const padded=insert(free)
    const parsed=audioIndex.parse(padded,duration)
    assert.equal(parsed.size,padded.length)
    assert.equal(parsed.init,index.init+free.length)
    for(const part of parsed.parts) audioIndex.verify(padded.subarray(part.start,part.end),parsed,part)
    assert.equal(parsed.checked.size,index.parts.length)
    const oversized=Buffer.concat([free,Buffer.alloc(4096)])
    oversized.writeUInt32BE(oversized.length)
    const protectedBox=Buffer.from(free)
    protectedBox.write('pssh',4)
    for(const bad of [oversized,protectedBox,Buffer.concat([free,free]),free.subarray(0,9)]){
      assert.throws(()=>audioIndex.parse(insert(bad),duration))
    }
    free[11]=1
    assert.equal(audioIndex.parse(insert(free),duration).size,padded.length)
  }
})
test('failed checks expose only a fixed stage, status and media type',async t=>{
  let field,offset
  mock(t,r=>{r.bytes[r.bytes.indexOf(field)+offset]^=1})
  for(const [name,delta,failure] of [['ftyp',0,'initLayout'],['soun',0,'initTrack'],
    ['mp4a',0,'initCodec'],['sidx',11,'sidxTrack'],['mfhd',11,'fragmentSequence'],
    ['tfdt',15,'fragmentTime'],['tfhd',11,'fragmentHeader'],['trun',15,'fragmentRun']]){
    field=name
    offset=delta
    const reply=await biliReader.read(url,0,null,signal,{duration})
    assert.deepEqual(reply,{failure,status:206,type:'application/octet-stream'})
  }
})
test('reject bad init, external data, encrypted tracks, nested or broken index and duration drift',()=>{
  for(const [name,delta] of [['ftyp',0],['moov',0],['soun',0],['url ',7],['mp4a',0],
    ['sidx',0],['sidx',11],['sidx',15],['sidx',31],['sidx',35],['sidx',36]]){
    const corrupt=Buffer.from(file)
    const p=corrupt.indexOf(name)
    assert(p>=0)
    corrupt[p+delta]^=128
    assert.throws(()=>audioIndex.parse(corrupt,duration))
  }
  const protectedFile=Buffer.from(file)
  protectedFile.write('enca',file.indexOf('mp4a'))
  assert.throws(()=>audioIndex.parse(protectedFile,duration))
  assert.throws(()=>audioIndex.parse(file,duration+1))
  assert.throws(()=>audioIndex.parse(file.subarray(0,index.init-1),duration))
})
test('reject swapped fragments, invalid offsets, sizes, timing, track and sequence',()=>{
  const first=index.parts[0]
  const original=file.subarray(first.start,first.end)
  assert.throws(()=>audioIndex.verify(original,index,index.parts[1]))
  for(const [name,delta] of [['moof',-1],['mfhd',11],['tfhd',11],['tfdt',15],
    ['trun',11],['trun',15],['mdat',-1]]){
    const corrupt=Buffer.from(original)
    corrupt[corrupt.indexOf(name)+delta]^=1
    assert.throws(()=>audioIndex.verify(corrupt,index,first))
  }
})
for(const [name,modify] of [
  ['address change',r=>r.url+='?changed'],
  ['redirect',r=>r.redirected=true],
  ['opaque',r=>r.type='opaque'],
  ['refusal',r=>r.status=403],
  ['wrong visible range',r=>r.headers.set('content-range','bytes 1-524288/813753')],
  ['malformed visible range',r=>r.headers.set('content-range','unknown')],
  ['short nonfinal block',r=>r.bytes=r.bytes.subarray(0,-1)],
  ['oversized block',r=>r.bytes=Buffer.concat([r.bytes,Buffer.alloc(1)])]
]) test(name+' stops after one request',async t=>{
  const fetch=mock(t,modify)
  const result=await biliReader.read(url,0,null,signal,{duration})
  assert(result.failure && !result.data)
  assert.equal(fetch.mock.callCount(),1)
})
test('short final response cannot omit a byte',async t=>{
  mock(t,(r,start)=>{if(start) r.bytes=r.bytes.subarray(0,-1)})
  const state={duration}
  const reply=await biliReader.read(url,0,null,signal,state)
  const next=Buffer.from(reply.data,'base64').length
  assert.equal((await biliReader.read(url,next,file.length,signal,state)).failure,'length')
})
test('short initial response must end exactly at the complete last reference',async t=>{
  const sidx=file.indexOf('sidx')-4
  const first=index.parts[0]
  const header=Buffer.from(file.subarray(0,sidx+52))
  header.writeUInt32BE(52,sidx)
  header.writeUInt32BE(1,sidx+36)
  const part=file.subarray(first.start,first.end)
  const short=Buffer.concat([header,part])
  let input=short
  mock(t,r=>{r.bytes=input})
  const read=()=>biliReader.read(url,0,null,signal,{duration:2})
  const good=await read()
  assert.equal(good.complete,true)
  assert.deepEqual(Buffer.from(good.data,'base64'),short)
  input=short.subarray(0,-1)
  assert.equal((await read()).failure,'length')
  input=Buffer.concat([short,Buffer.alloc(1)])
  assert.equal((await read()).failure,'length')
  input=Buffer.from(short)
  input[input.indexOf('mdat')-1]^=1
  assert.equal((await read()).failure,'fragmentLayout')
})
test('a visible contradictory header on a later request remains terminal',async t=>{
  mock(t,(r,start)=>{if(start) r.headers.set('content-range','bytes 0-0/1')})
  const state={duration}
  const reply=await biliReader.read(url,0,null,signal,state)
  const next=Buffer.from(reply.data,'base64').length
  assert.equal((await biliReader.read(url,next,file.length,signal,state)).failure,'range')
})
