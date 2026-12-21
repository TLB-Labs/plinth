import type {Input} from './types.ts'

export const draftLimit=32*1024*1024
export function checkDraftSize(content:string) {
  check(Buffer.byteLength(content)<draftLimit,'The resulting site draft must be smaller than 32 MiB (33,554,432 bytes). Reduce the draft and save again.',413)
}

export function check(ok:unknown, message='Invalid content', status=400):asserts ok {
  if (!ok) throw Object.assign(new Error(message),{status})
}
export function checkDraftKeys(value:unknown,depth=0) {
  if (!value || typeof value!=='object') return
  check(depth<100,'JSON nesting is too deep.')
  for (const [key,child] of Object.entries(value)) {
    check(!['__proto__','prototype','constructor'].includes(key),'Unsafe key in draft.')
    checkDraftKeys(child,depth+1)
  }
}
export function record(value:unknown):value is Input {
  return value!==null && typeof value==='object' && !Array.isArray(value)
}
export function jsonObject(text:string|Buffer):Input {
  const value:unknown=JSON.parse(text.toString())
  if(!record(value)) throw Object.assign(new Error('Expected an object.'),{status:400})
  return value
}
// A deliberate client response from a trusted route. Other exceptions stay private.
export class RouteError extends Error {
  readonly status:number
  constructor(status:number,message:string) {
    if(!Number.isInteger(status) || status<400 || status>499 || typeof message!=='string' || !message.trim() || message.length>500)
      throw new TypeError('Use a 4xx status and a public message of 1 to 500 characters.')
    super(message)
    this.name='RouteError'
    this.status=status
    Object.freeze(this)
  }
}

export function errorStatus(error:unknown,defaultStatus=500) {
  return record(error) && typeof error.status==='number' ? error.status : defaultStatus
}
export function message(error:unknown) {
  return error instanceof Error?error.message:String(error)
}
