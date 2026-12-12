import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {editorScripts} from '../../server/assets/editor-assets.ts'
import {coreRoot} from '../../server/paths.ts'

test('an interactive plugin can load its helpers without making server companions public',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-helpers-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const entry=join(dir,'Widget.ts')
  writeFileSync(entry,'import {label} from "./helpers.ts"; export default {mount(el:HTMLElement){el.textContent=label}}')
  writeFileSync(join(dir,'helpers.ts'),'export const label = "Ready to draw"')
  const compile=()=>editorScripts(coreRoot,{'plugins/Widget':entry})
  const {modules}=await compile()
  assert.equal(modules.length,1)
  assert.match(modules[0].text,/Ready to draw/)
  assert.doesNotMatch(modules[0].text,/helpers\.ts/)
  writeFileSync(entry,'export default {async mount(el:HTMLElement){const {label}=await import("./helpers.ts");el.textContent=label}}')
  const lazy=await compile()
  const boot=lazy.modules.find(file=>file.path.endsWith('Widget.js'))!
  const chunk=lazy.modules.find(file=>file.path.includes('chunks'))!
  assert.equal(lazy.modules.length,2)
  assert.doesNotMatch(boot.text,/Ready to draw/)
  assert.ok(boot.text.includes('./chunks/'+chunk.path.split(/[\\/]/).at(-1)))
  assert.match(chunk.text,/Ready to draw/)
  writeFileSync(join(dir,'Widget.server.ts'),'export const label="private"')
  writeFileSync(join(dir,'helpers.ts'),'export {label} from "./Widget.server.ts"')
  await assert.rejects(compile,/cannot import server companions/)
})
