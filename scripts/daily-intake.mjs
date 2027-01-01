// Offline editorial intake. Editors must verify sources separately.
// This script only handles reports and never writes ad rates.
import { createHash } from 'node:crypto'
import {
  appendFileSync, closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync,
  rmdirSync, statSync, unlinkSync, writeFileSync,
} from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
const directory=join(root,'content','daily')
const logDir=join(root,'.hostinger')
const lock=join(logDir,'daily-write.lock')
const marker='GFH_ADS_WEB_EXPORT_V1'
const limit=512*1024
const sha256=value=>createHash('sha256').update(value).digest('hex')
const chinaTime=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,-1)+'+08:00'
function check(ok,message) {
  if (!ok) throw Error(message)
}
function shape(row,fields) {
  const keys=fields.split(' ')
  check(row && typeof row==='object' && Object.getPrototypeOf(row)===Object.prototype &&
    Object.keys(row).length===keys.length && keys.every(k=>Object.hasOwn(row,k)),
    'Missing or unexpected fields. Use the exact English web export schema.')
}
function list(rows,max,key) {
  check(Array.isArray(rows) && rows.length>=1 && rows.length<=max && Object.keys(rows).length===rows.length,
    'Check the number of '+key+'.')
}
function day(value) {
  check(typeof value==='string' && /^20\d\d-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0,10)===value,'Expected a real calendar date in YYYY-MM-DD format.')
  return value
}
const markup=/[\p{Script=Han}\p{C}\p{Zl}\p{Zp}<>\x60]/u
const links=/(?:https?|ftp|file|data|javascript|sandbox|mailto):\S|www\.|[\w.-]+@[\w.-]+\.\w+|(?:^|\s)\/\/[a-z\d.-]+\//iu
const sensitive=/(?:api[_-]?key|access[_-]?token|password)\s*[:=]|bearer\s+[a-z\d._-]{12,}/iu
function prose(value,key,max=480) {
  check(typeof value==='string' && value.length<=max && value.trim()===value && value.length>0 &&
    !markup.test(value) && !links.test(value) && !sensitive.test(value),
    'Check '+key+'. Use short plain English. Put public links in the designated fields only.')
}
// Syntactic gate only. Reachability, rights and content require separate review.
const privateHosts=/(^|\.)(?:internal|local|localhost|lan|invalid|example|test|home|private|onion|localdomain|intranet|chatgpt\.com|chatgptusercontent\.com|localhost\.direct|drive\.google\.com|docs\.google\.com|dropbox\.com|nip\.io|sslip\.io)$/i
function publicLink(value) {
  const error='Use a direct public HTTPS link without credentials or private access parameters.'
  check(typeof value==='string' && value.length<=1500 && /^https:\/\/[a-z\d.-]+\//i.test(value) &&
    !/[\s\p{C}<>\x60\\]/u.test(value),error)
  let url
  try { url=new URL(value) } catch { throw Error(error) }
  const host=url.hostname
  let path
  try { path=decodeURIComponent(url.pathname) } catch { throw Error(error) }
  check(/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(host) &&
    !privateHosts.test(host) && !/\/(?:private|account|login|signin|oauth|auth|token)(?:\/|$)/i.test(path) &&
    !/[\p{C}<>\\]/u.test(path) && !sensitive.test(path) && !links.test(path) &&
    !url.hash && path!=='/',error)
  for(const [name,param] of url.searchParams) {
    check(/^(?:hl|lang|locale|id|v|article_?id|p|page)$/i.test(name) && /^[a-z0-9_-]{1,80}$/i.test(param),error)
  }
}
const normalize=s=>s.toLowerCase().replace(/\s+/g,' ')
function identity(f) {
  const source=new URL(f.source_url)
  return [source.hostname,source.pathname.replace(/\/$/,''),source.searchParams.get('id'),
    f.market,f.industry,f.platform,f.metric,f.measurement_period].map(v=>normalize(v??'')).join('\n')
}

export function validateIssue(issue,today=chinaTime().slice(0,10)) {
  shape(issue,'schema_version issue_id language report_date research_window title intro findings recommended_tests data_gaps english_video')
  check(issue.schema_version==='1.0' && issue.language==='en' && typeof issue.issue_id==='string' &&
    /^GFH-ADS-(?!000$)(?:\d{3}|[1-9]\d{3,7})$/.test(issue.issue_id),'Invalid report version, language or issue ID.')
  const {start,end}=issue.research_window??{}
  shape(issue.research_window,'start end')
  check(day(start)<=day(end) && end<=day(issue.report_date) && issue.report_date<=day(today),
    'Check the research period, report date and Beijing publication day.')
  prose(issue.title,'title',120)
  prose(issue.intro,'intro',360)
  list(issue.findings,8,'findings')
  const seen=new Set()
  for(const f of issue.findings) {
    shape(f,'market industry platform metric value unit comparison_basis measurement_period sample source_name source_url source_date evidence_grade limitations implication')
    for (const key of ['market','industry','platform','metric','source_name']) prose(f[key],key,160)
    for (const key of ['comparison_basis','measurement_period','limitations','implication']) prose(f[key],key)
    if (f.sample!==null) prose(f.sample,'sample')
    prose(f.unit,'unit',48)
    check(Number.isFinite(f.value) && Math.abs(f.value)<=Number.MAX_SAFE_INTEGER,'A finding needs a finite numeric value.')
    check(['case','study','official','estimate'].includes(f.evidence_grade),'Unknown type of evidence.')
    if (f.source_date!==null) check(day(f.source_date)<=issue.report_date,'Source date follows the report date.')
    publicLink(f.source_url)
    const key=identity(f)
    check(!seen.has(key),'Duplicate or conflicting finding.')
    seen.add(key)
  }
  for (const key of ['recommended_tests','data_gaps']) {
    list(issue[key],5,key)
    for (const item of issue[key]) prose(item,key)
  }
  shape(issue.english_video,'status public_url')
  const {status,public_url}=issue.english_video
  if (status==='public') publicLink(public_url)
  else check(status==='unavailable' && public_url===null,'Missing or private English videos must remain unavailable.')
  return issue
}

export function validateArchive(issues,today=chinaTime().slice(0,10)) {
  check(Array.isArray(issues),'Expected a report archive.')
  const ids=new Set(), dates=new Set(), stories=new Set()
  for (const issue of issues) {
    validateIssue(issue,today)
    check(!ids.has(issue.issue_id) && !dates.has(issue.report_date),'Conflicting issue ID or date. Check the archive.')
    ids.add(issue.issue_id)
    dates.add(issue.report_date)
    const story=JSON.stringify(issue.findings.map(identity).sort())
    check(!stories.has(story),'Duplicate coverage. Supply new evidence.')
    stories.add(story)
  }
  return [...issues].sort((a,b)=>b.report_date.localeCompare(a.report_date))
}

export function parse(text) {
  let result
  try { result=JSON.parse(text) } catch { throw Error('Expected valid JSON in the daily web export.') }
  // JSON.parse normally accepts duplicate fields, including escaped spellings.
  const stack=[]
  for (const [token] of text.matchAll(/"(?:\\.|[^"\\])*"\s*:?|[{}]/g)) {
    if (token==='{') stack.push(new Set())
    else if (token==='}') stack.pop()
    else if (token.endsWith(':')) {
      const key=JSON.parse(token.slice(0,-1))
      check(!stack.at(-1).has(key),'Duplicate JSON field.')
      stack.at(-1).add(key)
    }
  }
  return result
}
export function extractIssue(text) {
  check(typeof text==='string' && Buffer.byteLength(text)<=limit,'Expected a UTF-8 report up to 512 KiB.')
  const body=text.trim().replace(/\r\n?/g,'\n')
  if (body.startsWith('{')) return parse(body)
  const lines=body.split('\n').map(line=>line.trim())
  const index=lines.indexOf(marker)
  const fence='\x60\x60\x60'
  check(index!==-1 && lines.lastIndexOf(marker)===index && lines[index+1]===fence+'json' &&
    lines.at(-1)===fence && lines.filter(l=>l.toLowerCase()===fence+'json').length===1,
    'Expected exactly one marked English JSON block at the end of the message.')
  return parse(lines.slice(index+2,-1).join('\n'))
}
function read(path) {
  const info=statSync(path)
  check(info.isFile() && info.size<=limit,'Choose a UTF-8 report file up to 512 KiB.')
  const bytes=readFileSync(path)
  return {hash:sha256(bytes),text:new TextDecoder('utf-8',{fatal:true}).decode(bytes)}
}
function readIssues(today) {
  if (!existsSync(directory)) return []
  const issues=[]
  for (const file of readdirSync(directory,{withFileTypes:true})) {
    if (!file.name.toLowerCase().endsWith('.json')) continue
    check(file.isFile(),'Expected a regular daily issue file.')
    const issue=parse(read(join(directory,file.name)).text)
    check(file.name===issue?.issue_id+'.json','The archive filename must match its issue ID.')
    issues.push(issue)
  }
  return validateArchive(issues,today)
}
export function readArchive(today) {
  check(!existsSync(lock),'An issue is being added. Retry after the writer finishes.')
  return readIssues(today)
}

function addOrInspect(issue,hash,add) {
  const archive=add?readIssues():readArchive()
  const existing=archive.find(r=>r.issue_id===issue.issue_id)
  if (existing && isDeepStrictEqual(existing,issue)) return 'Already present'
  validateArchive([...archive,issue])
  if (!add) return 'Valid candidate. Verify every public source before adding'
  mkdirSync(directory,{recursive:true})
  const path=join(directory,issue.issue_id+'.json')
  // Serialize writers during validation and publication. Exclusive creation
  // also protects files created by an external process since the last scan.
  const fd=openSync(path,'wx')
  try {
    try {
      writeFileSync(fd,JSON.stringify(issue,null,2)+'\n')
      fsyncSync(fd)
    } finally { closeSync(fd) }
    appendFileSync(join(logDir,'daily-log.ndjson'),JSON.stringify({
      issue_id:issue.issue_id,verified_at:chinaTime(),sha256:hash,
    })+'\n',{flush:true})
  } catch (e) {
    unlinkSync(path)
    throw e
  }
  return 'Added'
}

function run([command,path,flag,...extra]) {
  if (command==='check' && !path) return console.log('Verified '+readArchive().length+' English reports.')
  const add=command==='add'
  check(!extra.length && path && ((command==='inspect' && !flag) || (add && flag==='--verified')),
    'Use check, inspect <file> or add <file> --verified after verifying sources.')
  const {text,hash}=read(path)
  const issue=validateIssue(extractIssue(text))
  if (!add) return console.log(addOrInspect(issue,hash,false),issue.issue_id,issue.report_date)
  mkdirSync(logDir,{recursive:true})
  mkdirSync(lock)
  try { console.log(addOrInspect(issue,hash,true),issue.issue_id,issue.report_date) }
  finally { rmdirSync(lock) }
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try { run(process.argv.slice(2)) }
  catch (e) { console.error(e.message); process.exitCode=1 }
}
