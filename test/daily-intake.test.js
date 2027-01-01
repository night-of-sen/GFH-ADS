import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { extractIssue, validateIssue, validateArchive } from '../scripts/daily-intake.mjs'

const date='2026-12-31'
const finding={
  market:'Poland',industry:'Retail',platform:'Example Ads',metric:'Change in cost per purchase',
  value:-2.5,unit:'%',comparison_basis:'Relative to the control arm',
  measurement_period:'Dates unknown',sample:null,source_name:'Test study',
  source_url:'https://example.org/research?hl=en',source_date:null,evidence_grade:'case',
  limitations:'Simulated result used only for validation.',implication:'Check the purchase definition.',
}
const report={
  schema_version:'1.0',issue_id:'GFH-ADS-004',language:'en',report_date:date,
  research_window:{start:'2026-12-24',end:'2026-12-30'},
  title:'A simulated retail test',intro:'The test compares two purchase signals.',
  findings:[finding],recommended_tests:['Compare matched periods.'],data_gaps:['Sample size unknown.'],
  english_video:{status:'unavailable',public_url:null},
}
const candidate=patch=>({...report,findings:[{...finding,...patch}]})
const message='Private summary\nGFH_ADS_WEB_EXPORT_V1\n'+'\x60'.repeat(3)+'json\n'+JSON.stringify(report,null,2)+'\n'+'\x60'.repeat(3)

test('intake parses only raw JSON or one designated export and rejects duplicate JSON fields',()=>{
  assert.deepEqual(extractIssue(JSON.stringify(report)),report)
  assert.deepEqual(extractIssue(message.replaceAll('\n','\r\n')),report)
  assert.deepEqual(extractIssue('\x60\x60\x60txt\nPrivate notes\n\x60\x60\x60\n'+message),report)
  for(const bad of [message+message,'GFH_ADS_WEB_EXPORT_V1\n'+message,message+'\nReview this',message.slice(0,-2),
    message.replace('_V1','_V2'), '{"title":"a","\\u0074itle":"b"}',' '.repeat(512*1024+1)]) {
    assert.throws(()=>extractIssue(bad))
  }
})

test('intake preserves units, sign, nulls, multiple metrics and public English video links',()=>{
  const issue={...report,findings:[finding,{...finding,metric:'Purchases',value:0,unit:'orders',sample:'One account'}],
    english_video:{status:'public',public_url:'https://www.youtube.com/watch?v=test123'}}
  assert.equal(validateIssue(issue,date),issue)
  assert.deepEqual(validateIssue(extractIssue(message),date),report)
})

test('invalid dates, unknown fields, active content, non-English or unmeasured figures cannot enter an issue',()=>{
  for (const change of [{report_date:'2027-01-01'},{report_date:'2026-12-30T12:00:00Z'},
    {research_window:{start:'2026-02-30',end:date}},{research_window:{start:date,end:'2026-12-30'}},
    {issue_id:'GFH-ADS-000'},{issue_id:'../GFH-ADS-003'},{language:'zh'},{schema_version:'2.0'},
    {budget:5},{intro:'Click <a> now'},{intro:'Line\nbreak'},{title:'A'.repeat(121)},{title:'中文'},
    {recommended_tests:[]},{data_gaps:['See https://localhost/']},{findings:[]},
    {findings:Array(9).fill(finding)},{findings:[finding,finding]},
    {english_video:{status:'unavailable',public_url:'https://example.org/clip.mp4'}},
    {english_video:{status:'public',public_url:'sandbox:/mnt/data/en.mp4'}}]) {
    assert.throws(()=>validateIssue({...report,...change},date))
  }
  for (const change of [{source_date:'2027-01-01'},{unit:''},{value:'3.5'},{value:Infinity},{value:null},
    {evidence_grade:'unknown'},{sample:0},{sample:' '},{limitations:'\u202eReported'},{credentials:'private'}]) {
    assert.throws(()=>validateIssue(candidate(change),date))
  }
})

test('intake blocks local, signed and confidential references and non-HTTPS schemes',()=>{
  for (const source_url of ['file:///A','http://example.org/test','https://127.1/account','https://[::1]/e',
    'https://localhost/sub','https://x.internal/sub','https://host.local/a','https://foo@public.org/a',
    'https://example.org/item?token=123','https://example.org/item?api%5Fkey=abc',
    'https://example.org/%70rivate/report','https://example.org/redirect/https%3A%2F%2Flocalhost',
    'https://drive.google.com/file/d/x','https://chatgpt.com/c/demo','https://example.org/']) {
    assert.throws(()=>validateIssue(candidate({source_url}),date))
  }
})

test('archive allows missing numbers and older issues, rejects duplicate dates, IDs and repeated evidence',()=>{
  const earlier={...candidate({metric:'ROAS'}),issue_id:'GFH-ADS-001',report_date:'2026-12-30'}
  const input=[earlier,report]
  assert.deepEqual(validateArchive(input,date),[report,earlier])
  assert.equal(input[0],earlier)
  for(const change of [{issue_id:report.issue_id},{report_date:date},{findings:report.findings}])
    assert.throws(()=>validateArchive([report,{...earlier,...change}],date))
})

function sandbox(t) {
  const dir=mkdtempSync(join(tmpdir(),'gfh-daily-test-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  mkdirSync(join(dir,'scripts'))
  const file=join(dir,'scripts','daily-intake.mjs')
  copyFileSync(new URL('../scripts/daily-intake.mjs',import.meta.url),file)
  const cli=(...params)=>spawnSync(process.execPath,[file,...params],{cwd:dir,encoding:'utf8'})
  const input=join(dir,'candidate.txt')
  writeFileSync(input,message)
  return {dir,cli,input,archive:join(dir,'content','daily'),privateDir:join(dir,'.hostinger')}
}

test('CLI preview never writes, verification is required, retries are idempotent, log omits private text',t=>{
  const {cli,input,archive,privateDir}=sandbox(t)
  assert.equal(cli('inspect',input).status,0)
  assert.equal(cli('add',input).status,1)
  assert.ok(!existsSync(archive) && !existsSync(privateDir))
  const result=cli('add',input,'--verified')
  assert.equal(result.status,0,result.stderr)
  assert.match(cli('add',input,'--verified').stdout,/Already present/)
  assert.equal(cli('check').status,0)
  const log=readFileSync(join(privateDir,'daily-log.ndjson'),'utf8')
  assert.ok(!log.includes('Private summary'))
  const entry=JSON.parse(log)
  assert.equal(entry.issue_id,report.issue_id)
  assert.equal(entry.sha256,createHash('sha256').update(message).digest('hex'))
  assert.match(entry.verified_at,/\+08:00$/)
  writeFileSync(input,JSON.stringify({...report,title:'Conflicting report'}))
  assert.equal(cli('add',input,'--verified').status,1)
  assert.deepEqual(readdirSync(archive),[report.issue_id+'.json'])
  assert.deepEqual(JSON.parse(readFileSync(join(archive,report.issue_id+'.json'),'utf8')),report)
  writeFileSync(join(archive,'mismatch.json'),JSON.stringify(report))
  assert.equal(cli('check').status,1)
})

test('a competing writer or unavailable audit log leaves the archive unchanged',t=>{
  const {cli,input,archive,privateDir}=sandbox(t)
  const lock=join(privateDir,'daily-write.lock')
  mkdirSync(lock,{recursive:true})
  assert.equal(cli('add',input,'--verified').status,1)
  assert.ok(!existsSync(archive))
  rmSync(lock,{recursive:true})
  mkdirSync(join(privateDir,'daily-log.ndjson'))
  assert.equal(cli('add',input,'--verified').status,1)
  assert.deepEqual(readdirSync(archive),[])
  assert.ok(!existsSync(lock))
})
