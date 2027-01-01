import assert from 'node:assert/strict'
import test from 'node:test'
import { buildTopics, topicIndex } from '../src/dailyTopics.js'

function row(market,platform,metric='Return on spend') {
  return {market,platform,metric}
}
function report(n,...findings) {
  const report_date='2026-12-'+String(n).padStart(2,'0')
  return {issue_id:'GFH-ADS-'+String(n).padStart(3,'0'),report_date,findings}
}
const topic=(rows,slug)=>rows.find(t=>t.slug===slug)

test('only matching findings enter a country or platform topic',()=>{
  const food=row('South Korea','Market data','Online food order growth')
  const retail=row('United Kingdom','Market data','Retail spending')
  const loans=row('Market undisclosed','TikTok Ads')
  const issue=report(21,food,retail,loans)
  const topics=buildTopics([issue])
  assert.deepEqual(topics.map(t=>t.path),[
    '/daily-reports/country/south-korea/',
    '/daily-reports/country/united-kingdom/',
    '/daily-reports/platform/tiktok-ads/',
  ])
  assert.deepEqual(topic(topics,'south-korea').items,[{issue,findings:[food]}])
  assert.deepEqual(topic(topics,'united-kingdom').items,[{issue,findings:[retail]}])
  assert.deepEqual(topic(topics,'tiktok-ads').items,[{issue,findings:[loans]}])
  assert.match(topic(topics,'south-korea').description,/Online food order growth/)
  assert.doesNotMatch(topic(topics,'south-korea').description,/Retail spending|TikTok/)
})

test('each issue counts once per topic and preserves every matching observation in original order',()=>{
  const first=row('PL','TikTok Ads'),second=row('Poland','TikTok Ads','Cost per order')
  const older=report(1,first,second), newer=report(2,row('PL','TikTok Ads Manager'))
  const issues=Object.freeze([older,newer])
  const topics=buildTopics(issues)
  assert.equal(topics.length,2)
  for(const t of topics) {
    assert.equal(t.updated,'2026-12-02')
    assert.equal(t.items[0].issue,newer)
    assert.deepEqual(t.items[1].findings,[first,second])
  }
  assert.deepEqual(topicIndex(topics)[0],{
    kind:'country',slug:'poland',name:'Poland',path:'/daily-reports/country/poland/',count:2,
  })
  assert.ok(topicIndex(topics).every(t=>t.count===2))
})

test('only explicit aliases coalesce and distinct products stay separate',()=>{
  const topics=buildTopics([report(4,
    row('USA','TikTok Shop'),row('U.S.','TikTok Shop Ads'),row('United States','TikTok Ads'),
    row('UK','Bing Ads'),row('GB','Microsoft Advertising'),row('U.K.','Google Ads'),
    row('KR','LinkedIn Ads'),row('Republic of Korea','LinkedIn Advertising'),
  )])
  assert.equal(topic(topics,'united-states').items[0].findings.length,3)
  assert.equal(topic(topics,'tiktok-shop').items[0].findings.length,2)
  assert.equal(topic(topics,'tiktok-ads').items[0].findings.length,1)
  assert.equal(topic(topics,'microsoft-ads').items[0].findings.length,2)
  assert.equal(topic(topics,'linkedin-ads').items[0].findings.length,2)
  assert.equal(topic(topics,'south-korea').items[0].findings.length,2)
  assert.equal(topic(topics,'united-kingdom').items[0].findings.length,3)
})

test('regional blends, missing observations and labels resembling known slugs cannot generate pages',()=>{
  assert.deepEqual(buildTopics(),[])
  assert.deepEqual(buildTopics([report(1),report(2,
    row('US / UK','Google Ads, Meta Ads'),row('APAC','Market data'),row('NA','Other'),
    row('Europe','tiktok--ads'),row('Korea','Google Ads / TikTok Ads'),row('Unknown','constructor'),
    row('South-Korea','TikTok Ads / Shop'),row('Worldwide',''),row('N/A','__proto__'),
  )]),[])
  assert.equal(buildTopics([report(3,row('Namibia','Market data'))])[0].slug,'namibia')
})

test('a long-running topic exposes the whole report timeline but compact links carry no raw reports',()=>{
  const reports=Array.from({length:25},(_,i)=>report(i+1,row(' thailand ','TikTok Shop')))
  const topics=buildTopics(reports)
  const links=topicIndex(topics)
  assert.ok(links.every(l=>l.count===25 && !('items' in l)))
  assert.ok(topics.every(t=>t.items.length===25 && t.items[0].issue===reports.at(-1)))
  assert.ok(topics.every(t=>t.items.at(-1).issue===reports[0]))
})
