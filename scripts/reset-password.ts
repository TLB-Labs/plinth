import {existsSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {projectRoot} from '../server/paths.ts'
import {newPassword} from '../server/admin/accounts.ts'
import {message} from '../server/input.ts'
import {openDatabase} from '../server/sqlite.ts'

try {
  if(process.argv.length!==3 || process.stdin.isTTY) throw Error('Usage: pipe a new password into npm run reset-password -- email@example.com')
  const path=join(process.env.PLINTH_DATA || join(projectRoot,'data'), 'plinth.sqlite')
  if(!existsSync(path)) throw Error('No Plinth database found. Check PLINTH_DATA.')
  const password=await newPassword(readFileSync(0,'utf8').replace(/\r?\n$/,''))
  const db=openDatabase(path,'write')
  try {
    const result=db.prepare('UPDATE accounts SET password=? WHERE email=? AND disabled=0').run(password,process.argv[2].trim().toLowerCase())
    if(!result.changes) throw Error('Active account not found.')
    console.log('Password changed. All sessions and application passwords have been revoked.')
  } finally {db.close()}
} catch(error) {
  console.error(message(error))
  process.exitCode=1
}
