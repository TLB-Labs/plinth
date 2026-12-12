import {DatabaseSync} from 'node:sqlite'
import {existsSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {newPassword} from '../server/admin/accounts.ts'

import {message} from '../server/input.ts'

try {
  if(process.argv.length!==3 || process.stdin.isTTY) throw Error('Usage: pipe a new password into node scripts/reset-password.ts email@example.com')
  const path=join(process.env.PLINTH_DATA || fileURLToPath(new URL('../data/',import.meta.url)), 'plinth.sqlite')
  if(!existsSync(path)) throw Error('No Plinth database found. Check PLINTH_DATA.')
  const password=await newPassword(readFileSync(0,'utf8').replace(/\r?\n$/,''))
  const db=new DatabaseSync(path)
  try {
    const result=db.prepare('UPDATE accounts SET password=? WHERE email=? AND disabled=0').run(password,process.argv[2].trim().toLowerCase())
    if(!result.changes) throw Error('Active account not found.')
    console.log('Password changed. All sessions and application passwords have been revoked.')
  } finally {db.close()}
} catch(error) {
  console.error(message(error))
  process.exitCode=1
}
