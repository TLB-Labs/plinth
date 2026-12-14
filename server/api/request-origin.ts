import type {Request} from '../types.ts'
import {isIP} from 'node:net'
import ipaddr from 'ipaddr.js'

// Keep requestAddress exact for callers that need an address. Only resource
// budgets group privacy addresses from the same IPv6 network.
export function sourceGroup(source:string) {
  if(!source.includes(':') || isIP(source)!==6) return source
  const ip=ipaddr.process(source)
  return ip.kind()==='ipv4'?ip.toString():'v6/'+ip.toByteArray().slice(0,8).join('.')
}

// The main server supplies its configured origin after an exact Host check.
// Adapters without an explicit origin use the connection's own protocol.
export function requestOrigin(req:Pick<Request,'plinthOrigin'|'headers'|'socket'>) {
  return req.plinthOrigin || ('encrypted' in req.socket && req.socket.encrypted?'https://':'http://')+req.headers.host
}

// The one trusted hop must replace X-Real-IP. Never pick a value from a chain.
export function requestAddress(req:Request) {
  const peer=req.socket.remoteAddress || 'unknown'
  if(req.plinthProxy!=='loopback' || (peer!=='127.0.0.1' && peer!=='::1' && peer!=='::ffff:127.0.0.1')) return peer
  const address=req.headers['x-real-ip']
  if(typeof address!=='string' || address.includes('%') || !isIP(address)) return peer
  return ipaddr.process(address).toString()
}
