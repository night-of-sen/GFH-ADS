import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { unzipSync } from 'fflate'
import { parse } from 'yaml'
import baseline from './openaffiliate-baseline.json' with { type: 'json' }
import adTools from '../rates/affiliate-feed.json' with { type: 'json' }
import { confirmedClosure, revisedTerms, partnerUrl, partnerOffer } from './affiliate-revisions.mjs'

const repo = 'Affitor/open-affiliate'
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const date = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s
const text = (s, max = 1500) => typeof s === 'string' && s.length <= max &&
  s.trim() && !/^[=+@-]|[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069<>]/u.test(s.trim())
const clean = (s) => s.trim().replace(/\s+/g, ' ')
const normalize = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const currencies = new Set(Intl.supportedValuesOf('currency'))
const safeUrl = (s) => {
  if (!text(s, 500) || !/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(?:\/[^\s?#]*)?$/i.test(s)) return false
  try {
    const u = new URL(s)
    return !/\.(?:localhost|local|internal|test|invalid|example)$/i.test(u.hostname) &&
      !u.hostname.includes('xn--') && !s.includes('\\')
  } catch { return false }
}

// A commission value alone cannot distinguish a cash payout from a percentage.
// Require the unit, headline, structured mode and numeric endpoint to agree.
export function parseCommission(c) {
  if (!c || !text(c.rate, 100) || !Number.isFinite(c.value) || c.value <= 0) return
  const rate = clean(c.rate)
  const pct = /^(?:(up to|from|at least) )?(\d+(?:\.\d+)?)%?(?:\s*(?:to|[-–—])\s*(\d+(?:\.\d+)?))?%(?: recurring)?$/i.exec(rate)
  const cash = /^(?:(up to|from) )?([$€£])(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(?:\s*(?:to|[-–—])\s*\2(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?)?(?: per (?:sale|paid account|new subscriber|customer|signup))?$/i.exec(rate)
  let value, high, currency, metric, qualifier
  if (pct && ['percentage', 'tiered'].includes(c.mode)) {
    if (c.value > 100 || rate.includes('%%')) return
    metric = 'Commission'
    qualifier = pct[1]
    value = Number(pct[2])
    if (pct[3]) high = Number(pct[3])
  } else if (cash && ['flat', 'tiered'].includes(c.mode)) {
    currency = { '$': 'USD', '£': 'GBP', '€': 'EUR' }[cash[2]]
    if (currency !== c.currency || c.value > 1e8) return
    metric = 'Payout'
    qualifier = cash[1]
    value = Number(cash[3].replaceAll(',', '') + '.' + (cash[4] || '0'))
    if (cash[5]) high = Number(cash[5].replaceAll(',', '') + '.' + (cash[6] || '0'))
  } else return
  if (!(value > 0) || (high !== undefined && (qualifier || high <= value)) || (high ?? value) !== c.value) return
  const label = !qualifier ? '' : /^up to$/i.test(qualifier) ? 'maximum ' : 'starting '
  const stat = 'Published ' + label + metric.toLowerCase()
  return { metric, value, ...(high !== undefined && { high }), ...(currency && { currency }), stat }
}

function eligible(x, slug, day, legacy) {
  return x?.slug === slug && x.verified === true && (x.status === 'active' || (legacy && x.status === undefined)) &&
    (['affiliate','referral'].includes(x.kind) || (legacy && x.kind === undefined)) &&
    date(x.last_verified_at) && x.last_verified_at <= day && text(x.name, 100) &&
    text(x.category, 100) && safeUrl(x.signup_url)
}

// A bare percentage cannot safely stand for several product tiers. Keep a
// range only when every rate mentioned in the terms lies inside its bounds.
function contradictory(rate, conditions) {
  if (rate.metric !== 'Commission') return false
  const amounts = [...conditions.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].map(m => Number(m[1]))
  if (rate.stat.includes('maximum')) return amounts.some(n => n > rate.value)
  if (rate.stat.includes('starting')) return amounts.some(n => n < rate.value)
  return amounts.some(n => n < rate.value || n > (rate.high ?? rate.value)) ||
    (!rate.high && /\b(?:up to|at least|from)\s+\d+(?:\.\d+)?\s*%/i.test(conditions))
}

// Digest of each reviewed YAML at 8b4717e6387728234a88edef41498762562d0cfe
// followed by its original commission group. Ignore only derived feed metadata.
function reviewed(bytes, previous, slug) {
  if (!previous || !Object.hasOwn(baseline, slug)) return false
  const { table, category, verification, reviewRequired, checked, feed, ...group } = previous
  return createHash('sha256').update(bytes).update(JSON.stringify(group)).digest('hex') === baseline[slug]
}

const protectedScopes = new Set([
  'agencyanalytics', 'daydrill', 'invoice-data-extraction', 'scrapingbee', 'webstarts',
  'vpsbg', 'lorikeet-security', 'infomaniak',
])

// Prices in these records also define how an earnings example is calculated.
// Each repeated name must agree. The digest guards all surrounding wording,
// including the relationship between each cap, its unit and the earning event.
const formulas = {
  'housecall-pro': ['brand', 'brand brand network', 'brand brand', 'brand'],
  'invoice-data-extraction': ['rate', '- cap - basis', 'rate', 'rate'],
  scrapingbee: ['rate', 'rate cap basis', 'rate', 'rate'],
  vpsbg: ['first last', 'edge first edge second middle third upper last', 'first last', 'last'],
}

const money = n => Number.isFinite(n) && n >= 0.01 && Math.round(n * 100) / 100 === n
const percent = n => money(n) && n <= 100

function calculateTerms(x, amounts, rows) {
  const values = Object.fromEntries(amounts)
  const { slug, commission, payout } = x
  if (slug === 'housecall-pro') {
    const { brand, network } = values
    if (!money(brand) || !money(network) || brand === network || commission.currency !== 'USD' ||
        payout?.currency !== 'USD' || x.network !== 'partnerstack' || rows.length !== 2) return
    // The registry quotes both ceilings. Keep the existing customer observation
    // separate from the network's qualified-lead offer, even if the latter rises.
    const detail = 'Housecall Pro advertises up to USD ' + brand +
      ' per customer, depending on industry and enrollment. PartnerStack advertises up to USD ' +
      network + ' per qualified lead. These are separate offers.'
    return {
      notes: 'The registry reports different brand and network ceilings. The estimate uses only the brand ceiling. Confirm eligibility before relying on either amount.',
      ceilingConflict: {
        brand: { currency: 'USD', amount: brand, unit: 'customer', url: x.signup_url },
        network: { currency: 'USD', amount: network, unit: 'qualified lead', url: 'https://market.partnerstack.com/program/housecallpro' },
      },
      rows: rows.map(row => ({ ...row, detail })),
    }
  }
  if (rows.length !== 1) return
  const row = { ...rows[0], detail: commission.conditions }
  if (slug === 'vpsbg') {
    const { edge, middle, upper, first, second, third, last } = values
    if (commission.currency !== 'EUR' || payout?.currency !== 'EUR' ||
        ![edge, middle, upper].every(money) || !(edge < middle && middle < upper) ||
        ![first, second, third, last].every(percent) || !(first < second && second < third && third < last)) return
    // Thresholds are exclusive. Apply the selected rate to the entire month.
    row.monthlyTiers = {
      currency: 'EUR',
      tiers: [
        { over: 0, rate: first }, { over: edge, rate: second },
        { over: middle, rate: third }, { over: upper, rate: last },
      ],
    }
  } else {
    const { rate, cap, basis } = values
    const invoice = slug === 'invoice-data-extraction'
    if ((!invoice && slug !== 'scrapingbee') || (commission.currency ?? payout?.currency) !== 'USD' ||
        payout?.currency !== 'USD' || !percent(rate) || !money(cap) || !money(basis)) return
    // Use cents and basis points. Do not infer the cap from the percentage:
    // both the explicitly published cap and its calculation must agree.
    if (Math.round(basis * 100) * Math.round(rate * 100) !== Math.round(cap * 100) * 10000) return
    row.commissionCap = { currency: 'USD', amount: cap, basis, unit: invoice ? 'purchase' : 'customer-month' }
  }
  return { rows: [row] }
}

// Each name binds a number in the headline, terms and output rows. A dash
// leaves a number fixed (e.g. "90 days"). A digest binds the complete text
// around these slots, including countries, currency, conditions and row order.
// A new tier or a changed qualifier therefore requires a fresh review.
const plans = {
  ...formulas,
  'agencyanalytics': ['partner elite', '- partner - elite', 'partner elite', 'elite', '- partner - elite'],
  'bolt-for-business': ['reward', 'reward', 'reward'],
  capcut: ['max', '', 'max max max max', 'max'],
  contabo: ['core coreMaxDedicated', 'core coreMax performance performanceMax vds vdsMax storage storageMax dedicated coreMaxDedicated',
    'core coreMax performance performanceMax vds vdsMax storage storageMax dedicated coreMaxDedicated', 'coreMaxDedicated'],
  daydrill: ['first', 'first', 'first', 'first', 'first'],
  easyname: ['- domain', 'host - domain hostRenewal - domainRenewal', 'host hostRenewal domain domainRenewal', 'domain'],
  'employment-hero': ['aud gbp', 'aud gbp', 'aud gbp'],
  fiverr: ['first repeat', 'first repeat - logo logoRepeat', 'first repeat logo logoRepeat', 'first'],
  'google-workspace': ['plus', 'starter standard plus', 'starter standard plus', 'plus'],
  hostinger: ['horizons', 'hosting horizons', 'hosting horizons', 'horizons'],
  infomaniak: ['start max', 'start - - - - - max', 'start max', 'max', 'start - - max'],
  kinsta: ['low high recurring', 'low high recurring', 'low high recurring', 'recurring'],
  krystal: ['low high', '- low - - middle - - high', 'low middle high', 'high'],
  'lorikeet-security': ['referral', 'referral', 'referral', null, 'referral'],
  moedux: ['subscription', '', 'subscription', 'subscription'],
  sakari: ['sales', 'sales', 'sales sales', 'sales'],
  taptalk: ['first', 'first', 'first', 'first'],
  'ueni-com': ['us', 'us usMax gb', 'us usMax gb', 'us', 'usMax'],
  webstarts: ['purchase', 'purchase', 'purchase', 'purchase', 'purchase'],
  wise: ['gb', '', 'gb', 'gb'],
  'wp-engine': ['lite minimum', 'lite minimum', 'lite minimum', 'minimum', 'minimum'],
}

// These relations follow from the published tier rules, including the
// intermediate levels that are intentionally fixed by the template.
function validTiers(slug, prices) {
  const [first, second, third, fourth] = prices
  switch (slug) {
    case 'agencyanalytics': return first < 20 && second > 20
    case 'infomaniak': return first < 30 && second > 35
    case 'contabo': return Math.min(...prices) === first && Math.max(...prices) === prices.at(-1)
    case 'easyname': return first <= 60 && first > second && third > fourth
    case 'krystal':
    case 'google-workspace': return first < second && second < third
    case 'hostinger':
    case 'wp-engine': return first < second
    case 'lorikeet-security': return first < 20
    default: return true
  }
}

// Only the caller can approve a result by comparing its signature with the
// reviewed template. Keep this part independent so tests can exercise drift.
export function extractPlan(x, previous) {
  const plan = plans[x.slug]
  if (!Object.hasOwn(plans, x.slug) || !previous || previous.period > 'Checked ' + x.last_verified_at) return
  const [headline, terms, output, structured, details = ''] = plan
  const c = x.commission
  if (!text(c?.rate, 150) || !text(c.conditions, 1800) || /[{}]/.test(c.rate + c.conditions)) return
  const amounts = new Map()
  let conflict = false
  function mask(source, slots) {
    const names = slots.split(' ')
    let index = 0
    return source.replace(/\d+(?:,\d{3})*(?:\.\d+)?/g, (token) => {
      const name = names[index++]
      if (!name || name === '-') return token
      const amount = Number(token.replaceAll(',', ''))
      if (!(amount > 0 && amount <= 1e8) || (amounts.has(name) && amounts.get(name) !== amount))
        conflict = true
      amounts.set(name, amount)
      return '{' + name + '}'
    })
  }
  const rate = mask(c.rate, headline)
  const conditions = mask(c.conditions, terms)
  if (conflict || (structured && c.value !== amounts.get(structured))) return
  const prices = output.split(' ').map(name => amounts.get(name))
  if (prices.some(n => !n) || !validTiers(x.slug, prices)) return
  const { table: prior, verification, reviewRequired, checked, feed, period, category, rows, ...group } = previous
  const { description, short_description, agents, last_verified_at, updated_at, ...record } = x
  record.commission = { ...c, rate, conditions, value: structured || c.value }
  const formula = Object.hasOwn(formulas, x.slug)
  if (x.slug === 'housecall-pro') {
    delete group.notes
    delete group.ceilingConflict
  }
  const fields = details.split(' ')
  let index = 0
  const next = []
  const identity = []
  for (const row of rows) {
    const value = prices.shift()
    const high = row.high === undefined ? undefined : prices.shift()
    if (!value || (row.high !== undefined && !(high > value)) ||
        (row.metric === 'Commission' && (high ?? value) > 100)) return
    if (formula) {
      // Formula outputs are always regenerated from the source, never copied
      // from a prior calculation or used to approve the source template.
      const { detail, commissionCap, monthlyTiers, ...scope } = row
      identity.push({ ...scope, value: null, ...(high && { high: null }) })
      next.push({ ...scope, value, ...(high && { high }) })
      continue
    }
    const detail = row.detail.replace(/\d+(?:,\d{3})*(?:\.\d+)?/g, (token) => {
      const name = fields[index++]
      return name && name !== '-' ? String(amounts.get(name)) : token
    })
    next.push({ ...row, value, ...(high && { high }), detail })
    identity.push({ ...row, value: null, ...(high && { high: null }), detail: mask(detail, details) })
  }
  if (prices.length || conflict) return
  const signature = createHash('sha256').update(JSON.stringify([record, group, identity])).digest('hex')
  const result = formula ? calculateTerms(x, amounts, next) : { rows: next }
  if (result) return { signature, ...result }
}

function groupFor(x, raw, slug, previous, table, day, network) {
  const legacy = Object.hasOwn(baseline, slug)
  if (!eligible(x, slug, day, legacy)) return
  if (previous && x.last_verified_at >= '2026-12-29' &&
      ['housecall-pro', 'bunny-net', 'generatepress'].includes(slug))
    return revisedTerms(x, previous, table, network)
  const c = x.commission
  const rate = parseCommission(c)
  const old = previous?.rows[0]
  if (Object.hasOwn(formulas, slug) && !previous) return
  const single = !previous || (previous.rows.length === 1 && old.market === 'Unspecified' &&
    old.metric === rate?.metric && (old.currency ?? previous.currency) === rate?.currency)
  if (Object.hasOwn(plans, slug) && previous) {
    const { verification, reviewRequired, ...prior } = previous
    const result = extractPlan(x, prior)
    if (result && result.signature === baseline.templates?.[slug]) {
      const { signature, ...updates } = result
      return { ...prior, period: 'Checked ' + x.last_verified_at, table, ...updates }
    }
    if (Object.hasOwn(formulas, slug)) return
    if (!reviewed(raw, previous, slug)) return
  }
  if (reviewed(raw, previous, slug)) {
    assert.equal(previous.period, 'Checked ' + x.last_verified_at)
    assert.equal(previous.url, x.signup_url)
    const { reviewRequired, verification, ...group } = previous
    if (!single || !rate || protectedScopes.has(slug)) return { ...group, table, verification: 'evidence' }
    assert.equal(old.value, rate.value, slug)
    assert.equal(old.high, rate.high, slug)
    return { ...group, table }
  }
  if (!single || !rate || protectedScopes.has(slug) || !text(c.conditions, 1800) ||
      contradictory(rate, c.conditions) ||
      !['one-time','recurring','tiered'].includes(c.type) ||
      /discontinued|inconsistent|unverified|paused|not confirmed|closed to|not accepting|inactive|conflicting|cannot confirm|no longer available/i.test(c.conditions)) return
  if (previous && (previous.channel !== x.name || previous.url !== x.signup_url ||
      previous.period > 'Checked ' + x.last_verified_at ||
      (legacy && previous.verification === 'evidence'))) return
  const { stat, currency, ...price } = rate
  const p = x.payout
  const group = {
    id: 'openaffiliate-' + slug,
    channel: x.name,
    ...(previous?.platform && { platform: previous.platform }),
    format: previous?.format ?? (x.kind === 'referral' ? 'Customer referral' : 'Affiliate sales'),
    period: 'Checked ' + x.last_verified_at,
    publisher: 'OpenAffiliate by Affitor',
    url: x.signup_url,
    table,
    stat,
    notes: 'OpenAffiliate recorded these terms on the date shown. Confirm eligibility, tiers and exclusions with the operator before estimating earnings.',
    credit: 'Adapted from the OpenAffiliate registry maintained by Affitor.',
    license: 'MIT (as declared in the source repository README)',
    ...(currency && { currency }),
    rows: [{
      market: 'Unspecified',
      industry: old?.industry ?? x.category,
      ...price,
      detail: clean(c.conditions),
    }],
  }
  if (Number.isInteger(x.cookie_days) && x.cookie_days > 0 && x.cookie_days <= 3650)
    group.trackingWindow = x.cookie_days + (x.cookie_days === 1 ? ' day' : ' days')
  if (Number.isFinite(p?.minimum) && p.minimum > 0 && currencies.has(p.currency))
    group.payoutMinimum = p.currency + ' ' + p.minimum
  if (text(p?.conditions)) group.payoutSchedule = clean(p.conditions)
  else if (text(p?.frequency, 50)) group.payoutSchedule = clean(p.frequency)
  return group
}

export function parseOpenAffiliate(zip, sha, day, previous = [], other = adTools, network) {
  assert.match(sha, /^[a-f0-9]{40}$/)
  assert.ok(date(day))
  assert.ok(zip instanceof Uint8Array && zip.length <= 48 * 1024 * 1024)
  const root = 'open-affiliate-' + sha + '/'
  const dir = root + 'programs/'
  const decoder = new TextDecoder('utf8', { fatal: true })
  let size = 0
  const files = new Set()
  const entries = unzipSync(zip, { filter(file) {
    const path = file.name
    if (path !== root + 'README.md' && !(path.startsWith(dir) &&
      path.endsWith('.yaml') && slugPattern.test(path.slice(dir.length, -5)))) return false
    size += file.originalSize
    assert.ok(!files.has(path) && file.originalSize <= 128 * 1024 && size <= 20 * 1024 * 1024, 'Invalid registry archive')
    files.add(path)
    return true
  } })
  assert.match(decoder.decode(entries[root + 'README.md']), /\bMIT\b/, 'Check OpenAffiliate license')
  const old = new Map(previous.map(g => [g.id.slice('openaffiliate-'.length), g]))
  const blocked = new Set([...other, ...previous].map(g => normalize(g.channel)))
  const groups = []
  const visited = new Set()
  for (const path of Object.keys(entries).sort()) {
    if (!path.startsWith(dir)) continue
    const slug = path.slice(dir.length, -5)
    const raw = entries[path]
    const x = parse(decoder.decode(raw), { maxAliasCount: 0, logLevel: 'error' })
    const previousGroup = old.get(slug)
    if (slug === 'mindstamp' && confirmedClosure(x, day)) {
      visited.add(slug)
      continue
    }
    if (!previousGroup && (!text(x?.name, 100) || !normalize(x.name) || blocked.has(normalize(x.name)))) continue
    const table = 'https://github.com/' + repo + '/blob/' + sha + '/programs/' + slug + '.yaml'
    const group = groupFor(x, raw, slug, previousGroup, table, day, network)
    if (group) {
      blocked.add(normalize(group.channel))
      visited.add(slug)
      groups.push(group)
    }
  }
  const pending = [...old].filter(([slug]) => !visited.has(slug))
  assert.ok(pending.length <= Math.max(3, old.size * 0.1), 'Too many changed or missing OpenAffiliate programs')
  for (const [slug, group] of pending) {
    console.warn('Review OpenAffiliate terms for ' + slug)
    const reviewRequired = Object.hasOwn(formulas, slug)
      ? 'Conflicting or unavailable commission terms. Prior rates and calculation rules retained.'
      : 'Program changed or unavailable. Prior evidence retained.'
    groups.push({ ...group, verification: 'evidence', reviewRequired })
  }
  assert.ok(visited.size, 'No verified OpenAffiliate programs')
  return groups
}

export const openAffiliateFeed = {
  file: 'openaffiliate',
  repo,
  load: async (read, sha, day, previous, other, get) => {
    const network = get && partnerOffer(await get(partnerUrl), day)
    if (get) assert.ok(network, 'Unverified Housecall Pro network ceiling')
    return parseOpenAffiliate(await read.archive(), sha, day, previous, Array.isArray(other) ? other : adTools, network)
  },
}
