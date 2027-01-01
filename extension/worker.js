// Adapted from dkaraush/tinyasr web/index.html (Apache-2.0).
import {group} from './core.js'
let x, file, pcm, base, samples, total
let peak=0,power=0
const bytes = () => new Uint8Array(x.memory.buffer)
function put(b) {
  const p = x.tinyasr_alloc(b.length)
  bytes().set(b,p)
  return p
}
function read(p) {
  const b = bytes()
  return new TextDecoder().decode(b.subarray(p,b.indexOf(0,p)))
}
async function model(name) {
  const res = await fetch(name+'.gz')
  return new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
}
async function init(lang) {
  const wasm = await (await fetch('tinyasr.wasm')).arrayBuffer()
  x = (await WebAssembly.instantiate(wasm,{env:{now:()=>performance.now()/1000}})).instance.exports
  const a = await model(lang==='en'?'en-ru-uk.tzf':'zh.tzf')
  const v = await model('silero_vad.onnx')
  const ap = put(a), vp = put(v), err = x.tinyasr_alloc(512)
  const m = x.tinyasr_load(ap,a.length,vp,v.length,err,512)
  if (!m) throw Error(read(err))
  x.tinyasr_dealloc(ap,a.length)
  x.tinyasr_dealloc(vp,v.length)
  const l = put(new TextEncoder().encode(lang+'\0'))
  file = x.tinyasr_file_new(m,l,4,err,512)
  if (!file) throw Error(read(err))
  pcm = x.tinyasr_alloc(80000*4)
}
function drain() {
  for (let p; (p=x.tinyasr_file_next(file));) {
    postMessage({rows:group(JSON.parse(read(p)),base)})
  }
}
self.onmessage = async ({data:d}) => {
  try {
    if (d.lang) {
      await init(d.lang)
      samples = 0
      total = d.total
      postMessage({ready:true})
      return
    }
    if (d.audio) {
      base ??= d.start || 0
      for (let i=0;i<d.audio.length;i+=80000) {
        const slice = d.audio.subarray(i,i+80000)
        let max=0
        for(let k=0;k<slice.length;k++){
          max=Math.max(max,Math.abs(slice[k]))
          power+=slice[k]**2
        }
        peak=Math.max(peak,max)
        if(max>.001 && max<.2){
          const gain=Math.min(12,.2/max)
          for(let k=0;k<slice.length;k++) slice[k]*=gain
        }
        new Float32Array(x.memory.buffer,pcm,slice.length).set(slice)
        x.tinyasr_file_push(file,pcm,slice.length)
        samples += slice.length
        drain()
        if (total) postMessage({progress:samples/total})
      }
      postMessage({ack:true})
    }
    if (d.finish) {
      x.tinyasr_file_finish(file)
      drain()
      const rms=Math.sqrt(power/(samples||1))
      postMessage({done:true,diagnostic:peak<.001?'近乎静音，请检查声音来源':
        rms<.005?'音量偏低，已尝试增益，请检查音量':'有声音但未检出清晰人声，请检查背景声和语言设置'})
    }
  } catch(e) { postMessage({error:e.message}) }
}
