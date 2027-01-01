import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse as parseYaml } from 'yaml'
import { checkAdditions } from '../scripts/check-daily-commit.mjs'
import { selectUpdates, writeNewFiles } from '../scripts/cloud-reports.mjs'
import article from '../content/daily/GFH-ADS-005.json' with { type:'json' }
import previous from '../content/daily/GFH-ADS-004.json' with { type:'json' }

const id=article.issue_id
const blob='0123456789abcdef0123456789abcdef01234567'
const receipt={issue_id:id,report_sha:blob,english_reviewed:true,sources_reviewed:true,rights_reviewed:true}
const video={issue_id:id,title:'GFH-ADS-005 Test clip',description:'An English summary of the findings.',language:'en',
  public_url:'https://www.youtube.com/watch?v=abcdefghijk',thumbnail_url:'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg',
  upload_date:article.report_date,duration_seconds:120,publication_rights:true,english_verified:true}
const approval={issue_id:id,video_sha:blob,english_reviewed:true,rights_reviewed:true,content_matched:true}
const files=(data=article,r=receipt,v=null,a=approval)=>new Map(
  [['reports',data],['reviews',r],['videos',v],['video-reviews',a]].filter(([,value])=>value)
    .map(([dir,value])=>['incoming/'+dir+'/'+id+'.json',{sha:blob,read:()=>value}]))
const options={archive:[previous],videos:new Map(),files:files(),reviewSource:async()=>({sources:[]}),reviewVideo:async()=>true}

test('approved new edition creates one report and receipt, no media or rates',async()=>{
  const out=await selectUpdates(options)
  assert.deepEqual(out.writes.map(e=>e.path),['content/daily/'+id+'.json','content/receipts/'+id+'.json'])
  checkAdditions(out.writes.map(e=>'A\t'+e.path))
  assert.equal(out.writes[1].value.input_blob,blob)
  assert.deepEqual(out.held,[])
})
test('receipt must match the precise reviewed English public issue',async()=>{
  for(const r of [null,{...receipt,english_reviewed:false},{...receipt,report_sha:'a'.repeat(40)},
    {...receipt,sources_reviewed:false},{...receipt,rights_reviewed:false},{...receipt,extra:'x'}]) {
    let called=false
    const out=await selectUpdates({...options,files:files(article,r),reviewSource:async()=>{called=true}})
    assert.equal(out.writes.length,0)
    assert.equal(out.held.length+out.pending.length,1)
    assert.equal(called,false)
  }
})
test('source failure, changed ID, public link bypass and bad chronology cannot publish',async()=>{
  const variants=[{reviewSource:async()=>{throw Error('missing evidence')}},
    {files:files({...article,issue_id:'GFH-ADS-007'})},
    {files:files({...article,english_video:{status:'public',public_url:video.public_url}})},
    {archive:[{...previous,issue_id:'GFH-ADS-008'}]}]
  for(const variant of variants) {
    const out=await selectUpdates({...options,...variant})
    assert.equal(out.writes.length,0)
    assert.equal(out.held.length,1)
  }
})
test('idempotent replay and conflict do not replace an existing issue',async()=>{
  let n=0
  const config={...options,archive:[article],reviewSource:async()=>n++}
  assert.equal((await selectUpdates(config)).unchanged.length,1)
  assert.equal((await selectUpdates({...config,files:files({...article,title:'Changed title'})})).held.length,1)
  assert.equal(n,0)
  const replay=await selectUpdates({...config,replay:true})
  assert.equal(replay.replayed.length,1)
  assert.equal(n,1)
  assert.equal(replay.writes.length,0)
})
test('a video cannot hold back a valid report and may be added later',async()=>{
  for(const a of [null,{...approval,video_sha:'0'.repeat(40)},approval]){
    const out=await selectUpdates({...options,files:files(article,receipt,video,a),reviewVideo:async()=>{throw Error('Missing')}})
    assert.equal(out.writes.length,2)
    assert.equal(out.held.length+out.pending.length,1)
  }
  const late=await selectUpdates({...options,archive:[article],files:files(null,null,video)})
  assert.deepEqual(late.writes.map(e=>e.path),['content/videos/'+id+'.json','content/receipts/'+id+'-video.json'])
  checkAdditions(late.writes.map(e=>'A\t'+e.path))
})
test('cloud publication forbids unrelated staged paths, missing receipts and overwrites',()=>{
  const file='content/daily/'+id+'.json'
  const rows=['A\t'+file,'A\tcontent/receipts/'+id+'.json']
  for (const extras of [[],[rows[0]],[...rows,'A\trates/history.json'],[...rows,'M\tsrc/App.jsx'],
    ['M\t'+file,rows[1]],[rows[0],rows[1].replace('005','004')]]) assert.throws(()=>checkAdditions(extras))
  assert.throws(()=>writeNewFiles([{path:'../config'}]))
  assert.throws(()=>writeNewFiles([{path:file}]))
})
test('scheduled job only checks out main and only the publish step receives a write token',()=>{
  const flow=parseYaml(readFileSync('.github/workflows/publish-daily.yml','utf8'))
  assert.ok(flow.on.schedule.length)
  const steps=flow.jobs.publish.steps
  assert.equal(steps[0].with.ref,'main')
  assert.equal(steps[0].with['persist-credentials'],false)
  const publish=steps.filter(s=>s.env?.GH_TOKEN)
  assert.equal(publish.length,1)
  assert.match(publish[0].run,/check-daily-commit\.mjs/)
  assert.doesNotMatch(publish[0].run,/--force/)
})
