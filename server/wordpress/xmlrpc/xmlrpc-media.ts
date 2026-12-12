import type {DB,MediaItem,Media,User,Input} from '../../types.ts'
import {select} from '../../sqlite.ts'
import {mediaColumns} from '../../media/media.ts'
import {integer as number} from './xmlrpc-codec.ts'
import {requirePermission} from '../../admin/accounts.ts'
import {check} from '../../content/content-store.ts'
import {imageInfo} from '../../../public/site/responsive-image.ts'

type Options={db:DB;media:Pick<Media,'uploadBuffer'>;user:User|null;verify?:()=>void;origin:string;method:string;arg?:unknown}
const struct=(v:unknown):v is Input=>!!v && typeof v==='object' && !Array.isArray(v) && !Buffer.isBuffer(v) && !(v instanceof Date)
const uploadKeys=['name','bits','type','post_id','overwrite','title','alt','caption','description']
const filterKeys=['number','offset','parent_id','mime_type','search']

function attachment(item:MediaItem,origin:string) {
  const link=origin+item.src
  const metadata:{file:string;filesize:number;width?:number;height?:number;sizes?:Record<string,{width:number;height:number;file?:string;'mime-type':string;url:string}>}={file:item.src.slice(item.src.lastIndexOf('/')+1),filesize:item.size}
  const variants=imageInfo(item)?.variants || []
  if(item.width && item.height) {
    metadata.width=item.width
    metadata.height=item.height
    metadata.sizes=Object.fromEntries(variants.map(({width,height,src},i)=>[
      i?'plinth-'+width:'thumbnail',{width,height,file:src.split('/').pop(),'mime-type':'image/webp',url:origin+src}
    ]))
  }
  return {attachment_id:item.id,date_created_gmt:new Date(item.created),parent:0,link,type:item.mime,
    title:item.title,caption:item.caption||'',description:item.description||'',alt:item.alt||'',metadata,
    thumbnail:variants.length?origin+variants[0].src:link}
}

function library(db:DB,filter:unknown={},origin:string) {
  check(struct(filter) && Object.keys(filter).every(k=>filterKeys.includes(k)),'Invalid media filters.')
  const {number:count=5,offset=0,parent_id:parent='',mime_type:mime='',search=''}=filter
  const limit=number(count),start=number(offset),id=parent===''?0:number(parent)
  check(Number.isInteger(limit) && limit>=1 && limit<=100 && Number.isInteger(start) && start>=0 && start<=2147483647,
    'Choose an offset and a limit between 1 and 100.')
  check(Number.isInteger(id) && id>=0 && id<=2147483647,'Invalid parent ID.')
  check(typeof search==='string' && search.length<=255,'Invalid media search.')
  check(typeof mime==='string' && mime.length<=100 && (!mime || /^[a-z]+(?:\/(?:[\w.+-]+|\*))?$/i.test(mime)),'Invalid MIME type.')
  // Plinth media are independent assets. Never infer parents from private usage.
  if(id) return []
  let sql='SELECT * FROM media WHERE trashed=0'
  const args=[]
  if(mime) {
    const [group,subtype]=mime.toLowerCase().split('/')
    if(subtype && subtype!=='*') {sql+=' AND mime=?';args.push(mime.toLowerCase())}
    else {sql+=" AND substr(mime,1,instr(mime,'/')-1)=?";args.push(group)}
  }
  if(search.trim()) {
    sql+=" AND instr(lower(name || ' ' || title || ' ' || alt || ' ' || caption || ' ' || description),lower(?))>0"
    args.push(search.trim())
  }
  return select(db,sql+' ORDER BY starter,id DESC LIMIT ? OFFSET ?',mediaColumns).all(...args,limit,start).map(row=>attachment(row,origin))
}

export async function xmlrpcMedia({db,media,user,verify,origin,method,arg}:Options) {
  requirePermission(user,'upload')
  if(method==='wp.getMediaLibrary') return library(db,arg,origin)
  if(method==='wp.getMediaItem') {
    const id=number(arg)
    check(Number.isInteger(id) && id>0 && id<=2147483647,'Choose a valid media ID.')
    const item=select(db,'SELECT * FROM media WHERE id=? AND trashed=0',mediaColumns).get(id)
    check(item,'File not found.',404)
    return attachment(item,origin)
  }
  check(method==='wp.uploadFile' || method==='metaWeblog.newMediaObject','Unknown media method.',-32601)
  check(struct(arg) && Object.keys(arg).every(key=>uploadKeys.includes(key)),'Invalid media upload fields.')
  const {name,bits,type='',post_id:parent=0,overwrite=false}=arg
  check(typeof name==='string' && name.length<=255 && name===name.trim() && !/[\/\\:\x00-\x1f\x7f<>]/.test(name) &&
    /^[^.].*\.[a-z0-9]+$/i.test(name),'Use a filename with an extension and no path.')
  check(typeof type==='string' && type.length<=100,'Invalid MIME type.')
  check(number(parent)===0,'Upload media separately and insert its URL into the post.')
  check(overwrite===false || overwrite===0,'Overwriting media is not supported.')
  check(Buffer.isBuffer(bits) && bits.length,'Supply file bytes as XML-RPC base64.')
  check(bits.length<=8*1024*1024,'XML-RPC uploads must be 8 MiB or smaller.',413)
  check(typeof verify==='function','Unable to verify the upload.',403)
  const item=await media.uploadBuffer({...arg,name,bits,type:type.toLowerCase()},verify)
  const result=attachment(item,origin)
  return {...result,id:item.id,file:item.name,url:result.link}
}
