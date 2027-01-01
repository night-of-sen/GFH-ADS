import assert from 'node:assert/strict'
import test from 'node:test'
import { scopeIndex,filterReports } from '../src/dailyTopics.js'
import { summary } from '../src/dailyFormat.js'
import { readArchive } from '../scripts/daily-intake.mjs'
import { dailyHead } from '../scripts/daily-output.mjs'

function row(n,...pairs) {
  return {issue_id:'GFH-ADS-'+String(n).padStart(3,'0'),report_date:'2026-12-'+String(n).padStart(2,'0'),
    title:'Retail orders',intro:'Learn more',findings:pairs.map(([market,platform])=>({market,platform,industry:'Retail'}))}
}
const issues=[
  row(15,['South Korea','Market data'],['Market undisclosed','TikTok Ads']),
  row(5,['KR','TikTok Ads Manager']),
  row(1,['Thailand','TikTok Shop']),
]
const scopes=scopeIndex(issues)
const archive=issues.map(i=>({...summary(i),scopes:scopes.get(i.issue_id)}))
const ids=options=>filterReports(archive,options).map(i=>i.issue_id)

test('country and platform selectors match the same finding even when a report spans multiple markets',()=>{
  const country='south-korea',platform='tiktok-ads'
  assert.deepEqual(ids({country}),['GFH-ADS-015','GFH-ADS-005'])
  assert.deepEqual(ids({country,platform}),['GFH-ADS-005'])
  assert.deepEqual(ids({country,platform,query:'015'}),[])
  assert.deepEqual(ids({country:'thailand',platform}),[])
  assert.deepEqual(ids({platform:'tiktok-shop'}),['GFH-ADS-001'])
  assert.deepEqual(ids({query:'South Korea'}),ids({country}))
})

test('issue numbers match exactly and formatted dates and regular keywords still work',()=>{
  for(const query of ['5','005','#5','No. 005',' no  5 ','GFH-ADS-005','2026-12-05','Dec 5, 2026'])
    assert.deepEqual(ids({query}),['GFH-ADS-005'])
  assert.deepEqual(ids({query:'99'}),[])
  assert.deepEqual(ids({query:'   '}),ids({query:'2026'}))
  assert.deepEqual(ids({query:'RETAIL    ORDERS'}),ids({}))
})

test('browser data matches server scope pairs on the archive and each report, keeping other reports out of article views',()=>{
  const live=readArchive()
  const read=path=>JSON.parse(dailyHead(path,'https://ads.globalfacthub.com').join('').match(/id="daily-data">([^<]+)<\/script>/)[1])
  const expected=scopeIndex(live)
  const {archive:cards}=read('/daily-reports/')
  assert.equal(cards.length,live.length)
  for(const card of cards) {
    assert.ok(!('findings' in card))
    assert.deepEqual(card.scopes,expected.get(card.issue_id))
    const {archive:article}=read('/daily-reports/'+card.report_date+'/')
    assert.equal(article.length,1)
    assert.deepEqual(article[0].scopes,card.scopes)
  }
  assert.ok(!('scopes' in read('/').archive[0]))
})
