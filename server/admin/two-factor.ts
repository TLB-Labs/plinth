import {createCipheriv,createDecipheriv,createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto'
import {existsSync,readFileSync,writeFileSync} from 'node:fs'
import {dirname,join} from 'node:path'
import encodeQR from 'qr'
import type {DB} from '../types.ts'
import {select} from '../sqlite.ts'
import {check} from '../input.ts'

const digest=(text:string)=>createHash('sha256').update(text).digest('hex')
const invalid='Use a new authenticator code or an unused recovery code.'
const missingKey='The authenticator key is unavailable. Contact the site operator or use a recovery code.'
const expired='This sign-in has expired. Start again.'
const step=()=>Math.floor(Date.now()/30000)

// A 20-byte seed encodes to exactly 32 base32 symbols, with no padding.
function base32(seed:Buffer) {
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let text='',buffer=0,bits=0
  for(const byte of seed) {
    buffer=(buffer<<8)|byte
    bits+=8
    while(bits>=5) {
      bits-=5
      text+=alphabet[(buffer>>>bits)&31]
    }
  }
  return text
}

// RFC 6238, SHA-1 profile for compatibility with authenticator apps.
export function totp(seed:Uint8Array,counter:number) {
  const message=Buffer.alloc(8)
  message.writeBigUInt64BE(BigInt(counter))
  const digest=createHmac('sha1',seed).update(message).digest()
  const value=digest.readUInt32BE(digest[digest.length-1]&15)&0x7fffffff
  return String(value%1000000).padStart(6,'0')
}

function verifyStep(seed:Uint8Array,code:string) {
  check(/^\d{6}$/.test(code),invalid,401)
  const now=step()
  const match=[now,now-1,now+1].find(time=>timingSafeEqual(Buffer.from(totp(seed,time)),Buffer.from(code)))
  check(match!==undefined,invalid,401)
  return match
}

export function createTwoFactor(db:DB) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS account_totp (userId TEXT PRIMARY KEY, seed BLOB NOT NULL, lastStep INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS account_recovery_codes (userId TEXT, hash TEXT, PRIMARY KEY(userId,hash));
    CREATE TABLE IF NOT EXISTS account_challenges (userId TEXT PRIMARY KEY, hash TEXT NOT NULL UNIQUE, expires INTEGER NOT NULL);
    CREATE TRIGGER IF NOT EXISTS revoke_challenges AFTER UPDATE OF password,email,role,disabled ON accounts
    WHEN NEW.password != OLD.password OR NEW.email != OLD.email OR NEW.role != OLD.role OR NEW.disabled != OLD.disabled
    BEGIN
      DELETE FROM account_challenges WHERE userId=OLD.id;
      DELETE FROM account_recovery_codes WHERE userId=OLD.id AND NEW.password='';
      DELETE FROM account_totp WHERE userId=OLD.id AND NEW.password='';
    END;`)
  const enrolled=select(db,'SELECT seed FROM account_totp WHERE userId=?',{seed:'blob'})
  const remaining=select(db,'SELECT count(*) AS n FROM account_recovery_codes WHERE userId=?',{n:'number'})
  const challenge=select(db,'SELECT userId FROM account_challenges WHERE hash=? AND expires>?',{userId:'text'})
  const pending=new Map<string,{session:string,expires:number,seed:Buffer}>()
  const path=db.location()
  const keyPath=path && join(dirname(path),'plinth-totp.key')
  const ephemeral=keyPath?null:randomBytes(32)
  function key(create=false) {
    if(!keyPath && ephemeral) return ephemeral
    check(keyPath,missingKey,503)
    try {
      if(create && !existsSync(keyPath) && !db.prepare('SELECT 1 FROM account_totp LIMIT 1').get())
        writeFileSync(keyPath,randomBytes(32),{flag:'wx',mode:0o600})
      const bytes=readFileSync(keyPath)
      if(bytes.length===32) return bytes
    } catch {}
    throw Object.assign(Error(missingKey),{status:503})
  }
  function encrypt(id:string,seed:Buffer) {
    const iv=randomBytes(12)
    const cipher=createCipheriv('aes-256-gcm',key(true),iv)
    cipher.setAAD(Buffer.from(id))
    const encrypted=Buffer.concat([cipher.update(seed),cipher.final()])
    return Buffer.concat([iv,cipher.getAuthTag(),encrypted])
  }
  function decrypt(id:string,encrypted:Uint8Array) {
    try {
      const cipher=createDecipheriv('aes-256-gcm',key(),encrypted.subarray(0,12))
      cipher.setAAD(Buffer.from(id))
      cipher.setAuthTag(encrypted.subarray(12,28))
      return Buffer.concat([cipher.update(encrypted.subarray(28)),cipher.final()])
    } catch {throw Object.assign(Error(missingKey),{status:503})}
  }
  function keyAvailable() {
    const row=select(db,'SELECT userId,seed FROM account_totp LIMIT 1',{userId:'text',seed:'blob'}).get()
    if(!row) return true
    try {decrypt(row.userId,row.seed);return true} catch {return false}
  }
  function status(id:string) {
    return {enabled:!!enrolled.get(id),remaining:remaining.one(id).n}
  }
  function setup(id:string,session:string,email:string,host:string) {
    check(!enrolled.get(id),'Two-step sign-in is already on.',409)
    check(keyAvailable(),missingKey,503)
    const seed=randomBytes(20),secret=base32(seed)
    const issuer=encodeURIComponent('Plinth '+host.replaceAll(':','-'))
    const url='otpauth://totp/'+issuer+':'+encodeURIComponent(email.replaceAll(':','-'))+'?secret='+secret+'&issuer='+issuer+'&algorithm=SHA1&digits=6&period=30'
    const current={session,seed,expires:Date.now()+600000}
    pending.set(id,current)
    setTimeout(()=>{if(pending.get(id)===current) pending.delete(id)},600000).unref()
    return {secret,qr:encodeQR(url,'data-url',{border:4,scale:4})}
  }
  function start(id:string) {
    if(!enrolled.get(id)) return
    const token=randomBytes(32).toString('base64url')
    db.prepare('INSERT OR REPLACE INTO account_challenges VALUES (?,?,?)').run(id,digest(token),Date.now()+300000)
    return token
  }
  function challenged(token:string) {
    const row=challenge.get(digest(token),Date.now())
    check(row,expired,401)
    return row.userId
  }
  function consume(id:string,code:string) {
    const row=enrolled.get(id)
    check(row,invalid,401)
    if(/^[0-9a-f]{32}$/i.test(code)) {
      check(db.prepare('DELETE FROM account_recovery_codes WHERE userId=? AND hash=?').run(id,digest(code.toLowerCase())).changes,invalid,401)
      return true
    }
    const counter=verifyStep(decrypt(id,row.seed),code)
    check(db.prepare('UPDATE account_totp SET lastStep=? WHERE userId=? AND lastStep<?').run(counter,id,counter).changes,invalid,401)
    return false
  }
  function change(id:string,action:'enable'|'disable'|'codes'|'login',value:unknown,session:string,issueSession:()=>void) {
    const code=typeof value==='string'?value.replace(/[\s-]/g,''):''
    db.exec('BEGIN IMMEDIATE')
    try {
      let recovery=false
      if(action==='enable') {
        const setup=pending.get(id)
        check(setup && setup.session===session && setup.expires>Date.now(),'Start authenticator setup again.',409)
        check(!enrolled.get(id),'Two-step sign-in is already on.',409)
        const counter=verifyStep(setup.seed,code)
        db.prepare('INSERT INTO account_totp VALUES (?,?,?)').run(id,encrypt(id,setup.seed),counter)
      } else {
        if(action==='login') check(challenged(session)===id,expired,401)
        recovery=consume(id,code)
      }
      let codes:string[]|undefined
      if(action!=='login') {
        db.prepare('DELETE FROM account_recovery_codes WHERE userId=?').run(id)
        if(action==='disable') db.prepare('DELETE FROM account_totp WHERE userId=?').run(id)
        else {
          const insert=db.prepare('INSERT INTO account_recovery_codes VALUES (?,?)')
          codes=Array.from({length:10},()=>{
            const raw=randomBytes(16).toString('hex')
            insert.run(id,digest(raw))
            return raw.match(/.{8}/g)!.join('-')
          })
        }
      }
      db.prepare('DELETE FROM account_challenges WHERE userId=?').run(id)
      if(action!=='login' || recovery) db.prepare('DELETE FROM sessions WHERE userId=?').run(id)
      issueSession()
      db.exec('COMMIT')
      pending.delete(id)
      return {codes,recovery}
    } catch(error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  return {status,setup,start,challenged,change,keyAvailable}
}
