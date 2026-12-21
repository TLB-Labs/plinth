import {imageAttrs, pluginRows, publicEntries, type Plugin, type PluginField} from 'plinth-cms'

const sessions = {
  type: 'rows', key: 'sessions', label: 'Workshops', rowLabel: 'Workshop',
  min: 2, max: 12,
  columns: [{type: 'text', key: 'name', label: 'Workshop name', default: 'New workshop'}],
  default: JSON.stringify([{name: 'Field recording'}, {name: 'Screen printing'}])
} satisfies PluginField

// Share the same defaults and checks with the server companion.
export function workshops(values?: Readonly<Record<string, string>>) {
  const rows = pluginRows(sessions, values?.sessions ?? sessions.default)
  const names = rows?.map(row => row.name.trim()) ?? []
  if (!names.length || names.some(name => !name || name.length > 180)) return null
  return new Set(names).size === names.length ? names : null
}

export default {
  apiVersion: 1,
  title: 'Studio events',
  description: 'List venue notes and let readers vote for the next workshop.',
  icon: 'calendar',
  defaults: {width: 100},
  fields: [
    {type: 'image', key: 'poster', label: 'Decorative photo', default: ''},
    sessions,
    {type: 'boolean', key: 'open', label: 'Collect votes', default: 'false'}
  ],
  css: `
    .site .studio-events {display:grid;gap:1rem;padding:clamp(1rem,4cqw,2rem);border:1px solid currentColor;border-radius:1rem}
    .site .studio-events :is(h2,p,ul) {margin:0}
    .site .studio-events ul {list-style:disc;padding-inline-start:1.25rem}
    .site .studio-events a {text-decoration:underline}
    .site .studio-events img {width:100%;height:auto;border-radius:.5rem}
    .site .studio-events :is(form,label) {display:grid;gap:.75rem;min-width:0}
    .site .studio-events :is(button,select) {font:inherit;min-height:44px;padding:.6rem;border:1px solid currentColor;border-radius:.4rem}
    .site .studio-events select {width:100%;background:var(--paper);color:var(--ink)}
    .site .studio-events button {background:var(--ink);color:var(--paper);cursor:pointer}
    .site .studio-events button:disabled {opacity:.65}
  `,
  render(block, escape, {site, page, edit, mediaURL}) {
    const photo = mediaURL(block.values?.poster)
    const image = photo ? '<img alt="" loading="lazy" src="' + escape(photo) + '"' +
      imageAttrs(site.image?.(photo), 'auto, 100vw') + '>' : ''
    const items: string[] = []
    for (const post of publicEntries(site, {details: true, fields: ['venue']})) {
      if (!post.fields.venue?.trim()) continue
      const date = post.date ? ' · <time datetime="' + escape(post.date) + '">' + escape(post.date.slice(0, 10)) + '</time>' : ''
      items.push('<li><a href="' + escape(post.url) + '">' + escape(post.title) + '</a> · ' +
        escape(post.fields.venue) + date + '</li>')
      if (items.length === 6) break
    }
    const venues = items.length ? '<ul>' + items.join('') + '</ul>' : '<p>No venue notes yet.</p>'
    const names = workshops(block.values)
    const preview = edit || site.previewPart
    let vote = ''
    if (block.values?.open === 'true' && names && (preview || !page.visibility || page.visibility === 'public')) {
      vote = '<form method="post" data-entry="' + escape(page.id) + '" data-block="' + escape(block.id) + '"' +
        (preview ? ' data-preview' : '') + '><label>Which workshop should we run next?' +
        '<select name="Workshop" required><option value="">Choose a workshop</option>' +
        names.map(name => '<option value="' + escape(name) + '">' + escape(name) + '</option>').join('') +
        '</select></label><input name="website" hidden tabindex="-1" autocomplete="off">' +
        '<button type="submit" disabled>Send vote</button><p role="status"></p></form>'
    }
    return '<section class="studio-events"><h2>Studio events</h2>' + image + venues + vote + '</section>'
  },
  mount(element, signal) {
    const form = element.querySelector<HTMLFormElement>('.studio-events form')
    if (!form) return
    const submit = form.querySelector('button')!
    const status = form.querySelector<HTMLElement>('[role=status]')!
    const preview = form.hasAttribute('data-preview') || element.closest('#canvas') || location.pathname.startsWith('/admin')
    submit.disabled = false
    form.addEventListener('submit', async event => {
      event.preventDefault()
      if (submit.disabled) return
      if (preview) {
        status.textContent = 'Preview only. Your vote was not saved.'
        return
      }
      const data = new FormData(form)
      submit.disabled = true
      try {
        const response = await fetch('/api/forms/StudioEvents', {
          method: 'POST', signal, headers: {'Content-Type': 'application/json', 'X-Plinth': 'form'},
          body: JSON.stringify({
            entry: form.dataset.entry, block: form.dataset.block, website: data.get('website'),
            answers: {Workshop: data.get('Workshop')}
          })
        })
        if (!response.ok) {
          status.textContent = response.status === 409 ? 'Voting is full. Your vote was not saved.' :
            'Your vote was not saved. Reload the page or try again later.'
          submit.disabled = false
          return
        }
        form.querySelector('select')!.disabled = true
        status.textContent = 'Thanks. Your vote was saved.'
      } catch {
        if (signal.aborted) return
        status.textContent = 'We could not confirm your vote. Check your connection.'
        submit.disabled = false
      }
    }, {signal})
  }
} satisfies Plugin
