import assert from 'node:assert/strict'
import test from 'node:test'
import { createPlan } from '../src/campaign.js'
import { byId } from '../src/catalog.js'
import { forecast } from '../src/metrics.js'
import { removeCampaign, replaceCampaign, visibleCampaigns } from '../src/useCampaigns.js'

const fields = {
  destination: 'https://example.org',
  country: 'US',
  currency: 'USD',
  budget: '0.29',
  days: '3',
  goal: 'Sales',
  name: 'Test',
  notes: '',
}
const draft = { id: 'abc', channel: 'google', fields, checks: { billing: true } }
const model = { ...fields, mode: 'sales', cpc: 0.0001, rate: 5, value: 5, margin: 30 }
const google = byId.get('google')

test('forecasts and briefs agree on payable budgets, including three-decimal currencies', () => {
  assert.equal(forecast(model).spend, 0.87)
  const kuwait = { ...model, currency: 'KWD', budget: '0.001', value: 0.001 }
  assert.equal(forecast(kuwait).spend, 0.003)
  assert.equal(createPlan(google, kuwait)['Planned spend (KWD)'], '0.003')
  for (const patch of [
    { budget: 1.005 },
    { currency: 'JPY', budget: 1.8 },
    { budget: 'NaN' },
    { days: '1.5' },
    { days: '366' },
  ]) {
    assert.equal(forecast({ ...model, ...patch }), null)
    assert.throws(() => createPlan(google, { ...fields, ...patch }), RangeError)
  }
})

test('damaged or unavailable entries never displace valid briefs or vanish on a later save', () => {
  const invalid = [
    null,
    { ...draft, id: 'bad', fields: { ...fields, days: '0' } },
    { ...draft, id: 'old', channel: 'retired' },
  ]
  const legacy = { ...draft, fields: { ...fields, currency: undefined }, checks: undefined }
  const rows = [...invalid, legacy]
  const visible = visibleCampaigns(rows)
  assert.equal(visible.length, 1)
  assert.equal(visible[0].fields.currency, 'USD')
  assert.deepEqual(visible[0].checks, {})
  const saved = replaceCampaign(rows, { ...draft, id: 'new' }, null)
  assert.deepEqual(saved.slice(1), rows)
  assert.deepEqual(removeCampaign(saved, 'new', saved[0]), rows)
})

test('stale edits cannot overwrite another tab or recreate a deleted brief', () => {
  const changed = { ...draft, fields: { ...fields, name: 'Renamed' } }
  assert.equal(replaceCampaign([changed], draft, draft), null)
  assert.equal(replaceCampaign([], draft, draft), null)
  assert.equal(replaceCampaign([{ ...draft, channel: 'meta' }], draft, draft), null)
  assert.equal(removeCampaign([changed], draft.id, draft), null)
  assert.deepEqual(replaceCampaign([draft], changed, draft)[0].checks, {})
})

test('concurrent checklist work survives unchanged saves and blocks stale deletions', () => {
  const reviewed = { ...draft, checks: { billing: true, review: true } }
  const same = { ...draft, fields: { notes: '', ...fields } }
  assert.deepEqual(replaceCampaign([reviewed], same, draft)[0].checks, reviewed.checks)
  assert.equal(removeCampaign([reviewed], draft.id, draft), null)
  assert.deepEqual(removeCampaign([reviewed], draft.id, reviewed), [])
})
