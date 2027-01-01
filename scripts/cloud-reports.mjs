// The inbox is untrusted data. Read only regular blobs by object ID. Never
// check out an incoming tree or run a program or workflow supplied by it.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { isDeepStrictEqual as equal } from 'node:util'
import { pathToFileURL } from 'node:url'
import { parse, readArchive, validateArchive, validateIssue } from './daily-intake.mjs'
import { verifySources } from './verify-daily-sources.mjs'
import { validateVideo } from '../src/dailyVideo.js'
import { verifyPublicVideo } from './video-review.mjs'

const idPattern='GFH-ADS-(?:[0-9]{3}|[1-9][0-9]{3,7})'
const accepted=new RegExp('^incoming/(reports|reviews|videos|video-reviews)/('+idPattern+')\\.json$')
const git=(...args)=>execFileSync('git',args,{maxBuffer:8*1024*1024,encoding:'buffer'})
const check=(ok,msg)=>{if(!ok) throw Error(msg)}
const decode=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes)
export function inboxFiles(revision) {
  check(/^[0-9a-f]{40}$/.test(revision),'Pin one fetched inbox commit.')
  const files=new Map()
  for (const line of git('ls-tree','-rlz',revision,'--','incoming/').toString().split('\0')) {
    if (!line) continue
    const [info,path,...extra]=line.split('\t')
    if (extra.length || !accepted.test(path)) continue
    const [mode,type,sha,size]=info.split(/\s+/)
    check(mode==='100644' && type==='blob' && /^[0-9a-f]{40}$/.test(sha),'Expected a regular report blob.')
    check(+size>0 && +size<=512*1024,'Oversized or empty candidate.')
    files.set(path,{sha,read:()=>parse(decode(git('cat-file','blob',sha)))})
  }
  return files
}
const request=(files,group,id)=>files.get('incoming/'+group+'/'+id+'.json')
function assertReceipt(receipt,id,sha,video) {
  const expected=video?{issue_id:id,video_sha:sha,english_reviewed:true,rights_reviewed:true,content_matched:true}
    :{issue_id:id,report_sha:sha,english_reviewed:true,sources_reviewed:true,rights_reviewed:true}
  check(/^[a-f0-9]{40}$/.test(sha) && equal(receipt,expected),'Review does not match the exact file or required approvals.')
}
const canonical=value=>JSON.stringify(value,null,2)+'\n'
export async function selectUpdates({files,archive,videos,reviewSource=verifySources,reviewVideo=verifyPublicVideo,replay=false}) {
  const current=[...archive]
  const result={writes:[],pending:[],held:[],unchanged:[],replayed:[]}
  const queue=[]
  for (const path of files.keys()) {
    const match=accepted.exec(path)
    if(match && ['reports','videos'].includes(match[1])) queue.push({id:match[2],video:match[1]==='videos'})
  }
  queue.sort((a,b)=>Number(a.video)-Number(b.video) || Number(a.id.slice(8))-Number(b.id.slice(8)))
  for (const {id,video} of queue) {
    const label=id+(video?' video':' report')
    try {
      const file=request(files,video?'videos':'reports',id)
      const receipt=request(files,video?'video-reviews':'reviews',id)
      const issue=current.find(i=>i.issue_id===id)
      const known=video?videos.get(id):issue
      if (known && !replay) {
        check(equal(known,file.read()),'An existing edition was changed. No overwrite.')
        result.unchanged.push(label)
        continue
      }
      if(replay && !known) continue
      if (!receipt || (video && !issue)) {result.pending.push(label);continue}
      assertReceipt(receipt.read(),id,file.sha,video)
      const data=file.read()
      check(data?.issue_id===id,'Issue and filename mismatch.')
      if (known) check(equal(known,data),'Conflicting replay.')
      let evidence
      if (video) {
        validateVideo(data,issue)
        await reviewVideo(data,issue)
        evidence={checked_at:new Date().toISOString(),url:data.public_url}
      } else {
        validateIssue(data)
        check(data.english_video.status==='unavailable','Videos need a separate review.')
        if(!known) {
          validateArchive([...current,data])
          check(current.every(i=>(Number(i.issue_id.slice(8))<Number(id.slice(8)))===(i.report_date<data.report_date)),
            'Dates and issue numbers disagree.')
        }
        evidence=await reviewSource(data)
      }
      if (known) {result.replayed.push(label);continue}
      if (!video) current.push(data)
      const type=video?'videos':'daily'
      result.writes.push({path:'content/'+type+'/'+id+'.json',value:data},
        {path:'content/receipts/'+id+(video?'-video':'')+'.json',value:{
          issue_id:id,input_blob:file.sha,approval_blob:receipt.sha,evidence,
        }})
    } catch (error) {
      result.held.push(label+' · '+error.message.replace(/[^a-zA-Z0-9 .,()%-]/g,' ').slice(0,170))
    }
  }
  return result
}

export function writeNewFiles(entries) {
  const allowed=new RegExp('^content/(?:(?:videos|daily)/'+idPattern+'|receipts/'+idPattern+'(?:-video)?)\\.json$')
  check(entries.every(e=>allowed.test(e.path) && !existsSync(e.path)),'Expected only new editorial files.')
  for(const {path,value} of entries) {
    mkdirSync(dirname(path),{recursive:true})
    writeFileSync(path,canonical(value),{flag:'wx'})
  }
}

async function main() {
  const [revision,mode,...rest]=process.argv.slice(2)
  check(!rest.length && ['--apply','--replay'].includes(mode),'Supply a commit and --apply or --replay.')
  const files=inboxFiles(revision)
  const archive=readArchive()
  const videos=new Map()
  for(const i of archive) {
    const name='content/videos/'+i.issue_id+'.json'
    if(existsSync(name)) videos.set(i.issue_id,parse(readFileSync(name,'utf8')))
  }
  const replay=mode==='--replay'
  const {writes,...audit}=await selectUpdates({files,archive,videos,replay})
  console.log(JSON.stringify({...audit,add:writes.map(e=>e.path)},null,2))
  if (replay) {
    check(audit.replayed.length>0 && !audit.held.length,'No complete or valid replay.')
    return
  }
  if (writes.length) {
    writeNewFiles(writes)
    git('add','--',...writes.map(e=>e.path))
  }
  if(process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT,
    'changed='+Boolean(writes.length)+'\nheld='+Boolean(audit.held.length)+'\n')
  if(process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY,
    ['## English ad reports','',writes.length/2+' new items, '+audit.unchanged.length+' unchanged.',
      ...audit.pending.map(s=>'- Awaiting review · '+s),...audit.held.map(s=>'- Withheld · '+s),''].join('\n'))
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  main().catch(error=>{console.error(error.message);process.exitCode=1})
