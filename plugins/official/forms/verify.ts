import {createHash} from 'node:crypto'
import {check,record} from '../../../server/input.ts'
import type {FormDefinition} from './schema.ts'

type Provider=Exclude<FormDefinition['spam'],'local'>
const endpoints={
  turnstile:'https://challenges.cloudflare.com/turnstile/v0/siteverify',
  recaptcha:'https://www.google.com/recaptcha/api/siteverify',
  hcaptcha:'https://api.hcaptcha.com/siteverify'
} satisfies Record<Provider,string>
const invalid='Complete the spam check and try again.'
const unavailable='The spam check is unavailable. Please try again later.'

function credentials(provider:string) {
  if(!Object.hasOwn(endpoints,provider)) return
  const prefix='PLINTH_'+provider.toUpperCase()
  const sitekey=process.env[prefix+'_SITE_KEY'],secret=process.env[prefix+'_SECRET']
  if(sitekey && secret && sitekey!==secret && /^[\w-]{1,256}$/.test(sitekey) && /^[\x21-\x7e]{1,512}$/.test(secret))
    return {sitekey,secret}
}

export function formSiteKey(provider:string) {
  return credentials(provider)?.sitekey
}

export function createFormVerifier() {
  // Provider redemptions can take time to propagate. Reserve each digest before
  // the network request, including in-flight attempts, for one site only.
  const used=new Map<string,number>()
  return async function verify(provider:Provider,challenge:unknown,origin:string) {
    const config=credentials(provider)
    check(config,unavailable,503)
    check(typeof challenge==='string' && challenge.length<=(provider==='turnstile'?2048:16384) &&
      /^[\x21-\x7e]+$/.test(challenge),invalid,403)
    const now=Date.now()
    for(const [key,until] of used) {
      if(until>now) break
      used.delete(key)
    }
    const digest=createHash('sha256').update(provider+'\0'+challenge).digest('hex')
    check(!used.has(digest),invalid,403)
    check(used.size<720,unavailable,503)
    used.set(digest,now+300000)
    const body=new URLSearchParams({secret:config.secret,response:challenge})
    if(provider==='hcaptcha') body.set('sitekey',config.sitekey)
    let result:unknown
    try {
      const response=await fetch(endpoints[provider],{
        method:'POST',body,redirect:'error',signal:AbortSignal.timeout(5000)
      })
      if(response.ok && !response.redirected) result=await response.json()
    } catch {
      // Never forward a provider, transport or parsing error to the visitor or logs.
    }
    check(record(result) && typeof result.success==='boolean',unavailable,503)
    const errors=result['error-codes']
    if(Array.isArray(errors) && errors.some(code=>['missing-input-secret','invalid-input-secret','sitekey-secret-mismatch','internal-error'].includes(code)))
      check(false,unavailable,503)
    check(result.success && typeof result.hostname==='string' && result.hostname.toLowerCase()===new URL(origin).hostname &&
      (provider!=='turnstile' || result.action==='plinth_forms'),invalid,403)
    const current=credentials(provider)
    check(current?.sitekey===config.sitekey && current.secret===config.secret,unavailable,503)
  }
}
