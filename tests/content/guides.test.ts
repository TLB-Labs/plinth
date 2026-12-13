import {test} from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {dirname,join} from 'node:path'
import {sourceBlocks} from '../../server/content/block-source.ts'
import {validBlock} from '../../public/blocks/blocks.ts'
import {mediaURL} from '../../public/site/render.ts'
import {walkBlocks} from '../../public/site/content.ts'
import {validate} from '../../server/content/content-store.ts'
import {plugins} from '../../server/extensions/installed.ts'
import type {Site} from '../../types/content.ts'
import {validatePackage} from '../../public/extensions/extensions.ts'

const root=new URL('../../',import.meta.url)
const guides=new URL('docs/content/',root)
test('all workshop drafts pass the CMS validator with their included plugins',()=>{
  const projects=new URL('projects/',guides)
  for(const file of readdirSync(projects,{encoding:'utf8',recursive:true}).filter(file=>file.endsWith('.json'))) {
    const {site}:{site:Site}=JSON.parse(readFileSync(new URL(file,projects),'utf8'))
    assert.doesNotThrow(()=>validate(site,{plugins,themes:{Forma:'',Tailwind:''}}),file)
  }
})

test('the handbook and README point to the current source files, scripts and tests',()=>{
  const pages=readdirSync(guides,{encoding:'utf8',recursive:true})
    .filter(path=>path.endsWith('.md')).map(path=>new URL(path,guides))
  pages.push(new URL('README.md',root))
  for(const page of pages) {
    const text=readFileSync(page,'utf8')
    for(const [,path] of text.matchAll(/(?:\x60|\]\(|\bnode (?:--test )?)((?:(?:scripts|public|server|plugins|tests|types)\/[\w./-]+|server)\.[jt]s)(?:\x60|\)|\s|$)/gm)) {
      assert.ok(existsSync(new URL(path,root)),page.pathname+' references missing '+path)
    }
  }
})

test('client and operator examples compile against the current strict TypeScript contracts',t=>{
  // Keep the same relative imports as a plugin installed in the project.
  const directory=mkdtempSync(fileURLToPath(new URL('.guide-check-',root)))
  t.after(()=>rmSync(directory,{recursive:true,force:true}))
  const sources:string[]=[]
  for(const path of readdirSync(guides,{encoding:'utf8',recursive:true})) {
    if(!path.endsWith('.md')) continue
    const guide=readFileSync(new URL(path,guides),'utf8')
    for(const [,source] of guide.matchAll(/\x60{3}ts\n([\s\S]*?)\n\x60{3}/g)) {
      const named=source.match(/^\/\/ file: ([\w-]+\/[\w-]+\.ts)\n/)
      const file=named?.[1]||path.split('/').pop()!.replace('.md','-'+sources.length+'.mts')
      if(named)mkdirSync(join(directory,dirname(file)),{recursive:true})
      sources.push(file)
      writeFileSync(join(directory,file),source)
    }
  }
  assert.ok(sources.length>=5)
  writeFileSync(join(directory,'tsconfig.json'),JSON.stringify({extends:'../tsconfig.json',include:sources}))
  const compiler=fileURLToPath(new URL('node_modules/typescript/bin/tsc',root))
  const check=spawnSync(process.execPath,[compiler,'--pretty','false','-p',directory],{encoding:'utf8'})
  assert.equal(check.status,0,check.stdout+check.stderr)
})

test('the documented JSON theme and both plugin examples pass the package validator',()=>{
  const ids:string[]=[]
  for(const file of ['first-plugin','extensions']) {
    const text=readFileSync(new URL('developers/'+file+'.md',guides),'utf8')
    for(const [,source] of text.matchAll(/\x60{3}json\n([\s\S]*?)\n\x60{3}/g)) {
      const example:unknown=JSON.parse(source)
      if(example && typeof example==='object' && 'kind' in example && 'id' in example) {
        validatePackage(example)
        ids.push(String(example.id))
      }
    }
  }
  assert.deepEqual(ids.sort(),['ProjectNote','Rustic','VisitingHours'])
})

test('the handbook’s code editor and rich text examples produce valid blocks',()=>{
  const types:string[]=[]
  for (const name of ['code-editor','blocks']) {
    const guide=readFileSync(new URL('editor/'+name+'.md',guides),'utf8')
    for (const [,example] of guide.matchAll(/\x60{3}json\n([\s\S]*?)\n\x60{3}/g)) {
      const value:unknown=JSON.parse(example)
      const children=sourceBlocks([value],[])
      walkBlocks({children},b=>{
        assert.ok(validBlock(b,mediaURL),name+' has an invalid '+b.type)
        types.push(b.type)
      })
    }
  }
  assert.deepEqual(types,['section','heading','paragraph','paragraph'])
})
