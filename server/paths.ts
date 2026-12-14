import {fileURLToPath} from 'node:url'
import {existsSync,realpathSync} from 'node:fs'

// Node 24.0 and 24.1 predate import.meta.main. Resolve linked launch paths on those versions.
export function isMain(meta:ImportMeta) {
  return meta.main ?? (!!process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1])===meta.filename)
}

// Source checkouts are complete sites. A released runtime lives in
// node_modules and npm runs its commands from the developer's project.
export const coreRoot=fileURLToPath(new URL('../',import.meta.url))
export const source=import.meta.filename.endsWith('.ts')
export const projectRoot=source?coreRoot:process.cwd()
export const scriptExtension=source?'.ts':'.js'
