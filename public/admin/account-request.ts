import type {User} from '../../types/admin.ts'
import {t} from './admin-i18n.ts'
import {clearRecovery} from '../editor/recovery.ts'

// Only known validation messages are interface labels. Leave other server text intact.
const validation=new Set([
  'Use a password between 15 and 256 characters.',
  'Enter a valid email address.',
  'Enter a display name of up to 100 characters.',
  'Use up to 1,000 characters for the biography.',
  'Use a complete HTTP or HTTPS website address without sign-in details.',
  'Choose an available dashboard language.',
  'That email is already in use.',
  'That email is reserved for an invitation.',
  'Choose an image from this site’s media library.',
  'Incorrect email or password.',
  'Use a new authenticator code or an unused recovery code.',
  'This sign-in has expired. Start again.',
  'The authenticator key is unavailable. Contact the site operator or use a recovery code.',
  'Start authenticator setup again.',
  'Two-step sign-in is already on.',
  'Enter an application name of up to 80 characters.',
  'Type the account email address to confirm removal.',
  'Too many attempts. Try again in a minute.',
  'Sign in again to continue.',
  'Registration is closed.',
  'This link is invalid or has expired. Ask an administrator for a new one.'
])

export function account():Promise<{user:User|null,mailEnabled:boolean,registration:boolean,privacyURL?:string}>
export function account<T=unknown>(path:string,data?:object):Promise<T>
export async function account(path='', data?:object):Promise<unknown> {
  const response = await fetch('/api/account' + path, data ? {method:'POST',
    headers:{'X-Plinth':'editor','Content-Type':'application/json'},body:JSON.stringify(data)} : {})
  const result = await response.json()
  if (!response.ok) {
    if (!validation.has(result.error)) throw Error(result.error)
    throw Object.assign(Error(t(result.error)),{messageKey:result.error})
  }
  if (['/logout','/challenge','/setup','/password','/two-factor/enable','/two-factor/disable','/two-factor/codes'].includes(path) || (path==='/login' && result.user)) clearRecovery()
  return result
}
