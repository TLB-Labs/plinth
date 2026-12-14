import {account} from './account-request.ts'
import {adminLanguage,t} from './admin-i18n.ts'
import { escape as esc } from '../site/render.ts'
import { icon, required, errorMessage } from './manage-ui.ts'

const symbols = {ok:'circle-check',issue:'triangle-alert',review:'circle-help',info:'info'}
const labels = {ok:'Passed',issue:'Needs attention',review:'Review',info:'Information'}

type HealthLevel=keyof typeof symbols
export type HealthCheck={id:string,title:string,detail:string,level:HealthLevel,href:string,label:string,examples:{href:string,label:string}[]}
export type HealthReport={checks:HealthCheck[],checkedAt:string,info:Record<string,string|number|boolean>&{databaseBytes:number}}
function row(check:HealthCheck) {
  const examples = check.examples.map(({href,label})=>`<a href="${esc(href)}">${esc(label)}</a>`).join('')
  return `<div class="sh-check" data-level="${check.level}">
    ${icon(symbols[check.level],18)}
    <div><strong>${esc(check.title)}</strong><p>${esc(check.detail)}</p>
      ${examples ? '<div class="sh-examples m-row">Examples '+examples+'</div>' : ''}</div>
    <a href="${esc(check.href)}">${esc(check.label)} ${icon('arrow-up-right',13)}</a></div>`
}

function report({checks,info,checkedAt}:HealthReport) {
  const section = (level:HealthLevel,rows:HealthCheck[]) => `<details ${level==='issue'||level==='review'||level==='info'?'open':''}>
    <summary>${labels[level]} (${rows.length})</summary>${rows.map(row).join('')}</details>`
  return `<div class="sh-runtime m-row">
    <span>Plinth ${esc(info.plinth)}</span><span>Node.js ${esc(info.node)}</span><span>SQLite ${esc(info.sqlite)}</span>
    <span>${esc(new Date(checkedAt).toLocaleString())}</span></div>
    ${(['issue','review','info','ok'] as const).map(level=>{
      const rows = checks.filter(c=>c.level===level)
      return rows.length ? section(level,rows) : ''
    }).join('')}
    <div class="m-row"><button type="button" class="mb" data-copy-info>${icon('copy',15)}Copy system info</button>
      <small>Versions, database mode, counts and sizes only.</small></div>
    <div class="m-form" hidden><label>System info<textarea readonly rows="8"></textarea></label></div>`
}

type Security={
  since:number,passwordFailures:number,codeFailures:number,limited:number,recoveries:number,
  total:number,protected:number,admins:number,protectedAdmins:number,sessions:number,apps:number,
  hasOwner:boolean,https:boolean,registration:boolean,keyAvailable:boolean
}
function security(data:Security) {
  const check=(level:HealthLevel,title:string,detail:string,href:string,label:string)=>row({level,title:t(title),detail,href,label:t(label),id:'',examples:[]})
  const date=new Date(data.since).toLocaleString(adminLanguage(),{dateStyle:'medium',timeStyle:'short'})
  const activity=[
    ['Failed password checks',data.passwordFailures],['Failed code checks',data.codeFailures],
    ['Rate-limited checks',data.limited],['Recovery codes used',data.recoveries]
  ] as const
  return `<dl class="sh-security">${activity.map(([label,count])=>`<div><dt>${esc(t(label))}</dt><dd>${count}</dd></div>`).join('')}</dl>
    <p>${esc(t('Since this server started on {date}. Password and code checks are limited separately to six failures per account per minute.',{date}))}</p>
    ${data.keyAvailable?'':check('issue','Two-step sign-in',t('Restore the original plinth-totp.key before relying on authenticator codes.'),'#backup-guide','Back up and restore')}
    ${data.hasOwner?check(data.admins===data.protectedAdmins?'ok':'review','Two-step sign-in',
      t('{covered} of {admins} administrators and {protected} of {total} active accounts use an authenticator.',{covered:data.protectedAdmins,admins:data.admins,protected:data.protected,total:data.total}),'/admin/people#profile','My profile'):
      check('issue','Create the owner account',t('Set up sign-in before sharing this site.'),'/admin/people','People')}
    ${data.hasOwner?check('info','Signed-in sessions',t('Active sessions: {sessions}. Application passwords: {apps}. Revoke access you no longer use.',{sessions:data.sessions,apps:data.apps}),'/admin/people#profile','My profile'):''}
    ${check(data.registration?'review':'ok','Membership',t(data.registration?'Public registration is open. Keep it open only if needed.':'Public registration is closed.'),'/admin/settings','Settings')}
    ${check(data.https?'ok':'review','HTTPS',t(data.https?'This dashboard uses HTTPS.':'Use HTTPS before allowing remote sign-in.'),'#site-health','Site health')}`
}

export async function mountHealth(root:HTMLElement) {
  root.innerHTML = `<section id="site-health" class="m-card sh-tool" aria-labelledby="sh-title">
    <div class="m-row"><h2 id="sh-title">${icon('activity',19)}Site health</h2>
      <button class="mb primary" type="button" data-run>Run checks</button></div>
    <p>Review local storage, access, publication and the working site’s links and images. No external requests or site changes.</p>
    <p role="status"></p><div class="sh-report"></div></section>
    <section class="m-card sh-tool" id="security" aria-labelledby="sh-security">
      <div class="m-row"><h2 id="sh-security">${icon('shield-check',19)}${esc(t('Sign-in security'))}</h2>
        <button class="mb" type="button" data-refresh-security>${esc(t('Refresh'))}</button></div>
      <div data-security aria-live="polite"></div>
    </section>
    <section class="m-card sh-tool" id="backup-guide" aria-labelledby="sh-backup">
      <h2 id="sh-backup">${icon('database-backup',19)}Back up and restore</h2>
      <p>Backups include the database, private accounts, history and original uploads, including Trash. Check Backup originals in Site health first. Keep the entire directory secure. It is unencrypted.</p>
      <details><summary>Show terminal commands</summary>
        <div class="sh-guide">
          <p>Run from the Plinth project folder. Use a new private directory for each command. Set <code>PLINTH_DATA</code> to the site's data folder if it differs from <code>data/</code>. Back up each network site separately.</p>
          <strong>Create a snapshot while the site is online</strong>
          <pre><code>npm run backup -- create ../plinth-backup</code></pre>
          <p>If the database copy reaches 60 seconds or the SQLite log grows by 128 MiB, check free space, pause writes and retry in a new directory.</p>
          <strong>Restore a trusted snapshot into a new data folder</strong>
          <pre><code>npm run backup -- restore ../plinth-backup ../restored-site</code></pre>
          <p>Review saved plugin and theme source before installing it separately. Check for personal data erased since the snapshot.</p>
          <p>${esc(t('Back up plinth-totp.key separately. Restore it beside the database and replace recovery codes after signing in.'))}</p>
          <strong>Verify the restored copy on another port (macOS or Linux)</strong>
          <pre><code>PLINTH_DATA=../restored-site PORT=4091 npm start</code></pre>
          <p>Use a local shell without hosted settings and a separate browser profile. Sign in again and check the live site and draft. Reissue application passwords and outstanding requests after switching over.</p>
        </div></details>
    </section>`
  const $ = <T extends HTMLElement=HTMLElement>(selector:string)=>required<T>(root,selector)
  const button = $<HTMLButtonElement>('[data-run]'), notice = $('[role=status]'), output = $('.sh-report')
  button.onclick = async () => {
    button.disabled = true
    notice.textContent = 'Checking this site…'
    output.replaceChildren()
    try {
      const response = await fetch('/api/health')
      const data:HealthReport&{error?:string} = await response.json()
      if (!response.ok) throw Error(data.error || 'Could not check this site.')
      const issues = data.checks.filter(c=>c.level==='issue').length
      notice.textContent = issues ? (issues===1?'One check needs attention.':issues+' checks need attention.') : 'Checks complete. No blocking issues found.'
      output.innerHTML = report(data)
      $('.sh-report a[href="#backup-guide"]').onclick = () => {$<HTMLDetailsElement>('#backup-guide details').open=true}
      $('[data-copy-info]').onclick = async () => {
        const text = JSON.stringify(data.info,null,2)
        try {
          await navigator.clipboard.writeText(text)
          notice.textContent = 'System information copied.'
        } catch {
          const field = $<HTMLTextAreaElement>('textarea')
          field.value = text
          field.closest<HTMLElement>('.m-form')!.hidden = false
          field.select()
          notice.textContent = 'Copy the selected system information.'
        }
      }
      button.textContent = 'Run again'
    } catch (error) {notice.textContent = errorMessage(error)}
    finally {button.disabled=false}
  }
  const refresh=$<HTMLButtonElement>('[data-refresh-security]')
  const summary=$('[data-security]')
  async function loadSecurity() {
    refresh.disabled=true
    try {summary.innerHTML=security(await account<Security>('/security'))}
    catch(error) {summary.textContent=errorMessage(error)}
    finally {refresh.disabled=false}
  }
  refresh.onclick=loadSecurity
  await loadSecurity()
}
