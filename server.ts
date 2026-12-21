import { createServer, type Server } from 'node:http'
import type {Request, Send, Extensions, MediaPolicy, Store, Accounts, SiteSetup} from './server/types.ts'
import type {Author} from './types/admin.ts'
import type {MailOptions} from './server/admin/mail.ts'
import {record,errorStatus,message} from './server/input.ts'
import {logOperation} from './server/operations.ts'
import {requestAddress} from './server/api/request-origin.ts'
import { gzip } from 'node:zlib'
import { randomUUID } from 'node:crypto'
import { promisify } from 'node:util'
import { openDatabase } from './server/sqlite.ts'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createAccounts, can, requirePermission, passwordHash } from './server/admin/accounts.ts'
import { createMail } from './server/admin/mail.ts'
import { createFonts } from './server/media/fonts.ts'
import { createMedia } from './server/media/media.ts'
import { createFeedReader } from './server/connections/feed-reader.ts'
import { createPageCounts } from './server/admin/page-counts.ts'
import { createRetention } from './server/admin/retention.ts'
import { createPrivacy } from './server/admin/privacy.ts'
import { createNetwork, networkOrigins } from './server/admin/network.ts'
import { createHealth } from './server/admin/health.ts'
import { createDiscussion } from './server/content/discussion.ts'
import { createPingbacks } from './server/connections/pingbacks.ts'
import { createTrackbacks } from './server/connections/trackbacks.ts'
import { referencePeers } from './server/connections/public-request.ts'
import { createTransfer } from './server/transfer/transfer.ts'
import { htmlBlocks } from './server/transfer/html-blocks.ts'
import { createREST } from './server/api/rest.ts'
import { createPackageUpdates } from './server/extensions/package-updates.ts'
import { files, asset, editorRoot, assetRoot, management } from './server/assets/browser.ts'
import { plugins, serverPlugins, themes, safeMode, pluginFailures } from './server/extensions/installed.ts'
import {createPluginRecovery,PluginFailure} from './server/extensions/plugin-recovery.ts'
import { createServerExtensions } from './server/extensions/server-extensions.ts'
import { createForms } from './server/extensions/forms.ts'
import { formSiteKey } from './plugins/official/forms/verify.ts'
import { createCollaboration } from './server/content/collaboration.ts'
import { createContentStore, check } from './server/content/content-store.ts'
import { validBlock } from './public/blocks/blocks.ts'
import {escape} from './public/site/render.ts'
import {adminLanguages,translateAdmin} from './public/admin/admin-i18n.ts'
import {locale,translate} from './public/site/i18n.ts'
import {validateCSS} from './server/extensions/additional-css.ts'
import { compilePublication, previewPage, pageAccess, prepare, serve as serveFile, acceptedEncoding } from './server/content/publication.ts'
import {lucideRoot} from './server/assets/editor-assets.ts'
import {isMain,projectRoot} from './server/paths.ts'

const compress=promisify(gzip)
const sections:Record<string,string|null>={dashboard:'write',posts:'write',pages:'site',library:'write',entries:'site',media:'upload',
  comments:'review',terms:'site',people:null,design:'admin',templates:'admin',network:'admin',plugins:'admin',updates:'admin',navigation:'admin',tools:'admin',settings:'admin'}

const requestLimit=32*1024*1024
async function body(req:Request,max:number) {
  function checkSize(size:number) {
    if(size>max) check(false,max===requestLimit?'The request exceeds 32 MiB (33,554,432 bytes). Send fewer changes at once.':
      'The request exceeds the limit of '+max.toLocaleString('en-US')+' bytes.',413)
  }
  checkSize(Number(req.headers['content-length']))
  const chunks:Buffer[]=[]
  let size=0
  for await(const chunk of req) {
    check(Buffer.isBuffer(chunk),'Expected binary request data')
    size+=chunk.length
    checkSize(size)
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}
async function json(req:Request,max=requestLimit) {
  const raw=await body(req,max)
  let input:unknown
  try {input=JSON.parse(raw.toString('utf8'))} catch {check(false,'Invalid JSON')}
  check(record(input),'Expected a JSON object')
  return input
}

export interface CMSOptions extends SiteSetup {
  origin?:string
  trustedProxy?:string
  child?:boolean
  networkOrigins?:string
  pingbackOrigins?:string
  trackbackOrigins?:string
  mediaPolicy?:()=>MediaPolicy
  networkIssuer?:()=>string|null
  mail?:MailOptions|null
}

function port(server:Server) {
  const address=server.address()
  check(address && typeof address!=='string','Expected a listening TCP server',500)
  return address.port
}

export function createCMS(dir:string,options:CMSOptions={}):Server {
  const endpoint=options.origin?URL.parse(options.origin):null
  check(!options.origin || endpoint,'PLINTH_ORIGIN must be a complete HTTPS origin without a trailing slash.')
  const hosted=endpoint && !options.child
  if(hosted) check(endpoint.protocol==='https:' && endpoint.origin===options.origin,'PLINTH_ORIGIN must be a complete HTTPS origin without a trailing slash.')
  if(options.trustedProxy) check(hosted && options.trustedProxy==='loopback','PLINTH_TRUSTED_PROXY requires loopback and an HTTPS PLINTH_ORIGIN.')
  const origins=networkOrigins(options.origin,options.networkOrigins)
  const peers=hosted && !safeMode && referencePeers(endpoint.origin,options.pingbackOrigins)
  const destinations=hosted && !safeMode && referencePeers(endpoint.origin,options.trackbackOrigins,'PLINTH_TRACKBACK_ORIGINS')
  const mail=hosted?createMail(endpoint.origin,options.mail):null
  const uploads=join(dir,'uploads')
  mkdirSync(dir,{recursive:true,mode:0o700})
  const db=openDatabase(join(dir,'plinth.sqlite'))
  try {
    mkdirSync(uploads,{recursive:true,mode:0o700})
    db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')
  } catch (error) { db.close(); throw error }
  const accounts:Accounts=createAccounts(db,()=>store.published()?.site.settings?.registration===true,()=>store.refresh(false),()=>store,
    {mail,networkIssuer:options.networkIssuer,settings:()=>store.published()?.site.settings})
  if(endpoint?.protocol==='https:' && !accounts.byId('local')?.owner) {
    db.close()
    throw Error('Create an owner account locally before starting with PLINTH_ORIGIN.')
  }
  const feeds=createFeedReader(db,accounts,()=>store,safeMode)
  const media=createMedia(db,uploads,options.mediaPolicy,options.starter!=='blank',plugins)
  const fonts=createFonts(db)
  const hooks=createServerExtensions(db,serverPlugins,plugins,options.origin)
  const recovery=createPluginRecovery(db,plugins,serverPlugins,pluginFailures,safeMode)
  const extensions:Extensions={plugins,themes,hooks,recovery,validateBlock:validBlock,fonts:fonts.list}
  let origin=options.origin || ''
  const discussion=createDiscussion(db,accounts,()=>store.published()?.site,accounts.notifyModeration)
  const store:Store=createContentStore(db,accounts,extensions,(site,mode)=>origin?
    compilePublication({...site,feedSources:feeds.sources(),fonts:fonts.list(),image:media.image,formSiteKey},{plugins,themes,hooks,accounts,origin,assetRoot,safeMode,discussion:discussion.render,...mode}):null,options)
  const pingbacks=peers?createPingbacks({db,discussion,origin,peers,live:store.published}):undefined
  extensions.pingbacks=pingbacks
  const trackbacks=destinations?createTrackbacks(db,origin,destinations,store.published):undefined
  const updates=createPackageUpdates({dir,db,store,accounts,extensions,safeMode})
  extensions.catalog=updates.catalog
  const transfer=createTransfer(store,accounts,extensions)
  const rest=createREST({db,store,accounts,extensions,media,discussion})
  const forms=createForms(db,serverPlugins,()=>store.published()?.site,accounts.notifyForms,options.origin)
  const collaboration=createCollaboration(db,accounts,store,mail)
  const pageCounts=createPageCounts(db)
  const retention=createRetention(db)
  const privacy=createPrivacy(db,accounts,store,mail)
  const health=createHealth({db,store,uploads})
  const access=pageAccess(store,accounts,endpoint?.protocol==='https:')
  const network=options.child || (hosted && !origins)?null:createNetwork({db,dir,accounts,createCMS,origin:()=>origin,origins})
  const devBuild=!endpoint && process.env.PLINTH_DEV==='1'?randomUUID():null
  const serve:typeof serveFile=devBuild?(req,res,send,file,status=200)=>file.type.startsWith('text/html')?
    send(status,file.content,file.type):serveFile(req,res,send,file,status):serveFile
  const server=createServer(async(incoming,res)=>{
    const send:Send=(status,data,mime='application/json',cache='no-store')=>{
      if(devBuild && status!==503 && mime.startsWith('text/html') && (Buffer.isBuffer(data) || typeof data==='string')) {
        data=data.toString().replace('</body>','<script type="module" src="/dev-reload.js" data-plinth-dev="'+devBuild+'"></script></body>')
        cache='no-store'
      }
      res.writeHead(status,{'Content-Type':mime,'Cache-Control':cache,'X-Content-Type-Options':'nosniff',
        'X-Frame-Options':'DENY','Referrer-Policy':res.getHeader('Referrer-Policy')||'strict-origin-when-cross-origin'})
      res.end(mime==='application/json' && !Buffer.isBuffer(data)?JSON.stringify(data):data)
    }
    const redirect=(location:string)=>{
      res.writeHead(302,{Location:location,'Cache-Control':'no-store'})
      res.end()
    }
    const unavailable=()=>{
      res.setHeader('Retry-After','60')
      const {name,language}=store.liveIdentity()
      const code=locale(language).split('-')[0]
      const lang=['fr','es','de'].includes(code)?code:'en'
      const title=escape(translate(lang,'This page is temporarily unavailable'))
      const hint=escape(translate(lang,'Please try again in a minute.'))
      return send(503,`<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
        <style>body{margin:12vh auto;max-width:36rem;padding:0 1.5rem;font:1.125rem/1.5 system-ui,sans-serif;overflow-wrap:anywhere}
        h1{font-size:1.8rem;line-height:1.2}</style></head><body><main>
        <p><bdi>${escape(name)}</bdi></p><h1>${title}</h1><p>${hint}</p></main></body></html>`,'text/html; charset=utf-8')
    }
    try {
      check(incoming.url && incoming.method,'Invalid HTTP request')
      const req:Request=Object.assign(incoming,{url:incoming.url,method:incoming.method})
      const rawPath=req.url.split('?')[0]
      let path=rawPath
      if(rawPath.includes('%') && !rawPath.startsWith('/api/')) {
        try {path=decodeURI(rawPath).normalize('NFC')} catch {check(false,'Invalid URL')}
      }
      const host=req.headers.host
      if(options.trustedProxy==='loopback') req.plinthProxy=options.trustedProxy
      if(network?.dispatch(req,res)) return
      check(endpoint?host===endpoint.host:
        ['127.0.0.1:', 'localhost:'].some(prefix=>host===prefix+port(server)),'Invalid host',403)
      const read=['GET','HEAD'].includes(req.method)
      if(devBuild && read && path==='/_plinth/dev') return send(200,devBuild,'text/plain')
      if(read && (path.startsWith('/_plinth/') || path.startsWith('/_editor/'))) {
        const file=files.get(path)
        if(file) return serve(req,res,send,file)
        const name=path.match(/^\/_(?:plinth|editor)\/[\w-]{22}(\/(?:plugins\/(?:chunks\/)?)?[\w.-]+)$/)?.[1]
        const current=(path.startsWith('/_editor/')?editorRoot:assetRoot)+name
        if(name && files.has(current)) return redirect(current)
        return send(404,null,'text/plain')
      }
      req.plinthOrigin=options.origin || 'http://'+host
      if(read && path==='/api/live') return send(200,{running:true})
      const live=store.published()
      if(read && path==='/api/ready') {
        const ready=store.ready()
        if(!ready) res.setHeader('Retry-After','60')
        return send(ready?200:503,{ready})
      }
      if(!live && !store.ready() && !(path==='/admin' || path.startsWith('/admin/') || path.startsWith('/icons/') ||
        path.startsWith('/uploads/') || path.startsWith('/fonts/') || files.has(path) ||
        path.startsWith('/api/') && !/^\/api\/(v1|forms|pingback|unlock)(\/|$)/.test(path))) {
        return unavailable()
      }
      if(read && live) {
        const file=live.files.get(path)
        if(req.url.length!==rawPath.length || !file && !path.includes('.')) {
          const result=live.resolve(path,req.url.slice(rawPath.length),!!file || live.guarded.has(path))
          if(result?.file) return serve(req,res,send,result.file)
          if(result?.location) {
            const target=new URL(result.location,origin)
            res.writeHead(result.status||302,{Location:target.pathname+target.search,'Cache-Control':'no-store'})
            return res.end()
          }
          if(result?.status===404) return serve(req,res,send,live.notFound,404)
        }
        if(file) {
          if(file.type.startsWith('text/html') && req.method==='GET' && live.site.settings?.pageCounts===true) {
            res.once('finish',()=>{if(res.statusCode===200) pageCounts.add(path)})
          }
          if(pingbacks?.target(live.site,path)) res.setHeader('X-Pingback',origin+'/api/pingback')
          return serve(req,res,send,file)
        }
        const protectedPage=live.guarded.get(path)
        if(protectedPage) {
          const {page,html}=protectedPage
          if(access.allowed(req,page)) return send(200,html.content,html.type)
          if(page.visibility==='password') return send(401,live.prompt(page,false,path),'text/html; charset=utf-8')
          return send(404,live.notFound.content,live.notFound.type)
        }
        if(path==='/feed/comments') return serve(req,res,send,prepare(discussion.feed(live.site,origin,new URL(req.url,origin).searchParams),'application/rss+xml; charset=utf-8'))
        if(path==='/search') return send(200,live.search(new URL(req.url,origin).searchParams),'text/html; charset=utf-8')
        const canonical=path.endsWith('/') && path.length>1?path.slice(0,-1):path
        const destination=live.files.has(canonical)?canonical:store.movedPath(canonical)
        if(destination && destination!==path) {
          res.writeHead(301,{Location:encodeURI(destination)+req.url.slice(rawPath.length),'Cache-Control':'no-cache'})
          return res.end()
        }
      }
      if(read && (path==='/' || path==='/admin/')) return redirect('/admin')
      if(read && path==='/favicon.ico') return send(204,null,'image/x-icon','public, max-age=86400')
      if(read && path.startsWith('/fonts/')) return fonts.asset(req,res,send)
      if(read && path.startsWith('/uploads/')) return await media(req,res,send)
      if(read && /^\/icons\/[a-z0-9-]+\.svg$/.test(path) && !files.has(path)) {
        asset(path,lucideRoot+path)
        files.get(path)!.cache='public, max-age=86400'
      }
      const file=files.get(path)
      if(read && file && path!=='/admin') return serve(req,res,send,file)
      if(path==='/api/pingback') return pingbacks?await pingbacks.receive(req,send,body):send(404,{error:'Not found'})
      if(path==='/api/unlock' && req.method==='POST') {
        check(req.headers.origin===req.plinthOrigin,'Open the password form on this site',403)
        return await access.unlock(new URLSearchParams((await body(req,4096)).toString()),requestAddress(req),res,send)
      }
      if(path==='/api/privacy' || path.startsWith('/api/privacy/')) return await privacy(req,res,send,body)
      if(path.startsWith('/api/account') && await accounts.handle(req,res,path,send,body)) return
      if(path.startsWith('/api/comments') && await discussion.handle(req,res,path,send,body)) return
      if(path.startsWith('/api/forms/')) {
        const id=path.slice('/api/forms/'.length)
        // Allow room for the verification token. The form still limits answers to 16 KiB.
        const result=await forms.submit(req,id,()=>json(req,(id==='PlinthForms'?32:16)*1024))
        return send(201,result)
      }
      if(path==='/api/collaboration' && await collaboration.handle(req,res,path,send,body)) return
      if(path==='/api/v1' || path.startsWith('/api/v1/')) return await rest(req,res,send,body)
      if(path!=='/admin' && !path.startsWith('/admin/') && !path.startsWith('/api/')) {
        if(req.method==='POST' && /\/trackback\/?$/.test(path)) return await discussion.trackback(req,path,send,body)
        if(live && read) return serve(req,res,send,live.notFound,404)
        return send(404,{error:'Not found'})
      }
      const user=accounts.current(req)
      if(!accounts.requireUser(req,res,user)) return
      check(!user.application || path.startsWith('/api/v1/'),'Use a browser sign-in for this request.',403)
      if(!read) {
        const sameOrigin=req.headers.origin===req.plinthOrigin && req.headers['x-plinth']==='editor'
        check(sameOrigin || (user.application && !req.headers.origin && path.startsWith('/api/v1/')),'Only same-origin editor requests are allowed',403)
      }
      if(network && (path==='/api/network'||path.startsWith('/api/network/'))) return await network.handle(req,res,send,body,user)
      if(path==='/api/retry-release') {
        check(req.method==='POST','Use POST.',405)
        return send(200,store.retryRelease(user))
      }
      if(path==='/api/retention') {
        requirePermission(user,'admin')
        check(req.method==='POST','Use POST.',405)
        const input=await json(req,1024)
        const active=accounts.current(req)
        requirePermission(active,'admin')
        check(active.id===user.id,'Sign in again to review retention.',401)
        return send(200,retention(active,input))
      }
      if(path==='/api/plugin-recovery' || path==='/api/plugin-retirement' || path==='/api/plugin-retirement/review') {
        requirePermission(user,'admin')
        check(req.method==='POST','Use POST.',405)
        const input=await json(req,1024)
        const active=accounts.current(req)
        requirePermission(active,'admin')
        check(active.id===user.id,'Sign in again to continue.',401)
        if(path==='/api/plugin-retirement/review') return send(200,store.reviewPlugin(active,input))
        if(path==='/api/plugin-retirement') return send(200,store.retirePlugin(active,input))
        return send(200,await store.removePlugin(active,input))
      }
      if(path==='/api/page-counts') {
        requirePermission(user,'admin')
        if(req.method==='GET') return send(200,pageCounts.report(live))
        check(req.method==='POST','Use GET or POST.',405)
        const input=await json(req,256)
        const active=accounts.current(req)
        requirePermission(active,'admin')
        check(active.id===user.id,'Sign in again to clear page counts.',401)
        check(input.clear===true && Object.keys(input).length===1,'Confirm clearing page counts.')
        return send(200,pageCounts.report(store.published(),true))
      }
      if(path.startsWith('/api/form-inbox/')) {
        requirePermission(user,'admin')
        check(read || req.method==='POST','Use GET or POST.',405)
        const input=read?undefined:await json(req,4096)
        const active=accounts.current(req)
        requirePermission(active,'admin')
        check(active.id===user.id,'Sign in again to review responses.',401)
        return send(200,forms.inbox(path.slice('/api/form-inbox/'.length),input))
      }
      if(path==='/api/trackbacks' && trackbacks) {
        requirePermission(user,'admin')
        if(read) return send(200,trackbacks.sources())
        check(req.method==='POST','Use POST to review or send a Trackback.',405)
        const input=await json(req,16*1024)
        const active=accounts.current(req)
        requirePermission(active,'admin')
        check(active.id===user.id,'Sign in again to send a Trackback.',401)
        return send(200,await trackbacks.submit(input))
      }
      if(path==='/api/feeds') {
        requirePermission(user,'admin')
        check(req.method==='POST','Use POST to manage feeds.',405)
        return send(200,await feeds.handle(await json(req,2*1024*1024),()=>accounts.current(req)))
      }
      if(path==='/api/package-catalog') {
        requirePermission(user,'admin')
        check(read || req.method==='POST','Use GET or POST.',405)
        return send(200,await updates.handle(user,read?undefined:await json(req,64*1024)))
      }
      if(path==='/api/fonts'||path.startsWith('/api/fonts/')) return await fonts.handle(req,res,send,user,body)
      if(path==='/api/uploads' || path==='/api/media' || path.startsWith('/api/media/')) {
        requirePermission(user,read || path==='/api/uploads'?'upload':'site')
        return await media(req,res,send,user)
      }
      if(path.startsWith('/api/transfer/')) {
        requirePermission(user,'admin')
        return await transfer(req,res,send,user)
      }
      if(read) {
        if(path==='/admin/preview') {
          check(!store.diagnostics()?.issues.some(i=>i.draft),'A draft plugin needs repair before preview.',422)
          res.setHeader('X-Robots-Tag','noindex, nofollow')
          res.setHeader('Referrer-Policy','no-referrer')
          const html=previewPage(store.state(user).site,new URL(req.url,req.plinthOrigin).searchParams,user,
            {extensions,accounts,live:live?.site,origin,assetRoot,image:media.image,feedSources:feeds.sources(),discussion:discussion.render})
          return send(200,html,'text/html; charset=utf-8','private, no-store')
        }
        if(path.startsWith('/admin/') && Object.hasOwn(sections,path.slice(7))) {
          const permission=sections[path.slice(7)]
          if((permission && !can(user,permission)) || (path==='/admin/network' && !network?.allowed(user))) {
            const lang=user.adminLanguage && Object.hasOwn(adminLanguages,user.adminLanguage)?user.adminLanguage:'en'
            const t=(key:string)=>escape(translateAdmin(lang,key))
            const title=t('Access denied')
            const dashboard=can(user,'write')
            return send(403,`<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
              <meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title></head>
              <body><main><h1>${title}</h1><p>${t('Your account does not have permission to open this page.')}</p>
              <a href="${dashboard?'/admin/dashboard':'/admin/people#profile'}">${t(dashboard?'Dashboard':'My profile')}</a>
              </main></body></html>`,'text/html; charset=utf-8','private, no-store')
          }
          return serve(req,res,send,management)
        }
        if(path==='/admin') {
          if(!can(user,'write')) return redirect('/admin/people')
          if(store.diagnostics()?.issues.some(i=>i.draft)) return redirect(can(user,'admin')?'/admin/plugins':'/admin/dashboard')
          if(!can(user,'site') && !store.state(user).site.pages.some(p=>!p.trashedAt)) return redirect('/admin/posts')
          return serve(req,res,send,file!)
        }
        if(path==='/api/health') return send(200,await health(user))
        if(path==='/api/site') {
          const view=new URL(req.url,req.plinthOrigin).searchParams.get('view')
          const state=store.state(user,{readOnly:true,view})
          const common={...state,user,canNetwork:!!network?.allowed(user),canPrivacy:can(user,'admin') && (!user.local || !!process.env.PLINTH_PASSWORD),
            canTrackback:trackbacks && can(user,'admin')?true:undefined,
            formCount:view==='entries' && can(user,'admin') && forms.plugins.includes('PlinthForms')?forms.formCount():undefined,
            comments:can(user,'review')?discussion.counts():undefined}
          if(state.view==='navigation') return send(200,common)
          const authors:Author[]=accounts.listAuthors(can(user,'review')?state.site.pages:undefined).map(person=>state.view?
            {id:person.id,name:person.name,disabled:person.disabled}:{...person,...accounts.publicProfile(person.id)})
          if(!authors.some(a=>a.id==='local') && state.site.pages.some(p=>p.authorId==='local')) {
            const local=accounts.publicProfile('local')
            if(local) authors.push(local)
          }
          const result=state.view?{...common,authors}:{...common,safeMode,mailEnabled:!!mail,fonts:fonts.list(),authors,themes,plugins:Object.keys(plugins),
            recovery:can(user,'admin')?store.diagnostics():undefined,
            formPlugins:forms.plugins.length && can(user,'admin')?forms.plugins:undefined,
            pingbacks:pingbacks && can(user,'admin')?pingbacks.status():undefined}
          const key=!state.view?accounts.recoveryKey(req):undefined
          if(req.headers['x-plinth']!=='editor') return send(200,{...result,recoveryKey:key})
          const imageSizes=media.editorImages(state.cover?{pages:[...state.site.pages,{featuredImage:state.cover}]}:state.site)
          const feedSources=!state.view && feeds.sources().length?feeds.sources():undefined
          // Keep the recovery secret separate from compressed author-controlled content.
          const encoding=acceptedEncoding(req.headers['accept-encoding'],{gzip:true})
          if(encoding===null) return send(406,null,'text/plain')
          let data:Buffer=Buffer.from(JSON.stringify({...result,imageSizes,feedSources}))
          if(encoding) {
            data=await compress(data,{level:1})
            const active=accounts.current(req)
            check(active?.id===user.id && active.role===user.role,'Sign in again to open this draft.',401)
            res.setHeader('Content-Encoding',encoding)
          }
          if(key) res.setHeader('X-Plinth-Recovery',key)
          res.setHeader('Vary','X-Plinth, Accept-Encoding')
          res.setHeader('Content-Length',data.length)
          return send(200,data)
        }
        if(path==='/api/releases') return send(200,store.releaseHistory(user,new URL(req.url,req.plinthOrigin).searchParams.get('before')))
        if(path==='/api/styles/history') return send(200,store.styleHistory(user))
        if(path==='/api/package-history') return send(200,store.packageHistory(user))
        const prior=path.match(/^\/api\/package-history\/(theme|plugin)\/([A-Za-z][\w-]*)$/)
        if(prior) return send(200,store.packageHistory(user,prior[1],prior[2]))
        const release=path.match(/^\/api\/releases\/(\d+)$/)
        if(release) {
          if(new URL(req.url,req.plinthOrigin).searchParams.get('review')==='1') {
            return send(200,store.reviewRestore(user,'release',Number(release[1])))
          }
          return send(200,store.release(user,Number(release[1])))
        }
        if(path==='/api/draft-copies') return send(200,store.draftCopies(user,new URL(req.url,req.plinthOrigin).searchParams.get('before')))
        const copy=path.match(/^\/api\/draft-copies\/(\d+)$/)
        if(copy) return send(200,store.reviewRestore(user,'recovery',Number(copy[1])))
        const revision=path.match(/^\/api\/revisions\/([\w-]+)(?:\/(\d+))?$/)
        if(revision) {
          const id=Number(revision[2])
          return send(200,id?store.revisions(user,revision[1],id):store.revisions(user,revision[1]))
        }
      } else if(req.method==='POST') {
        const restore=path.match(/^\/api\/(releases|draft-copies)\/(\d+)\/restore$/)
        if(restore) {
          requirePermission(user,'admin')
          const source=restore[1]==='releases'?'release':'recovery'
          const operation=source==='release'?'release restore':'draft recovery'
          try {
            const input=await json(req,2048)
            const saved=store.restore(user,source,Number(restore[2]),input,()=>{
              const active=accounts.current(req)
              check(active?.id===user.id && active.role===user.role,'Sign in again before replacing the draft.',401)
            })
            logOperation(req.plinthOrigin,operation,'saved',{actorId:user.id})
            return send(200,saved)
          } catch(error) {
            logOperation(req.plinthOrigin,operation,'failed',{actorId:user.id})
            throw error
          }
        }
        if(path==='/api/styles/check') {
          requirePermission(user,'admin')
          const {css}=await json(req,100*1024)
          validateCSS(css)
          return send(200,{valid:true})
        }
        if(path==='/api/blocks/check') {
          requirePermission(user,'write')
          const input=await json(req)
          const active=accounts.current(req)
          check(active?.id===user.id && active.role===user.role,'Sign in again to edit this draft.',401)
          return send(200,store.checkBlocks(user,input))
        }
        if(path==='/api/blocks/convert') {
          requirePermission(user,'write')
          const {html}=await json(req,2*1024*1024)
          check(typeof html==='string','Supply HTML to convert')
          return send(200,{blocks:htmlBlocks(html)})
        }
        if(path==='/api/protection') {
          requirePermission(user,'upload')
          const {password}=await json(req,2048)
          check(typeof password==='string' && password.trim() && password.length<=256,'Choose a page password, up to 256 characters')
          return send(201,{id:store.addProtection(await passwordHash(password,undefined,requestAddress(req)))})
        }
        if(path==='/api/draft' || path==='/api/publish' || path==='/api/publish/review' || path==='/api/publish/paths') {
          const input=await json(req)
          const verify=()=>{
            const active=accounts.current(req)
            check(active?.id===user.id && active.role===user.role && (!input.actorId || input.actorId===user.id),'Sign in again to save',401)
          }
          verify()
          check(typeof input.version==='number','A newer draft exists. Reload before editing further.',409)
          const proposed={...input,version:input.version}
          if(path==='/api/publish/paths') return send(200,store.reviewEntryPaths(user,proposed))
          if(path==='/api/publish/review') return send(200,store.reviewPublication(user,proposed))
          if(path==='/api/publish') return send(200,await store.publish(user,proposed,input.review,verify))
          // Older builders send restored releases through the same unmarked route as edits.
          check(input.intent==='edit','This editor is out of date. Download unsaved work, then reload before saving.',409)
          return send(200,store.save(user,proposed,false,verify))
        }
      }
      send(404,{error:'Not found'})
    } catch(err) {
      if(res.headersSent) return res.destroy()
      if(err instanceof PluginFailure && (incoming.method==='GET' || incoming.method==='HEAD' || incoming.url?.split('?')[0]==='/api/unlock')) return unavailable()
      const status=record(err) && err.code==='ENOENT'?404:errorStatus(err)
      if(status===500 && !errorStatus(err,0)) logOperation(options.origin,'request','failed',{next:'Check the server configuration and site readiness.'})
      const details=record(err) && (incoming.url==='/api/publish' || incoming.url==='/api/draft')?
        {publication:err.publication,issue:err.issue,reason:err.reason}:undefined
      send(status,{error:errorStatus(err,0)?message(err):status===404?'Not found':'Could not complete request',...details})
    }
  })
  server.on('listening',()=>{
    origin=options.origin || 'http://127.0.0.1:'+port(server)
    if(!options.origin) store.refresh()
  })
  server.on('close',()=>{network?.close();pingbacks?.close();updates.close();feeds.close();pageCounts.close();store.close();db.close()})
  return server
}

function startupFailed(error:unknown) {
  // Only identify known settings. Node errors may include paths, credentials or configuration values.
  const reason=message(error)
  const setting=reason.match(/\b(?:PORT|PLINTH_(?:SAFE_MODE|ORIGIN|TRUSTED_PROXY|NETWORK_ORIGINS|PINGBACK_ORIGINS|TRACKBACK_ORIGINS|SMTP_(?:HOST|USER|PASSWORD|SECURITY|PORT)|MAIL_FROM|SENDMAIL_PATH))\b/)?.[0]
  let next='Check PLINTH_DATA, database permissions and the matching project files.'
  if(record(error) && error.code==='EADDRINUSE') next='PORT is in use. Stop the other listener or choose another port.'
  else if(record(error) && error.syscall==='listen') next='Check PORT and permission to listen on loopback.'
  else if(reason.startsWith('Unsupported Plinth database schema')) next='Unsupported Plinth database schema. Use a compatible release or restore a matching pre-upgrade backup.'
  else if(reason.startsWith('Create an owner account')) next='Create an owner account locally before starting with PLINTH_ORIGIN.'
  else if(setting==='PORT') next='Set PORT to a whole number between 0 and 65535.'
  else if(setting==='PLINTH_TRUSTED_PROXY') next='PLINTH_TRUSTED_PROXY requires loopback and an HTTPS PLINTH_ORIGIN.'
  else if(setting==='PLINTH_SAFE_MODE') next='Set PLINTH_SAFE_MODE to 1 or 0.'
  else if(setting==='PLINTH_ORIGIN') next='Set PLINTH_ORIGIN to a complete HTTPS origin without a trailing slash.'
  else if(setting) next='Check '+setting+' and restart Plinth.'
  else if(/network site/i.test(reason)) next='Check PLINTH_NETWORK_ORIGINS for distinct HTTPS hostnames.'
  else if(reason.includes('theme')) next='Build or install the starter theme selected in package.json.'
  else if(reason.includes('package.json') || reason.includes('site name') || error instanceof SyntaxError) next='Check the starter, name and theme in package.json.'
  const origin=process.env.PLINTH_ORIGIN
  logOperation(origin && URL.parse(origin)?.origin===origin?origin:undefined,'startup','failed, public status unconfirmed',{next})
  process.exitCode=1
}

function start() {
  const manifest:unknown=JSON.parse(readFileSync(join(projectRoot,'package.json'),'utf8'))
  const setup=record(manifest) && record(manifest.plinth)?manifest.plinth:{}
  const {starter,name,theme}=setup
  check(starter===undefined || starter==='studio' || starter==='blank','Choose a studio or blank starter in package.json.')
  check(name===undefined || typeof name==='string' && name.trim() && name.length<=120,'Choose a site name of up to 120 characters.')
  check(theme===undefined || typeof theme==='string' && /^[\w-]+$/.test(theme),'Choose a theme name in package.json.')
  const configuredPort=process.env.PORT || '4090'
  const portNumber=Number(configuredPort)
  check(/^\d+$/.test(configuredPort) && portNumber<=65535,'Choose a PORT between 0 and 65535.')
  check(['0','1',undefined].includes(process.env.PLINTH_SAFE_MODE),'Set PLINTH_SAFE_MODE to 1 or 0.')
  const server = createCMS(process.env.PLINTH_DATA || join(projectRoot,'data'),{
    starter,initialSiteName:name,initialTheme:theme,origin:process.env.PLINTH_ORIGIN,trustedProxy:process.env.PLINTH_TRUSTED_PROXY,
    networkOrigins:process.env.PLINTH_NETWORK_ORIGINS,
    pingbackOrigins:process.env.PLINTH_PINGBACK_ORIGINS,trackbackOrigins:process.env.PLINTH_TRACKBACK_ORIGINS})
  for(const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>server.close())
  server.once('error',error=>{
    server.close()
    startupFailed(error)
  })
  server.listen(portNumber, '127.0.0.1', () =>
    console.log('Plinth editor at ' + (process.env.PLINTH_ORIGIN || 'http://127.0.0.1:' + port(server)) + '/admin'+
      (safeMode?' · Safe mode is ON. Operator plugins and publication are disabled for all sites.':'')))
}

if (isMain(import.meta)) {
  try {start()} catch(error) {startupFailed(error)}
}
