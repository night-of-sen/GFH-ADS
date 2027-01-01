// Verify a built site or the same public routes on Ads. No authentication,
// redirects, source links, ad endpoints or remote-provided URLs are followed.
import { readFile } from 'node:fs/promises'
import { isDeepStrictEqual } from 'node:util'
import { readArchive } from './daily-intake.mjs'
import { reportVideos } from './daily-output.mjs'
import { buildTopics,topicIndex } from '../src/dailyTopics.js'
import { dailyRoot, reportPath, summary } from '../src/dailyFormat.js'

const origin = 'https://ads.globalfacthub.com'
const live = process.argv[2] === '--live'
function requireCheck(ok, message) {
  if (!ok) throw Error(message)
}

async function get(path) {
  if (!live) {
    const file = new URL('../dist' + path + (path.endsWith('/') ? 'index.html' : ''), import.meta.url)
    try { return await readFile(file, 'utf8') }
    catch { throw Error(path + ' missing or unreadable in dist. Run npm run build first.') }
  }
  const signal = AbortSignal.timeout(20000)
  try {
    const response = await fetch(origin + path, {
      method: 'GET', redirect: 'error', credentials: 'omit', cache: 'no-store', signal,
    })
    if (response.status !== 200) {
      await response.body?.cancel()
      throw Error('HTTP ' + response.status)
    }
    return await response.text()
  } catch (error) {
    const detail = signal.aborted ? 'timed out after 20 seconds'
      : /^HTTP \d+$/.test(error.message) ? error.message : 'GET failed or redirected'
    throw Error(path + ' ' + detail)
  }
}

// Read only the known static markup emitted by React and scripts/pages.mjs.
const named = { amp:'&', quot:'"', apos:"'", lt:'<', gt:'>', nbsp:' ' }
function decode(value) {
  return value.replace(/&(amp|quot|apos|lt|gt|nbsp|#\d{1,7}|#x[\da-f]{1,6});/gi, (_, key) => {
    const token = key.toLowerCase()
    if (named[token]) return named[token]
    const code = Number(token.slice(1).replace(/^x/, '0x'))
    return code <= 0x10ffff ? String.fromCodePoint(code) : '\uFFFD'
  })
}
const compact = value => value.replace(/\s+/g, ' ').trim()
const visible = markup => compact(decode(markup.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ')))
const anchors = markup => [...markup.matchAll(/<a\b[^>]*?\shref="([^"]*)"[^>]*>/gi)].map(m => m[1])
const escapeURL = url => url.replaceAll('&','&amp;').replaceAll("'",'&#x27;')
const hasLink = (markup, path) => anchors(markup).some(href => href === path || href === origin + path)

function checkPage(path, html) {
  const check = (ok, message) => requireCheck(ok, path + ' ' + message)
  const main = html.match(/<main\b[^>]*>[\s\S]*?<\/main>/i)?.[0]
  check(main && /<h1\b/i.test(html), 'missing page content')
  const canonical = [...html.matchAll(/<link\b[^>]*\brel="canonical"[^>]*>/gi)]
  check(canonical.length === 1 && canonical[0][0].includes('href="' + origin + path + '"'), 'wrong canonical')
  const nav = html.match(/<nav\b[^>]*aria-label="Main"[^>]*>[\s\S]*?<\/nav>/i)?.[0]
  check(nav && hasLink(nav, dailyRoot), 'missing Daily Reports in the main navigation')
  return main
}

async function verify() {
  const args=process.argv.slice(live?3:2)
  requireCheck(!args.length || (args.length===2 && args[0]==='--issue' && /^GFH-ADS-\d{3,8}$/.test(args[1])),
    'Usage: node scripts/check-daily.mjs [--live] [--issue GFH-ADS-NNN]')
  const issues = readArchive()
  const target=issues.find(i=>i.issue_id===args[1])
  requireCheck(!args.length || target, 'Requested edition has not been published.')
  const issue = issues[0]
  requireCheck(issue, 'No validated English reports in the local archive.')
  const latest = reportPath(issue)
  const url = origin + latest
  const media=reportVideos()
  const pages=new Set(['/', dailyRoot, latest, '/reports/', '/tools/',
    ...issues.filter((i,n)=>!live || n<7 || i===target || media.has(i.issue_id)).map(reportPath)])
  for (const path of pages) {
    const html = await get(path)
    const main = checkPage(path, html)
    requireCheck(html.includes('/lumiere/gfh-switcher.js') && html.includes('/lumiere/manrope.woff2'),'Missing Lumière frame on '+path)
    if (path === '/' || path === dailyRoot) {
      requireCheck(hasLink(html, latest), path + ' missing the latest report link')
    }
    const article=issues.find(i=>reportPath(i)===path)
    if (!article) continue
    const issue=article
    const payload=JSON.parse(html.match(/id="daily-data">([^<]+)<\/script>/)?.[1] || '{}')
    const {video:attached,links:related,scopes,...content}=payload.archive?.[0] || {}
    requireCheck(isDeepStrictEqual(content,issue) && isDeepStrictEqual(attached,media.get(issue.issue_id)),
      'Published report differs from reviewed data on '+path)
    const graphs=[...html.matchAll(/<script type="application\/ld\+json">([^<]+)<\/script>/g)].map(m=>JSON.parse(m[1]))
    const schema=graphs.find(s=>s['@type']==='Article')
    requireCheck(schema?.headline===issue.title && schema.mainEntityOfPage===origin+path &&
      graphs.some(s=>s['@type']==='BreadcrumbList') && Boolean(schema.video)===media.has(issue.issue_id),
      'Invalid article metadata on '+path)
    const headings = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)]
    requireCheck(headings.length === 1 && visible(headings[0][1]) === compact(issue.title),
      path + ' expected one H1 matching the reviewed title')
    const title = html.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? ''
    requireCheck(decode(title) === issue.title + ' | GlobalFactHub Ads', path + ' incorrect page title')
    const body = visible(main)
    requireCheck(/<html\b[^>]*\blang="en(?:-[\w-]+)?"/i.test(html) &&
      body.includes(compact(issue.intro)) && !/\p{Script=Han}/u.test(body), path + ' English article check failed')
    requireCheck(!/(?:sandbox:|file:\/\/|\/mnt\/data\/|[a-z]:\\Users\\|(?:localhost|127\.0\.0\.1)(?=[:/])|chatgpt\.com\/|chatgptusercontent\.com\/|libfile_|GFH_ADS_WEB_EXPORT_|turn\d+(?:search|view)\d+|[\uE200-\uE202])/i.test(decode(html)),
      path + ' private or unresolved reference')
    const links = new Set(anchors(main))
    for (const [index, finding] of issue.findings.entries()) {
      const escaped = escapeURL(finding.source_url)
      requireCheck(links.has(escaped), path + ' missing escaped source link for finding ' + (index + 1))
    }
    if (media.has(issue.issue_id)) {
      const video = escapeURL(media.get(issue.issue_id).public_url)
      requireCheck(links.has(video) || main.includes('src="' + video + '"'), path + ' missing public video link')
    }
  }

  const text = await get(dailyRoot + 'index.json')
  let index
  try { index = JSON.parse(text) }
  catch { throw Error('Invalid daily JSON index') }
  const reports = issues.map(item => ({ ...summary(item), url:origin + reportPath(item) }))
  requireCheck(isDeepStrictEqual(index, { language:'en', control_code:'editorial_only', reports }),
    'Daily JSON index differs from the validated English archive')
  const rss = await get(dailyRoot + 'feed.xml')
  const first = rss.match(/<item>([\s\S]*?)<\/item>/)?.[1] ?? ''
  requireCheck(first.includes('<link>' + url + '</link>') &&
    decode(first.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '') === issue.title,
    'Latest issue missing or stale in the daily RSS feed')
  const sitemap = await get('/sitemap.xml')
  for(const [n,item] of issues.entries()) {
    const address=origin+reportPath(item)
    requireCheck(sitemap.includes('<loc>'+address+'</loc>'),'Missing from sitemap '+address)
    if(n<40) requireCheck(rss.includes('<link>'+address+'</link>'),'Missing from RSS '+address)
  }
  if(target) console.log('Verified requested issue '+target.issue_id+' at '+origin+reportPath(target))
  const topics=buildTopics(issues)
  const mapPath=dailyRoot+'sitemap.xml'
  const map=await get(mapPath)
  const mapTargets=[...map.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]).sort()
  const expectedTargets=[dailyRoot,...issues.map(reportPath),...topics.map(t=>t.path)].map(p=>origin+p).sort()
  requireCheck(isDeepStrictEqual(mapTargets,expectedTargets),'Report sitemap missing, duplicated or mixed with other pages')
  const robots=await get('/robots.txt')
  requireCheck([mapPath,'/sitemap.xml'].every(path=>robots.includes('Sitemap: '+origin+path)),'Sitemap missing from robots.txt')
  const expected=topicIndex(topics).map(t=>({...t,url:origin+t.path}))
  requireCheck(isDeepStrictEqual(JSON.parse(await get(dailyRoot+'topics.json')),expected),'Topic directory drift')
  for(const t of topics) {
    const html=await get(t.path)
    const main=checkPage(t.path,html)
    const schemas=[...html.matchAll(/<script type="application\/ld\+json">([^<]+)<\/script>/g)].map(m=>JSON.parse(m[1]))
    requireCheck(schemas.some(s=>s['@type']==='CollectionPage' && s.mainEntity.numberOfItems===t.items.length)
      && schemas.some(s=>s['@type']==='BreadcrumbList') && sitemap.includes('<loc>'+origin+t.path+'</loc>'),
      'Topic structured data or sitemap drift '+t.path)
    requireCheck(t.items.every(row=>hasLink(main,reportPath(row.issue))),'Missing topic report link '+t.path)
    const data=JSON.parse(html.match(/id="daily-data">([^<]+)<\/script>/)[1])
    requireCheck(isDeepStrictEqual(data.topic.items.map(r=>r.findings),t.items.map(r=>r.findings)),'Mixed scope '+t.path)
  }
  console.log('Verified '+topics.length+' country and platform pages.')
  requireCheck(sitemap.includes('<loc>' + url + '</loc>') && sitemap.includes('<loc>' + origin + dailyRoot + '</loc>'),
    'Latest issue or archive missing from the sitemap')
  console.log('Verified ' + (live ? origin : 'dist') + ' · ' + issue.issue_id + ' · ' + issue.report_date +
    ' · ' + reports.length + ' reports · home, navigation, article, sources, JSON, RSS, sitemap, reports and tools.')
}

verify().catch(error => {
  console.error('Daily report verification failed. ' + error.message)
  process.exitCode = 1
})
