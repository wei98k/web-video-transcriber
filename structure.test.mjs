import assert from 'node:assert/strict'
import test from 'node:test'
import './extension/indexed.js'
import './extension/bili.js'

// Structure only. All payloads are zeros. Unknown boxes are modeled, not
// identified: roll recovery is one test case for the 26/28-byte pair.
const zero=Buffer.alloc
function words(...values){
  const b=zero(values.length*4)
  values.forEach((v,i)=>b.writeUInt32BE(v,i*4))
  return b
}
function box(name,...items){
  const b=Buffer.concat([zero(8),...items])
  b.writeUInt32BE(b.length)
  b.write(name,4)
  return b
}
function header(name,size,value){
  const b=box(name,zero(size-8))
  b.writeUInt32BE(value,20)
  return b
}
const roll=0x726f6c6c
const table=box('stbl',
  box('stsd',words(0,1),box('mp4a',words(0,1),zero(20),box('esds',zero(31)))),
  box('stts',zero(8)),box('stsc',zero(8)),box('stsz',zero(12)),box('stco',zero(8)),
  box('sgpd',words(0x01000000,roll,2,1),Buffer.from([255,255])))
const minf=box('minf',box('smhd',zero(8)),
  box('dinf',box('dref',words(0,1),box('url ',words(1)))),table)
const mdia=box('mdia',header('mdhd',32,44100),box('hdlr',words(0,0,0x736f756e),zero(25)),minf)
const trak=box('trak',header('tkhd',92,2),box('edts',box('elst',zero(20))),mdia)
const moov=box('moov',header('mvhd',108,1000),
  box('mvex',box('mehd',zero(8)),box('trex',words(0,2,1,1024,0,0)),box('free',zero(8))),
  trak,box('udta',zero(146)))
const free=box('free',zero(66))
free[8]=1
const init=Buffer.concat([box('ftyp',zero(28)),box('free'),free,moov])
const sizes=[65320,57713,63123,56153,61272,89663]
const refs=[],segments=[]
let time=0,total=0
for(let i=0;i<123;i++){
  const last=i===122
  const ticks=last?27121654-time:(i===3?216:215)*1024
  const count=Math.ceil(ticks/1024)
  const size=last?7908278-total:(sizes[i]??64100)
  const offset=120+count*(last?8:4)
  const payload=size-offset
  const fields=[]
  for(let j=0;j<count;j++){
    if(last) fields.push(Math.min(1024,ticks-j*1024))
    fields.push(Math.floor(payload/count)+(j<payload%count?1:0))
  }
  const traf=box('traf',box('tfhd',words(0x20000,2)),box('tfdt',words(0,time)),
    box('sbgp',words(0,roll,1,count,1)),box('trun',words(last?769:513,count,offset,...fields)))
  const moof=box('moof',box('mfhd',words(0,i+1)),traf)
  assert.equal(moof.length+8,offset)
  refs.push(words(size,ticks,0))
  segments.push(moof,box('mdat',zero(payload)))
  total+=size
  time+=ticks
}
const sidx=box('sidx',words(0,2,44100,0,0,refs.length),...refs)
const file=Buffer.concat([init,sidx,...segments])
const parse=(data=file,duration=614.74,page=615.096)=>audioIndex.parse(data,duration,{},page)

// Insert at the end of a container and adjust every ancestor, so a failure
// cannot come from stale parent lengths instead of the injected child.
function insert(path,child){
  const data=Buffer.from(file.subarray(0,2442))
  let end
  for(const name of path){
    const start=data.indexOf(name)-4
    assert(start>=0)
    const size=data.readUInt32BE(start)
    end=start+size
    data.writeUInt32BE(size+child.length,start)
  }
  return Buffer.concat([data.subarray(0,end),child,data.subarray(end)])
}
const stblPath=['moov','trak','mdia','minf','stbl']
const configPath=[...stblPath,'stsd','mp4a']
const group=(name,type)=>box(name,words(0),Buffer.from(type))
function checkFragment(extra=[],outer=[],change=items=>items){
  const ix=parse(),part=ix.parts[0]
  const head=box('tfhd',words(0x20000,2))
  const time=box('tfdt',words(0,0))
  const run=box('trun',words(0x301,1,0,part.ticks,0))
  const traf=box('traf',...change([time,...extra,run,head]))
  const moof=box('moof',box('mfhd',words(0,1)),...outer,traf)
  const offset=moof.length+8,payload=part.end-part.start-offset
  const at=moof.indexOf('trun')
  if(at!==-1){
    moof.writeUInt32BE(offset,at+12)
    moof.writeUInt32BE(payload,at+20)
  }
  audioIndex.verify(Buffer.concat([moof,box('mdat',zero(payload))]),ix,part)
  assert(ix.checked.has(1))
}
test('skip bounded unknown children and non-seig groups independently of count and order',()=>{
  const extras=[...Array(150).fill(box('xtra')),group('sgpd','abcd'),group('sbgp','roll'),
    group('sgpd','roll'),group('sbgp','zzzz'),box('xtra',words(0,16))]
  extras.at(-1).writeUInt32BE(1)
  checkFragment(extras,[box('free')])
  checkFragment()
  parse(insert(stblPath,Buffer.concat(extras)))
  parse(insert(configPath,box('xtra')))
})
test('protection markers stop in init, sample config, fragment and track fragment',()=>{
  for(const name of ['encv','enca','sinf','tenc','pssh','senc','saiz','saio','sgpd','sbgp']){
    const child=['sgpd','sbgp'].includes(name)?group(name,'seig'):box(name)
    for(const path of [['moov'],['moov','mvex'],stblPath,configPath]){
      assert.throws(()=>parse(insert(path,child)),name)
    }
    assert.throws(()=>checkFragment([box('xtra'),child]),name)
    assert.throws(()=>checkFragment([],[child]),name)
  }
  for(const name of ['enca','encv','Opus']){
    const data=Buffer.from(file.subarray(0,2442))
    data.write(name,data.indexOf('mp4a'))
    if(name==='Opus') data.write('dOps',data.indexOf('esds'))
    assert.throws(()=>parse(data))
  }
})
test('reject short headers, indeterminate groups, invalid or overflowing child lengths',()=>{
  const invalid=[zero(7),words(0,0),words(7,0),words(9,0),words(0xffffffff,0),
    words(1,0),words(1,0,0,15),words(1,0,0,17),words(1,0,1,16),words(1,0,0xffffffff,0xffffffff),
    box('uuid',zero(15)),group('sgpd','sei'),group('sbgp','sei')]
  for(const child of invalid){
    assert.throws(()=>parse(insert(stblPath,child)))
    assert.throws(()=>parse(insert(configPath,child)))
    assert.throws(()=>checkFragment([child]))
  }
})
test('require exactly one of each track fragment field, one track and a valid timescale',()=>{
  for(const i of [0,1,2]){
    assert.throws(()=>checkFragment([],[],items=>items.filter((_,j)=>j!==i)))
    assert.throws(()=>checkFragment([],[],items=>[...items,items[i]]))
  }
  assert.throws(()=>parse(insert(['moov'],trak)))
  const data=Buffer.from(file.subarray(0,2442))
  data.writeUInt32BE(0,data.indexOf('mdhd')+16)
  assert.throws(()=>parse(data))
})
test('synthetic AAC layout: 123 exact references, zero media, all boundaries verified',async t=>{
  assert.deepEqual([moov.length,sidx.length,init.length],[816,1508,934])
  const ix=parse()
  assert.equal(ix.size,file.length)
  assert.equal(ix.parts[1].time,220160)
  assert.equal(ix.parts[2].time,440320)
  assert.equal(ix.parts[4].time,881664)
  assert.equal(Math.max(...ix.parts.map(p=>p.end-p.start)),89663)
  const url='https://mock.bilivideo.com/123-1.m4s'
  t.mock.method(globalThis,'fetch',async(_,opts)=>{
    const [,a,b]=/^bytes=(\d+)-(\d+)$/.exec(opts.headers.Range)
    assert(+b-a<524288)
    return {url,status:206,type:'cors',headers:new Headers({'Content-Type':'audio/mp4'}),
      body:new Response(file.subarray(+a,+b+1)).body}
  })
  const state={duration:614.74,pageDuration:615.096}
  let start=0
  while(start<file.length){
    const reply=await biliReader.read(url,start,start?file.length:null,new AbortController().signal,state)
    assert.equal(reply.failure,undefined)
    const bytes=Buffer.from(reply.data,'base64')
    assert(bytes.length>0)
    assert.deepEqual(bytes,file.subarray(start,start+bytes.length))
    start+=bytes.length
    assert.equal(reply.complete,start===file.length)
  }
  assert.equal(state.index.checked.size,123)
})
test('one-frame overhang needs corroboration and cannot cover a shorter or drifting track',()=>{
  assert.throws(()=>audioIndex.parse(file,614.74))
  assert.throws(()=>parse(file,614.74,615.2))
  assert.throws(()=>parse(file,614.72))
  assert.throws(()=>parse(file,615.26))
  const bad=Buffer.from(file.subarray(0,2442))
  bad.writeUInt32BE(960,bad.indexOf('trex')+16)
  assert.throws(()=>parse(bad))
})
test('reject protection, discontinuity and wrong extents',()=>{
  for(const [name,delta,value] of [['sgpd',8,'seig'],['sgpd',0,'sinf'],['free',0,'pssh'],
    ['sbgp',8,'seig'],
    ['mfhd',8,0],['tfdt',8,1],['trun',12,981],['mdat',-4,64347]]){
    const data=Buffer.from(file.subarray(0,256000))
    const pos=data.indexOf(name)+delta
    if(typeof value==='string') data.write(value,pos)
    else data.writeUInt32BE(value,pos)
    assert.throws(()=>{
      const ix=parse(data),part=ix.parts[0]
      audioIndex.verify(data.subarray(part.start,part.end),ix,part)
    },name)
  }
})
