import type {LookupFunction} from 'node:net'
import type {IncomingMessage,OutgoingHttpHeaders} from 'node:http'
import {lookup} from 'node:dns'
import https from 'node:https'
import {isIP} from 'node:net'
import ipaddr from 'ipaddr.js'
import {check} from '../content/content-store.ts'

export function sourceURL(value:unknown) {
  const url=typeof value==='string' && value.length<=2000 && URL.parse(value)
  check(url && url.protocol==='https:' && !url.port && !url.username && !url.password && !url.hash &&
    !isIP(url.hostname) && /^[a-z0-9.-]+\.[a-z][a-z0-9-]*$/i.test(url.hostname) &&
    !/\.(?:localhost|local|internal|onion|arpa)$/i.test(url.hostname),'Choose a public HTTPS URL without credentials, a port or a fragment.')
  return url.href
}

export function referencePeers(origin:string|undefined,approved?:string,setting='PLINTH_PINGBACK_ORIGINS') {
  if(!origin?.startsWith('https://') || !approved) return
  const peers=new Set(approved.split(',').map(value=>value.trim()).filter(Boolean))
  if(!peers.size) return
  if(peers.size>20 || [...peers].some(peer=>peer===origin || URL.parse(peer)?.origin!==peer || sourceURL(peer)!==peer+'/')) {
    throw Error(setting+' requires up to 20 other public HTTPS origins without trailing slashes.')
  }
  return peers
}

export function publicAddress(ip:string) {
  if(!isIP(ip)) return false
  const address=ipaddr.parse(ip)
  if(address.kind()==='ipv6' && !address.match(ipaddr.parse('2000::'),3)) return false
  return address.range()==='unicast'
}

// Validate the addresses handed directly to the TLS socket. No second DNS
// lookup, pooled socket, credentials, redirect, or secondary request.
const publicLookup:LookupFunction=(host,options,callback)=>{
  lookup(host,{all:true},(error,rows)=>{
    if(error || !rows.length || rows.some(row=>!publicAddress(row.address))) return callback(Error('Unavailable source'),[])
    if(options.all) callback(null,rows)
    else callback(null,rows[0].address,rows[0].family)
  })
}

export async function requestPublic(address:string,accept:string,limit:number,data?:string|URLSearchParams) {
  const url=sourceURL(address)
  const headers:OutgoingHttpHeaders={Accept:accept,'Accept-Encoding':'identity'}
  const options:https.RequestOptions={agent:false,lookup:publicLookup,signal:AbortSignal.timeout(6500),headers}
  const response=await new Promise<IncomingMessage>((resolve,reject)=>{
    if(data===undefined) https.get(url,options,resolve).on('error',reject)
    else {
      const body=data.toString()
      headers['Content-Type']=typeof data==='string'?'text/xml; charset=UTF-8':'application/x-www-form-urlencoded; charset=UTF-8'
      headers['Content-Length']=Buffer.byteLength(body)
      https.request(url,{...options,method:'POST'},resolve).on('error',reject).end(body)
    }
  })
  if(response.statusCode!==200 || (response.headers['content-encoding'] || 'identity')!=='identity') {
    response.destroy()
    throw Error('Unsupported response')
  }
  const chunks:Buffer[]=[]
  let size=0
  for await(const chunk of response) {
    size+=chunk.length
    check(size<=limit,'Response is too large.',413)
    chunks.push(chunk)
  }
  return {bytes:Buffer.concat(chunks),headers:response.headers}
}
