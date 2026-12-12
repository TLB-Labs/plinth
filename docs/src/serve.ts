import {createServer} from 'node:http'
import {readdirSync,readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join,extname,sep} from 'node:path'
import {guides} from './guides.ts'

const root=fileURLToPath(new URL('../site/',import.meta.url))
const mime:Record<string,string>={
  '.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript',
  '.jpg':'image/jpeg','.woff2':'font/woff2','.svg':'image/svg+xml','.txt':'text/plain'
}
const files=new Map(readdirSync(root,{encoding:'utf8',recursive:true})
  .filter(path=>Object.hasOwn(mime,extname(path))).map(path=>['/'+path.split(sep).join('/'),path]))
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
  const file=files.get(path==='/'?'/index.html':path)
  if(!file || !readable) {
    response.writeHead(404)
    return response.end('Page not found')
  }
  const bytes=readFileSync(join(root,file))
  response.writeHead(200,{'Content-Type':mime[extname(file)],'Content-Length':bytes.length,'Cache-Control':'no-cache'})
  response.end(bytes)
}).listen(port,'127.0.0.1',()=>console.log('Plinth Docs at http://127.0.0.1:'+port+'/'))
