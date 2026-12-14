import type {Plugin} from '../../types/extensions.ts'
import type {Escape} from '../../types/blocks.ts'
import type {startChallenge} from './forms/challenge.ts'
import {fields,formDefinition,limits,matches,resultFor,validAnswer,type Answers,type FormDefinition,type Question} from './forms/schema.ts'

function questionHTML(q:Question,index:number,hidden:boolean,escape:Escape) {
  const label=escape(q.label)+(q.required?'':' <small>(optional)</small>')
  const required=q.required?' required':''
  const field='<fieldset disabled'+(hidden?' hidden':'')+'>'
  if(q.choices.length) {
    const multiple=q.kind==='multiple'
    return field+'<legend>'+label+'</legend>'+q.choices.map(choice=>'<label class="pf-option">'+
      '<input type="'+(multiple?'checkbox':'radio')+'" name="question'+index+'" value="'+escape(choice)+'"'+(multiple?'':required)+'>'+
      '<span>'+escape(choice)+'</span></label>').join('')+'</fieldset>'
  }
  const attrs=' maxlength="'+limits[q.kind]+'"'+required
  const control=q.kind==='message'?'<textarea rows="4"'+attrs+'></textarea>':'<input type="'+q.kind+'"'+attrs+'>'
  return field+'<label>'+label+control+'</label></fieldset>'
}

function protectionHTML(form:FormDefinition,siteKey:string|undefined,escape:Escape) {
  const trap='<label class="pf-website" aria-hidden="true">Leave this field empty'+
    '<input type="text" name="website" tabindex="-1" autocomplete="off"></label>'
  if(form.spam==='local') return trap
  const provider={turnstile:'Cloudflare Turnstile',recaptcha:'Google reCAPTCHA',hcaptcha:'hCaptcha'}[form.spam]
  if(!siteKey) return trap+'<small data-challenge hidden>Verification is unavailable. Please try again later.</small>'
  return trap+'<div data-challenge hidden data-sitekey="'+escape(siteKey)+'">'+
    '<small>To send your response, connect to '+provider+' for a spam check.</small>'+
    '<button type="button" data-challenge-load>Load '+provider+'</button>'+
    '<div data-challenge-widget></div><small data-challenge-status aria-live="polite"></small></div>'
}

function mount(element:HTMLElement,signal:AbortSignal) {
  const form=element.querySelector<HTMLFormElement>('.plinth-form')
  if(!form) return
  const config:FormDefinition=JSON.parse(form.dataset.definition!)
  const preview=form.hasAttribute('data-preview') || !!element.closest('#canvas') || /^\/admin(?:\/|$)/.test(location.pathname)
  const fields=[...form.querySelectorAll('fieldset')]
  const controls=fields.map(field=>[...field.querySelectorAll<HTMLInputElement|HTMLTextAreaElement>('input,textarea')])
  const status=form.querySelector<HTMLElement>('[role=status]')!
  const send=form.querySelector<HTMLButtonElement>('[type=submit]')!
  const back=form.querySelector<HTMLButtonElement>('[data-back]')!
  const step=form.querySelector<HTMLElement>('[data-step]')!
  const restart=form.querySelector<HTMLButtonElement>('[data-restart]')!
  const body=form.querySelector<HTMLElement>('[data-body]')!
  const finish=config.button || (config.collect?'Send response':'Show result')
  const website=form.querySelector<HTMLInputElement>('[name=website]')
  const check=preview?null:form.querySelector<HTMLElement>('[data-challenge]')
  let widget:ReturnType<typeof startChallenge>|undefined
  let current=0,busy=false
  if(check) {
    const load=check.querySelector<HTMLButtonElement>('[data-challenge-load]')
    const note=check.querySelector<HTMLElement>('[data-challenge-status]')
    if(load && note) load.addEventListener('click',async()=>{
      if(check.hidden || busy || load.disabled || config.spam==='local') return
      load.disabled=true
      note.textContent='Loading verification…'
      try {
        const {startChallenge}=await import('./forms/challenge.ts')
        if(signal.aborted || check.hidden) {
          note.textContent=''
          return
        }
        widget=startChallenge(config.spam,check,()=>{
          if(widget?.token) status.textContent=''
          update()
        })
      } catch {
        note.textContent='Could not load verification. Please try again.'
      } finally {
        load.disabled=false
      }
    },{signal})
    signal.addEventListener('abort',()=>widget?.remove(),{once:true})
  }
  function update() {
    const answers:Answers=Object.create(null)
    const visible:number[]=[]
    config.questions.forEach((q,i)=>{
      const active=matches(q,answers)
      const inputs=controls[i]
      if(active) {
        visible.push(i)
        if(q.choices.length) {
          const selected=inputs.filter(input=>input instanceof HTMLInputElement && input.checked).map(input=>input.value)
          answers[q.label]=q.kind==='multiple'?selected:selected[0]??''
        } else answers[q.label]=inputs[0].value
      } else for(const input of inputs) {
        if(input instanceof HTMLInputElement && q.choices.length) input.checked=false
        else input.value=''
      }
      fields[i].hidden=!active || config.steps && i!==current
      fields[i].disabled=busy || fields[i].hidden
    })
    const position=visible.indexOf(current)
    const next=config.steps?visible[position+1]:undefined
    step.textContent=config.steps?'Question '+(position+1):''
    back.hidden=!config.steps || position===0
    if(check) {
      const question=config.questions[current]
      const pendingChoice=config.steps && current<config.questions.length-1 && question.choices.length>0 && !validAnswer(question,answers[question.label])
      check.hidden=next!==undefined || pendingChoice
      if(check.hidden) widget?.remove()
    }
    back.disabled=busy
    send.disabled=busy || !!check && !check.hidden && !widget?.token
    send.textContent=busy?'Sending…':next===undefined && !check?.hidden?finish:'Next'
    return {answers,visible,next,previous:visible[position-1]}
  }
  function move(index:number) {
    status.textContent=''
    current=index
    update()
    controls[current][0].focus()
  }
  form.addEventListener('input',()=>{
    status.textContent=''
    update()
  },{signal})
  back.addEventListener('click',()=>move(update().previous),{signal})
  restart.addEventListener('click',()=>{
    restart.hidden=true
    body.hidden=false
    move(0)
  },{signal})
  form.addEventListener('submit',async event=>{
    event.preventDefault()
    if(busy || body.hidden) return
    const {answers,visible,next}=update()
    for(const i of config.steps?[current]:visible) {
      const q=config.questions[i]
      const input=controls[i][0]
      if(!validAnswer(q,answers[q.label]) || !input.checkValidity()) {
        status.textContent=q.kind==='email'?'Enter a valid email address.':'Please answer “'+q.label+'”.'
        input.focus()
        return
      }
    }
    if(next!==undefined) return move(next)
    if(config.collect && !preview) {
      if(check && !widget?.token) {
        status.textContent='Complete verification before sending your response.'
        status.focus()
        return
      }
      status.textContent=''
      busy=true
      update()
      try {
        const response=await fetch('/api/forms/PlinthForms',{method:'POST',signal,
          headers:{'Content-Type':'application/json','X-Plinth':'form'},
          body:JSON.stringify({entry:form.dataset.entry,block:form.dataset.block,answers,website:website?.value??'',challenge:widget?.token})})
        if(!response.ok) {
          widget?.reset()
          if(response.status===409 || response.status===429) {
            const result=await response.json().catch(()=>null)
            if(typeof result?.error==='string' && result.error.trim()) {
              status.textContent=result.error
              return
            }
          }
          const messages:Record<number,string>={400:'Check your answers or reload the form.',403:'Verification failed. Please try again.',
            404:'This form is no longer available.',503:'Verification is unavailable. Please try again later.',
            413:'Shorten your answers and try again.',429:'Please wait a minute and try again.'}
          status.textContent=messages[response.status] || 'Could not send your response. Please try again.'
          return
        }
      } catch {
        if(signal.aborted) return
        widget?.reset()
        status.textContent='Could not send your response. Check your connection and try again.'
        return
      } finally {
        busy=false
        update()
        if(!signal.aborted && status.textContent) status.focus()
      }
    }
    widget?.remove()
    form.reset()
    body.hidden=true
    restart.hidden=config.collect && !preview
    status.textContent=(preview?'Preview · No answers saved. ':'')+resultFor(config,answers)
    status.focus()
  },{signal})
  update()
}

export default {
  apiVersion:1,
  title:'Plinth Forms',
  description:'Collect contact requests, ask follow-up questions or guide visitors to a result.',
  icon:'list-checks',
  version:'1.0.0',
  defaults:{width:100},
  settings:[{key:'fullContact',type:'text',label:'Contact instructions when the inbox is full',default:''}],
  fields,
  render(block,escape,{site,page,edit}) {
    const form=formDefinition(block.values)
    if(typeof form==='string') return edit || site.previewPart?'<span class="empty-block">'+escape(form)+'</span>':''
    if(form.collect && !edit && !site.previewPart && page.visibility && page.visibility!=='public') return ''
    const preview=edit || site.previewPart?' data-preview':''
    return '<form class="plinth-form" method="post" novalidate aria-label="'+escape(form.title)+'"'+preview+
      ' data-entry="'+escape(page.id)+'" data-block="'+escape(block.id)+'" data-definition="'+escape(JSON.stringify(form))+'">'+
      '<h2>'+escape(form.title)+'</h2><div data-body>'+
      (form.intro?'<p>'+escape(form.intro)+'</p>':'')+
      '<small data-step>'+(form.steps?'Question 1':'')+'</small>'+
      form.questions.map((q,i)=>questionHTML(q,i,!!q.when || form.steps && i>0,escape)).join('')+
      (form.collect && !preview?protectionHTML(form,form.spam==='local'?undefined:site.formSiteKey?.(form.spam),escape):'')+
      '<small>'+(form.collect?'Your answers will be saved for the site administrators.':'Your answers stay in this browser.')+'</small>'+
      '<div class="pf-actions"><button type="button" data-back hidden>Back</button><button type="submit" disabled>'+
      escape(form.steps && form.questions.length>1?'Next':form.button || (form.collect?'Send response':'Show result'))+
      '</button></div><noscript>Enable JavaScript to use this form.</noscript></div>'+
      '<p role="status" tabindex="-1"></p><button type="button" data-restart hidden>Start again</button></form>'
  },
  mount,
  css:`
.site .plinth-form{--line-color:color-mix(in srgb,currentColor 24%,transparent);width:100%;max-width:42rem;padding:clamp(16px,4cqw,36px);border:1px solid var(--line-color);border-radius:16px;line-height:1.5;text-align:start;overflow-wrap:anywhere}
.site .plinth-form h2{font:600 clamp(1.4em,3.2cqw,2em)/1.15 var(--display);letter-spacing:-.035em}
.site .plinth-form [data-body]:not([hidden]){display:grid;gap:1.2em;margin-top:1.2em;grid-template-columns:minmax(0,1fr)}
.site .plinth-form p{white-space:pre-line}
.site .plinth-form small{font-size:.86em;font-weight:400;opacity:.8}
.site .plinth-form [data-step]:empty{display:none}
.site .plinth-form fieldset{padding:0;margin:0;border:none;min-width:0}
.site .plinth-form legend,.site .plinth-form label{padding:0;font-weight:600}
.site .plinth-form .pf-option{display:flex;align-items:center;gap:.75em;margin-top:.5em;padding:.7em .85em;border:1px solid var(--line-color);border-radius:.6em;font-weight:400;cursor:pointer}
.site .plinth-form .pf-option:hover,.site .plinth-form .pf-option:has(:checked){background:color-mix(in srgb,var(--accent) 7%,transparent);border-color:var(--accent)}
.site .plinth-form .pf-option input{flex:none;width:1.1em;height:1.1em;padding:0;margin:0;accent-color:var(--accent)}
.site .plinth-form :is(input[type=text],input[type=email],textarea){display:block;width:100%;height:auto;margin-top:.5em;padding:.7em .85em;border:1px solid var(--line-color);border-radius:.6em;font:400 1em/1.5 var(--body);color:inherit;background:transparent;resize:vertical}
.site .plinth-form .pf-website{position:absolute;top:-10000px;left:0;width:1px;height:1px;overflow:hidden;pointer-events:none}
.site .plinth-form [data-challenge]:not([hidden]){display:grid;gap:.6em;justify-items:start;grid-template-columns:minmax(0,1fr);padding-block:1em;border-block:1px solid var(--line-color)}
.site .plinth-form [data-challenge-widget]{width:100%;overflow-x:auto}
.site .plinth-form [data-challenge-widget]:empty,.site .plinth-form [data-challenge-status]:empty{display:none}
.site .plinth-form .pf-actions{display:flex;align-items:center;gap:1.25em;flex-wrap:wrap}
.site .plinth-form button{font-weight:600;text-decoration:underline;text-underline-offset:.2em}
.site .plinth-form button[type=submit]{background:var(--ink);color:var(--paper);border-radius:.6em;text-decoration:none;padding:.8em 1.25em;max-width:100%}
.site .plinth-form .pf-actions button[type=submit]:disabled{opacity:.55;cursor:not-allowed}
.site .plinth-form :focus-visible{outline:2px solid currentColor;outline-offset:3px}
.site .plinth-form button[type=submit]:focus-visible{outline-color:#101820;box-shadow:0 0 0 3px white}
@media (forced-colors:active){.site .plinth-form button[type=submit]{border:1px solid ButtonBorder}}
.site .plinth-form [role=status]:not(:empty){margin:1em 0 .65em;padding:.85em 1em;border-inline-start:3px solid var(--accent);background:color-mix(in srgb,var(--accent) 7%,transparent)}
`
} satisfies Plugin
