import test from 'node:test'
import assert from 'node:assert/strict'
import { confirmedClosure, partnerOffer } from '../scripts/affiliate-revisions.mjs'

const day = '2026-12-30'
test('PartnerStack has a distinct qualified-lead ceiling, never the enrollment or new lead payment', () => {
  const offer = 'Housecall Pro <h2>Offer structure</h2> Earn up to $320 for every qualified lead you refer. Earn $180 per Enrollment!'
  assert.deepEqual(partnerOffer(offer,day),{amount:320, currency:'USD', unit:'qualified lead',
    checked:day, url:'https://market.partnerstack.com/program/housecallpro'})
  assert.equal(partnerOffer(offer.replace('320','350'),day).amount,350)
  for(const change of [offer+offer,offer.replace('qualified lead','enrollment'),offer.replace('320','0'),
    '<script>'+offer+'</script>',offer.replace('$320','€320'),offer.replace('Housecall Pro','Another')])
    assert.equal(partnerOffer(change,day),undefined)
})

test('only the verified Mindstamp closure retires the old percentage', () => {
  const closed = {slug:'mindstamp', url:'https://mindstamp.com', verified:true,
    status:'discontinued',last_verified_at:'2026-12-29',commission:{rate:'none',value:null},
    status_note:'The Mindstamp affiliate program has ended.'}
  assert.equal(confirmedClosure(closed,day),true)
  for (const diff of [{slug:'other'}, {status:'active'}, {verified:false}, {status_note:'Paused'},
    {last_verified_at:'2027-01-01'}, {commission:{rate:'30%',value:30}}])
    assert.ok(!confirmedClosure({...closed,...diff},day))
})
