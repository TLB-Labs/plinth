#!/usr/bin/env node
import {spawnSync} from 'node:child_process'
import {constants,copyFileSync,existsSync,lstatSync,mkdirSync,readdirSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {basename,dirname,join,resolve} from 'node:path'
import {createInterface} from 'node:readline/promises'
import {parseArgs} from 'node:util'

const root=resolve(import.meta.dirname,'..')
export const starterFiles=['themes/Forma.css','themes/Folio.css','themes/Midnight.css',
  'plugins/Quote.ts','plugins/ReadingTime.ts','plugins/ReadingTime.server.ts']
const help=`Create a Plinth site in a new or empty directory.

  create-plinth-cms [directory] [options]

  --starter blank|studio   Empty Home page or Forma Studio example
  --css native|tailwind    Native CSS or a Tailwind CSS v4 build
  --name "Site name"       Initial site title
  --yes, -y                Use defaults (my-site, blank, native)
  --no-install             Write files without running npm
  --help, -h               Show this guide`

function npm(cwd:string,...args:string[]) {
  const cli=process.env.npm_execpath
  const result=cli?spawnSync(process.execPath,[cli,...args],{cwd,stdio:'inherit'}):
    spawnSync('npm',args,{cwd,stdio:'inherit',shell:process.platform==='win32'})
  if(result.error) throw result.error
  if(result.status!==0) throw Error('Files are in '+cwd+'. Resolve the error and retry npm '+args.join(' ')+' there.')
}

async function create() {
  const {positionals,values}=parseArgs({allowPositionals:true,options:{
    name:{type:'string'},starter:{type:'string'},css:{type:'string'},yes:{type:'boolean',short:'y'},
    'no-install':{type:'boolean'},help:{type:'boolean',short:'h'}
  }})
  if(values.help) return console.log(help)
  if(Number(process.versions.node.split('.')[0])<24) throw Error('Plinth requires Node.js 24 or newer.')
  if(positionals.length>1) throw Error(help)
  const prompt=!values.yes && process.stdin.isTTY && process.stdout.isTTY?
    createInterface({input:process.stdin,output:process.stdout}):null
  const ask=async(question:string,fallback:string)=>(await prompt?.question(question+' ['+fallback+'] '))?.trim()||fallback
  let directory:string,starter:string,css:string
  try {
    directory=positionals[0]??await ask('Project folder','my-site')
    starter=values.starter??await ask('Starter (blank or studio)','blank')
    css=values.css??await ask('Styles (native or tailwind)','native')
  } finally {prompt?.close()}
  if(!directory.trim()) throw Error('Choose a project folder.')
  if(!['blank','studio'].includes(starter)) throw Error('Choose --starter blank or --starter studio.')
  if(!['native','tailwind'].includes(css)) throw Error('Choose --css native or --css tailwind.')
  const name=values.name?.trim()
  if(values.name!==undefined && (!name || name.length>120)) throw Error('Choose a site name of 1 to 120 characters.')
  const target=resolve(directory)
  if(existsSync(target)) {
    if(!lstatSync(target).isDirectory() || readdirSync(target).length) throw Error('Choose a new or empty folder. Leaving '+target+' unchanged.')
  } else mkdirSync(target,{recursive:true})
  const tailwind=css==='tailwind'
  const copy=(from:string,to=from)=>{
    mkdirSync(dirname(join(target,to)),{recursive:true})
    copyFileSync(join(root,from),join(target,to),constants.COPYFILE_EXCL)
  }
  for(const file of starterFiles) copy(file)
  copy('LICENSE','PLINTH-LICENSE.txt')
  if(tailwind) copy('themes/tailwind/theme.css')
  const write=(file:string,text:string)=>writeFileSync(join(target,file),text+'\n',{flag:'wx'})
  const manifest=(file:string):{version:string,devDependencies:Record<string,string>}=>JSON.parse(readFileSync(join(root,file),'utf8'))
  const {version,devDependencies}=manifest('package.json')
  const runtime='node node_modules/plinth-cms/'
  const script=(file:string)=>runtime+'scripts/'+file+'.js'
  const packageName=basename(target).toLowerCase().replace(/[^a-z0-9-]+/g,'-').replace(/^-+|-+$/g,'')
  write('package.json',JSON.stringify({
    name:packageName && packageName!=='plinth-cms'?packageName:'my-site',private:true,type:'module',engines:{node:'>=24'},
    plinth:{starter,name,theme:tailwind?'Tailwind':'Forma'},
    scripts:{
      dev:script('dev'),start:runtime+'server.js',typecheck:'tsc --noEmit',generate:script('generate'),
      backup:script('backup'),'reset-password':script('reset-password'),'mail-delivery':script('mail-delivery'),
      ...(tailwind?{'build:css':'tailwindcss -i themes/tailwind/theme.css -o themes/Tailwind.css --minify'}:{})
    },
    dependencies:{'plinth-cms':'https://github.com/TLB-Labs/plinth/releases/download/v'+version+'/plinth-cms.tgz'},
    devDependencies:{'@types/node':devDependencies['@types/node'],typescript:devDependencies.typescript,
      ...(tailwind?manifest('themes/tailwind/package.json').devDependencies:{})}
  },null,2))
  const config:{compilerOptions:Record<string,unknown>}=JSON.parse(readFileSync(join(root,'tsconfig.json'),'utf8'))
  write('tsconfig.json',JSON.stringify({compilerOptions:{...config.compilerOptions,skipLibCheck:false},include:['plugins/**/*.ts']},null,2))
  write('.gitignore','node_modules/\ndata/\n.env\n.env.*\n*.log\n*.sqlite\n*.sqlite-*'+(tailwind?'\n/themes/Tailwind.css':''))
  write('README.md',`# My Plinth site

Use Node.js 24 or newer. Run \`npm install\` on a new site or \`npm ci\` from its committed lockfile.
Start with \`npm run dev\` and open [the builder](http://127.0.0.1:4090/admin).
Create an owner in People before sharing access. Keep data/ private and back it up separately.

- Create a typed plugin with \`npm run generate -- plugin StudioNote\`.
- Create a native CSS theme with \`npm run generate -- theme Linen\`.
- Check plugins with \`npm run typecheck\`.
${tailwind?'- Edit themes/tailwind/theme.css. Run `npm run build:css` before deployment.\n':''}- Use \`npm start\` for hosting without a file watcher.

Commit plugins, themes, the lockfile and PLINTH-LICENSE.txt. The CMS lives in node_modules.
See [Plinth Docs](https://tlb-labs.github.io/plinth/) for publication, hosting and recovery.`)
  if(!values['no-install']) {
    npm(target,'install')
    if(tailwind) npm(target,'run','build:css')
  }
  console.log('\nPlinth is ready in '+target)
  if(target!==process.cwd()) console.log('  cd '+(/^[\w./-]+$/.test(directory)?directory:"'"+directory.replaceAll("'","'\\''")+"'"))
  if(values['no-install']) console.log('  npm install')
  console.log('  npm run dev')
}

if(realpathSync(process.argv[1])===import.meta.filename) {
  try {await create()} catch(error) {
    console.error(error instanceof Error?error.message:error)
    process.exitCode=1
  }
}
