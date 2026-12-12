import {spawn as spawnProcess} from 'node:child_process'
import type {SpawnOptions} from 'node:child_process'
import type {EventEmitter} from 'node:events'

export interface MailOptions {
  path?:string
  from?:string
  spawn?:(command:string,args:string[],options:SpawnOptions)=>Pick<EventEmitter,'once'> & {stdin:Pick<EventEmitter,'once'> & {end:(message:string)=>unknown}}
}
export type Mail=NonNullable<ReturnType<typeof createMail>>

// Only bare, single mailboxes are accepted. Never interpolate display names,
// site content, request headers or user-provided messages into mail headers.
function mailbox(value:unknown):value is string {
  return typeof value==='string' && value.length<=254 && !value.includes('..') &&
    /^[a-z0-9_+][a-z0-9_+.-]*@[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(value)
}

export function createMail(origin:string,options:MailOptions|null={path:process.env.PLINTH_SENDMAIL_PATH,from:process.env.PLINTH_MAIL_FROM}) {
  if (!options || (!options.path && !options.from)) return null
  const {path,from,spawn=spawnProcess}=options
  if (typeof path!=='string' || !path.startsWith('/') || /[\x00-\x1f]/.test(path) || !mailbox(from)) {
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
    moderation:['Comment awaiting review','A new comment is waiting for moderation. Open Comments to review it.','/admin/comments']
  }
  const send=(kind:string,to:string,link?:string)=>{
    if (!mailbox(to) || !Object.hasOwn(messages,kind)) return Promise.resolve(false)
    const [subject,intro,section]=messages[kind]
    const prefix=kind==='privacy'?'/api/privacy/verify#':'/admin/login#'+kind+'='
    if (!section && (typeof link!=='string' || (kind==='note'?
      !/^\/admin\?(page|template)=[\w-]{1,100}&note=[\w-]{36}$/.test(link):
      !link.startsWith(prefix) || !/^[\w-]{43}$/.test(link.slice(prefix.length))))) return Promise.resolve(false)
    const message=[
      'From: '+from,'To: '+to,'Subject: '+subject,'Date: '+new Date().toUTCString(),
      'MIME-Version: 1.0','Content-Type: text/plain; charset=us-ascii','',
      intro,'',origin+(section || link),''
    ].join('\r\n')
    return new Promise<boolean>(done=>{
      // Only the trusted local mailer receives message data, over stdin.
      try {
        const child=spawn(path,['-i','-t'],{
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
