import {createServer} from 'node:http'
import {createReadStream,readdirSync,statSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join,extname,sep} from 'node:path'
import {guides} from './guides.ts'

const root=fileURLToPath(new URL('../site/',import.meta.url))
const mime:Record<string,string>={
  '.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript',
  '.jpg':'image/jpeg','.woff2':'font/woff2','.svg':'image/svg+xml','.txt':'text/plain',
  '.webp':'image/webp','.zip':'application/zip','.mp4':'video/mp4','.vtt':'text/vtt; charset=utf-8'
}
function index() {
  return new Map(readdirSync(root,{encoding:'utf8',recursive:true})
    .filter(path=>Object.hasOwn(mime,extname(path))).map(path=>['/'+path.split(sep).join('/'),path]))
}
let files=index()
const guidePaths=new Map(guides.map(({section,id})=>[`/${section.id}/${id}/`,`/${id}.html`]))
const port=Number(process.env.PORT||4092)
createServer((request,response)=>{
  const path=request.url?.split('?')[0]||''
  const readable=request.method==='GET' || request.method==='HEAD'
  const target=guidePaths.get(path)
  if(readable && target) {
    response.writeHead(302,{Location:target})
    return response.end()
  }
  const key=path==='/'?'/index.html':path
  if(!files.has(key) && Object.hasOwn(mime,extname(key))) files=index()
  const file=files.get(key)
  const stat=file && statSync(join(root,file),{throwIfNoEntry:false})
  if(!file || !readable || !stat || !stat.isFile()) {
    response.writeHead(404)
    return response.end('Page not found')
  }
  const name=join(root,file)
  const {size}=stat
  const range=/^bytes=(\d*)-(\d*)$/.exec(request.headers.range||'')
  const start=range?(range[1]?Number(range[1]):Math.max(0,size-Number(range[2]))):0
  const end=range?.[1] && range[2]?Math.min(size-1,Number(range[2])):size-1
  if(range && start>end) {
    response.writeHead(416,{'Content-Range':'bytes */'+size})
    return response.end()
  }
  if(range) response.setHeader('Content-Range',`bytes ${start}-${end}/${size}`)
  response.writeHead(range?206:200,{'Content-Type':mime[extname(file)],'Content-Length':end-start+1,
    'Cache-Control':'no-cache','Accept-Ranges':'bytes'})
  if(request.method==='HEAD'||!size) return response.end()
  const stream=createReadStream(name,{start,end})
  response.on('close',()=>stream.destroy())
  stream.on('error',()=>response.destroy()).pipe(response)
}).listen(port,'127.0.0.1',()=>console.log('Plinth Docs at http://127.0.0.1:'+port+'/'))
