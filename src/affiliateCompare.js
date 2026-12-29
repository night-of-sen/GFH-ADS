import { normalize } from './catalog.js'
import { currencies, decimals } from './metrics.js'
import { rates, rateRows, rateQualifier, rateLabel } from './rates.js'
import { monthlyRate, trackingTerm } from './rateDisplay.js'
export { trackingTerm }

export const offers = rates
  .filter((row) => row.category === 'Affiliates')
  .sort((a, b) => a.channel.localeCompare(b.channel, 'en') || a.key.localeCompare(b.key, 'en'))

export function initialOffers(key) {
  const match = offers.find((row) => row.key === key)
  const a =
    match ||
    offers.find((row) => row.id === 'openaffiliate-sakari' && row.market === 'US') ||
    offers[0]
  const b =
    offers.find(
      (row) =>
        row.channel === a.channel && row.market === a.market && row !== a && !volumeTier(row),
    ) ||
    offers.find(
      (row) =>
        a.market === 'US' &&
        row.id === 'openaffiliate-google-workspace' &&
        row.format === 'Business Standard' &&
        row !== a,
    ) ||
    offers.find((row) => row.market === a.market && row.metric !== a.metric) ||
    offers.find((row) => row !== a)
  return { a, b, missing: Boolean(key && !match) }
}

export function searchOffers(query, metric = '', { market, industry, terms } = {}) {
  const words = normalize(query)
    .replace(/\buk\b/g, 'gb')
    .replace(/\busa\b/g, 'us')
    .split(' ')
    .filter(Boolean)
  return offers.filter((row) => {
    if (metric && row.metric !== metric) return false
    if (market && row.market !== market) return false
    if (industry && row.industry !== industry) return false
    if ((terms === 'all' || terms === 'tracking') && !trackingTerm(row)) return false
    if ((terms === 'all' || terms === 'minimum') && !row.payoutMinimum) return false
    if ((terms === 'all' || terms === 'schedule') && !row.payoutSchedule) return false
    const text = row.keywords + ' ' + normalize(row.currency || '')
    return words.every((word) =>
      word.length === 2 ? (' ' + text + ' ').includes(' ' + word + ' ') : text.includes(word),
    )
  })
}

export function volumeTier(row) {
  const match = row.format.match(/^(\d+)–(\d+) referrals per month$/)
  return match ? [Number(match[1]), Number(match[2])] : null
}

export function exampleScenario(row) {
  return {
    events: String(volumeTier(row)?.[0] ?? 10),
    sale: '100',
    clicks: '1000',
    currency:
      row.monthlyTiers
        ? row.monthlyTiers.currency
        : { JP: 'JPY', BR: 'BRL' }[row.market] || row.currency || 'USD',
  }
}

// Only apply monetary caps that can be tied to one event in the published terms.
// Read the amount from the record so a changed rate never inherits a stale figure.
const capPhrases = {
  'openaffiliate-agencyanalytics': 'per customer at every tier',
  'openaffiliate-daydrill': 'per business',
  'openaffiliate-webstarts': 'per referral',
  'adtoolbench-synthesia': 'per customer',
}

function dollarCap(row) {
  const scope = capPhrases[row.id]
  if (!scope) return
  const match = row.detail?.match(/(?:capped at|up to) \$([\d,.]+) (.*)/i)
  if (match?.[2].startsWith(scope)) return Number(match[1].replaceAll(',', ''))
}

const count = (s) => /^\d+$/.test(s) && Number(s) <= 1e8

// Only compare a single, unambiguous threshold in the same currency.
export function thresholdNote(row, currency, gross) {
  const match = /^(Over )?([A-Z]{3}) (\d+(?:,\d{3})*(?:\.\d+)?)$/.exec(row.payoutMinimum || '')
  if (!match || match[2] !== currency) return
  const limit = Number(match[3].replaceAll(',', ''))
  const below = (value) => (match[1] ? value <= limit : value < limit)
  if (!below(gross[0])) return
  if (rateQualifier(row) === 'From ' || !below(gross.at(-1)))
    return 'At the lower estimate, this period alone would not meet the payout requirement.'
  return 'This period alone would not meet the payout requirement. Check whether unpaid earnings carry over.'
}

export function earnings(row, scenario) {
  const share = row.metric === 'Commission'
  const currency = share ? scenario.currency : row.currency
  if (!currencies.includes(currency)) return { error: 'Choose a valid currency.' }
  if (!count(scenario.events)) return { error: 'Use 0 to 100 million whole approved events.' }
  const events = Number(scenario.events)
  const clicks = String(scenario.clicks ?? '').trim()
  if (clicks && (!count(clicks) || !Number(clicks)))
    return { error: 'Enter 1 to 100 million whole clicks or leave clicks blank.' }
  const sale = Number(scenario.sale)
  const precision = share ? 10 ** decimals(currency) : 1
  if (
    share &&
    (!/^\d+(?:\.\d+)?$/.test(scenario.sale) ||
      !(sale > 0 && sale <= 1e8) ||
      Math.round(sale * precision) / precision !== sale)
  ) {
    return { error: 'Use a positive sale up to 100 million with ' + currency + ' precision.' }
  }
  const tier = volumeTier(row)
  if (tier && (events < tier[0] || events > tier[1]))
    return {
      error: 'Choose a matching tier or enter ' + row.format + '. Rates above 20 are custom.',
    }
  if (row.id === 'openaffiliate-google-workspace' && events > 200)
    return { error: 'Limit the example to 200 users per year and 100 per account.' }

  const cap = row.commissionCap?.amount ?? dollarCap(row)
  if (cap != null && currency !== 'USD')
    return { error: 'This offer has a dollar cap. Enter eligible sales in USD.' }

  let prices = [row.value, row.high].filter((v) => v != null)
  let basis = rateLabel(row)
  const notes = []
  if (row.monthlyTiers) {
    if (currency !== row.monthlyTiers.currency)
      return { error: 'The monthly revenue tiers use EUR. Enter sales in EUR.' }
    // This offer applies one tier to combined monthly sales, not marginal bands.
    const cents = Math.round(sale * 100) * events
    const tierRate = monthlyRate(row.monthlyTiers, cents / 100)
    prices = [tierRate]
    basis = tierRate + '% of monthly sales'
    notes.push('Enter all qualifying sales for one month. Earnings are account credit.')
  } else if (prices.length > 1) {
    notes.push(
      'The two figures use the published endpoints. Check the exact tier or plan you qualify for.',
    )
  }
  if (row.ceilingConflict)
    notes.push('The calculation uses the brand ceiling per customer. The network quotes a separate qualified-lead payout. Do not add them together.')
  if (cap != null)
    notes.push(
      'This scenario treats the $' +
        cap +
        ' cap as USD and applies it to each event. Assume separate customers with the full cap available.',
    )
  if (row.id === 'openaffiliate-google-workspace' && events > 100)
    notes.push('This many users requires multiple referred accounts.')
  const perEvent = prices.map((price) =>
    share ? Math.min((sale * price) / 100, cap ?? Infinity) : price,
  )
  const gross = perEvent.map((v) => v * events)
  return {
    currency,
    basis,
    qualifier: rateQualifier(row),
    events,
    sale: share ? sale : null,
    clicks: clicks ? Number(clicks) : null,
    perEvent,
    gross,
    thresholdNote: thresholdNote(row, currency, gross),
    epc: clicks ? gross.map((v) => v / Number(clicks)) : null,
    notes,
  }
}

export function comparisonRows(pair, scenario) {
  const results = pair.map((row) => earnings(row, scenario))
  if (results.some((result) => result.error)) return []
  return rateRows(pair).map((source, i) => {
    const r = results[i]
    return {
      offer: i === 0 ? 'A' : 'B',
      ...source,
      scenario_currency: r.currency,
      approved_events: r.events,
      eligible_sale_per_event: r.sale ?? '',
      referral_clicks: r.clicks ?? '',
      applied_rate: r.basis,
      qualifier: r.qualifier.trim(),
      gross: r.gross[0],
      gross_high: r.gross[1] ?? '',
      earnings_per_click: r.epc?.[0] ?? '',
      earnings_per_click_high: r.epc?.[1] ?? '',
      threshold_note: r.thresholdNote || '',
      assumptions: ['One period at the listed rates before fees and reversals.', ...r.notes].join(
        ' ',
      ),
    }
  })
}
