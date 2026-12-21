import assert from 'node:assert/strict'
import {cpSync,existsSync,mkdirSync,mkdtempSync,rmSync,symlinkSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test,{type TestContext} from 'node:test'
import {pathToFileURL} from 'node:url'
import {coreRoot} from '../../server/paths.ts'

function project(t:TestContext,omitFormsServer=false) {
  const root=mkdtempSync(join(tmpdir(),'plinth-installed-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  mkdirSync(join(root,'plugins'))
  cpSync(join(coreRoot,'server'),join(root,'server'),{recursive:true})
  cpSync(join(coreRoot,'plugins/official'),join(root,'plugins/official'),{
    recursive:true,filter:path=>!omitFormsServer || !path.endsWith('PlinthForms.server.ts')
  })
  for(const path of ['themes','public','types','node_modules']) {
    symlinkSync(join(coreRoot,path),join(root,path),'dir')
  }
  cpSync(join(coreRoot,'package.json'),join(root,'package.json'))
  return {
    write:(file:string,source:string)=>writeFileSync(join(root,'plugins',file),source),
    installed:async()=>await import(pathToFileURL(join(root,'server/extensions/installed.ts')).href) as typeof import('../../server/extensions/installed.ts'),
    assets:async()=>await import(pathToFileURL(join(root,'server/assets/browser.ts')).href) as typeof import('../../server/assets/browser.ts'),
    forms:async()=>await import(pathToFileURL(join(root,'server/extensions/forms.ts')).href),
    marker:join(root,'executed')
  }
}

test('a CSS-only change versions the public asset for a block without a browser interaction',async t=>{
  const roots=new Set<string>()
  for(const colour of ['red','blue']) {
    const {write,assets}=project(t)
    const css='.note{color:'+colour+'}'
    write('Note.ts','export default {css:'+JSON.stringify(css)+',render(){return "<p>Note</p>"}}')
    const {assetRoot,files}=await assets()
    roots.add(assetRoot)
    const file=files.get(assetRoot+'/plugins/Note.css')
    assert.ok(file?.immutable)
    assert.equal(file.content.toString(),css)
    assert.equal(files.has(assetRoot+'/plugins/Note.js'),false)
  }
  assert.equal(roots.size,2)
})

test('a missing included Forms companion cannot stop unrelated sites or register a form without its validator',async t=>{
  const {installed,forms,assets}=project(t,true)
  await forms()
  await assets()
  const {pluginFailures,plugins}=await installed()
  assert.equal(pluginFailures.get('PlinthForms'),'missing server companion')
  assert.equal(plugins.PlinthForms,undefined)
  assert.ok(plugins.PlinthMaps)
})

test('JavaScript registrations reject invalid controls and permissions without losing healthy plugins',async t=>{
  const {write,installed}=project(t)
  const name={key:'name',label:'Name',type:'text'}
  const controls={
    Typo:{...name,type:'nmber'},Limits:{...name,min:2},Choices:{...name,options:[]},
    Select:{...name,type:'select'},Columns:{...name,columns:[name]},Rows:{...name,type:'rows'},
    Nested:{...name,type:'rows',columns:[{...name,type:'rows',columns:[name]}]},
    BadColumn:{...name,type:'rows',columns:[{...name,type:'input'}]},
    ColumnOverride:{...name,type:'rows',columns:[{...name,type:'number',responsive:true}]},
    BadDefault:{...name,type:'number',default:'a'},BadStep:{...name,type:'decimal',step:1},
    Responsive:{...name,responsive:true}
  }
  for(const [id,field] of Object.entries(controls)) write(id+'.js','export default '+JSON.stringify({fields:[field]}))
  write('Setting.js','export default {settings:[{key:"rate",type:"nmber",label:"Rate"}]}')
  write('Healthy.js','export default {fields:[{key:"count",type:"number",label:"Count",max:9999,default:"2100"}]}')
  for(const id of ['Method','Permission','Write','Ability']) write(id+'.js','export default {}')
  write('Method.server.js','export default {routes:{get:{method:"DELET",permission:"admin",handle(){}}}}')
  write('Permission.server.js','export default {routes:{get:{method:"GET",permission:"superuser",handle(){}}}}')
  write('Write.server.js','export default {routes:{set:{method:"POST",permission:"public",handle(){}}}}')
  write('Ability.server.js','export default {abilities:{list:{permission:"account",showInRest:false,handle(){}}}}')
  const {plugins,pluginFailures}=await installed()
  for(const id of [...Object.keys(controls),'Setting']) assert.equal(pluginFailures.get(id),'browser registration',id)
  for(const id of ['Method','Permission','Write','Ability']) assert.equal(pluginFailures.get(id),'server registration',id)
  for(const id of ['Healthy','PlinthForms','PlinthCalculator','PlinthMotion','PlinthCharts','PlinthMaps']) assert.ok(plugins[id],id)
})

test('shared startup excludes failed plugins and their companions while serving healthy modules',async t=>{
  const {write,installed,assets}=project(t)
  const good='export default {title:"Healthy",mount(){}}'
  const broken='throw Error("private error /some/path"); export default {}'
  write('Healthy.ts',good)
  write('Healthy.server.ts','export default {validatePublication(){return true}}')
  write('Duplicate.ts',good)
  write('Duplicate.js',good)
  write('PlinthCharts.ts',good)
  write('Orphan.server.js',broken)
  write('Mismatched.ts',good)
  write('Mismatched.server.js',broken)
  write('BadBrowser.ts',broken)
  write('NoDefault.ts','export const title="Missing default"')
  write('BadRender.ts','export default {render:"invalid"}')
  for(const name of ['BadServer','BadValidator','BadRoute']) write(name+'.ts',good)
  write('BadServer.server.ts',broken)
  write('BadValidator.server.ts','export default {validatePublication:true}')
  write('BadRoute.server.ts','export default {routes:{broken:{}}}')
  write('BadBuild.ts','import {readFileSync} from "node:fs"; export default {mount(){readFileSync("private")}}')
  write('BadBuild.server.ts','export default {validatePublication(){}}')
  const {files,assetRoot,editorRoot}=await assets()
  const {plugins,serverPlugins,browserPlugins,pluginFailures}=await installed()
  assert.deepEqual(Object.fromEntries(pluginFailures),{
    Duplicate:'duplicate ID',PlinthCharts:'reserved Plinth plugin ID',Orphan:'missing browser module',Mismatched:'missing browser module',
    BadBrowser:'browser import',NoDefault:'browser registration',BadRender:'browser registration',BadServer:'server import',
    BadValidator:'server registration',BadRoute:'server registration',BadBuild:'browser build'
  })
  for(const id of pluginFailures.keys()) {
    assert.equal(plugins[id],undefined)
    assert.equal(serverPlugins[id],undefined)
    assert.equal(browserPlugins['plugins/'+id],undefined)
    for(const prefix of ['',assetRoot,editorRoot]) assert.equal(files.has(prefix+'/plugins/'+id+'.js'),false)
  }
  assert.equal(plugins.Healthy.title,'Healthy')
  assert.equal(typeof serverPlugins.Healthy.validatePublication,'function')
  for(const prefix of ['',assetRoot,editorRoot]) assert.match(files.get(prefix+'/plugins/Healthy.js')!.content.toString(),/Healthy/)
  assert.ok(files.has(assetRoot+'/plugins/PlinthMaps.js'))
})

test('safe mode records known IDs without executing browser modules or server companions',async t=>{
  const {write,installed,marker}=project(t)
  const source='import {writeFileSync} from "node:fs"; writeFileSync('+JSON.stringify(marker)+',""); export default {}'
  write('Unsafe.js',source)
  write('Unsafe.server.js',source)
  const previous=process.env.PLINTH_SAFE_MODE
  t.after(()=>{if(previous===undefined) delete process.env.PLINTH_SAFE_MODE;else process.env.PLINTH_SAFE_MODE=previous})
  process.env.PLINTH_SAFE_MODE='1'
  const {pluginFailures,browserPlugins,serverPlugins}=await installed()
  assert.equal(existsSync(marker),false)
  assert.equal(pluginFailures.get('Unsafe'),'safe mode')
  assert.equal(pluginFailures.get('PlinthForms'),'safe mode')
  assert.deepEqual(Object.keys(browserPlugins),[])
  assert.deepEqual(Object.keys(serverPlugins),[])
})

test('local plugins check each API declaration and reserve future Plinth names before importing files',async t=>{
  const {write,installed,marker}=project(t)
  const source='import {writeFileSync} from "node:fs"; writeFileSync('+JSON.stringify(marker)+',""); export default {}'
  write('pLiNtHNext.js',source)
  write('PlinthExtra.server.js',source)
  write('Explicit.ts','export default {apiVersion:1}')
  write('Explicit.server.ts','export default {apiVersion:1}')
  write('Future.js','export default {apiVersion:2}')
  write('Future.server.js',source)
  write('BadType.js','export default {}')
  write('BadType.server.js','export default {apiVersion:"1"}')
  const {plugins,serverPlugins,browserPlugins,pluginFailures}=await installed()
  assert.equal(existsSync(marker),false)
  assert.deepEqual(Object.fromEntries(pluginFailures),{
    pLiNtHNext:'reserved Plinth plugin ID',PlinthExtra:'reserved Plinth plugin ID',
    Future:'unsupported browser apiVersion (expected 1)',BadType:'unsupported server apiVersion (expected 1)'
  })
  for(const id of pluginFailures.keys()) {
    assert.equal(plugins[id],undefined)
    assert.equal(serverPlugins[id],undefined)
    assert.equal(browserPlugins['plugins/'+id],undefined)
  }
  assert.ok(plugins.Explicit && serverPlugins.Explicit && plugins.PlinthCharts)
})
