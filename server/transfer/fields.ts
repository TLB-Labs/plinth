import {slugify} from '../../public/site/content.ts'
import type {Entry} from '../types.ts'
import type {ImportReport} from '../../types/transfer.ts'

export const slug = (value:string) => slugify(value).slice(0,250).replace(/-$/,'')

export const custom = (name:string)=>/^[a-z][a-z0-9_-]{0,31}$/.test(name || '') &&
  !/^(wp_|attachment$|revision$|nav_menu|custom_css|customize_|oembed_|user_request|shop_order|shop_coupon|action-scheduler|acf-|scheduled-action|constructor$|prototype$)/.test(name)

// Use the same rules for custom field selection in both transfer directions.
export const fieldAllowed = (key:string,value:string)=>/^[a-zA-Z][\w-]{0,79}$/.test(key || '') &&
  !/pass|token|secret|private|key|auth|cookie|session|email|phone|address|customer|payment|login|nonce|credential|^wordpress_|^constructor$|^prototype$/i.test(key) &&
  !!value && value.length<=30000 && !/^\s*(?:[aOsibd]:\d+[:;]|[\[{<])|[\x00-\x08]|<\/?[a-z][^>]*>|@[^\s]+\.|(?:password|pass|token|nonce|key|signature|secret)\s*[:=]/i.test(value)

// Imported passwords cannot be used without the original local protection record.
export function protect(page:Entry,report:ImportReport) {
  page.visibility = 'private'
  page.draft = true
  delete page.passwordId
  delete page.publishAt
  report.protected++
}
