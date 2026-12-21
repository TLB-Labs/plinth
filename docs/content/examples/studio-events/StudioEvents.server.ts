import {RouteError, walkBlocks, type ServerPlugin} from 'plinth-cms'
import {workshops} from './StudioEvents.ts'

export default {
  apiVersion: 1,
  validatePublication({site}) {
    for (const page of [...site.pages, ...(site.templates ?? [])]) {
      if (page.draft || page.trashedAt || page.pending) continue
      let invalid = false
      walkBlocks(page, block => {
        if (block.type === 'plugin-StudioEvents' && block.values?.open === 'true' && !workshops(block.values)) invalid = true
      })
      if (invalid) return page.title + ' needs 2–12 distinct workshop names of up to 180 characters each.'
    }
  },
  formChoices({block}) {
    if (block.values.open !== 'true') return null
    const names = workshops(block.values)
    return names ? {Workshop: names} : null
  },
  routes: {
    venue: {
      method: 'GET',
      permission: 'public',
      handle({site, entries, params}) {
        const slug = params.get('slug')
        if (!slug) throw new RouteError(400, 'Choose a post slug.')
        const post = entries('post', ['venue']).find(row => row.slug === slug)
        if (!post?.fields.venue?.trim()) throw new RouteError(404, 'Venue note not found.')
        return {site: site.name, title: post.title, venue: post.fields.venue, url: post.url, date: post.date}
      }
    }
  }
} satisfies ServerPlugin
