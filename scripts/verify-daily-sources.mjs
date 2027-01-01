import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { setTimeout as pause } from 'node:timers/promises'
import { extractIssue, validateIssue } from './daily-intake.mjs'

// Add publishers only after reviewing the original article paths. A submitted
// URL cannot change the destination list, request headers or redirect policy.
const articles = new Map([
  ['www.motir.go.kr', /^\/(?:kor|eng)\/article\/[\w-]+\/\d+\/view$/],
  ['365retail.co.uk', /^\/[a-z0-9-]+\/?$/],
  ['www.mastercard.com', /^\/[a-z-]+\/[a-z-]+\/news-and-trends\/(?:press|stories)\//],
  ['ads.tiktok.com', /^\/business\/[a-zA-Z-]+\/(?:inspiration|blog|insights)\/[^/]+/],
  ['business.google.com', /^\/[a-z-]+\/(?:accelerate\/announcements|think|success-stories)\//],
  ['blog.google', /^\/(?:products\/ads|companies\/ads-commerce|technology\/ads)\//],
  ['developers.google.com', /^\/ads\/blog\/posts\//],
  ['www.facebook.com', /^\/business\/(?:success|news)\//],
  ['about.fb.com', /^\/news\/\d{4}\//],
  ['www.linkedin.com', /^\/business\/marketing\/(?:blog|case-studies)\//],
  ['business.linkedin.com', /^\/marketing-solutions\/(?:blog|case-studies)\//],
  ['advertising.amazon.com', /^\/(?:[a-z-]+\/)?(?:library|resources)\//],
  ['about.ads.microsoft.com', /^\/[a-z-]+\/(?:blog|resources)\//],
  ['tinuiti.com', /^\/(?:blog|research)\//],
  ['www.census.gov', /^\/(?:retail|newsroom|library)\//],
  ['www.ons.gov.uk', /^\/businessindustryandtrade\/retailindustry\/bulletins\//],
])
const maxBytes=2*1024*1024
const hold=message=>{throw Error(message)}
const marker=/\b(?:tbd|todo|tbc|fixme|placeholder|lorem ipsum|insert here|pending verification|citation needed|turn\d+(?:view|search|file)\d*|libfile_\w*|gfh_ads_web_\w*|GFH-ADS-\d+|ChatGPT|OpenAI Codex)\b|(?:\{\{|\}\}|\[\[|\]\]|:{2}|\.\.\.|…|\/mnt\/data|[a-z]:\\)/i
const notLatin=/[^\p{Script=Latin}\p{M}\p{N}\p{P}\p{S}\p{Zs}]/u

function editorialCheck(issue) {
  const text=[issue.title,issue.intro,...issue.recommended_tests,...issue.data_gaps]
  for (const f of issue.findings)
    for (const [key,value] of Object.entries(f))
      if (typeof value==='string' && key!=='source_url') text.push(value)
  if (text.some(t=>marker.test(t) || notLatin.test(t) || /^(?:n\/a|null|undefined|test|[-_.?]+)$/i.test(t)))
    hold('Remove placeholders, non-English copy or internal references before publishing.')
  const words=t=>t.match(/[A-Za-z]{2,}/g)?.length||0
  if (words(issue.title)<3 || words(issue.intro)<8 ||
      !/\b(?:the|this|that|to|a|an|from|with|and|of|on|in|by|for|is|was|at|as|but|are)\b/i.test(issue.intro) ||
      [...issue.data_gaps,...issue.recommended_tests,...issue.findings.flatMap(f=>[f.limitations,f.implication])].some(t=>words(t)<4))
    hold('Review English title, lead, evidence limits, implications and tests.')
}

// Discard markup, non-content sections, embedded code and explicit hidden
// blocks. No DOM, browser, page scripts or linked resources are executed.
const omit=new Set('head style script noscript template iframe svg canvas object nav footer form'.split(' '))
const single=new Set('area base br col embed hr img input link meta param source track wbr'.split(' '))
function readable(html) {
  const output=[]
  const tag=/<!--|<\/?([a-z][a-z0-9:_-]*)\b/gi
  let cursor=0, blocked='', depth=0, token
  while ((token=tag.exec(html))) {
    if (!blocked) output.push(html.slice(cursor,token.index))
    const comment=token[0]==='<!--'
    const end=html.indexOf(comment?'-->':'>',tag.lastIndex)
    if (end<0) hold('Unclosed source markup.')
    cursor=tag.lastIndex=end+(comment?3:1)
    if (comment) continue
    const name=token[1].toLowerCase(), closing=token[0][1]==='/'
    if (blocked) {
      if (name===blocked && (depth+=(closing?-1:1))===0) blocked=''
      continue
    }
    if (closing || single.has(name)) continue
    const attributes=html.slice(token.index,end)
    if (name==='script'||name==='style') {
      const close=new RegExp('</'+name+'\\s*>','ig')
      close.lastIndex=cursor
      if (!close.exec(html)) hold('Unclosed script or style.')
      cursor=tag.lastIndex=close.lastIndex
    } else if (omit.has(name) || /\s(?:hidden\b|aria-hidden=["']?true)|(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(attributes)) {
      if(!attributes.endsWith('/')) {blocked=name; depth=1}
    }
  }
  if (!blocked) output.push(html.slice(cursor))
  return output.join(' ').replace(/&(?:nbsp|thinsp|#160|#xA0);/gi,' ')
    .replace(/&(?:minus|#8722|#x2212);/gi,'-').replace(/&(?:percnt|#37|#x25);/gi,'%')
    .normalize('NFKC').replace(/−/g,'-').replace(/\s+/g,' ').trim()
}

const units=new Map([
  ['%', '(?:%|per ?cent\\b|pct\\b)(?!\\s*(?:points?\\b|ppts?\\b|p\\.?p\\b))'],
  ['pp', '(?:percentage points?|percent points?|p\\.?p\\.?|ppts?)\\b'],
  ['x', '(?:×|x\\b|times\\b)'],
  ...['clicks','impressions','orders','purchases','conversions','leads','users','visits','sales','days','hours','seconds'].map(s=>[s,s+'\\b']),
])
const money=new Map([['USD','US\\$'],['GBP','£'],['EUR','€'],['CAD','CA\\$'],['AUD','AU\\$']])
function supported(text, value, unit) {
  let key=unit.toLowerCase()
  if (/^(?:percent|per cent|pct)$/.test(key)) key='%'
  if (/^(?:percentage points?|ppts?)$/.test(key)) key='pp'
  if (key==='×'||key==='times') key='x'
  const numeric=String(Math.abs(value))
  if (!/^\d+(\.\d+)?$/.test(numeric)) hold('Unsupported precision in reported value.')
  const [whole,decimal]=numeric.split('.')
  const amount=whole+(decimal?'\\.'+decimal+'0*':'(?:\\.0+)?')
  const suffix=units.get(key)
  let pair
  if (suffix) pair=amount+'\\s*'+suffix
  else if (/^[A-Z]{3}$/.test(unit) && Intl.supportedValuesOf('currency').includes(unit)) {
    const code=money.has(unit)?'(?:'+unit+'|'+money.get(unit)+')':unit
    pair='(?:'+code+'\\s*'+amount+'(?!\\d|[.,]\\d)|'+amount+'\\s*'+unit+'\\b)'
  } else hold('Unsupported unit. Use %, pp, x, ISO currency or a supported count.')
  // A percentage point, multiplier, currency or larger decimal is not an
  // interchangeable match. Recognize explicit minus signs and common prose.
  const matches=new RegExp('(?<![\\p{L}\\d.,+\\-])([+-]?)\\s*'+pair,'giu')
  for (const m of text.matchAll(matches)) {
    const before=text.slice(Math.max(0,m.index-48),m.index).trimEnd()
    const after=text.slice(m.index+m[0].length,m.index+m[0].length+36)
    const sign=m[1] || before.match(/([+-])$/)?.[1]
    const lower=sign==='-' || (!sign && (/\b(?:fell|declined|decreased|dropped|down|lower|reduced|decline|reduction|drop)(?: by| of)?$/i.test(before) ||
      /^\s*(?:lower|less|decrease|decline|reduction|drop|fall)\b/i.test(after)))
    if ((value<0)===lower) return true
  }
  return false
}

function articleURL(input) {
  const url=new URL(input)
  if (url.protocol!=='https:' || url.username || url.password || url.port ||
      !articles.get(url.hostname)?.test(url.pathname) || /%(?:2f|5c|2e|25)/i.test(url.pathname))
    hold('Publisher or article path requires review.')
  return url
}
const transient=new Set(['ECONNRESET','ETIMEDOUT','EAI_AGAIN','UND_ERR_CONNECT_TIMEOUT','UND_ERR_SOCKET','UND_ERR_HEADERS_TIMEOUT'])
function retryable(error) {
  const cause=error?.cause
  return error?.name==='TimeoutError' || transient.has(cause?.code) ||
    (Array.isArray(cause?.errors) && cause.errors.some(e=>transient.has(e.code)))
}
async function readSource(url, fetchImpl, delay) {
  const request=()=>fetchImpl(url.href,{
    redirect:'error',credentials:'omit',signal:AbortSignal.timeout(20000),
    headers:{accept:'text/html,text/plain','accept-language':'en'},
  })
  // One fresh GET of the same vetted URL. Never retry evidence mismatches,
  // redirects, certificates, rate limits or a publisher's request to wait.
  let response
  try { response=await request() }
  catch(error) { if(!retryable(error)) throw error }
  if(!response || ([502,503,504].includes(response.status) && !response.headers.has('retry-after'))) {
    await response?.body?.cancel()
    await delay(1800)
    response=await request()
  }
  const type=response.headers.get('content-type')||''
  if (response.status!==200 || response.redirected || (response.url && response.url!==url.href) ||
      !/^text\/(?:html|plain)(?:;|$)/i.test(type) || !response.body ||
      Number(response.headers.get('content-length'))>maxBytes) {
    await response.body?.cancel()
    hold('Unavailable or unsupported document (HTTP '+response.status+').')
  }
  let size=0
  const chunks=[]
  for await (const chunk of response.body) {
    if ((size+=chunk.byteLength)>maxBytes) hold('Source exceeds the size limit.')
    chunks.push(chunk)
  }
  const bytes=Buffer.concat(chunks)
  const body=new TextDecoder('utf-8',{fatal:true}).decode(bytes)
  const text=/^text\/html/i.test(type)?readable(body):body.replace(/\s+/g,' ').replace(/−/g,'-')
  if (text.length<90 || !/\p{L}{3}/u.test(text) ||
    /verify you are human|checking your browser|access denied|enable javascript and cookies/i.test(text))
    hold('No readable article or a challenge page was returned.')
  return {text,sha256:createHash('sha256').update(bytes).digest('hex')}
}

// Numeric corroboration is a necessary screen. The editor still verifies
// ownership, scope, dates, methodology, attribution and the English analysis.
export async function verifySources(issue,{fetchImpl=globalThis.fetch,delay=pause}={}) {
  validateIssue(issue)
  editorialCheck(issue)
  const pages=new Map()
  for (const [i,f] of issue.findings.entries()) {
    const url=articleURL(f.source_url)
    if (!pages.has(url.href)) pages.set(url.href,{url,indices:[]})
    pages.get(url.href).indices.push(i)
  }
  const sources=[]
  for (const {url,indices} of pages.values()) {
    const ref='Findings '+indices.map(i=>i+1).join(', ')+' on '+url.hostname
    let source
    try {source=await readSource(url,fetchImpl,delay)}
    catch (e) {
      const code=e.cause?.code
      const reason=transient.has(code)?'Temporary network failure '+code:
        e.name==='TimeoutError'?'Timeout':e.message||'Request failed.'
      hold(ref+' could not be read. '+reason.slice(0,100))
    }
    for (const i of indices) {
      const {value,unit}=issue.findings[i]
      if (!supported(source.text,value,unit))
        hold('Finding '+(i+1)+' on '+url.hostname+' has no matching signed value and unit in the readable article.')
    }
    sources.push({url:url.href,sha256:source.sha256,checked_at:new Date().toISOString(),findings:indices.map(i=>i+1)})
  }
  return {issue_id:issue.issue_id,findings:issue.findings.length,sources}
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const path=process.argv[2]
    if (process.argv.length!==3 || !path) hold('Use node scripts/verify-daily-sources.mjs <candidate.json>')
    const info=statSync(path)
    if (!info.isFile() || info.size>512*1024) hold('Choose a local English report up to 512 KiB.')
    const candidate=extractIssue(new TextDecoder('utf-8',{fatal:true}).decode(readFileSync(path)))
    console.log(JSON.stringify(await verifySources(candidate),null,2))
  } catch (e) {
    console.error('Daily source check failed. '+e.message)
    process.exitCode=1
  }
}
