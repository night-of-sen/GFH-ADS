import test from 'node:test'
import assert from 'node:assert/strict'
import {additions,analytics,collect,googleClient,indexStatus,inventory,windowFor,writePrivate} from '../scripts/ads-search.mjs'

const now=new Date('2027-01-04T01:17:00Z')
const host='https://ads.globalfacthub.com/'
const url=host+'daily-reports/'
const pages=[{name:'Archive',type:'归档',url},{name:'Poland',type:'国家',url:url+'country/poland/'}]
const item=(path,impressions,clicks,position)=>({keys:[path],impressions,clicks,position})
const calls=[]
async function api(path,body) {
  calls.push({path,body})
  if(!body) return {siteUrl:host,permissionLevel:'siteFullUser'}
  if(path.includes('searchAnalytics')) return {rows:[item(url,100,13,1),item(url+'?test',900,7,11),
    item('https://globalfacthub.com/daily-reports/',500,300,2),item(host+'tools/',2,1,2)]}
  if(path.includes('urlInspection')) return {inspectionResult:{indexStatusResult:{verdict:'PASS',googleCanonical:body.inspectionUrl}}}
  if(path.includes('runReport')) return {rows:[{dimensionValues:[{value:'/daily-reports/'}],metricValues:[{value:'17'}]}]}
  throw Error('unexpected call')
}
test('stable final reporting windows across year boundaries and retries',()=>{
  assert.deepEqual(windowFor(now),{start:'2026-12-25',end:'2026-12-31',date:'2027-01-04',previous:'2026-12-18'})
  assert.equal(windowFor(new Date('2027-01-08T15:59:00Z')).end,'2026-12-31')
})
test('no access cannot turn into indexed pages, impressions, sessions or zeroes',async()=>{
  const r=await collect({now,pages})
  assert.equal(r.ready,false)
  assert.deepEqual(r.summary.slice(4,9),['','','','',''])
  assert.ok(r.details.every(row=>row[6]==='待授权'))
  await assert.rejects(()=>writePrivate(api,'a'.repeat(30),r))
})
test('Ads-only API scope, weighted position and CTR, independent GA4 acquisition',async()=>{
  calls.length=0
  const r=await collect({now,pages,api,ga4:'1234'})
  assert.deepEqual(r.summary.slice(3,9),[2,2,1000,20,0.02,17])
  assert.equal(r.details[0][10],10)
  assert.deepEqual(r.details[1].slice(7,12),['','','','',''])
  assert.equal(calls.filter(c=>c.body?.siteUrl===host).length,2)
  const filters=calls.find(c=>c.body?.dimensionFilter).body.dimensionFilter.andGroup.expressions
  assert.deepEqual(filters.map(x=>x.filter.stringFilter.value),['ads.globalfacthub.com','Organic Search','/daily-reports/'])
  assert.equal(calls.filter(c=>c.body?.dataState==='final').length,2)
  assert.ok(calls[0].path.endsWith(encodeURIComponent(host)))
})
test('no parent or sibling domain, malformed count, zero denominator or mismatched canonical',async()=>{
  assert.equal(indexStatus({verdict:'PASS',googleCanonical:host},url),'Google 另选规范页')
  assert.equal(indexStatus({verdict:'VERDICT_UNSPECIFIED'},url),'未知')
  assert.equal(indexStatus({verdict:'NEUTRAL'},url),'未收录')
  const map=analytics([item(url,0,0,0),item('https://ads.globalfacthub.com.evil.invalid/daily-reports/',9,2,5)],new Set([url]))
  assert.equal(map.get(url).ctr,null)
  assert.throws(()=>analytics([item(url,-1,0,1)],new Set([url])))
  await assert.rejects(()=>collect({pages:[{url:'https://globalfacthub.com/daily-reports/'}],api}))
  assert.ok(inventory().every(p=>p.url.startsWith(url)))
})
test('credential dispatch refuses arbitrary hosts and redirects',async()=>{
  let seen
  const request=googleClient('fake',async (dest,init)=>{seen=init;return {ok:false}})
  await assert.rejects(()=>request('https://searchconsole.googleapis.com.evil.invalid/'))
  assert.equal(seen,undefined)
  await assert.rejects(()=>request('https://searchconsole.googleapis.com/'))
  assert.equal(seen.redirect,'error')
  assert.equal(seen.credentials,'omit')
})
test('failed API, GA privacy thresholds and config mismatch never count as zero',async()=>{
  const failure=async(path,body)=>path.includes('runReport')?{metadata:{subjectToThresholding:true},rows:[]}:
    path.includes('urlInspection')?Promise.reject(Error()):api(path,body)
  const r=await collect({now,pages,api:failure,ga4:'1234'})
  assert.equal(r.partial,true)
  assert.equal(r.summary[4],'')
  assert.equal(r.summary[8],'')
  assert.equal(r.details[0][6],'检查失败')
  assert.equal(r.details[0][13],'不可用')
})
test('weekly rows and page URL keys are idempotent and written as raw values',async()=>{
  const r=await collect({now,pages,api})
  assert.deepEqual(additions(r,[r.summary],r.details),{summary:[],details:[]})
  const writes=[]
  await writePrivate(async (path,body)=>{
    if(body){writes.push({path,body});return {updates:{updatedRows:body.values.length}}}
    return {values:decodeURIComponent(path).includes('周报')?[['周末日期']]:[['','','','','','URL'],r.details[0]]}
  },'a'.repeat(30),r)
  assert.equal(writes.length,2)
  assert.equal(writes[0].body.values.length,1)
  assert.ok(writes.every(w=>w.path.includes('valueInputOption=RAW')))
})
test('late metrics can fill a technical-only row while preserving the weekly commentary',async()=>{
  const r=await collect({now,pages,api})
  const writes=[]
  await writePrivate(async(path,body)=>{
    if(body){writes.push({path,body});return {totalUpdatedRows:1}}
    return {values:decodeURIComponent(path).includes('周报')?
      [['周末日期'],[r.dates.end,'','','','','','','','','仅技术核验','Keep','Keep']]:
      [['','','','','','URL'],...r.details]}
  },'b'.repeat(30),r)
  assert.equal(writes.length,1)
  assert.ok(writes[0].path.endsWith('/values:batchUpdate'))
  assert.equal(writes[0].body.data[0].range,'周报!C2:J2')
})
