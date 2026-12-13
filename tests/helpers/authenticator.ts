import {totp} from '../../server/admin/two-factor.ts'

export function authenticator(secret:string,offset=0) {
  const bits=Array.from(secret,letter=>'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(letter).toString(2).padStart(5,'0')).join('')
  const seed=Buffer.from(bits.match(/.{8}/g)!.map(byte=>Number.parseInt(byte,2)))
  return totp(seed,Math.floor(Date.now()/30000)+offset)
}
