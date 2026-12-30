import {createHash} from 'node:crypto'
function guard(x) {
  const c = x.commission
  const { description, short_description, agents, last_verified_at, updated_at, created_at, not_published, ...record } = x
  const price = String(c.value)
  const token = x.slug === 'generatepress' ? price+'%' : '$'+price
  record.commission = {...c, value:null, rate:c.rate.replace(token,'{price}'),
    conditions:c.conditions.replace(token,'{price}')}
  return createHash('sha256').update(JSON.stringify(record)).digest('hex')
}

// Reviewed against the brand terms and Affitor 46a9f8608fd026fa5575249ebee1cac8c5566e78.
// Only the headline, matching text price and structured value can float.
const templates = {
  'bunny-net':'ab624d80d92ff74c95cf6595a99f04dc00f7de9d738108681b6c23cfdc61109c',
  generatepress:'2ebb0268e9e13aeb99d07f8e4b25f0a0b03e0ad51695c134a454e7c71d969d64',
  'housecall-pro':'4cd65f5f54ca1e881fa73feaa22a2816869db487a5f6a9df5dfde47fd01cb437',
}

export const partnerUrl = 'https://market.partnerstack.com/program/housecallpro'
export function partnerOffer(html, checked) {
  const text = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ')
  const matches = [...text.matchAll(/Offer structure Earn up to \$(\d{1,5}) for every qualified lead you refer\./gi)]
  if (!text.includes('Housecall Pro') || matches.length !== 1 || Number(matches[0][1]) <= 0) return
  return { amount:Number(matches[0][1]), currency:'USD', unit:'qualified lead', url:partnerUrl, checked }
}

export function confirmedClosure(x, day) {
  return x?.slug === 'mindstamp' && x.url === 'https://mindstamp.com' && x.verified === true &&
    x.status === 'discontinued' && x.commission?.rate === 'none' && x.commission.value === null &&
    /^20\d\d-\d\d-\d\d$/.test(x.last_verified_at) && x.last_verified_at >= '2026-12-29' &&
    x.last_verified_at <= day && x.status_note?.includes('Mindstamp affiliate program has ended.')
}

export function revisedTerms(x, previous, table, network) {
  const c = x.commission
  if (!Object.hasOwn(templates,x.slug) || !previous || previous.url !== x.signup_url ||
    previous.channel !== x.name || previous.period > 'Checked ' + x.last_verified_at ||
    !Number.isFinite(c?.value) || c.value <= 0 || !Number.isInteger(c.value * 100) ||
    typeof c.rate !== 'string' || typeof c.conditions !== 'string' || /[{}]/.test(c.rate+c.conditions) ||
    guard(x) !== templates[x.slug]) return
  const {verification,reviewRequired,trackingWindow,...prior} = previous
  const base = {...prior,table,period:'Checked '+x.last_verified_at}
  if (x.slug === 'housecall-pro') {
    if (!network || network.url !== partnerUrl || network.unit !== 'qualified lead' ||
        network.currency !== 'USD' || !Number.isFinite(network.amount) || network.amount <= 0 ||
        previous.rows.map(r=>r.market).sort().join(',') !== 'CA,US') return
    const brand = {currency:'USD',amount:c.value,unit:'customer',url:x.signup_url}
    return {...base, ceilingConflict:{brand,network},
      notes:'The registry confirms the brand ceiling. PartnerStack lists a different qualifying event. The estimate uses the customer ceiling only. Network offer checked ' + network.checked + '.',
      rows:previous.rows.map(r=>({...r,value:c.value,
        detail:'Up to USD '+c.value+' per customer depending on industry and enrollment. PartnerStack separately lists up to USD '+network.amount+' per qualified lead. Do not add these amounts.'})),
    }
  }
  if (previous.rows.length !== 1 || previous.rows[0].market !== 'Unspecified') return
  const row = {...previous.rows[0],value:c.value}
  if (x.slug === 'bunny-net' && row.metric === 'Payout') {
    return {...base, format:'Cash reward by first-year customer spend', stat:'Published maximum payout',
      payoutMinimum:'USD 10 for cash', payoutSchedule:'Monthly accrual. Claim after 60 days in good standing.',
      notes:'Only paying customers can join. Cash via Tremendous and Bunny account credits are alternatives. Credits are excluded from the cash estimate.',
      rows:[{...row, detail:'Up to USD '+c.value+' cash or up to USD 200 in credits, based on first-year payments. Trial and promotional balances are excluded.'}]}
  }
  if (x.slug === 'generatepress' && c.value <= 100 && row.metric === 'Commission') {
    return {...base, stat:'Published maximum commission', extra:'https://generatepress.com/affiliate-terms/',
      trackingWindow:'Up to 30 days with consent', payoutSchedule:'Monthly via PayPal after the refund window.',
      notes:'New GP Premium licenses only. No self-referrals, coupon sites or use of the referral link in Google Ads or AdSense.',
      rows:[{...row,detail:'Up to '+c.value+'% for qualifying sales older than 30 days with no refund.'}]}
  }
}
