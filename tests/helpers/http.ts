import assert from 'node:assert/strict'
import type {Server} from 'node:http'
import {IncomingMessage,ServerResponse} from 'node:http'
import {Socket} from 'node:net'
import type {Body,Request,User} from '../../server/types.ts'

type RequestFields=Partial<Pick<Request,'url'|'method'|'headers'|'plinthOrigin'>> & {remoteAddress?:string;user?:User|null}

// Exercise the HTTP adapters without connecting to a port.
export function request({remoteAddress,...fields}:RequestFields={}):Request & {user?:User|null} {
  const socket=new Socket()
  if(remoteAddress) Object.defineProperty(socket,'remoteAddress',{value:remoteAddress})
  return Object.assign(new IncomingMessage(socket),{url:'/',method:'GET'},fields)
}
export function response(req:Request) {
  return new ServerResponse(req)
}
export function body(value:unknown):Body {
  return async()=>Buffer.isBuffer(value)?value:Buffer.from(typeof value==='string'?value:JSON.stringify(value)??'')
}

export function port(server:Server) {
  const address=server.address()
  assert.ok(address && typeof address!=='string')
  return address.port
}

export async function publishSite(origin:string,data:object,headers:Record<string,string>={}) {
  const post=(path:string,payload:object)=>fetch(origin+path,{
    method:'POST',headers:{origin,'x-plinth':'editor',...headers},body:JSON.stringify(payload)
  })
  const response=await post('/api/publish/review',data)
  if(!response.ok) return response
  const {review}=await response.json()
  assert.equal(typeof review,'string')
  return post('/api/publish',{...data,review})
}
