import {execFileSync} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {readFileSync,writeFileSync,mkdtempSync,rmSync,copyFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'

const [command,arg]=process.argv.slice(2)
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
const path='extension/manifest.json'
const manifest=JSON.parse(readFileSync(path))
const target=manifest.version_name
function identify(build){
  if(!/^\d+(?:\.\d+){1,3}-dev-[a-f0-9]{16}$/.test(build)) throw Error('Missing development stamp')
  const commit=git('log','--format=%H','-S'+build,'--',path).split('\n')
    .filter(hash=>hash && JSON.parse(git('show',hash+':'+path)).version_name===build)
  if(commit.length!==1) throw Error('Unknown or reused stamp: '+build)
  return commit[0]
}
function clean(){
  if(git('status','--porcelain','--','extension') ||
    git('diff','--name-only',identify(target),'HEAD','--','extension'))
    throw Error('Commit the extension with a fresh stamp first')
}
function pack(){
  if(!arg || !arg.endsWith('.zip')) throw Error('Specify a new .zip path')
  const zip=resolve(arg)
  const dir=mkdtempSync(join(tmpdir(),'wvt-'))
  try{
    for(const file of git('ls-files','extension').split('\n')){
      if(file.startsWith('extension/dev.') || file===path) continue
      copyFileSync(file,join(dir,file.slice(10)))
    }
    delete manifest.version_name
    writeFileSync(join(dir,'manifest.json'),JSON.stringify(manifest,null,2))
    // Never update an existing archive: it may retain removed entries.
    const bytes=execFileSync('zip',['-q','-r','-','.'],{cwd:dir,maxBuffer:256*1024*1024})
    writeFileSync(zip,bytes,{flag:'wx'})
  }finally{rmSync(dir,{recursive:true,force:true})}
}
function query(action){
  if(!/^[a-p]{32}$/.test(arg)) throw Error('Specify the installed extension ID')
  const nonce=randomBytes(16).toString('hex')
  const url='chrome-extension://'+arg+'/dev.html#'+action+'/'+target+'/'+nonce
  const prefix='WVT:'+nonce+':'
  const title=execFileSync('osascript',['dev.applescript',url,prefix],{encoding:'utf8'}).trim()
  if(!title.startsWith(prefix)) throw Error('No confirmed response')
  return title.slice(prefix.length)
}
if(command==='stamp'){
  const stamp=manifest.version+'-dev-'+randomBytes(8).toString('hex')
  writeFileSync(path,readFileSync(path,'utf8').replace(JSON.stringify(target),JSON.stringify(stamp)))
}else if(command==='pack') pack()
else if(['status','reload'].includes(command)){
  const current=query('status')
  console.log('running',identify(current))
  clean()
  if(current!==target){
    if(command==='status') throw Error('Running build differs from checkout')
    if(query('reload')!=='accepted') throw Error('Blocked: review manifest and obtain user approval')
    await wait(1500)
    if(query('status')!==target) throw Error('Reload not confirmed')
    console.log('running',identify(target))
  }
}else throw Error('stamp | pack FILE.zip | status ID | reload ID')
