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
  assert(!JSON.parse(execFileSync('unzip',['-p',zip,'manifest.json'])).version_name)
  cpSync('extension',ext,{recursive:true})
  const path=join(ext,'manifest.json'),m=JSON.parse(readFileSync(path))
  const old=m.version_name,next='0.2.0-dev-1234567890123456'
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
  const url=cmd=>root+'/dev.html#'+cmd+'/'+next+'/'+nonce
  async function query(cmd,expected){
    const page=await c.newPage()
    await page.goto(url(cmd))
    await page.waitForFunction(()=>document.title.startsWith('WVT:'),null,{timeout:3000})
    assert.equal(await page.title(),prefix+expected)
    if(expected!=='accepted') await page.close()
  }
  await query('status',old)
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
  await query('status',next)
  console.log('release, web isolation, permissions, stale status, reload OK')
}finally{
  await c?.close()
  assert(!c?.pages().length)
  rmSync(dir,{recursive:true,force:true})
}
