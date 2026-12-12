import type {Request} from '../types.ts'

// The main server supplies its configured origin after an exact Host check.
// Adapters without an explicit origin use the connection's own protocol.
export function requestOrigin(req:Pick<Request,'plinthOrigin'|'headers'|'socket'>) {
  return req.plinthOrigin || ('encrypted' in req.socket && req.socket.encrypted?'https://':'http://')+req.headers.host
}
