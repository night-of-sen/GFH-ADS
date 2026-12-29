import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { parseInventory } from '../scripts/adsux.mjs'
import { corroborate, mirrors, parseMirror } from '../scripts/lebesgue-references.mjs'
import { articleJson, parseLebesgue } from '../scripts/market-feeds.mjs'
import { refresh, feeds } from '../scripts/refresh-rates.mjs'
import { earnings } from '../src/affiliateCompare.js'
import { rates, quote, rateRows, filterRates, rateFilters, ratePath } from '../src/rates.js'
import data from '../rates/collected.json' with {type:'json'}

const source = 'https://lebesgue.io/facebook-ads/facebook-cpm-by-country'
const names = new Intl.DisplayNames(['en'], {type:'region'})
const prices = data.lebesgue.flatMap(g => g.rows)
const link = '<a href="' + source + '">Lebesgue</a>'
const title = 'Facebook Ads CPM by Country: 2026 Ecommerce Benchmarks'
const row = r => '<td>' + names.of(r.market) + '</td><td>$' + r.value.toFixed(2) + '</td>'
const heading = '<th>Country</th><th>CPM</th><th>Tier</th>'
const paired = 'Meta Ads CPM by country, 2026 ecommerce benchmark ' + link + ' USD per 1,000 impressions<table><tr>' +
  heading + heading + '</tr>' + prices.slice(0,26).map((r,i) =>
    '<tr>' + row(r) + '<td>Tier</td>' + row(prices[i+26]) + '<td>Tier</td></tr>').join('') + '</table>'
const single = title + link + 'Ecommerce advertisers using Lebesgue <div aria-label="Meta CPM by country"><table>' +
  '<tr><th>Country</th><th>CPM</th></tr>' + prices.map(r => '<tr>' + row(r) + '</tr>').join('') + '</table></div>'
const article = {
  id:305, status:'publish', type:'post', link:source, yoast_head_json:{title},
  content:{protected:false,rendered:'Facebook Ads CPM by Country (2026 Update)<table><th>Country</th><th>Facebook Ads CPM</th><th>Relative Cost</th>' +
    prices.map(r => '<tr><td data-label="Country">' + names.of(r.market) + '</td><td data-label="Facebook Ads CPM">$' + r.value + '</td></tr>').join('') + '</table>'},
}

test('both transcriptions cover all 52 markets, even if article HTML is unavailable', async t => {
  const dir = await mkdtemp(join(tmpdir(),'gfh-alt-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  for (const [index,html] of [paired,single].entries()) {
    const map = parseMirror(html, mirrors[index])
    assert.equal(map.size,52)
    for (const {market,value} of prices) assert.equal(map.get(market),value)
    assert.throws(()=>parseMirror(html.replace(source,'https://example.com'),mirrors[index]))
    assert.throws(()=>parseMirror(html.replace('$','€'),mirrors[index]))
  }
  assert.throws(()=>parseLebesgue(JSON.stringify({...article,id:304}),data.lebesgue,true))
  const inputs = feeds.filter(f=>f.file==='lebesgue')
  const get = async url => {
    if(url===articleJson) return JSON.stringify(article)
    if(mirrors.includes(url)) return url===mirrors[0]?paired:single
    throw Error('Publisher HTML unavailable')
  }
  const status = await refresh({inputs,dir,get,day:'2026-12-28'})
  assert.equal(status.lebesgue.via,articleJson)
  assert.equal(Object.keys(status.lebesgue.references.matched).length,52)
  assert.deepEqual(status.lebesgue.references.tables.map(t=>t.matches),[52,52])
  const warn = t.mock.method(console,'warn',()=>{})
  const backup = await refresh({inputs:[...inputs,{file:'other',url:'https://example.org',load:async()=>[{...data.adsux[0],table:'https://example.org'}]}],
    dir,keepLastGood:true,day:'2026-12-29',get:async url=>{
      if(url==='https://example.org') return 'other'
      if(url===articleJson) throw Error('Publisher JSON unavailable')
      return get(url)
    }})
  assert.ok(warn.mock.callCount())
  assert.equal(backup.lebesgue.checked,'2026-12-28')
  assert.equal(backup.lebesgue.references.checked,'2026-12-29')
  assert.equal(backup.lebesgue.revision,status.lebesgue.revision)
  assert.equal(JSON.parse(await readFile(join(dir,'checks.json'),'utf8')).lebesgue.lastFailure,'2026-12-29')
})

test('disagreement does not silently corroborate or overwrite an observed price', async () => {
  const original = prices[0].value
  const result = await corroborate(data.lebesgue, async()=>{throw Error('unneeded')},
    async url=>url===mirrors[0]?paired:single.replace('$'+original.toFixed(2), '$99.00'))
  assert.ok(result.conflicts.includes(prices[0].market))
  assert.equal(result.matched[prices[0].market],undefined)
  assert.equal(prices[0].value,original)
})

test('winning CPC requires positive delivered clicks, correct visible amounts and intact totals', () => {
  const countries = data.adsux[0].rows.slice(0,100).map(r=>r.market)
  const make = (code,n) => '<tr data-code="'+code.toLowerCase()+'" data-clicks="'+n+'" data-avg-cpc="0.01" data-max-cpc="0.10">' +
    '<td title="'+code+' | Country"></td><td class="ax-td-clicks">'+n+'</td><td class="ax-td-avg-cpc">0.01</td></tr>'
  const html = 'Average CPC Rate $0.01 average CPC reflects actual winning bids across active advertisers in that country over the past 30 days '+
    'Country Total clicks avg CPC max CPC Total visits avg CPV max CPV 102 clicks + 5 visits 102 countries with traffic '+
    '<tbody class="ax-traffic-tbody">'+countries.map(c=>make(c,1)).join('')+make('AP',2)+make('ZZ',0)+'</tbody>'
  const [group] = parseInventory(html,'2026-12-29')
  assert.equal(group.rows.length,100)
  assert.ok(group.rows.every(r=>r.clicks===1&&r.value===0.01))
  assert.throws(()=>parseInventory(html.replace('102 clicks','100 clicks'),'2026-12-29'))
  assert.throws(()=>parseInventory(html.replace('>0.01<','>0.02<'),'2026-12-29'))
})

test('observed price filter excludes bids, earnings and small network inventory on request', () => {
  const url = new URL(ratePath({priceType:'Observed ad costs',hideLowVolume:'1'}),'https://example.org')
  const rows=filterRates(rates,rateFilters(url.searchParams))
  assert.ok(rows.some(r=>r.feed==='ppcmate'))
  assert.ok(rows.every(r=>!['Affiliates','Publisher earnings'].includes(r.category) && !/Minimum bid|Historical rate/.test(r.stat)))
  assert.ok(rows.every(r=>r.feed!=='adsux'||r.clicks>=30))
})

test('rate card and affiliate comparison both use extracted ceilings, caps and whole-month tiers', () => {
  const complex = rates.filter(r=>r.commissionCap||r.monthlyTiers||r.ceilingConflict)
  assert.equal(complex.length,5)
  for (const row of complex) {
    assert.ok(!row.reviewRequired && row.verification!=='evidence')
    const [csv] = rateRows([row])
    if(row.ceilingConflict) {
      assert.equal(quote(row,2).value,2*csv.brand_ceiling)
      assert.equal(csv.network_unit,'qualified lead')
      assert.notEqual(csv.network_unit,csv.brand_unit)
      continue
    }
    const currency = row.monthlyTiers?.currency ?? row.commissionCap.currency
    for (const sale of ['100','100.01','500','500.01','2000','2000.01','2500']) {
      const result = earnings(row,{sale,events:'1',currency})
      assert.equal(quote(row,sale).value,result.gross[0])
      assert.equal(quote(row,sale).currency,currency)
    }
    if(row.commissionCap) {
      const changed = {...row,commissionCap:{...row.commissionCap,amount:25}}
      assert.equal(quote(changed,1000).value,25)
      assert.equal(earnings(changed,{sale:'1000',events:'2',currency}).gross[0],50)
    } else {
      const changed = structuredClone(row)
      changed.monthlyTiers.tiers[1].rate=12
      assert.equal(quote(changed,150).value,18)
      assert.equal(earnings(changed,{sale:'75',events:'2',currency}).gross[0],18)
    }
  }
})
