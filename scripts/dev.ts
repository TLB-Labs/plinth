// The CMS reads themes, plugins and browser assets at startup. Watch source
// files in a separate process so production requests never need a file check.
import {spawn,type ChildProcess} from 'node:child_process'
import {watch} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'

const root=fileURLToPath(new URL('../',import.meta.url))
const controller=new AbortController()
let child:ChildProcess|undefined
let timer:ReturnType<typeof setTimeout>|undefined
let restarting=false

function start() {
  restarting=false
  child=spawn(process.execPath,['server.ts'],{cwd:root,stdio:'inherit'})
  child.once('exit',code=>{
    child=undefined
    if (controller.signal.aborted) return
    if (restarting) start()
    else if (code) console.error('Plinth stopped. Save a source file to retry.')
  })
}

function restart() {
  clearTimeout(timer)
  timer=setTimeout(()=>{
    if (controller.signal.aborted || restarting) return
    if (!child) return start()
    restarting=true
    child.kill()
  },150)
}

for (const folder of ['.','server','public','themes','plugins']) {
  const recursive=folder==='server' || folder==='public'
  watch(join(root,folder),{recursive,signal:controller.signal},(_,file)=>{
    if (!file) return
    if (folder==='.' && file!=='server.ts') return
    if (folder==='themes' && !/^[\w-]+\.css$/.test(file)) return
    if (/\.(?:ts|js|html|css|webp|svg)$/.test(file)) restart()
  })
}
for (const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>{
  controller.abort()
  clearTimeout(timer)
  child?.kill()
})
start()
