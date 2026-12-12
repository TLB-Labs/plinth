// Only this local command watches files. The production server reads them at startup.
import {spawn,execFileSync,type ChildProcess} from 'node:child_process'
import {existsSync,readFileSync,watch} from 'node:fs'
import {dirname,join} from 'node:path'
import {coreRoot,projectRoot as root,scriptExtension,source} from '../server/paths.ts'

if(process.env.PLINTH_ORIGIN) throw Error('Use npm start for hosted sites. Develop on a local copy without PLINTH_ORIGIN.')

const controller=new AbortController()
let child:ChildProcess|undefined
let styles:ChildProcess|undefined
let timer:ReturnType<typeof setTimeout>|undefined
let restarting=false

function stop() {
  controller.abort()
  clearTimeout(timer)
  child?.kill()
  styles?.kill()
}

function start() {
  restarting=false
  child=spawn(process.execPath,[join(coreRoot,'server'+scriptExtension)],{
    cwd:root,stdio:'inherit',env:{...process.env,PLINTH_DEV:'1'}
  })
  child.once('exit',code=>{
    child=undefined
    if(controller.signal.aborted) return
    if(restarting) start()
    else if(code) console.error('Plinth stopped. Save a source file to retry.')
  })
}

function restart() {
  clearTimeout(timer)
  timer=setTimeout(()=>{
    if(controller.signal.aborted || restarting) return
    if(!child) return start()
    restarting=true
    child.kill()
  },150)
}

const cli=join(root,source?'themes/tailwind':'','node_modules/@tailwindcss/cli/package.json')
if(existsSync(join(root,'themes/tailwind/theme.css')) && (!source || existsSync(cli))) {
  if(!existsSync(cli)) throw Error('Install the Tailwind development dependencies with npm install.')
  const {bin}:{bin:{tailwindcss:string}}=JSON.parse(readFileSync(cli,'utf8'))
  const args=[join(dirname(cli),bin.tailwindcss),'-i','themes/tailwind/theme.css','-o','themes/Tailwind.css','--minify']
  if(!existsSync(join(root,'themes/Tailwind.css'))) execFileSync(process.execPath,args,{cwd:root,stdio:'inherit'})
  styles=spawn(process.execPath,[...args,'--watch=always'],{cwd:root,stdio:'inherit'})
  styles.once('exit',code=>{
    if(controller.signal.aborted) return
    if(code) process.exitCode=code
    console.error('Tailwind stopped. Check the compiler output and run npm run dev again.')
    stop()
  })
}
for(const signal of ['SIGINT','SIGTERM']) process.once(signal,stop)
for(const folder of source?['.','server','public','themes','plugins']:['themes','plugins']) {
  const recursive=folder==='server' || folder==='public' || folder==='plugins'
  watch(join(root,folder),{recursive,signal:controller.signal},(_,file)=>{
    if(!file) return
    if(folder==='.' && file!=='server.ts') return
    if(folder==='plugins' && file.split(/[\\/]/).includes('node_modules')) return
    if(folder==='themes' && !/^[\w-]+\.css$/.test(file)) return
    if(/\.(?:ts|js|html|css|webp|svg)$/.test(file)) restart()
  })
}
start()
