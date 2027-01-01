// Verify version-bound evidence separately from HTML checks. No writes or ad APIs.
import { existsSync, readFileSync, appendFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { pathToFileURL } from 'node:url'
import { readArchive } from './daily-intake.mjs'
import { inboxFiles } from './cloud-reports.mjs'
import { reportVideos } from './daily-output.mjs'
import { verifyPublicVideo } from './video-review.mjs'

export function verifyChain(issue,video,files,receipt) {
  const id=issue.issue_id
  const input=files.get('incoming/'+(video?'videos':'reports')+'/'+id+'.json')
  const approval=files.get('incoming/'+(video?'video-reviews':'reviews')+'/'+id+'.json')
  if (!input || !approval || !receipt || receipt.issue_id!==id ||
      input.sha!==receipt.input_blob || approval.sha!==receipt.approval_blob ||
      !isDeepStrictEqual(input.read(),video || issue)) return false
  const checks=video?{video_sha:input.sha,content_matched:true}:{report_sha:input.sha,sources_reviewed:true}
  if(!isDeepStrictEqual(approval.read(),{issue_id:id,...checks,english_reviewed:true,rights_reviewed:true})) return false
  const proof=receipt.evidence
  if(video) return proof?.url===video.public_url && Number.isFinite(Date.parse(proof.checked_at))
  if(proof?.issue_id!==id || proof.findings!==issue.findings.length || !Array.isArray(proof.sources)) return false
  const indices=new Set()
  for(const row of proof.sources) {
    if(!Array.isArray(row.findings) || !row.findings.length || !/^[a-f0-9]{64}$/.test(row.sha256) ||
        !Number.isFinite(Date.parse(row.checked_at))) return false
    for(const n of row.findings) {
      if (!Number.isInteger(n) || !issue.findings[n-1] || issue.findings[n-1].source_url!==row.url || indices.has(n)) return false
      indices.add(n)
    }
  }
  return indices.size===issue.findings.length
}

export async function monitor({archive,videos,files,receipt,now=new Date(),slot='manual',checkVideo=verifyPublicVideo}) {
  const day=new Date(now.getTime()+8*3600000).toISOString().slice(0,10)
  const errors=[],warnings=[],passed=[]
  const daily=slot==='early'||slot==='late'
  const late=slot==='late'
  const selected=archive.slice(0,7)
  const byID=new Map(archive.map(a=>[a.issue_id,a]))
  const need=(message)=>{(late?errors:warnings).push(message)}
  const today=archive.find(a=>a.report_date===day)
  if(daily && !today) need(day+' · no published English report yet')
  if(daily && day>='2027-01-02' && !byID.has('GFH-ADS-006')) need('GFH-ADS-006 · first scheduled edition missing')
  if(today && !videos.has(today.issue_id)) warnings.push(today.issue_id+' · no approved public English video yet, text available')
  for(const path of files.keys()) {
    const [,kind,file]=path.split('/')
    const id=file.slice(0,-5)
    if(kind==='reviews' || kind==='video-reviews') {
      if(!files.has('incoming/'+(kind==='reviews'?'reports':'videos')+'/'+file)) errors.push(id+' · unpaired '+kind)
    } else if(!byID.has(id) || (kind==='videos' && !videos.has(id))) {
      need(id+' · '+kind+' submitted but not published, check review and evidence')
    }
  }
  for(const issue of archive) {
    const id=issue.issue_id
    const video=videos.get(id)
    for(const item of [null,...(video?[video]:[])]) {
      // The original three reports predate version-bound receipts.
      if(!item && Number(id.slice(8))<6) continue
      const label=id+(item?' video':' report')
      try {
        if(!verifyChain(issue,item,files,receipt(id,!!item))) errors.push(label+' · input, approval or evidence mismatch')
        else passed.push(label)
      } catch { errors.push(label+' · unreadable evidence') }
    }
  }
  for(const issue of selected) {
    if(!videos.has(issue.issue_id)) continue
    try { await checkVideo(videos.get(issue.issue_id),issue) }
    catch { errors.push(issue.issue_id+' · public English player or poster is unavailable or has changed') }
  }
  return {day,passed,warnings,errors}
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [pin,slot]=process.argv.slice(2)
  const receipt=(id,video)=>{
    const path='content/receipts/'+id+(video?'-video':'')+'.json'
    return existsSync(path)?JSON.parse(readFileSync(path,'utf8')):null
  }
  const result=await monitor({archive:readArchive(),videos:reportVideos(),files:inboxFiles(pin),receipt,slot})
  const log=['## Ads publication audit · '+result.day,result.passed.length+' verified receipt pairs',
    ...result.passed.slice(0,10).map(s=>'- Verified '+s)]
  for(const key of ['warnings','errors']) for(const message of result[key]) {
    console.log('::'+key.slice(0,-1)+'::'+message)
    log.push('- '+key+' · '+message)
  }
  if(process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY,log.join('\n')+'\n')
  console.log(log.join('\n'))
  if(result.errors.length) process.exitCode=1
}
