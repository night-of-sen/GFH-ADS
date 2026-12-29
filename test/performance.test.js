import test from 'node:test'
import assert from 'node:assert/strict'
import Papa from 'papaparse'
import { auditCampaigns, auditExportRows, importCampaigns } from '../src/performance.js'

test('Google Ads report title, quoted fields and total rows survive a CSV import without double counting', () => {
  const { rows, currency, notes } = importCampaigns(
    [
      '\uFEFFCampaign report',
      'Feb 1, 2026 - Feb 7, 2026',
      'Campaign status,Campaign,Cost,Currency code,Impr.,Clicks,Conversions,Conv. value',
      'Enabled,"London, ""West""","1,025.00",GBP,"4,000",65,10.5,1800',
      'Total: Campaigns,--,1025,GBP,4000,65,10.5,1800',
      ',Total: Account,1025,GBP,4000,65,10.5,1800',
    ].join('\r\n'),
  )
  assert.equal(currency, 'GBP')
  assert.equal(rows.length, 1)
  assert.match(notes[0], /Skipped 2/)
  assert.equal(rows[0].campaign, 'London, "West"')
  const { total } = auditCampaigns(rows, { currency })
  assert.equal(total.spend, 1025)
  assert.equal(total.cpa, 1025 / 10.5)
  assert.equal(total.impressions, 4000)
})

test('Meta field aliases map by heading, retain known zeros and explain results', () => {
  const { rows, currency, notes } = importCampaigns(
    'Campaign name\tAmount spent (EUR)\tLink clicks\tResults\tPurchases conversion value\nLaunch\t30\t10\t0\t0',
  )
  assert.equal(currency, 'EUR')
  assert.match(notes.join(' '), /Results count/)
  const { total } = auditCampaigns(rows, { currency })
  assert.equal(total.cpa, null)
  assert.equal(total.roas, 0)
  assert.equal(total.cvr, 0)
  assert.equal(total.ctr, null)
  assert.match(total.checks.join(' '), /No conversions/)
})

test('cross-channel ratios use combined volumes and incomplete metrics stay unknown', () => {
  const { rows } = importCampaigns(
    'Channel;Spend;Clicks;Conversions;Revenue\nSearch;160;100;10;300\nsearch;20;20;5;100\nVideo;20;50;5;',
  )
  const { total, channels } = auditCampaigns(rows)
  assert.equal(total.cpa, 10)
  assert.equal(channels.length, 2)
  assert.equal(channels[0].cpa, 12)
  assert.equal(channels[0].cpc, 1.5)
  assert.equal(total.revenue, null)
  assert.equal(total.roas, null)
})

test('check target misses, remaining daily limit and actual contribution', () => {
  const options = { budget: 500, elapsed: 5, days: 20, margin: 40, cpa: 20, roas: 3 }
  const { total, pace } = auditCampaigns([{ spend: 200, revenue: 400, conversions: 8 }], options)
  assert.equal(total.contribution, -40)
  assert.equal(total.checks.length, 3)
  assert.equal(pace.daily, 20)
  assert.equal(pace.expected, 125)
  assert.equal(pace.projected, 800)
  const ended = auditCampaigns([{ spend: 600 }], { ...options, elapsed: 20 })
  assert.equal(ended.pace.daily, null)
  assert.equal(ended.pace.remaining, -100)
  const over = auditCampaigns([{ spend: 600 }], options)
  assert.equal(over.pace.daily, 0)
})

test('refuse ambiguous currency, invalid fields, missing spend and malformed pacing assumptions', () => {
  assert.throws(() => importCampaigns('Spend,Currency\n1,USD\n2,CAD'), /one currency/)
  assert.throws(() => importCampaigns('Campaign,Clicks\nA,12'), /Include/)
  assert.throws(() => importCampaigns('Campaign,Spend\nA,1,500'), /columns/)
  assert.throws(() => importCampaigns('Spend,Spend\n1,2'), /single/)
  for (const spend of ['', '-1', '5,5', 'Infinity', '€40', '=10*2'])
    assert.throws(() => auditCampaigns([{ spend }]), /Row 1/)
  for (const options of [
    { budget: 200 },
    { days: 4, elapsed: 5, budget: 200 },
    { margin: 101 },
    { cpa: -1 },
  ]) {
    assert.throws(() => auditCampaigns([{ spend: 4 }], options))
  }
})

test('audit export includes a reproducible summary and re-import skips it', () => {
  const input = [
    { campaign: 'Summer, East', channel: 'Social', spend: 50, revenue: -10 },
    { campaign: 'Search', spend: 100, revenue: 510 },
  ]
  const rows = auditExportRows(auditCampaigns(input, { margin: 40 }))
  assert.equal(rows.length, 3)
  assert.equal(rows.at(-1).Campaign, 'Total')
  assert.equal(rows.at(-1)['Contribution after ads'], 50)
  assert.equal(rows[0].Revenue, -10)
  assert.equal(rows[0].CPA, null)
  assert.equal(auditCampaigns(importCampaigns(Papa.unparse(rows)).rows).total.spend, 150)
})
