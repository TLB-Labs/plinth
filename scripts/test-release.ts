// Exercise the exact tarballs before a GitHub release exists, outside this checkout.
import assert from 'node:assert/strict'
import {execFileSync,spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {once} from 'node:events'
import {cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync,symlinkSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import type {HealthReport} from '../public/admin/health.ts'
import type {EditorState} from '../types/admin.ts'
import {officialPlugins} from '../public/extensions/extensions.ts'
import {block} from '../public/blocks/model.ts'
import {authenticator} from '../tests/helpers/authenticator.ts'
import {publishSite} from '../tests/helpers/http.ts'

const root=resolve(import.meta.dirname,'..')
const chartFiles={
  'StudioChart.ts':readFileSync(join(root,'plugins/official/PlinthCharts.ts')),
  'charts/plot.ts':readFileSync(join(root,'plugins/official/charts/plot.ts'))
}
const imports=(source:string)=>[...source.matchAll(/(?:from\s*|import\s*\(?\s*)['"]([^'"]+)['"]/g)].map(match=>match[1])
for(const [file,source] of Object.entries(chartFiles)) {
  const paths=imports(source.toString())
  for(const path of paths) assert.ok(path==='plinth-cms' || file==='StudioChart.ts' && path==='./charts/plot.ts',
    file+' must use the public package or its local chart helper, found '+path)
  assert.ok(paths.includes('plinth-cms'),file+' should use the public package.')
}
const current=join(root,'output/release')
const previous=process.argv[2] && resolve(process.argv[2])
const archive=(name:string,folder=current)=>pathToFileURL(join(folder,name+'.tgz')).href
const integrity=(folder:string)=>'sha512-'+createHash('sha512').update(readFileSync(join(folder,'plinth-cms.tgz'))).digest('base64')
const candidateHash=integrity(current)
const initialHash=previous?integrity(previous):candidateHash
if(previous) assert.notEqual(initialHash,candidateHash,'Supply a distinct earlier runtime archive, even for same-version candidates.')
const {version}:{version:string}=JSON.parse(readFileSync(join(root,'package.json'),'utf8'))
const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!key.startsWith('PLINTH_')))
const npmPath=process.env.npm_execpath
assert.ok(npmPath,'Run npm run test:package.')
const npm=(cwd:string,...args:string[])=>execFileSync(process.execPath,[npmPath,...args],{cwd,env,encoding:'utf8',stdio:'pipe',timeout:180000})
function installedVersion(cwd:string) {
  const manifest:{version:string}=JSON.parse(readFileSync(join(cwd,'node_modules/plinth-cms/package.json'),'utf8'))
  return manifest.version
}
function typecheck(cwd:string,hash:string,chart:boolean) {
  const lock=JSON.parse(readFileSync(join(cwd,'package-lock.json'),'utf8'))
  assert.equal(lock.packages['node_modules/plinth-cms'].integrity,hash,'Installed the wrong runtime archive.')
  const config=JSON.parse(readFileSync(join(cwd,'tsconfig.json'),'utf8'))
  assert.equal(config.compilerOptions.strict,true)
  assert.equal(config.compilerOptions.skipLibCheck,false)
  const files=npm(cwd,'run','typecheck','--','--listFiles').replaceAll('\\','/').split(/\r?\n/)
  if(chart) for(const [file,source] of Object.entries(chartFiles)) {
    assert.ok(files.some(path=>path.endsWith('/plugins/'+file)),'Generated typecheck omitted '+file)
    assert.deepEqual(readFileSync(join(cwd,'plugins',file)),source)
  }
}

async function running<T>(cwd:string,data:string,inspect:(origin:string)=>Promise<T>,safeMode=false,script='server.js') {
  const server=spawn(process.execPath,['node_modules/plinth-cms/'+script],{cwd,env:{...env,PORT:'0',PLINTH_DATA:data,PLINTH_SAFE_MODE:safeMode?'1':'0'},stdio:['ignore','pipe','pipe']})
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
const chartValues={title:'Studio attendance',source:'entries',kind:'line',field:'visits',sort:'title',series:'Guests',comparison:'Prior'}
async function checkChart(origin:string,html:string) {
  assert.match(html,/<figcaption>Studio attendance<\/figcaption>/)
  assert.match(html,/aria-label="Studio gallery · Guests 18 · Prior 10"/)
  assert.match(html,/scope="row">Studio workshop<\/th><td>24<\/td><td>10<\/td>/)
  assert.doesNotMatch(html,/Private attendance|Draft attendance|Revised gallery|Guests 999/)
  const path=html.match(/data-plinth-mount="(\/_plinth\/[\w-]+\/plugins\/StudioChart\.js)"/)?.[1]
  assert.ok(path,'Missing visitor mount for StudioChart.')
  // Follow the same versioned ES module graph a visitor receives, including shared chunks.
  const modules=new Set([origin+path])
  for(const url of modules) {
    const response=await fetch(url,{redirect:'error'})
    assert.equal(response.status,200,url)
    assert.match(response.headers.get('content-type')||'',/javascript/)
    const source=await response.text()
    if(url===origin+path) assert.match(source,/\bdefault\b/)
    for(const name of imports(source)) {
      assert.match(name,/^\.\/(?:chunks\/)?[\w-]+\.js$/)
      modules.add(new URL(name,url).href)
    }
  }
}
const image=readFileSync(join(root,'public/images/interior.webp'))
function verify(cwd:string,starter:'blank'|'studio',tailwind:boolean,chart:boolean,schema:number) {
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
    const legacy=!!previous && installedVersion(cwd)==='0.2.2' && version!=='0.2.2'
    if(legacy) {
      site.settings=Object.assign({...site.settings},{wpRestEditing:true,wpRestTerms:true,xmlRpc:true})
      site.pages[0].wordpressId='import:36'
    }
    site.plugins.push('StudioNote','ReadingTime','PlinthForms')
    site.pluginSettings={ReadingTime:settings}
    if(chart) {
      assert.ok(state.plugins.includes('StudioChart'))
      site.plugins.push('StudioChart')
      site.pages[0].children.push(block('plugin-StudioChart',{values:chartValues}))
      for(const [slug,title,visits] of [['gallery','Studio gallery','18'],['workshop','Studio workshop','24'],
        ['private','Private attendance','80'],['draft','Draft attendance','90']]) {
        site.pages.push({type:'post',id:'chart-'+slug,slug:'chart-'+slug,title,children:[],fields:{visits,previous:'10'},
          visibility:slug==='private'?'private':'public',draft:slug==='draft'})
      }
    }
    const form=block('plugin-PlinthForms')
    site.pages[0].children.push(form,block('plugin-StudioNote',{text:note}))
    const candidate={version:state.version,site}
    const review=schema>=2?(await (await post('publish/review',candidate)).json()).review:undefined
    if(schema>=2) assert.equal(typeof review,'string')
    const published=await post('publish',{...candidate,review})
    assert.equal(published.status,200,await published.text())
    const live=await (await get('/')).text()
    assert.ok(live.includes(note))
    if(chart) {
      await checkChart(origin,live)
      const gallery=site.pages.find(entry=>entry.id==='chart-gallery')!
      gallery.title='Revised gallery'
      gallery.fields!.visits='999'
    }
    site.name='Unpublished studio'
    assert.equal((await post('draft',{version:state.version+1,site,intent:'edit'})).status,200)
    if(schema>=2) {
      const transfer=await (await get('/api/transfer/json')).json()
      transfer.site.settings={...transfer.site.settings,tagline:'Replacement draft'}
      const {token}=await (await post('transfer/preview?mode=replace',transfer)).json()
      assert.equal(typeof token,'string')
      const imported=await fetch(origin+'/api/transfer/import?mode=replace',{method:'POST',headers:{
        origin,'x-plinth':'editor','x-transfer-preview':token,'x-transfer-confirm':'replace'},body:JSON.stringify(transfer)})
      assert.equal(imported.status,200,await imported.text())
    }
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
    return {secret,upload:upload.src,entry:site.pages[0].id,form:form.id,legacy,chart,schema}
  })
}

function savedContent(dir:string,schema:number) {
  const db=new DatabaseSync(join(dir,'plinth.sqlite'),{readOnly:true})
  try {
    assert.equal(db.prepare('PRAGMA user_version').get()?.user_version,schema)
    return {draft:db.prepare('SELECT version,draft FROM site').get(),releases:db.prepare('SELECT id,content FROM releases ORDER BY id').all(),
      copies:schema>=2?db.prepare('SELECT * FROM draft_copies ORDER BY id').all():[]}
  } finally {db.close()}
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
  const {schema}=fixture
  const saved=savedContent(join(prior||cwd,'data'),schema)
  assert.equal(saved.copies.length,schema>=2?1:0)
  assert.deepEqual(savedContent(resolve(cwd,'../backup'),schema),saved)
  restore(cwd,data)
  assert.deepEqual(savedContent(data,schema),saved)
  const plugin=join(cwd,'plugins/StudioNote.ts')
  const original=readFileSync(join(data,'extensions/plugins/StudioNote.ts.txt'))
  assert.deepEqual(original,readFileSync(plugin))
  async function signIn(origin:string) {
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
    return cookie
  }
  const check=(project=cwd,dir=data,problem?:{id:string;phase:string},session?:string)=>running(project,dir,async origin=>{
    const page=await fetch(origin,{redirect:'error'})
    if(project===cwd) {
      assert.equal((await fetch(origin+'/api/live')).status,200)
      assert.equal((await fetch(origin+'/api/ready')).status,problem?503:200)
      assert.equal((await fetch(origin+'/api/site')).status,401)
    }
    if(problem) {
      assert.equal(page.status,503)
      assert.equal(page.headers.get('cache-control'),'no-store')
      assert.ok(page.headers.get('retry-after'))
      assert.doesNotMatch(await page.text(),/StudioNote|StudioChart|ReadingTime|MissingDependency|apiVersion|\.ts/)
    } else {
      assert.equal(page.status,200)
      const html=await page.text()
      assert.ok(html.includes(note),'Missing published StudioNote output.')
      if(fixture.chart) await checkChart(origin,html)
      if(fixture.legacy) {
        const link=await fetch(origin+'/?page_id=36',{redirect:'manual'})
        assert.equal(link.status,301)
        assert.equal(link.headers.get('location'),'/')
      }
      if(project===cwd || fixture.legacy) {
        const rollback=project!==cwd
        const discovery=/api\.w\.org|wp-json|xmlrpc\.php/
        assert.equal(discovery.test(page.headers.get('link') || ''),rollback)
        assert.equal(discovery.test(html),rollback)
        assert.equal((await fetch(origin+'/wp-json/')).status,rollback?200:404)
        const xml=await fetch(origin+'/xmlrpc.php',{method:'POST',headers:{'content-type':'text/xml'},
          body:'<methodCall><methodName>system.listMethods</methodName><params/></methodCall>'})
        assert.equal(xml.status,rollback?200:404)
        if(rollback) assert.match(await xml.text(),/wp\.getPosts/)
      }
    }
    assert.ok(Buffer.from(await (await fetch(origin+fixture.upload)).arrayBuffer()).equals(image))
    const cookie=session || await signIn(origin)
    const state:EditorState=await (await fetch(origin+'/api/site',{headers:{cookie}})).json()
    assert.equal(state.site.name,'Unpublished studio')
    assert.equal(state.hasRelease,true)
    for(const id of ['StudioNote','ReadingTime']) assert.ok((problem || state.plugins.includes(id)) && state.site.plugins.includes(id),id)
    assert.deepEqual(state.site.pluginSettings?.ReadingTime,settings)
    if(fixture.chart) {
      assert.ok(state.site.plugins.includes('StudioChart'))
      assert.deepEqual(state.site.pages[0].children.find(b=>b.type==='plugin-StudioChart')?.values,chartValues)
      const gallery=state.site.pages.find(entry=>entry.id==='chart-gallery')
      assert.equal(gallery?.title,'Revised gallery')
      assert.equal(gallery?.fields?.visits,'999')
    }
    assert.equal(state.site.pages[0].children.at(-1)?.text,note)
    if(problem) {
      assert.equal(state.recovery?.status,'maintenance')
      assert.ok(state.recovery.issues.some(i=>i.id===problem.id && i.phase===problem.phase && i.live),JSON.stringify(state.recovery))
      assert.equal((await fetch(origin+'/admin/plugins',{headers:{cookie},redirect:'manual'})).status,200)
      const report:HealthReport=await (await fetch(origin+'/api/health',{headers:{cookie}})).json()
      assert.ok(report.checks.some(row=>row.id==='plugins' && row.level==='issue'))
      if(problem.id==='StudioChart') {
        assert.equal((await fetch(origin+'/plugins/StudioChart.js')).status,503)
        const result=await fetch(origin+'/api/publish/review',{method:'POST',headers:{origin,cookie,'x-plinth':'editor'},
          body:JSON.stringify({version:state.version,site:state.site})})
        assert.equal(result.status,422)
        assert.match(await result.text(),/draft plugin needs repair/)
      }
      return
    }
    if(project===cwd) {
      const copies=await fetch(origin+'/api/draft-copies',{headers:{cookie}})
      assert.equal(copies.status,200)
      assert.equal((await copies.json()).copies.length,saved.copies.length)
      const entry=await fetch(origin+'/api/v1/pages/'+fixture.entry)
      assert.equal(entry.status,200)
      assert.equal((await entry.json()).item.id,fixture.entry)
      const draft=await fetch(origin+'/api/transfer/json',{headers:{cookie}})
      assert.equal(draft.status,200)
      assert.deepEqual(await draft.json(),{format:'plinth-draft',version:1,site:state.site})
    }
    if(studio) {
      const post=await (await fetch(origin+'/designing-for-light')).text()
      assert.ok(post.includes(settings.label) && post.includes('name="reading-time"'))
    }
    return cookie
  },problem?.phase==='safe mode')
  const session=await check()
  if(fixture.chart) {
    const path=join(cwd,'plugins/StudioChart.ts')
    renameSync(path,path+'.disabled')
    // Reuse the owner session across this restart. A two-step code can only be used once.
    await check(cwd,data,{id:'StudioChart',phase:'missing browser module'},session)
    const incompatible=chartFiles['StudioChart.ts'].toString().replace(/apiVersion:\s*1\b/,'apiVersion:2')
    writeFileSync(path,incompatible,{flag:'wx'})
    await check(cwd,data,{id:'StudioChart',phase:'unsupported browser apiVersion (expected 1)'},session)
    rmSync(path)
    renameSync(path+'.disabled',path)
    assert.deepEqual(readFileSync(path),chartFiles['StudioChart.ts'])
  }
  assert.deepEqual(savedContent(data,2),saved)
  await running(cwd,data,async origin=>{
    assert.equal((await fetch(origin+'/api/ready')).status,200)
    const html=await (await fetch(origin)).text()
    assert.ok(html.includes(note))
    if(fixture.chart) await checkChart(origin,html)
    const submitted=await fetch(origin+'/api/forms/PlinthForms',{method:'POST',
      headers:{origin,'x-plinth':'form','content-type':'application/json'},
      body:JSON.stringify({entry:fixture.entry,block:fixture.form,answers:{'How will you join?':'Online'}})})
    assert.equal(submitted.status,201,await submitted.text())
  })
  assert.deepEqual(savedContent(data,2),saved)
  if(studio) {
    // Exercise failures only in the candidate installation, with the previous project intact.
    const unavailable=(phase:string,id='StudioNote')=>check(cwd,data,{id,phase})
    const directory=join(cwd,'plugins')
    renameSync(directory,directory+'.disabled')
    await unavailable('missing browser module')
    renameSync(directory+'.disabled',directory)
    rmSync(plugin)
    await unavailable('missing browser module')
    writeFileSync(plugin,"import './MissingDependency.ts'\n")
    await unavailable('browser import')
    writeFileSync(plugin,"import {readFileSync} from 'node:fs'\nexport default {render(){return typeof readFileSync}}\n")
    await unavailable('browser build')
    writeFileSync(plugin,original)
    const duplicate=join(cwd,'plugins/StudioNote.js')
    writeFileSync(duplicate,'export default {}',{flag:'wx'})
    await unavailable('duplicate ID')
    rmSync(duplicate)
    const reading=join(cwd,'plugins/ReadingTime.ts')
    renameSync(reading,reading+'.disabled')
    await unavailable('missing browser module','ReadingTime')
    renameSync(reading+'.disabled',reading)
    const companion=join(cwd,'plugins/ReadingTime.server.ts')
    renameSync(companion,companion+'.disabled')
    await unavailable('missing server companion','ReadingTime')
    renameSync(companion+'.disabled',companion)
    await unavailable('safe mode')
    const validator=join(cwd,'plugins/StudioNote.server.ts')
    writeFileSync(validator,"export default {validatePublication(){throw Error('private rejection')}}",{flag:'wx'})
    await running(cwd,data,async origin=>{
      const post=(path:string,body:object,cookie='')=>fetch(origin+'/api/'+path,{method:'POST',headers:{origin,cookie,'x-plinth':'editor'},body:JSON.stringify(body)})
      const login=await post('account/login',owner)
      const cookie=login.headers.get('set-cookie')?.split(';')[0]
      assert.ok(cookie)
      const {site,version}:EditorState=await (await fetch(origin+'/api/site',{headers:{cookie}})).json()
      const {review}=await (await post('publish/review',{site,version},cookie)).json()
      const result=await post('publish',{site,version,review},cookie)
      assert.equal(result.status,422)
      const message=await result.text()
      assert.match(message,/StudioNote.*publication validation/)
      assert.doesNotMatch(message,/private rejection/)
      assert.ok((await (await fetch(origin)).text()).includes(note))
    })
    assert.deepEqual(savedContent(data,2),saved)
    writeFileSync(validator,'export default {validatePublication(){return true}}')
    await check()
  }
  if(prior) {
    const rollback=resolve(cwd,'../rollback')
    restore(prior,rollback)
    await check(prior,rollback)
    assert.deepEqual(savedContent(rollback,schema),saved)
    assert.deepEqual(savedContent(join(prior,'data'),schema),saved)
    console.log('Rehearsed upgrade from v'+installedVersion(prior)+' to v'+version+' and rollback from the original snapshot.')
  }
}

// Install the handbook sources only in the candidate. Earlier API 1 runtimes
// must still pass the unchanged StudioChart upgrade and rollback checks.
async function verifyEvents(cwd:string,tailwind:boolean) {
  const names=['StudioEvents.ts','StudioEvents.server.ts']
  for(const name of names) {
    const source=readFileSync(join(root,'docs/content/examples/studio-events',name))
    for(const path of imports(source.toString())) assert.ok(path==='plinth-cms' || path==='./StudioEvents.ts')
    writeFileSync(join(cwd,'plugins',name),source,{flag:'wx'})
  }
  if(tailwind) npm(cwd,'run','build:css')
  const checked=npm(cwd,'run','typecheck','--','--listFiles').replaceAll('\\','/').split(/\r?\n/)
  for(const name of names) assert.ok(checked.some(path=>path.endsWith('/plugins/'+name)))
  await running(cwd,join(cwd,'event-data'),async origin=>{
    const get=(path:string)=>fetch(origin+path)
    const {site,plugins,version}:EditorState=await (await get('/api/site')).json()
    assert.ok(plugins.includes('StudioEvents'))
    if(tailwind) site.theme='Tailwind'
    site.plugins.push('StudioEvents')
    const form=block('plugin-StudioEvents',{values:{open:'true',sessions:JSON.stringify([{name:'Screen printing'},{name:'Field recording'}])}})
    const entry=site.pages[0]
    entry.children.push(form)
    site.pages.push({type:'post',id:'event-demo',slug:'open-studio',title:'Open studio',children:[],fields:{venue:'Print room',internal:'Unrequested'}})
    const publish=async (version:number)=>{
      const response=await publishSite(origin,{site,version})
      assert.equal(response.status,200,await response.text())
    }
    await publish(version)
    const live=await (await get('/')).text()
    assert.match(live,/href="\/open-studio">Open studio<\/a> · Print room/)
    assert.match(live,/data-plinth-mount="[^"]+\/plugins\/StudioEvents.js"/)
    assert.equal((await get('/plugins/StudioEvents.js')).status,200)
    assert.equal((await get('/plugins/StudioEvents.server.js')).status,404)
    const route='/api/v1/extensions/StudioEvents/venue'
    assert.equal((await get(route)).status,400)
    const missing=await get(route+'?slug=unknown')
    assert.equal(missing.status,404)
    assert.deepEqual(await missing.json(),{error:'Venue note not found.'})
    const {item}=await (await get(route+'?slug=open-studio')).json()
    assert.equal(item.venue,'Print room')
    assert.equal(item.url,'/open-studio')
    assert.ok(item.date)
    assert.doesNotMatch(JSON.stringify(item),/Unrequested/)
    const vote=(Workshop:string)=>fetch(origin+'/api/forms/StudioEvents',{method:'POST',
      headers:{origin,'x-plinth':'form','content-type':'application/json'},
      body:JSON.stringify({entry:entry.id,block:form.id,website:'',answers:{Workshop}})})
    assert.equal((await vote('Field recording')).status,201)
    form.values.sessions=JSON.stringify([{name:'Screen printing'},{name:'Drawing'}])
    await publish(version+1)
    assert.equal((await vote('Field recording')).status,400)
    assert.equal((await vote('Drawing')).status,201)
    form.values.open='false'
    await publish(version+2)
    assert.equal((await vote('Drawing')).status,404)
    const saved:{answers:string[][]}[]=await (await get('/api/form-inbox/StudioEvents')).json()
    assert.deepEqual(saved.map(row=>row.answers),[[['Workshop','Drawing']],[['Workshop','Field recording']]])
  })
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
    // A pre-0.4 project cannot load a plugin written against the new public API.
    const [major,minor]=installedVersion(cwd).split('.').map(Number)
    const chart=major>0 || minor>=4
    if(chart) {
      assert.throws(()=>npm(cwd,'run','generate','--','plugin','plINthExample'),/reserved/i)
      mkdirSync(join(cwd,'plugins/charts'))
      for(const [file,source] of Object.entries(chartFiles)) writeFileSync(join(cwd,'plugins',file),source,{flag:'wx'})
    }
    if(tailwind) npm(cwd,'run','build:css')
    typecheck(cwd,initialHash,chart)
    if(!previous && !tailwind) {
      // Keep the studio install direct and exercise start, backup and restore through a package link here.
      const runtime=join(cwd,'node_modules/plinth-cms')
      const store=join(cwd,'node_modules/.pnpm/plinth-cms/node_modules')
      mkdirSync(store,{recursive:true})
      renameSync(runtime,join(store,'plinth-cms'))
      symlinkSync(join(store,'plinth-cms'),runtime,'junction')
      await running(cwd,join(cwd,'data'),async origin=>{
        assert.equal((await fetch(origin+'/api/ready')).status,200)
        assert.match(await (await fetch(origin+'/admin')).text(),/dev-reload/)
      },false,'scripts/dev.js')
    }
    const schema=!previous || major>0 || minor>=5?2:['0.2.0','0.2.1'].includes(installedVersion(cwd))?0:1
    const fixture=await verify(cwd,starter,tailwind,chart,schema)
    const candidate=previous?join(stage,'candidate'):cwd
    if(previous) {
      mkdirSync(candidate)
      for(const file of ['package.json','package-lock.json','tsconfig.json','plugins','themes']) {
        cpSync(join(cwd,file),join(candidate,file),{recursive:true})
      }
      npm(candidate,'install','--save-exact',archive('plinth-cms'),'--no-audit','--no-fund')
      npm(candidate,'ci','--no-audit','--no-fund')
      if(tailwind) npm(candidate,'run','build:css')
      typecheck(candidate,candidateHash,chart)
    }
    await rehearse(candidate,tailwind,fixture,previous?cwd:undefined)
    await verifyEvents(candidate,tailwind)
    console.log('Verified StudioEvents links, routes and published choices on '+starter+'.')
    if(chart) console.log('Verified unchanged StudioChart sources, public entry data, browser modules and recovery on '+starter+'.')
    console.log('Verified '+starter+' with '+(tailwind?'Tailwind':'native CSS')+', typed extensions, publishing, restore and plugin output.')
  } finally {rmSync(stage,{recursive:true,force:true})}
}
