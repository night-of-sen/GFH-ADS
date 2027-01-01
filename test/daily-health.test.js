import test from 'node:test'
import assert from 'node:assert/strict'
import { monitor,verifyChain } from '../scripts/daily-health.mjs'

const id='GFH-ADS-006'
const issue={issue_id:id,report_date:'2027-01-02',findings:[{source_url:'https://example.org/'}]}
const input='1'.repeat(40),approval='2'.repeat(40)
const row={url:issue.findings[0].source_url,sha256:'a'.repeat(64),checked_at:'2027-01-02T00:00:00Z',findings:[1]}
const record={issue_id:id,input_blob:input,approval_blob:approval,evidence:{issue_id:id,findings:1,sources:[row]}}
const files=new Map([
  ['incoming/reports/'+id+'.json',{sha:input,read:()=>issue}],
  ['incoming/reviews/'+id+'.json',{sha:approval,read:()=>({issue_id:id,report_sha:input,english_reviewed:true,sources_reviewed:true,rights_reviewed:true})}],
])
const opts={archive:[issue],videos:new Map(),files,receipt:()=>record,now:new Date('2027-01-01T16:05:00Z'),slot:'late'}
test('missing 006 and an empty inbox must not be green after the late check in China',async()=>{
  const empty={...opts,archive:[],files:new Map()}
  const late=await monitor(empty)
  assert.equal(late.day,'2027-01-02')
  assert.equal(late.errors.length,2)
  const early=await monitor({...empty,slot:'early'})
  assert.equal(early.errors.length,0)
  assert.equal(early.warnings.length,2)
  assert.deepEqual((await monitor({...empty,slot:'manual'})).errors,[])
})
test('a text-only issue is valid with an informational video notice',async()=>{
  const r=await monitor(opts)
  assert.deepEqual(r.errors,[])
  assert.deepEqual(r.passed,[id+' report'])
  assert.equal(r.warnings.length,1)
})
test('changed approval, missing evidence, wrong URLs, duplicate indices and edited content are rejected',()=>{
  for(const change of [{approval_blob:input},{input_blob:approval},{evidence:{...record.evidence,sources:[]}},
    {evidence:{...record.evidence,sources:[{...row,url:'https://wrong.invalid/'}]}},
    {evidence:{...record.evidence,sources:[row,row]}}]) assert.equal(verifyChain(issue,null,files,{...record,...change}),false)
  assert.equal(verifyChain({...issue,title:'edited'},null,files,record),false)
})
test('orphan reviews and submissions stuck in the inbox are visible',async()=>{
  assert.match((await monitor({...opts,files:new Map([...files].slice(1))})).errors.join(),/unpaired/)
  assert.match((await monitor({...opts,archive:[]})).errors.join(),/not published/)
})
test('late media with correct review is checked for disappearance without changing the article',async()=>{
  const video={issue_id:id,public_url:'https://example.org/movie'}
  const data=new Map([...files,
    ['incoming/videos/'+id+'.json',{sha:input,read:()=>video}],
    ['incoming/video-reviews/'+id+'.json',{sha:approval,read:()=>({issue_id:id,video_sha:input,english_reviewed:true,rights_reviewed:true,content_matched:true})}],
  ])
  const result=await monitor({...opts,files:data,videos:new Map([[id,video]]),
    receipt:(key,v)=>v?{...record,evidence:{url:video.public_url,checked_at:row.checked_at}}:record,
    checkVideo:async()=>{throw Error('unavailable')}})
  assert.deepEqual(result.passed,[id+' report',id+' video'])
  assert.equal(result.errors.length,1)
  assert.match(result.errors[0],/poster/)
})
