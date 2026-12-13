// Exercise the exact tarballs before a GitHub release exists, outside this checkout.
import assert from 'node:assert/strict'
import {execFileSync,spawn} from 'node:child_process'
import {once} from 'node:events'
import {existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import type {HealthReport} from '../public/admin/health.ts'
import type {EditorState} from '../types/admin.ts'
import {officialPlugins} from '../public/extensions/extensions.ts'

const root=resolve(import.meta.dirname,'..')
const archive=(name:string)=>pathToFileURL(join(root,'output/release',name+'.tgz')).href
const {version}:{version:string}=JSON.parse(readFileSync(join(root,'package.json'),'utf8'))
const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!key.startsWith('PLINTH_')))
const npmPath=process.env.npm_execpath
assert.ok(npmPath,'Run npm run test:package.')
const npm=(cwd:string,...args:string[])=>execFileSync(process.execPath,[npmPath,...args],{cwd,env,encoding:'utf8',stdio:'pipe',timeout:180000})

async function verify(cwd:string,starter:'blank'|'studio',tailwind:boolean) {
  const server=spawn(process.execPath,['node_modules/plinth-cms/server.js'],{cwd,env:{...env,PORT:'0'},stdio:['ignore','pipe','inherit']})
  const done=once(server,'exit')
  const timer=setTimeout(()=>server.kill(),30000)
  try {
    const [line]=await Promise.race([once(server.stdout,'data'),done])
    const origin=String(line).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]
    assert.ok(origin,'The installed server failed to start.')
    const get=(path:string)=>fetch(origin+path,{redirect:'error'})
    const state:EditorState=await (await get('/api/site')).json()
    assert.equal(state.site.name,'My studio')
    assert.equal(state.site.theme,tailwind?'Tailwind':'Forma')
    assert.equal(state.site.pages.length,starter==='blank'?1:5)
    assert.equal(state.hasRelease,false)
    assert.ok(state.themes.Linen && state.plugins.includes('StudioNote'))
    for(const key of officialPlugins) {
      assert.ok(state.plugins.includes(key) && !state.site.plugins.includes(key),key)
      assert.equal((await get('/plugins/'+key+'.js')).status,200)
      assert.equal((await get('/plugins/'+key+'.server.js')).status,404)
    }
    if(tailwind) assert.match(state.themes.Tailwind,/tw\\:rounded-2xl/)
    const health:HealthReport=await (await get('/api/health')).json()
    const integrity=health.checks.find(check=>check.id==='integrity')
    assert.equal(integrity?.level,'ok',integrity?.detail)
    const html=await (await get('/admin')).text()
    const path=html.match(/src="(\/_editor\/[\w-]+\/admin.js)"/)?.[1]
    assert.ok(path)
    assert.doesNotMatch(html,/dev-reload/)
    assert.equal((await get(path)).status,200)
    assert.equal((await get('/icons/plus.svg')).status,200)
    assert.equal((await get('/plugins/ReadingTime.server.js')).status,404)
    const published=await fetch(origin+'/api/publish',{method:'POST',headers:{origin,'x-plinth':'editor'},
      body:JSON.stringify({version:state.version,site:state.site})})
    assert.equal(published.status,200,await published.text())
    assert.equal((await get('/')).status,200)
    npm(cwd,'run','backup','--','create','../backup')
    npm(cwd,'run','backup','--','restore','../backup','../restored')
    assert.deepEqual(readFileSync(join(cwd,'../restored/extensions/plugins/StudioNote.ts.txt')),readFileSync(join(cwd,'plugins/StudioNote.ts')))
  } finally {
    clearTimeout(timer)
    server.kill()
    await done
  }
}

for(const starter of ['blank','studio'] as const) {
  const stage=mkdtempSync(join(tmpdir(),'plinth-install-'))
  const cwd=join(stage,'test site')
  const tailwind=starter==='studio'
  try {
    npm(stage,'exec','--yes','--',archive('create-plinth-cms'),cwd,'--yes','--no-install',
      '--name','My studio','--starter',starter,'--css',tailwind?'tailwind':'native')
    const path=join(cwd,'package.json')
    const initial=readFileSync(path,'utf8')
    assert.throws(()=>npm(stage,'exec','--yes','--',archive('create-plinth-cms'),cwd,'--yes','--no-install'),/new or empty folder/)
    assert.equal(readFileSync(path,'utf8'),initial)
    const site:{dependencies:Record<string,string>,devDependencies:Record<string,string>}=JSON.parse(initial)
    assert.equal(site.dependencies['plinth-cms'],'https://github.com/TLB-Labs/plinth/releases/download/v'+version+'/plinth-cms.tgz')
    assert.equal(!!site.devDependencies.tailwindcss,tailwind)
    assert.equal(existsSync(join(cwd,'themes/tailwind/theme.css')),tailwind)
    assert.deepEqual(readFileSync(join(cwd,'PLINTH-LICENSE.txt')),readFileSync(join(root,'LICENSE')))
    site.dependencies['plinth-cms']=archive('plinth-cms')
    writeFileSync(path,JSON.stringify(site))
    npm(cwd,'install','--no-audit','--no-fund')
    npm(cwd,'run','generate','--','theme','Linen')
    npm(cwd,'run','generate','--','plugin','StudioNote')
    assert.throws(()=>npm(cwd,'run','generate','--','plugin','studionote'),/already a plugin/)
    assert.throws(()=>npm(cwd,'run','generate','--','theme','../outside'),/Start with a letter/)
    assert.ok(!existsSync(join(cwd,'outside.css')))
    if(tailwind) npm(cwd,'run','build:css')
    npm(cwd,'run','typecheck')
    await verify(cwd,starter,tailwind)
    console.log('Verified '+starter+' with '+(tailwind?'Tailwind':'native CSS')+', typed extensions, publishing and restore.')
  } finally {rmSync(stage,{recursive:true,force:true})}
}
