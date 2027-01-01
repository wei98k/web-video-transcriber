import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import {clock,format,group} from './extension/core.js'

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
