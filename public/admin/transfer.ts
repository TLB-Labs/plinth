import type {ImportReport} from '../../types/transfer.ts'
import {required,errorMessage,replacementSummary} from './manage-ui.ts'
import { escape as esc } from '../site/render.ts'

const icon = (name:string) => `<i aria-hidden="true" style="--tr-icon:url(/icons/${name}.svg)"></i>`
const count = (n=0,one:string,many:string) => n + ' ' + (n===1 ? one : many)

function summary(report:ImportReport) {
  const {added,skipped,protected:locked,reassigned,replaced,terms,entries} = report
  const messages = [
    report.impact && replacementSummary(report.impact),
    replaced && `This replaces the current draft (${count(replaced,'entry','entries')}) and the site configuration. Cookie consent and page counts start off. Any imported Tag Manager ID is removed. To recover the saved draft, open History → Draft recovery copies in the builder.`,
    locked && `${count(locked,'protected entry will become a private draft','protected entries will become private drafts')}. Set a new password before making protected content available.`,
    reassigned && `${count(reassigned,'entry has an unavailable author','entries have unavailable authors')}. Imported drafts will be assigned to you.`,
    report.homeReassigned && 'The homepage author is unavailable. The homepage will stay public and be assigned to you.',
    report.conflicts?.length && 'Kept existing taxonomies with conflicting hierarchies and skipped their imported assignments ('+report.conflicts.join(', ')+').'
  ].filter(Boolean)
  return `<h3>Plinth JSON preview</h3>
    <p>${count(added,'entry','entries')} to import · ${count(skipped,'conflict','conflicts')} skipped${terms ? ' · '+count(terms,'term or schema change','term or schema changes') : ''}</p>
    ${messages.map(message=>`<p class="tr-warning">${esc(message)}</p>`).join('')}
    ${entries.length ? `<details><summary>View ${added>entries.length ? 'first '+entries.length : 'entries'}</summary>
    <ul tabindex="0" aria-label="Entries to import">${entries.map(entry=>`<li><strong>${esc(entry.title)}</strong><span>${esc(entry.type)} · ${esc(entry.url)}</span></li>`).join('')}</ul></details>` : ''}
    ${added || terms ? `<label class="tr-check"><input type="checkbox" required>
      ${replaced ? 'I understand this replaces the current draft, including settings and all existing content.' : 'I have reviewed the changes to the draft.'}</label>
      <button type="button" class="tr-apply" disabled>${replaced ? 'Replace draft' : 'Import into draft'}</button>` : '<p>No changes to import.</p>'}`
}

export function mountTransfer(root:HTMLElement,onImported?:(result:ImportReport)=>unknown) {
  const tool = document.createElement('section')
  tool.className = 'plinth-transfer'
  tool.innerHTML = `<h1>Tools</h1>
    <section><h2>${icon('download')}Export draft</h2>
      <p>Exports include unpublished and private content. Keep the files secure.</p>
      <div class="tr-export"><div><h3>Plinth JSON</h3><p>Pages, posts, editable blocks, terms and site settings. Media files, accounts and history are separate.</p></div>
        <a href="/api/transfer/json" download>Download JSON</a></div>
    </section>
    <section><h2>${icon('upload')}Import content</h2>
      <p>Choose a UTF-8 Plinth JSON export up to 34 MiB. Imports save a draft. Your published site stays unchanged.</p>
      <form>
        <label>Export file<input required type="file" accept=".json,application/json"></label>
        <label>Existing content<select><option value="merge">Merge and skip matching entries</option>
          <option value="replace">Replace entire draft</option></select></label>
        <button type="submit">Preview import</button>
      </form>
      <p role="status"></p><div class="tr-preview"></div>
    </section>`
  root.replaceChildren(tool)
  const $ = <T extends HTMLElement=HTMLElement>(selector:string) => required<T>(tool,selector)
  const form = $<HTMLFormElement>('form'), file = $<HTMLInputElement>('input[type=file]'), mode = $<HTMLSelectElement>('select')
  const preview = $('.tr-preview'), notice = $('form + [role=status]')
  form.onchange = () => {
    preview.replaceChildren()
    notice.textContent = ''
  }
  async function submit(token?:string) {
    if (!file.files?.[0]) return
    if (file.files[0].size>34*1024*1024) { notice.textContent='Choose a file up to 34 MiB.'; return }
    const choice = mode.value
    const headers:Record<string,string> = {'X-Plinth':'editor'}
    if (token) {
      headers['X-Transfer-Preview'] = token
      headers['X-Transfer-Confirm'] = choice
    }
    notice.textContent = token ? 'Saving draft…' : 'Checking file…'
    preview.replaceChildren()
    for (const control of form.querySelectorAll<HTMLInputElement|HTMLButtonElement|HTMLSelectElement>('input,button,select')) control.disabled = true
    try {
      const response = await fetch('/api/transfer/' + (token?'import':'preview') + '?mode=' + choice,
        {method:'POST',headers,body:file.files[0]})
      const result:ImportReport = await response.json()
      if (!response.ok) throw Error(result.error || 'Could not import this file.')
      if (token) {
        form.reset()
        notice.textContent = 'Saved the draft with ' + count(result.added,'imported entry','imported entries') + '. The published site is unchanged.'+
          (result.copyId?' Find the previous draft in the builder under History → Draft recovery copies → Copy '+result.copyId+'.':'')
        onImported?.(result)
        return
      }
      if(choice==='replace' && !result.impact) throw Error('Could not review the replacement. Preview the import again.')
      notice.textContent = ''
      preview.innerHTML = summary(result)
      const confirm = preview.querySelector<HTMLInputElement>('input[type=checkbox]')
      if (confirm && result.token) {
        const apply = $<HTMLButtonElement>('.tr-apply')
        confirm.onchange = () => { apply.disabled = !confirm.checked }
        apply.onclick = () => { if (confirm.checked) submit(result.token) }
      }
    } catch (error) {
      notice.textContent = errorMessage(error)
    } finally {
      for (const control of form.querySelectorAll<HTMLInputElement|HTMLButtonElement|HTMLSelectElement>('input,button,select')) control.disabled = false
    }
  }
  form.onsubmit = event => {event.preventDefault();submit()}
}
