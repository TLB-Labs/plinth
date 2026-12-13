import {createHash} from 'node:crypto'
import {constants,lstat,open,opendir} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {record} from '../input.ts'

export const manifestName='plinth-integrity.json'
const maxManifest=512*1024,maxFile=4*1024*1024,maxTotal=32*1024*1024,maxEntries=4096
const executable=/\.(?:[cm]?[jt]sx?|node|wasm|sh|bash|cmd|bat|exe|ps1)$/i
type Fingerprint={path:string,size:number,sha256:string}
type Result={level:'ok'|'issue',detail:string}

function ensure(value:unknown):asserts value {
  if(!value) throw Error('Invalid release inventory.')
}

// Compare names from a bounded directory walk. Never resolve paths supplied by the manifest.
async function* inventory(root:string,prefix='',budget={left:maxEntries}):AsyncGenerator<{path:string,regular:boolean}> {
  const dir=join(root,prefix)
  ensure(prefix.split('/').length<=16 && (await lstat(dir)).isDirectory())
  for await(const entry of await opendir(dir)) {
    ensure(--budget.left>=0)
    if(!prefix && (entry.name===manifestName || entry.name==='node_modules')) continue
    const path=prefix+entry.name
    if(entry.isDirectory()) yield* inventory(root,path+'/',budget)
    else yield {path,regular:entry.isFile()}
  }
}

async function readBounded(path:string,limit:number,expected?:number) {
  const info=await lstat(path)
  ensure(info.isFile() && info.size<=limit && (expected===undefined || info.size===expected))
  const handle=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)
  try {
    const stat=await handle.stat()
    ensure(stat.isFile() && stat.size===info.size && stat.ino===info.ino && stat.dev===info.dev)
    const data=Buffer.alloc(stat.size)
    for(let offset=0;offset<data.length;) {
      const {bytesRead}=await handle.read(data,offset,data.length-offset,offset)
      ensure(bytesRead)
      offset+=bytesRead
    }
    ensure((await handle.stat()).size===data.length)
    return data
  } finally {await handle.close()}
}

const digest=(data:Buffer)=>createHash('sha256').update(data).digest('hex')
function index(input:unknown,version:string) {
  ensure(record(input) && input.version===version && Array.isArray(input.files) && input.files.length<=maxEntries)
  const files=new Map<string,Fingerprint>()
  let total=0
  for(const entry of input.files) {
    ensure(record(entry))
    const {path,size,sha256}=entry
    ensure(typeof path==='string' && path.length<=256 && !files.has(path) &&
      path.split('/').every(part=>/^[\w.-]+$/.test(part) && part!=='.' && part!=='..'))
    ensure(typeof size==='number' && Number.isSafeInteger(size) && size>=0 && size<=maxFile && (total+=size)<=maxTotal)
    ensure(typeof sha256==='string' && /^[a-f0-9]{64}$/.test(sha256))
    files.set(path,{path,size,sha256})
  }
  ensure(files.has('server.js') && files.has('package.json'))
  return files
}

export async function releaseManifest(root:string,version:string) {
  const files:Fingerprint[]=[]
  for await(const {path,regular} of inventory(root)) {
    ensure(regular)
    const data=await readBounded(join(root,path),maxFile)
    files.push({path,size:data.length,sha256:digest(data)})
  }
  files.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0)
  const manifest={version,files}
  index(manifest,version)
  const text=JSON.stringify(manifest)+'\n'
  ensure(Buffer.byteLength(text)<=maxManifest)
  return text
}

export async function checkRelease(root:string,version:string):Promise<Result> {
  root=resolve(root)
  let expected:Map<string,Fingerprint>
  try {
    ensure((await lstat(root)).isDirectory())
    const data=await readBounded(join(root,manifestName),maxManifest)
    expected=index(JSON.parse(data.toString('utf8')),version)
  } catch {
    return {level:'issue',detail:'The release inventory is missing, unreadable or invalid. Verify the installed package against a trusted release.'}
  }
  const total=expected.size
  let changed=0,extra=0,unsafe=0
  try {
    for await(const {path,regular} of inventory(root)) {
      const file=expected.get(path)
      expected.delete(path)
      if(!regular) {unsafe++;continue}
      if(!file) {
        if(executable.test(path) || ((await lstat(join(root,path))).mode&0o111)) extra++
        continue
      }
      try {
        if(digest(await readBounded(join(root,path),maxFile,file.size))!==file.sha256) changed++
      } catch {changed++}
    }
  } catch {
    return {level:'issue',detail:'The release file check could not finish. Check package permissions and restore a trusted release if necessary.'}
  }
  if(changed || extra || unsafe || expected.size) return {level:'issue',
    detail:`Missing: ${expected.size}. Changed or unreadable: ${changed}. Unexpected executable files: ${extra}. Links or special files: ${unsafe}. Review the installed package against a trusted release.`}
  return {level:'ok',detail:`All ${total} packaged files match the local SHA-256 inventory, including the bundled plugins.`}
}
