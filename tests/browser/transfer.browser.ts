import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {chromium} from 'playwright'
import {createCMS} from '../../server.ts'
import {port} from '../helpers/http.ts'

test('Tools shows late WordPress conflicts before offering local uploads or draft confirmation',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-transfer-'))
  const server=createCMS(dir,{starter:'blank'})
  t.after(async()=>{
    if(server.listening) await new Promise<void>(done=>server.close(()=>done()))
    rmSync(dir,{recursive:true,force:true})
  })
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const page=await browser.newPage()
  page.setDefaultTimeout(6000)
  await page.goto('http://127.0.0.1:'+port(server)+'/admin/tools')
  const rows=Array.from({length:21},(_,i)=>`<item><title>Entry ${i}</title><wp:post_type>page</wp:post_type></item>`).join('')
  const xml=`<rss><channel><wp:wxr_version>1.2</wp:wxr_version><wp:base_blog_url>https://old.test</wp:base_blog_url>
    ${rows}<item><title>Services team</title><wp:post_type>page</wp:post_type><wp:post_id>1</wp:post_id>
    <wp:post_name>team</wp:post_name><link>https://old.test/services/team/</link></item>
    <item><title>Careers &amp; team</title><wp:post_type>page</wp:post_type><wp:post_id>2</wp:post_id>
    <wp:post_name>team</wp:post_name><link>https://old.test/careers/team/</link></item>
    <item><title>Openings</title><wp:post_type>page</wp:post_type><wp:post_parent>2</wp:post_parent></item>
    <item><title>Directory</title><wp:post_type>page</wp:post_type><content:encoded><![CDATA[
    <p><a href="/careers/team/">Careers</a></p><img class="wp-image-3" src="/photo.jpg">]]></content:encoded></item>
    <item><wp:post_type>attachment</wp:post_type><wp:post_id>3</wp:post_id><wp:status>inherit</wp:status>
    <wp:attachment_url>https://old.test/photo.jpg</wp:attachment_url></item></channel></rss>`
  const preview=async(source:string)=>{
    await page.getByLabel('Export file').setInputFiles({name:'pages.xml',mimeType:'text/xml',buffer:Buffer.from(source)})
    await page.getByRole('button',{name:'Preview import'}).click()
  }
  await preview(xml)
  await page.getByText('WordPress import blocked.').waitFor()
  const report=page.locator('.tr-plan')
  assert.match(await report.innerText(),/Files already uploaded remain in Media.*Services team.*Careers & team.*Openings.*Directory/s)
  assert.equal(await page.getByLabel('Individual files').count(),0)
  assert.equal(await page.getByRole('button',{name:'Import into draft'}).count(),0)
  await preview(xml.replace('>team</wp:post_name>','>services-team</wp:post_name>'))
  await page.getByLabel('Individual files').waitFor()
  assert.ok(await page.getByRole('button',{name:'Import into draft'}).isDisabled())
})
