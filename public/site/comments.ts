import {translate,numberLabel} from './i18n.ts'

const language=document.documentElement.lang || 'en-GB'
const t=(key:string,values?:Record<string,string|number>)=>translate(language,key,values)
const number=(value:number)=>numberLabel(language,value)
const dates=document.querySelector<HTMLElement>('[data-comments],[data-latest-comments]')?.dataset
const dateStyle=dates?.dateStyle
const dateFormat=new Intl.DateTimeFormat(language,{dateStyle:dateStyle==='short'||dateStyle==='long'||dateStyle==='full'?dateStyle:'medium',timeZone:dates?.timezone || 'UTC'})
const message=(error:unknown)=>error instanceof Error?error.message:String(error)
interface CommentText {name:string,created:string,text:string}
interface ThreadComment extends CommentText {
  id:string
  parentId:string|null
  replyTo:string|null
  depth:number
  erased:number
}
interface Thread {
  comments:ThreadComment[]
  total:number
  page:number
  pages:number
  threadDepth:number
  oldestFirst:boolean
  closed:boolean
  loginRequired:boolean
  viewer:string|null
  requireName:boolean
  requireAddress:boolean
  allowRemember:boolean
  remembered:boolean
}

async function request<T=Thread>(route:string,params:Record<string,string>|string[][],body?:object):Promise<T> {
  const failure=t(body?'Could not post your comment.':'Could not load comments.')
  const response = await fetch('/api/comments'+route+'?'+new URLSearchParams(params),body ? {
    method:'POST',headers:{'Content-Type':'application/json','X-Plinth':'editor'},body:JSON.stringify(body)
  } : {}).catch(()=>{throw Error(failure)})
  const result:T & {error?:string} = await response.json().catch(()=>{throw Error(failure)})
  if (!response.ok) throw Error(result.error ? t(result.error) : failure)
  return result
}
function textElement<K extends keyof HTMLElementTagNameMap>(tag:K,text:string) {
  const el = document.createElement(tag)
  el.textContent = text
  return el
}
function button(label:string,click:()=>void) {
  const el = textElement('button',label)
  el.type = 'button'
  el.onclick = click
  return el
}
function dateElement(created:string) {
  const time = textElement('time',dateFormat.format(new Date(created)))
  time.dateTime = created
  return time
}
function whenVisible(element:Element,load:()=>void) {
  if (!('IntersectionObserver' in window)) return load()
  const observer = new IntersectionObserver(entries=>{
    if (!entries.some(item=>item.isIntersecting)) return
    observer.disconnect()
    load()
  },{rootMargin:'400px'})
  observer.observe(element)
}
const label = (count:number)=>t('comments',{count})
const counts = document.querySelectorAll<HTMLElement>('[data-comment-count]')
function showCount(pageId:string,total:number) {
  for (const el of counts) {
    if (el.dataset.commentCount!==pageId) continue
    el.textContent = el.dataset.format==='suffix' ? ' ('+number(total)+')' : el.dataset.format==='label' ? label(total) : number(total)
  }
}
const countedPages = [...new Set([...counts].map(el=>el.dataset.commentCount!))]
for (let i=0;i<countedPages.length;i+=100) {
  const batch = countedPages.slice(i,i+100)
  request<{total:number}|{counts:Record<string,number>}>('/count',batch.map(id=>['pageId',id])).then(data=>{
    if ('total' in data) showCount(batch[0],data.total)
    else for (const [id,total] of Object.entries(data.counts)) showCount(id,total)
  }).catch(()=>{})
}

async function latest(root:HTMLElement) {
  const body = root.querySelector('.comment-items')!
  try {
    const data = await request<{comments:(CommentText & {title:string,url:string})[]}>('/latest',{limit:root.dataset.latestComments!})
    const list = document.createElement('ol')
    for (const comment of data.comments) {
      const row = document.createElement('li')
      const link = textElement('a',comment.title)
      link.href=comment.url
      row.append(textElement('strong',comment.name),' '+t('on')+' ',link)
      if (root.dataset.date==='true') row.append(dateElement(comment.created))
      if (root.dataset.excerpt==='true') {
        const text=comment.text.replace(/\s+/g,' ')
        row.append(textElement('p',text.length>140 ? text.slice(0,140)+'…' : text))
      }
      list.append(row)
    }
    body.replaceChildren(list.children.length ? list : textElement('p',t('No comments yet.')))
  } catch (error) { body.replaceChildren(textElement('p',message(error)),button(t('Try again'),()=>latest(root))) }
}
const recent = document.querySelectorAll<HTMLElement>('[data-latest-comments]')
for (const root of recent) whenVisible(root,()=>latest(root))

function mountThread(thread:HTMLElement,first:boolean) {
  const pageId = thread.dataset.comments!
  const feed = thread.querySelector('.comment-feed')
  let parentId:string|null = null
  if (first) thread.id='comments'
  function replyTo(comment:ThreadComment|null) {
    const form = thread.querySelector('form')!
    parentId = comment?.id || null
    const note = form.querySelector('.comment-replying')!
    note.replaceChildren()
    if (comment) note.append(t('Replying to {name}',{name:comment.name}),button(t('Cancel reply'),()=>replyTo(null)))
    form.querySelector('[type=submit]')!.textContent=t(comment?'Post reply':'Post comment')
    form.querySelector('textarea')!.focus()
  }
  function entry(comment:ThreadComment,canReply:boolean) {
    const article = document.createElement('article')
    article.dataset.commentId=comment.id
    if (first) article.id = 'comment-'+comment.id
    if (comment.replyTo) {
      article.className = 'comment-reply'
      article.style.setProperty('--comment-level',String(comment.depth-1))
      const note=document.createElement('small')
      const link=textElement('a',t('In reply to {name}',{name:comment.replyTo}))
      link.href='#comment-'+comment.parentId
      link.onclick=event=>{
        if (!first || location.hash===link.hash) {
          event.preventDefault()
          move(1,comment.parentId||'')
        }
      }
      note.append(link)
      article.append(note)
    }
    const name=textElement('strong',comment.name)
    name.dir='auto'
    article.append(name)
    if (thread.dataset.date!=='false') article.append(dateElement(comment.created))
    const body=textElement('p',comment.text)
    body.dir='auto'
    article.append(body)
    if (!comment.erased && canReply) article.append(button(t('Reply'),()=>replyTo(comment)))
    return article
  }
  function show(data:Thread) {
    showCount(pageId,data.total)
    const heading = thread.querySelector('h2')!
    const title = thread.dataset.title
    heading.textContent = thread.dataset.count==='false' ? title || t('Comments') : title ? title+' ('+number(data.total)+')' : label(data.total)
    const canReply = !!thread.querySelector('form')
    const list = thread.querySelector('.comment-list')!
    list.replaceChildren(...data.comments.map(row=>entry(row,canReply && row.depth<data.threadDepth)))
    const nav = thread.querySelector('nav')!
    nav.replaceChildren()
    if (data.pages>1) {
      if (data.page>1) nav.append(button(t(data.oldestFirst?'Older comments':'Newer comments'),()=>move(data.page-1)))
      nav.append(t('Page {page} of {total}',{page:data.page,total:data.pages}))
      if (data.page<data.pages) nav.append(button(t(data.oldestFirst?'Newer comments':'Older comments'),()=>move(data.page+1)))
    }
  }
  function report(error:unknown) {
    thread.querySelector('[role=alert]')!.textContent = message(error)
  }
  function focusComment(id:string) {
    const target = [...thread.querySelectorAll<HTMLElement>('[data-comment-id]')].find(row=>row.dataset.commentId===id)
    if (target) {
      target.tabIndex=-1
      target.focus({preventScroll:true})
      target.scrollIntoView()
    } else thread.querySelector('h2')!.focus()
  }
  async function move(page:number,commentId='') {
    try {
      show(await request('',{pageId,page:String(page),commentId}))
      if (commentId) focusComment(commentId)
      else thread.querySelector('h2')!.focus()
    } catch (error) { report(error) }
  }
  async function submit(event:SubmitEvent) {
    event.preventDefault()
    const form = event.target
    if (!(form instanceof HTMLFormElement)) return
    const submit = form.querySelector<HTMLButtonElement>('[type=submit]')!
    submit.disabled = true
    thread.querySelector('[role=alert]')!.textContent = ''
    thread.querySelector('[role=status]')!.textContent = ''
    try {
      const data:Record<string,FormDataEntryValue|boolean> = Object.fromEntries(new FormData(form))
      const remember=form.querySelector<HTMLInputElement>('[name=remember]')
      if (remember) data.remember=remember.checked
      const result = await request<{status:string,id:string}>('',{pageId},{pageId,parentId,...data})
      form.querySelector('textarea')!.value = ''
      replyTo(null)
      const approved = result.status==='approved'
      thread.querySelector('[role=status]')!.textContent = t(approved ? 'Your comment was published.' : 'Thanks. Your comment is awaiting moderation.')
      if (approved) {
        await move(1,result.id)
        for (const root of recent) latest(root)
      }
    } catch (error) { report(error) }
    finally { submit.disabled = false }
  }
  const targetId = ()=>first && location.hash.match(/^#comment-([\w-]+)$/)?.[1] || ''
  let loading = false
  async function load() {
    if (loading || thread.querySelector('h2')) return
    loading = true
    try {
      const commentId = targetId()
      const data = await request('',{pageId,commentId})
      thread.innerHTML = `<h2 tabindex="-1"></h2>
        <div class="comment-list"></div><nav aria-label="${t('Comment pages')}"></nav>`
      const compose = document.createElement('div')
      compose.className = 'comment-compose'
      if (data.closed) {
        compose.textContent = t('Comments are closed.')
      } else if (data.loginRequired && !data.viewer) {
        compose.innerHTML = '<a href="/admin/login" target="_blank" rel="noopener">'+t('Sign in')+'</a> '+t('and refresh this page to join the discussion.')
      } else {
        compose.innerHTML = `<form method="post"><div class="comment-replying"></div>
          <label><textarea name="text" required rows="4" maxlength="4000"></textarea></label>
          ${data.viewer ? '<small></small>' : `<div class="comment-fields">
            <label>${t(data.requireName?'Name':'Name (optional)')}<input name="name" ${data.requireName?'required':''} autocomplete="name" maxlength="100"></label>
            <label><span>${t(data.requireAddress?'Email (kept private)':'Email (optional, kept private)')}</span><input name="email" type="email" ${data.requireAddress?'required':''} autocomplete="email" maxlength="254"></label>
          </div>${data.allowRemember?`<label class="comment-remember"><input type="checkbox" name="remember" ${data.remembered?'checked':''}>
            ${t('Remember this browser for 90 days with a cookie. Use the same email to be recognized after approval.')}</label>`:''}`}
          <button type="submit">${t('Post comment')}</button></form>`
        compose.querySelector('label')!.prepend(thread.dataset.label || t('Join the discussion'))
        if (data.viewer) compose.querySelector('small')!.textContent = t('Signed in as {name}',{name:data.viewer})
        const form=compose.querySelector('form')!
        if (!data.viewer && thread.dataset.privacyUrl) {
          const policy=textElement('a',t('Privacy policy'))
          policy.href=thread.dataset.privacyUrl
          policy.target='_blank'
          policy.rel='noopener noreferrer'
          form.querySelector('[type=submit]')!.before(policy)
        }
        const remember=form.querySelector<HTMLInputElement>('[name=remember]')
        if (remember && !data.requireAddress) {
          const email=form.querySelector<HTMLInputElement>('[name=email]')!
          const update=()=>{
            email.required=remember.checked
            email.previousElementSibling!.textContent=t(remember.checked?'Email (kept private)':'Email (optional, kept private)')
          }
          remember.onchange=update
          update()
        }
        form.onsubmit = submit
      }
      compose.insertAdjacentHTML('beforeend','<p role="alert"></p><p role="status"></p>')
      if (thread.dataset.position==='after') thread.append(compose)
      else thread.querySelector('h2')!.after(compose)
      if (feed) thread.append(feed)
      show(data)
      if (commentId && commentId===targetId()) focusComment(commentId)
      else if (first && location.hash==='#comments') thread.scrollIntoView()
    } catch (error) {
      thread.replaceChildren(textElement('p',message(error)),button(t('Try again'),load))
    } finally {loading=false}
  }
  if (first) window.addEventListener('hashchange',()=>{
    const id = targetId()
    if (!id) return
    if (!thread.querySelector('h2')) load()
    else if (document.getElementById('comment-'+id)) focusComment(id)
    else move(1,id)
  })
  if (targetId() || (first && location.hash==='#comments')) load()
  else whenVisible(thread,load)
}
document.querySelectorAll<HTMLElement>('[data-comments]').forEach((thread,index)=>mountThread(thread,index===0))
