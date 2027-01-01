import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { readArchive } from './daily-intake.mjs'
import { reportPath, dailyRoot } from '../src/dailyFormat.js'
import { reportVideos } from './daily-output.mjs'
import { catalog, isAffiliate, isPublisher } from '../src/catalog.js'
import { buildTopics,scopeIndex } from '../src/dailyTopics.js'

const issues=readArchive()
const latest=issues[0]
const server=await preview({preview:{host:'127.0.0.1',port:0,open:false},logLevel:'error'})
const baseURL='http://127.0.0.1:'+server.httpServer.address().port
let browser
try {
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined})
  const errors=[]
  const context=await browser.newContext({baseURL,reducedMotion:'reduce'})
  await context.route('**/*',route=>{
    const u=new URL(route.request().url())
    if (u.origin!==baseURL || u.pathname.startsWith('/api/')) {
      errors.push(u.origin+u.pathname)
      return route.abort()
    }
    return route.continue()
  })
  await mkdir('.hostinger',{recursive:true})
  const page=await context.newPage()
  page.setDefaultTimeout(7000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error') errors.push(m.text())})
  async function layout(name,width) {
    await page.setViewportSize({width,height:width<600?820:900})
    await page.evaluate(()=>document.fonts.ready)
    const flags=await page.evaluate(()=>{
      const rows=[...document.querySelectorAll('.header-inner nav a,.header-inner .brand,.header-inner .tools,.daily-desk,.dr-number,.daily-strip strong')]
      const clipped=rows.filter(el=>{
        const b=el.getBoundingClientRect()
        return b.height && (b.right>innerWidth+1 || b.left<0 || el.scrollWidth>el.clientWidth+2 && el.clientWidth>0)
      }).map(el=>el.className||el.textContent)
      if(document.documentElement.scrollWidth>innerWidth) clipped.push('document')
      return clipped
    })
    assert.deepEqual(flags,[],name+' '+width+' '+JSON.stringify(flags))
    if(process.env.DAILY_SHOTS && [390,1280].includes(width))
      await page.screenshot({path:'.hostinger/'+name+'-'+width+'.png',animations:'disabled'})
  }
  await page.goto('/',{waitUntil:'networkidle'})
  assert.equal(await page.locator('.daily-strip strong').innerText(),latest.title)
  for (const width of [1440,1391,1280,1251,1200,1171,1100,1024,1001,820,390,320]) await layout('home',width)
  await page.locator('.daily-link strong').click()
  await page.waitForURL(reportPath(latest))
  assert.equal(await page.locator('h1').innerText(),latest.title)
  assert.equal(await page.locator('.dr-finding').count(),latest.findings.length)
  const scopes=scopeIndex(issues)
  const latestLinks=await page.locator('.dr-finding .dr-line a').evaluateAll(els=>els.map(a=>a.getAttribute('href')))
  assert.deepEqual(latestLinks,scopes.get(latest.issue_id).flatMap(([c,p])=>[
    c && dailyRoot+'country/'+c+'/',p && dailyRoot+'platform/'+p+'/',
  ].filter(Boolean)))
  assert.equal(await page.locator('.daily-video').count(),Number(reportVideos().has(latest.issue_id)))
  for (const width of [320,390,768,1280]) await layout('article',width)
  await page.locator('nav[aria-label="Main"] a[href="/daily-reports/"]').click()
  await page.waitForURL(dailyRoot)
  for (const width of [320,390,768,1280]) await layout('archive',width)
  const input=page.getByRole('searchbox')
  await input.fill(issues.at(-1).issue_id)
  const result=page.locator('.dr-row')
  assert.equal(await result.count(),1)
  assert.equal(await result.getAttribute('href'),reportPath(issues.at(-1)))
  await input.fill('no-such-report-00')
  assert.equal(await result.count(),0)
  assert.match(await page.locator('#find-reports [role="status"]').innerText(),/No reports match/)
  const clear=page.getByRole('button',{name:'Clear filters',exact:true})
  await clear.click()
  assert.ok(await input.evaluate(el=>document.activeElement===el))
  assert.equal(await result.count(),issues.length-1)
  await input.fill('#'+Number(latest.issue_id.slice(8)))
  assert.equal(await result.count(),1)
  assert.equal(await result.getAttribute('href'),reportPath(latest))
  await clear.click()
  const topics=buildTopics(issues)
  const country=page.getByRole('combobox',{name:'Country',exact:true})
  const platform=page.getByRole('combobox',{name:'Platform',exact:true})
  const pair=[...scopes.values()].flat().find(([c,p])=>c && p)
  if(pair) {
    const [c,p]=pair
    await country.selectOption(c)
    await platform.selectOption(p)
    const matching=issues.filter(i=>scopes.get(i.issue_id).some(([m,n])=>m===c && n===p))
    assert.deepEqual(await result.evaluateAll(els=>els.map(a=>a.getAttribute('href'))),matching.map(reportPath))
    await layout('filters',320)
    await clear.click()
    assert.equal(await country.inputValue(),'')
    assert.equal(await platform.inputValue(),'')
    assert.equal(await result.count(),issues.length-1)
  }
  for(const topic of topics) {
    await page.goto(topic.path,{waitUntil:'domcontentloaded'})
    await page.locator('.dt-hero h1').waitFor()
    assert.equal(await page.locator('h1').count(),1)
    assert.equal(await page.locator('.dt-finding').count(),topic.items.slice(0,12).flatMap(r=>r.findings).length)
    for(const width of [320,390,1280]) await layout('topic-'+topic.slug,width)
    const channel=topic.kind==='platform' && catalog.find(i=>i.name===topic.name && !isAffiliate(i) && !isPublisher(i))
    if(channel) {
      const profile='/channels/'+channel.id+'/'
      await page.locator('main a[href="'+profile+'"]').click()
      await page.waitForURL(profile)
      await page.locator('main a[href="'+topic.path+'"]').waitFor()
      await layout('linked-profile-'+channel.id,390)
    }
  }
  await page.goto(dailyRoot,{waitUntil:'networkidle'})
  await page.setViewportSize({width:390,height:820})
  await page.locator('.mobile-menu').click()
  await layout('nav',390)
  assert.ok(await page.locator('nav[aria-label="Main"] a[href="/daily-reports/"]').isVisible())
  assert.deepEqual(errors,[])
  console.log('Daily reports passed at 320–1440 px, including navigation, home, article, media, search, hydration and local requests.')
} finally {
  await browser?.close()
  await server.close()
}
