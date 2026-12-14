import {spawn as spawnProcess} from 'node:child_process'
import type {SpawnOptions} from 'node:child_process'
import type {EventEmitter} from 'node:events'
import {isIP} from 'node:net'

export interface MailOptions {
  path?:string
  from?:string
  smtp?:{host:string;port?:number;security?:'tls'|'starttls';user:string;password:string}
  spawn?:(command:string,args:string[],options:SpawnOptions)=>Pick<EventEmitter,'once'> & {stdin:Pick<EventEmitter,'once'> & {end:(message:string)=>unknown}}
}
export type Mail=NonNullable<ReturnType<typeof createMail>>

// Only bare, single mailboxes are accepted. Never interpolate display names,
// site content, request headers or user-provided messages into mail headers.
function mailbox(value:unknown):value is string {
  return typeof value==='string' && value.length<=254 && !value.includes('..') &&
    /^[a-z0-9_+][a-z0-9_+.-]*@[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(value)
}

function operatorMail():MailOptions {
  const {PLINTH_SENDMAIL_PATH:path,PLINTH_MAIL_FROM:from,PLINTH_SMTP_HOST:host,PLINTH_SMTP_PORT:port,
    PLINTH_SMTP_SECURITY:security,PLINTH_SMTP_USER:user,PLINTH_SMTP_PASSWORD:password}=process.env
  if([host,port,security,user,password].every(value=>value===undefined)) return {path,from}
  if(security!==undefined && security!=='tls' && security!=='starttls') throw Error('Set PLINTH_SMTP_SECURITY to tls or starttls.')
  if(port!==undefined && !/^[1-9]\d{0,4}$/.test(port)) throw Error('Set PLINTH_SMTP_PORT to a port number.')
  return {path,from,smtp:{host:host??'',user:user??'',password:password??'',security,port:port===undefined?undefined:Number(port)}}
}

export function createMail(origin:string,options:MailOptions|null=operatorMail()) {
  if (!options || (!options.path && !options.from && !options.smtp)) return null
  const {path,from,smtp,spawn=spawnProcess}=options
  if(smtp) {
    if(path!==undefined) throw Error('Choose either PLINTH_SENDMAIL_PATH or SMTP, not both.')
    if(!mailbox(from)) throw Error('Set one bare PLINTH_MAIL_FROM address.')
    const {host,user,password,port}=smtp
    if(!host || host.length>253 || (!isIP(host) && !host.split('.').every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))))
      throw Error('Set PLINTH_SMTP_HOST to a hostname or IP address.')
    if(port!==undefined && (!Number.isInteger(port) || port<1 || port>65535)) throw Error('Set PLINTH_SMTP_PORT between 1 and 65535.')
    if(!user.trim() || !password.trim() || /[\x00-\x1f]/.test(user+password)) throw Error('Set PLINTH_SMTP_USER and PLINTH_SMTP_PASSWORD.')
  } else if (typeof path!=='string' || !path.startsWith('/') || /[\x00-\x1f]/.test(path) || !mailbox(from)) {
    throw Error('Set an absolute PLINTH_SENDMAIL_PATH and one bare PLINTH_MAIL_FROM address, or unset both.')
  }
  if (typeof origin!=='string' || !origin.startsWith('https://') || new URL(origin).origin!==origin) {
    throw Error('Mail requires a configured HTTPS site origin.')
  }
  const messages:Record<string,[string,string,string?]>={
    invite:['Your Plinth invitation','Choose a password to join this site. This invitation expires in 24 hours.'],
    reset:['Reset your Plinth password','Choose a new password within 30 minutes. If you did not request this, ignore this email.'],
    privacy:['Confirm your privacy request','Review and confirm your privacy request within 24 hours. If you did not request this, ignore this email.'],
    note:['New Plinth editorial note','Sign in to review a note in the editor.'],
    signup:['New Plinth registration','A new subscriber joined the site. Review accounts in People.','/admin/people'],
    forms:['New Plinth Forms response','Sign in to review the response in the Plinth Forms inbox.','/admin/plugins?responses=PlinthForms'],
    formsCapacity:['Plinth Forms inbox capacity warning','A new response brought the shared inbox to at least 90 of 100 responses. Export the responses and delete those you no longer need. At 100, new responses cannot be saved.','/admin/plugins?responses=PlinthForms'],
    moderation:['Comment awaiting review','A new comment is waiting for moderation. Open Comments to review it.','/admin/comments']
  }
  const send=async(kind:string,to:string,link?:string)=>{
    if (!mailbox(to) || !Object.hasOwn(messages,kind)) return false
    const [subject,intro,section]=messages[kind]
    const prefix=kind==='privacy'?'/api/privacy/verify#':'/admin/login#'+kind+'='
    if (!section && (typeof link!=='string' || (kind==='note'?
      !/^\/admin\?(page|template)=[\w-]{1,100}&note=[\w-]{36}$/.test(link):
      !link.startsWith(prefix) || !/^[\w-]{43}$/.test(link.slice(prefix.length))))) return false
    const message=[
      'From: '+from,'To: '+to,'Subject: '+subject,'Date: '+new Date().toUTCString(),
      'MIME-Version: 1.0','Content-Type: text/plain; charset=us-ascii','',
      intro,'',origin+(section || link),''
    ].join('\r\n')
    if(smtp) {
      try {
        const {createTransport}=await import('nodemailer')
        const secure=(smtp.security??'tls')==='tls'
        const client=createTransport({
          host:smtp.host,port:smtp.port??(secure?465:587),secure,requireTLS:!secure,forceAuth:true,
          tls:{rejectUnauthorized:true,minVersion:'TLSv1.2'},auth:{user:smtp.user,pass:smtp.password},
          disableFileAccess:true,disableUrlAccess:true,connectionTimeout:15000,greetingTimeout:15000,socketTimeout:15000
        })
        const result=await client.sendMail({raw:message,envelope:{from,to:[to]},signal:AbortSignal.timeout(15000)})
        return result.accepted.length===1
      } catch {
        // A relay error can contain credentials, recipient details or message data.
        return false
      }
    }
    return new Promise<boolean>(done=>{
      // Only the trusted local mailer receives message data, over stdin.
      try {
        const child=spawn(path!,['-i','-t'],{
          shell:false,stdio:['pipe','ignore','ignore'],timeout:15000,killSignal:'SIGKILL',
          env:{PATH:'/usr/bin:/bin:/usr/sbin:/sbin'}
        })
        child.once('error',()=>done(false))
        if(!child.stdin) return done(false)
        child.stdin.once('error',()=>done(false))
        child.once('close',code=>done(code===0))
        child.stdin.end(message)
      } catch {done(false)}
    })
  }
  return {send}
}
