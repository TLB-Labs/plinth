import {fileURLToPath} from 'node:url'

// Source checkouts are complete sites. A released runtime lives in
// node_modules and npm runs its commands from the developer's project.
export const coreRoot=fileURLToPath(new URL('../',import.meta.url))
export const source=import.meta.filename.endsWith('.ts')
export const projectRoot=source?coreRoot:process.cwd()
export const scriptExtension=source?'.ts':'.js'
