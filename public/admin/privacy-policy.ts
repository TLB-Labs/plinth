import type {Site} from '../../types/content.ts'
import { isPublic, permalink, postsIndex } from '../site/content.ts'

// Resolve the ID against the publication so unpublished changes stay private.
export function privacyURL(site?:Site|null) {
  const id=site?.settings?.privacyPageId
  if (!id) return ''
  const page=site.pages.find(p=>p.id===id)
  if (page?.type!=='page' || !isPublic(page) || postsIndex(site,page)) return ''
  return permalink(site,page)
}
