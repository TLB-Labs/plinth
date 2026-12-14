// Exercise the exact tarballs before a GitHub release exists, outside this checkout.
import assert from 'node:assert/strict'
import {execFileSync,spawn} from 'node:child_process'
import {once} from 'node:events'
import {cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import type {HealthReport} from '../public/admin/health.ts'
import type {EditorState} from '../types/admin.ts'
import {officialPlugins} from '../public/extensions/extensions.ts'
import {block} from '../public/blocks/model.ts'
import {authenticator} from '../tests/helpers/authenticator.ts'

const root=resolve(import.meta.dirname,'..')
const current=join(root,'output/release')
const previous=process.argv[2] && resolve(process.argv[2])
const archive=(name:string,folder=current)=>pathToFileURL(join(folder,name+'.tgz')).href
const {version}:{version:string}=JSON.parse(readFileSync(join(root,'package.json'),'utf8'))
const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!key.startsWith('PLINTH_')))
const npmPath=process.env.npm_execpath
assert.ok(npmPath,'Run npm run test:package.')
const npm=(cwd:string,...args:string[])=>execFileSync(process.execPath,[npmPath,...args],{cwd,env,encoding:'utf8',stdio:'pipe',timeout:180000})
function installedVersion(cwd:string) {
  const manifest:{version:string}=JSON.parse(readFileSync(join(cwd,'node_modules/plinth-cms/package.json'),'utf8'))
  return manifest.version
}

async function running<T>(cwd:string,data:string,inspect:(origin:string)=>Promise<T>) {
  const server=spawn(process.execPath,['node_modules/plinth-cms/server.js'],{cwd,env:{...env,PORT:'0',PLINTH_DATA:data},stdio:['ignore','pipe','pipe']})
  let diagnostics=''
  server.stderr.on('data',chunk=>{diagnostics+=chunk})
  const done=once(server,'exit')
  const timer=setTimeout(()=>server.kill(),30000)
  try {
    const [line]=await Promise.race([once(server.stdout,'data'),done])
    const origin=String(line).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]
    assert.ok(origin,'The installed server failed to start. '+diagnostics)
    return await inspect(origin)
  } finally {
    clearTimeout(timer)
    server.kill()
    await done
  }
}

const owner={name:'Studio owner',email:'owner@example.test',password:'disposable workshop passphrase'}
const note='The studio reopens in April.'
const settings={speed:'180',label:'minutes in the studio'}
const image=readFileSync(join(root,'public/images/interior.webp'))
function verify(cwd:string,starter:'blank'|'studio',tailwind:boolean) {
  return running(cwd,join(cwd,'data'),async origin=>{
    const get=(path:string)=>fetch(origin+path,{redirect:'error'})
    const post=(path:string,data:object,cookie='')=>fetch(origin+'/api/'+path,{method:'POST',headers:{origin,cookie,'x-plinth':'editor'},
      body:Buffer.isBuffer(data)?new Uint8Array(data):JSON.stringify(data)})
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
    const site=state.site
    site.plugins.push('StudioNote','ReadingTime')
    site.pluginSettings={ReadingTime:settings}
    site.pages[0].children.push(block('plugin-StudioNote',{text:note}))
    const published=await post('publish',{version:state.version,site})
    assert.equal(published.status,200,await published.text())
    assert.ok((await (await get('/')).text()).includes(note))
    site.name='Unpublished studio'
    assert.equal((await post('draft',{version:state.version+1,site})).status,200)
    const upload:{src:string}=await (await post('uploads?name=studio.webp',image)).json()
    assert.match(upload.src,/^\/uploads\//)
    const setup=await post('account/setup',owner)
    assert.equal(setup.status,201)
    let secret:string|undefined
    if(starter==='blank') {
      const cookie=setup.headers.get('set-cookie')?.split(';')[0]
      assert.ok(cookie)
      const factor:{secret:string}=await (await post('account/two-factor/setup',{currentPassword:owner.password},cookie)).json()
      secret=factor.secret
      assert.equal((await post('account/two-factor/enable',{code:authenticator(secret)},cookie)).status,200)
    }
    npm(cwd,'run','backup','--','create','../backup')
    return {secret,upload:upload.src}
  })
}

async function rehearse(cwd:string,studio:boolean,fixture:Awaited<ReturnType<typeof verify>>,prior?:string) {
  assert.equal(installedVersion(cwd),version)
  const data=resolve(cwd,'../restored')
  function restore(project:string,dir:string) {
    npm(project,'run','backup','--','restore','../backup',dir)
    if(fixture.secret) {
      const key='plinth-totp.key'
      assert.equal(existsSync(join(dir,key)),false)
      writeFileSync(join(dir,key),readFileSync(join(prior || cwd,'data',key)),{flag:'wx',mode:0o600})
    }
  }
  restore(cwd,data)
  const plugin=join(cwd,'plugins/StudioNote.ts')
  const original=readFileSync(join(data,'extensions/plugins/StudioNote.ts.txt'))
  assert.deepEqual(original,readFileSync(plugin))
  const check=(project=cwd,dir=data)=>running(project,dir,async origin=>{
    const page=await fetch(origin,{redirect:'error'})
    assert.equal(page.status,200)
    assert.ok((await page.text()).includes(note),'Missing published StudioNote output.')
    assert.deepEqual(Buffer.from(await (await fetch(origin+fixture.upload)).arrayBuffer()),image)
    const account=(path:string,data:object)=>fetch(origin+'/api/account/'+path,{method:'POST',headers:{origin,'x-plinth':'editor'},body:JSON.stringify(data)})
    let login=await account('login',owner)
    if(fixture.secret) {
      assert.equal(login.status,202)
      const {challenge}:{challenge:string}=await login.json()
      // The enrolment already consumed its time step. Use the next accepted step on each fresh restore.
      login=await account('challenge',{challenge,code:authenticator(fixture.secret,1)})
    }
    assert.equal(login.status,200)
    const cookie=login.headers.get('set-cookie')?.split(';')[0]
    assert.ok(cookie)
    const state:EditorState=await (await fetch(origin+'/api/site',{headers:{cookie}})).json()
    assert.equal(state.site.name,'Unpublished studio')
    assert.equal(state.hasRelease,true)
    for(const id of ['StudioNote','ReadingTime']) assert.ok(state.plugins.includes(id) && state.site.plugins.includes(id),id)
    assert.deepEqual(state.site.pluginSettings?.ReadingTime,settings)
    if(studio) {
      const post=await (await fetch(origin+'/designing-for-light')).text()
      assert.ok(post.includes(settings.label) && post.includes('name="reading-time"'))
    }
  })
  await check()
  if(studio) {
    // Exercise all three failure modes only in this disposable installation.
    rmSync(plugin)
    await assert.rejects(check(),/Missing published StudioNote output/)
    writeFileSync(plugin,"import './MissingDependency.ts'\n")
    await assert.rejects(check(),/Cannot find module .*MissingDependency/)
    writeFileSync(plugin,original)
    const reading=join(cwd,'plugins/ReadingTime.ts')
    renameSync(reading,reading+'.disabled')
    await assert.rejects(check(),/Choose an installed plugin/)
    renameSync(reading+'.disabled',reading)
    await check()
  }
  if(prior) {
    const rollback=resolve(cwd,'../rollback')
    restore(prior,rollback)
    await check(prior,rollback)
    console.log('Rehearsed upgrade from v'+installedVersion(prior)+' to v'+version+' and rollback from the original snapshot.')
  }
}

for(const starter of ['blank','studio'] as const) {
  const stage=mkdtempSync(join(tmpdir(),'plinth-install-'))
  const cwd=join(stage,'test site')
  const tailwind=starter==='studio'
  try {
    const installer=archive('create-plinth-cms',previous || current)
    npm(stage,'exec','--yes','--',installer,cwd,'--yes','--no-install',
      '--name','My studio','--starter',starter,'--css',tailwind?'tailwind':'native')
    const path=join(cwd,'package.json')
    const initial=readFileSync(path,'utf8')
    assert.throws(()=>npm(stage,'exec','--yes','--',installer,cwd,'--yes','--no-install'),/new or empty folder/)
    assert.equal(readFileSync(path,'utf8'),initial)
    const site:{dependencies:Record<string,string>,devDependencies:Record<string,string>}=JSON.parse(initial)
    const runtimeURL=site.dependencies['plinth-cms']
    assert.equal(!!site.devDependencies.tailwindcss,tailwind)
    assert.equal(existsSync(join(cwd,'themes/tailwind/theme.css')),tailwind)
    assert.deepEqual(readFileSync(join(cwd,'PLINTH-LICENSE.txt')),readFileSync(join(root,'LICENSE')))
    site.dependencies['plinth-cms']=archive('plinth-cms',previous || current)
    writeFileSync(path,JSON.stringify(site))
    npm(cwd,'install','--no-audit','--no-fund')
    assert.equal(runtimeURL,'https://github.com/TLB-Labs/plinth/releases/download/v'+installedVersion(cwd)+'/plinth-cms.tgz')
    npm(cwd,'run','generate','--','theme','Linen')
    npm(cwd,'run','generate','--','plugin','StudioNote')
    assert.throws(()=>npm(cwd,'run','generate','--','plugin','studionote'),/already a plugin/)
    assert.throws(()=>npm(cwd,'run','generate','--','theme','../outside'),/Start with a letter/)
    assert.ok(!existsSync(join(cwd,'outside.css')))
    if(tailwind) npm(cwd,'run','build:css')
    npm(cwd,'run','typecheck')
    const fixture=await verify(cwd,starter,tailwind)
    const candidate=previous?join(stage,'candidate'):cwd
    if(previous) {
      mkdirSync(candidate)
      for(const file of ['package.json','package-lock.json','tsconfig.json','plugins','themes']) {
        cpSync(join(cwd,file),join(candidate,file),{recursive:true})
      }
      npm(candidate,'install','--save-exact',archive('plinth-cms'),'--no-audit','--no-fund')
      npm(candidate,'ci','--no-audit','--no-fund')
      if(tailwind) npm(candidate,'run','build:css')
      npm(candidate,'run','typecheck')
    }
    await rehearse(candidate,tailwind,fixture,previous?cwd:undefined)
    console.log('Verified '+starter+' with '+(tailwind?'Tailwind':'native CSS')+', typed extensions, publishing, restore and plugin output.')
  } finally {rmSync(stage,{recursive:true,force:true})}
}
