import {execFileSync} from 'node:child_process'
import {chmodSync,copyFileSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join,resolve} from 'node:path'
import {manifestName,releaseManifest} from '../server/admin/integrity.ts'
import {starterFiles} from './create.ts'

const root=resolve(import.meta.dirname,'..')
const output=join(root,'output/release')
const pkg:{
  version:string,description:string,license:string,repository:{type:string,url:string},engines:{node:string},
  dependencies:Record<string,string>,devDependencies:Record<string,string>
}=JSON.parse(readFileSync(join(root,'package.json'),'utf8'))
const lock:{packages:Record<string,{version:string}>}=JSON.parse(readFileSync(join(root,'package-lock.json'),'utf8'))
const {version,license,repository,engines}=pkg
const shared={version,private:true,license,repository,engines,type:'module',homepage:'https://tlb-labs.github.io/plinth/'}
const stage=mkdtempSync(join(tmpdir(),'plinth-pack-'))
const runtime=join(stage,'runtime')
const installer=join(stage,'installer')
function copy(folder:string,path:string) {
  mkdirSync(dirname(join(folder,path)),{recursive:true})
  copyFileSync(join(root,path),join(folder,path))
}
async function pack(folder:string,name:string,fields:Record<string,unknown>) {
  const npm=process.env.npm_execpath
  if(!npm) throw Error('Run npm run package.')
  copy(folder,'LICENSE')
  writeFileSync(join(folder,'package.json'),JSON.stringify({name,...shared,...fields},null,2)+'\n')
  if(folder===runtime) writeFileSync(join(runtime,manifestName),await releaseManifest(runtime,version))
  execFileSync(process.execPath,[npm,'pack','--ignore-scripts','--silent','--pack-destination',output],{cwd:folder,stdio:'inherit'})
  renameSync(join(output,name+'-'+version+'.tgz'),join(output,name+'.tgz'))
}

try {
  mkdirSync(output,{recursive:true})
  execFileSync(process.execPath,[join(root,'node_modules/typescript/bin/tsc'),'-p','scripts/tsconfig.release.json','--outDir',runtime],
    {cwd:root,stdio:'inherit'})
  // The installer contains just the site templates and a dependency-free CLI.
  for(const path of [...starterFiles,'tsconfig.json','themes/tailwind/package.json','themes/tailwind/theme.css']) copy(installer,path)
  mkdirSync(join(installer,'scripts'))
  copyFileSync(join(runtime,'scripts/create.js'),join(installer,'scripts/create.js'))
  chmodSync(join(installer,'scripts/create.js'),0o755)
  for(const file of ['create.d.ts','create.js']) rmSync(join(runtime,'scripts',file))
  await pack(installer,'create-plinth-cms',{
    description:'Create a Plinth site with native CSS or Tailwind.',
    bin:{'create-plinth-cms':'scripts/create.js'},
    devDependencies:{'@types/node':pkg.devDependencies['@types/node'],typescript:pkg.devDependencies.typescript}
  })
  for(const path of readdirSync(join(root,'public'),{recursive:true,encoding:'utf8'})) {
    if(/\.(?:css|html|webp|svg)$/.test(path)) copy(runtime,join('public',path))
  }
  // Keep dependencies on the versions tested for this release.
  const dependencies=Object.fromEntries(Object.keys(pkg.dependencies).map(key=>[key,lock.packages['node_modules/'+key].version]))
  await pack(runtime,'plinth-cms',{
    description:pkg.description,dependencies,
    exports:{'.':{types:'./types/index.d.ts',default:'./types/index.js'}}
  })
  console.log('Built '+output+' for v'+version)
} finally {
  rmSync(stage,{recursive:true,force:true})
}
