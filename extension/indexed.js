// Deliberately narrow ISO BMFF profile: one clear audio track, one flat global
// sidx and one self-contained moof/mdat pair per reference.
globalThis.audioIndex=(()=>{
  function requireValid(value){if(!value) throw Error('invalid index')}
  const protectedTypes=new Set(['pssh','sinf','tenc','enca','encv','senc','saio','saiz'])
  function box(data,pos){
    const remaining=data.length-pos
    requireValid(remaining>=8)
    const view=new DataView(data.buffer,data.byteOffset,data.byteLength)
    let size=view.getUint32(pos),header=8
    if(size===1){
      // A box inside our bounded input cannot have a nonzero high word.
      requireValid(remaining>=16 && view.getUint32(pos+8)===0)
      size=view.getUint32(pos+12)
      header=16
    }
    requireValid(size>=header && size<=remaining)
    const name=String.fromCharCode(...data.subarray(pos+4,pos+8))
    requireValid(!protectedTypes.has(name))
    const body=data.subarray(pos+header,pos+size)
    if(name==='sgpd'||name==='sbgp'){
      // grouping_type follows the FullBox version and flags in both forms.
      requireValid(body.length>=8 && fields(body).u(4)!==0x73656967)
    }
    if(name==='uuid') requireValid(body.length>=16)
    return {name,size,body}
  }
  function children(data,keep){
    const result=[]
    for(let p=0;p<data.length;){
      const b=box(data,p)
      if(!keep || keep.includes(b.name)){
        requireValid(result.length<128)
        result.push(b)
      }
      p+=b.size
    }
    return result
  }
  function one(list,name){
    const found=list.filter(b=>b.name===name)
    requireValid(found.length===1)
    return found[0].body
  }
  function fields(data){
    const view=new DataView(data.buffer,data.byteOffset,data.byteLength)
    const u=p=>view.getUint32(p)
    const wide=p=>{
      const value=Number(view.getBigUint64(p))
      requireValid(Number.isSafeInteger(value))
      return value
    }
    return {u,wide}
  }
  function trackField(body){
    requireValid(body[0]<=1)
    return fields(body).u(body[0]?20:12)
  }
  function parse(bytes,duration,audit={},pageDuration){
    audit.stage='initLayout'
    let pos=0
    function next(){
      let b=box(bytes,pos)
      pos+=b.size
      // An empty spacer can precede a second free box. Its contents are
      // uninterpreted padding, never child boxes or media samples.
      if(b.name==='free' && b.size===8){
        b=box(bytes,pos)
        pos+=b.size
      }
      if(b.name==='free'){
        requireValid(b.size<=4096)
        b=box(bytes,pos)
        pos+=b.size
      }
      return b
    }
    const file=box(bytes,0)
    pos=file.size
    const movie=next(),index=next()
    requireValid(file.name==='ftyp' && file.size>=16 && file.size%4===0 &&
      movie.name==='moov' && index.name==='sidx')
    audit.stage='initTrack'
    const moov=children(movie.body,['trak','mvhd','mvex'])
    const trak=children(one(moov,'trak'),['mdia','tkhd'])
    const mdia=children(one(trak,'mdia'),['mdhd','hdlr','minf'])
    const mvhd=one(moov,'mvhd'),tkhd=one(trak,'tkhd'),mdhd=one(mdia,'mdhd')
    requireValid(mvhd.length===(mvhd[0]?112:100) && trackField(mvhd)>0 &&
      tkhd.length===(tkhd[0]?96:84) && mdhd.length===(mdhd[0]?36:24))
    const id=trackField(tkhd)
    const trex=fields(one(children(one(moov,'mvex'),['trex']),'trex')).u
    requireValid(id>0 && trex(4)===id && trex(8)===1)
    const scale=trackField(mdhd)
    requireValid(scale>0 && fields(one(mdia,'hdlr')).u(8)===0x736f756e)
    const minf=children(one(mdia,'minf'),['smhd','dinf','stbl'])
    requireValid(one(minf,'smhd').length===8)
    const dref=one(children(one(minf,'dinf'),['dref']),'dref')
    const ref=box(dref,8)
    requireValid(fields(dref).u(4)===1 && ref.name==='url ' && ref.size===12 &&
      dref.length===20 && fields(ref.body).u(0)===1)
    audit.stage='initTable'
    const table=children(one(minf,'stbl'),['stts','stsc','stco','stsz','stsd'])
    for(const name of ['stts','stsc','stco']){
      const entries=one(table,name)
      requireValid(entries.length===8 && fields(entries).u(4)===0)
    }
    const samples=one(table,'stsz')
    requireValid(samples.length===12 && fields(samples).u(8)===0)
    audit.stage='initCodec'
    const desc=one(table,'stsd'),entry=box(desc,8)
    requireValid(fields(desc).u(4)===1 && desc.length===8+entry.size && entry.body.length>=28 &&
      fields(entry.body).u(4)===1)
    requireValid(entry.name==='mp4a' && entry.body[8]===0 && entry.body[9]===0)
    const config=children(entry.body.subarray(28),['esds'])
    requireValid(one(config,'esds').length>=8)
    audit.stage='sidxTrack'
    const {u,wide}=fields(index.body)
    const version=index.body[0]
    requireValid(version<=1 && (u(0)&0xffffff)===0 && u(4)===id && u(8)===scale)
    audit.stage='sidxOffset'
    // No gaps, external offsets or edit-time adjustment.
    requireValid(version ? wide(12)===0 && wide(20)===0 : u(12)===0 && u(16)===0)
    audit.stage='sidxEntries'
    let p=version?28:20
    const count=u(p)
    p+=4
    requireValid(count>0 && count<=16384 && p+count*12===index.body.length)
    const init=pos
    let size=init,time=0
    const parts=[]
    for(let i=0;i<count;i++,p+=12){
      const length=u(p),ticks=u(p+4)
      requireValid(length>=64 && length<=524288 && ticks>0 && ticks<=scale*60)
      parts.push({start:size,end:size+length,time,ticks,number:i+1})
      size+=length
      time+=ticks
    }
    audit.stage='sidxDuration'
    const drift=time/scale-duration
    // Permit one extra AAC frame only at the tail, with a second duration
    // from the current playback metadata corroborating the indexed duration.
    const tail=trex(12)===1024 && [44100,48000].includes(scale) &&
      drift>0.25 && drift<=0.25+1024/scale && Number.isFinite(pageDuration) &&
      Math.abs(time/scale-pageDuration)<=0.1
    requireValid(Number.isFinite(duration) && duration>0 && (Math.abs(drift)<=0.25 || tail))
    audit.stage='index'
    return {id,init,size,parts,defaultDuration:trex(12),defaultSize:trex(16),checked:new Set()}
  }
  function verify(bytes,index,part,audit={}){
    audit.stage='fragmentLayout'
    requireValid(bytes.length===part.end-part.start)
    const pair=children(bytes)
    requireValid(pair.length===2 && pair[0].name==='moof' && pair[1].name==='mdat')
    const moof=children(pair[0].body,['mfhd','traf'])
    audit.stage='fragmentSequence'
    const sequence=one(moof,'mfhd')
    requireValid(moof.length===2 && sequence.length===8 && fields(sequence).u(0)===0 &&
      fields(sequence).u(4)===part.number)
    audit.stage='fragmentTrack'
    const traf=children(one(moof,'traf'),['tfhd','tfdt','trun'])
    audit.stage='fragmentTime'
    const time=one(traf,'tfdt'),tfdt=fields(time)
    requireValid(time[0]<=1 && (tfdt.u(0)&0xffffff)===0 && time.length===(time[0]?12:8) &&
      (time[0]?tfdt.wide(4):tfdt.u(4))===part.time)
    audit.stage='fragmentHeader'
    const header=one(traf,'tfhd'),h=fields(header).u,flags=h(0)
    requireValid(h(4)===index.id && !(flags & ~0x02003b))
    let pos=8
    if(flags&1){
      requireValid(!(flags&0x20000) && fields(header).wide(pos)===part.start)
      pos+=8
    }
    if(flags&2){requireValid(h(pos)===1);pos+=4}
    let duration=index.defaultDuration,size=index.defaultSize
    if(flags&8){duration=h(pos);pos+=4}
    if(flags&16){size=h(pos);pos+=4}
    if(flags&32) pos+=4
    requireValid(pos===header.length)
    audit.stage='fragmentRun'
    const run=one(traf,'trun'),r=fields(run).u,f=r(0),count=r(4)
    requireValid(!(f&~0x705) && (f&1) && count>0 && count<=65536 &&
      r(8)===bytes.length-pair[1].body.length)
    pos=(f&4)?16:12
    let length=0,ticks=0
    for(let i=0;i<count;i++){
      if(f&256){duration=r(pos);pos+=4}
      if(f&512){size=r(pos);pos+=4}
      if(f&1024) pos+=4
      requireValid(duration>0 && size>0)
      ticks+=duration
      length+=size
    }
    audit.stage='fragmentTotals'
    requireValid(pos===run.length && ticks===part.ticks && length===pair[1].body.length)
    audit.stage='index'
    index.checked.add(part.number)
  }
  return {parse,verify}
})()
