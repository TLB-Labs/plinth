import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {createServer,type Socket} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {createSecureContext,getCACertificates,setDefaultCACertificates,TLSSocket} from 'node:tls'
import {createMail} from '../../server/admin/mail.ts'

const origin='https://cms.example.test'
const from='alerts@example.test',to='owner@example.test'
const smtp={host:'127.0.0.1',user:'relay-user',password:'dummy-secret'}

test('SMTP requires one complete operator configuration and rejects unsafe input without printing values',t=>{
  const saved=process.env
  t.after(()=>{process.env=saved})
  process.env={PLINTH_MAIL_FROM:from,PLINTH_SMTP_HOST:smtp.host,PLINTH_SMTP_USER:smtp.user,PLINTH_SMTP_PASSWORD:smtp.password}
  assert.ok(createMail(origin))
  assert.throws(()=>createMail('http://localhost'),/HTTPS/)
  for(const [key,value] of Object.entries({
    PLINTH_SMTP_HOST:'smtp://dummy-secret@localhost',PLINTH_SMTP_PORT:'65536',PLINTH_SMTP_SECURITY:'plain',
    PLINTH_SMTP_USER:'user\nname',PLINTH_SMTP_PASSWORD:'',PLINTH_SENDMAIL_PATH:'/fake/mail',PLINTH_MAIL_FROM:'invalid'
  })) {
    const valid=process.env
    process.env={...valid,[key]:value}
    assert.throws(()=>createMail(origin),error=>error instanceof Error && /PLINTH_/.test(error.message) && !error.message.includes(smtp.password))
    process.env=valid
  }
})

test('SMTP verifies TLS before authentication, requires STARTTLS upgrades and reports relay rejection',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-smtp-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const key=join(dir,'key.pem'),cert=join(dir,'cert.pem')
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-subj','/CN=localhost',
    '-addext','subjectAltName=IP:127.0.0.1,DNS:localhost','-days','1','-keyout',key,'-out',cert],{stdio:'ignore'})
  const certificate=readFileSync(cert,'utf8')
  const secureContext=createSecureContext({key:readFileSync(key),cert:certificate})
  let implicit=true,refuseUpgrade=false,refuseData=false
  const commands:string[]=[],plain:string[]=[],messages:string[]=[]
  function relay(socket:Socket,greet:boolean) {
    const secure=socket instanceof TLSSocket
    socket.on('error',()=>{})
    if(greet) socket.write('220 localhost ready\r\n')
    let buffer='',data:string[]|undefined
    function read(chunk:Buffer) {
      buffer+=chunk.toString()
      while(buffer.includes('\r\n')) {
        const end=buffer.indexOf('\r\n'),line=buffer.slice(0,end)
        buffer=buffer.slice(end+2)
        if(data) {
          if(line!=='.') {data.push(line);continue}
          messages.push(data.join('\r\n'))
          data=undefined
          socket.write(refuseData?'550 Rejected\r\n':'250 Accepted\r\n')
          continue
        }
        ;(secure?commands:plain).push(line)
        if(line.startsWith('EHLO ')) socket.write('250-localhost\r\n'+(secure?'':'250-STARTTLS\r\n')+'250 AUTH PLAIN\r\n')
        else if(line==='STARTTLS' && !secure && !refuseUpgrade) {
          socket.off('data',read)
          socket.write('220 Upgrade\r\n')
          relay(new TLSSocket(socket,{isServer:true,secureContext}),false)
          return
        } else if(line==='STARTTLS') socket.write('454 TLS unavailable\r\n')
        else if(line.startsWith('AUTH PLAIN ')) socket.write('235 Authenticated\r\n')
        else if(line==='DATA') {data=[];socket.write('354 Continue\r\n')}
        else if(line==='QUIT') socket.end('221 Goodbye\r\n')
        else socket.write('250 OK\r\n')
      }
    }
    socket.on('data',read)
  }
  const connections=new Set<Socket>()
  const server=createServer(socket=>{
    connections.add(socket)
    socket.once('close',()=>connections.delete(socket))
    relay(implicit?new TLSSocket(socket,{isServer:true,secureContext}):socket,true)
  })
  await new Promise<void>(done=>server.listen(0,smtp.host,done))
  t.after(()=>{for(const socket of connections) socket.destroy();server.close()})
  const address=server.address()
  assert.ok(address && typeof address==='object')
  const options={...smtp,port:address.port}
  const mail=createMail(origin,{from,smtp:options})!
  assert.equal(await mail.send('forms',to),false)
  assert.equal(commands.length,0)
  const trusted=getCACertificates('default')
  t.after(()=>setDefaultCACertificates(trusted))
  setDefaultCACertificates([certificate])
  assert.equal(await mail.send('forms',to+'\nBcc: other@example.test'),false)
  assert.equal(await mail.send('forms',to),true)
  assert.ok(commands.includes('AUTH PLAIN '+Buffer.from('\0'+smtp.user+'\0'+smtp.password).toString('base64')))
  assert.ok(commands.includes('MAIL FROM:<'+from+'>'))
  assert.ok(commands.includes('RCPT TO:<'+to+'>'))
  assert.match(messages[0],/Subject: New Plinth Forms response/)
  assert.ok(messages[0].includes(origin+'/admin/plugins?responses=PlinthForms'))
  assert.ok(!messages[0].includes(smtp.password))
  implicit=false
  const upgrade=createMail(origin,{from,smtp:{...options,security:'starttls'}})!
  refuseUpgrade=true
  assert.equal(await upgrade.send('signup',to),false)
  refuseUpgrade=false
  assert.equal(await upgrade.send('reset',to,'/admin/login#reset='+'x'.repeat(43)),true)
  assert.ok(messages[1].includes(origin+'/admin/login#reset='))
  refuseData=true
  assert.equal(await upgrade.send('signup',to),false)
  assert.equal(messages.length,3)
  assert.ok(plain.every(line=>line.startsWith('EHLO ') || line==='STARTTLS'))
})
