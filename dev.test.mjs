import {chromium} from 'playwright'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,cpSync,rmSync,readFileSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'

const dir=mkdtempSync(join(tmpdir(),'wvt-qa-'))
const ext=join(dir,'extension')
let c
try{
  const zip=join(dir,'release.zip')
  execFileSync(process.execPath,['dev.mjs','pack',zip])
  const list=execFileSync('unzip',['-Z1',zip],{encoding:'utf8'})
  assert.doesNotMatch(list,/dev\.|\.git/)
  assert.match(list,/background.js/)
  assert.doesNotMatch(execFileSync('unzip',['-p',zip,'background.js'],{encoding:'utf8'}),/dev\.worker|dev-health/)
  assert(!JSON.parse(execFileSync('unzip',['-p',zip,'manifest.json'])).version_name)
  cpSync('extension',ext,{recursive:true})
  const path=join(ext,'manifest.json'),m=JSON.parse(readFileSync(path))
  const old='0.2.0-dev-b15335aa3344e818',next=m.version_name
  const worker=join(ext,'background.js')
  writeFileSync(worker,execFileSync('unzip',['-p',zip,'background.js']))
  writeFileSync(path,JSON.stringify({...m,version_name:old}))
  const write=changes=>writeFileSync(path,JSON.stringify({...m,version_name:next,...changes}))
  c=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,
    args:['--disable-extensions-except='+ext,'--load-extension='+ext,'--host-resolver-rules=MAP * ~NOTFOUND']})
  const sw=c.serviceWorkers()[0]??await c.waitForEvent('serviceworker',{timeout:10000})
  const root=sw.url().split('/background')[0]
  // A fresh disposable Chromium profile has no unpacked-install setup.
  // Command-line loading alone works once but disables the extension on reload.
  const inventory=await c.newPage()
  await inventory.goto('chrome://extensions')
  const toggle=inventory.locator('extensions-toolbar #devMode')
  if(await toggle.getAttribute('aria-pressed')!=='true' && !await toggle.evaluate(el=>el.checked))
    await toggle.click()
  await inventory.close()
  const nonce='a'.repeat(32),prefix='WVT:'+nonce+':'
  const url=(cmd,boot)=>root+'/dev.html#'+cmd+'/'+next+'/'+nonce+(boot?'/'+boot:'')
  async function query(cmd,expected,boot){
    const page=await c.newPage()
    await page.goto(url(cmd,boot))
    await page.waitForFunction(()=>document.title.startsWith('WVT:'),null,{timeout:3000})
    const title=await page.title()
    assert(title.startsWith(prefix))
    const [result,id,event]=title.slice(prefix.length).split(':')
    assert.equal(result,expected)
    if(expected!=='accepted') await page.close()
    return {id,event}
  }
  assert.equal((await query('status',old)).id,undefined)
  cpSync('extension/background.js',worker)
  for(const changes of [{permissions:[...m.permissions,'tabs']},
    {host_permissions:[]},{content_scripts:[]},{optional_permissions:['storage']}]){
    write(changes)
    await query('reload','blocked')
  }
  write({})
  await query('status',old)
  await c.route('https://example.test/**',r=>r.fulfill({contentType:'text/html',body:'<a href="'+url('reload')+'">test</a>'}))
  const web=await c.newPage()
  await web.goto('https://example.test/')
  assert.equal(await web.evaluate(async u=>fetch(u).then(r=>r.ok,()=>false),url('reload')),false)
  await web.click('a')
  await web.waitForTimeout(1000)
  assert(!web.url().startsWith(root))
  await query('status',old)
  await query('reload','accepted')
  await web.waitForTimeout(2500)
  const before=await query('status',next)
  assert.match(before.id,/^[a-f0-9-]{36}$/)
  await query('reload','current')
  await query('force','blocked','stale')
  write({permissions:[...m.permissions,'tabs']})
  await query('force','blocked',before.id)
  write({})
  assert.deepEqual(await query('status',next),before)
  await query('force','accepted',before.id)
  await web.waitForTimeout(2500)
  const after=await query('status',next)
  assert.notEqual(after.id,before.id)
  assert.equal(after.event,'update')
  await query('force','blocked',before.id)
  console.log('release, isolation, permissions, legacy upgrade, force, stale boot OK',before.event,after.event)
}finally{
  await c?.close()
  assert(!c?.pages().length)
  rmSync(dir,{recursive:true,force:true})
}
