import { isAffiliate, isPublisher } from './catalog.js'
import { currencies, decimals, plannedSpend } from './metrics.js'

// A category is a starting point. Narrow exceptions and additions cover channels
// whose use case differs from the rest of the category, e.g. app re-engagement.
export const objectives = {
  Sales: {
    categories: ['Retail media', 'Search', 'Social', 'Local services'],
    include: ['criteo', 'adroll', 'rtb-house', 'oceanengine', 'kuaishou'],
    exclude: ['discord', 'telegram'],
    measure: 'Compare the cost of a completed order after cancellations and returns.',
  },
  'Lead generation': {
    categories: ['Search', 'Social', 'Local services', 'Native'],
    include: ['zhihu', 'oceanengine', 'kuaishou', 'tldr', 'paved', 'morning-brew'],
    exclude: [
      'heureka',
      'discord',
      'telegram',
      'uber',
      'doordash',
      'grabads',
      'gojek',
      'ifood',
      'rappi',
      'talabat',
    ],
    measure: 'Test lead delivery to your CRM and compare the cost per qualified enquiry.',
  },
  'Website traffic': {
    categories: ['Search', 'Native', 'Display', 'Social', 'Content & media', 'Programmatic'],
    exclude: ['discord', 'telegram'],
    measure:
      'Compare engaged visits using the same landing page and a separate tracking link per channel.',
  },
  'App installs': {
    categories: ['Mobile apps'],
    include: ['google', 'meta', 'tiktok', 'snapchat', 'reddit', 'x', 'tencent', 'oceanengine'],
    exclude: ['remerge'],
    measure: 'Check app store availability and compare retained users after the first install.',
  },
  Awareness: {
    categories: [
      'Video & audio',
      'Content & media',
      'Out of home',
      'Social',
      'Programmatic',
      'Display',
      'Native',
    ],
    include: ['google', 'uber', 'grabads', 'amazon'],
    measure: 'Request reach and frequency estimates for the same audience and dates.',
  },
  Engagement: {
    categories: ['Social'],
    include: ['youtube', 'oceanengine', 'kuaishou', 'bilibili', 'remerge', 'zhihu'],
    measure: 'Choose one meaningful interaction, such as a video completion or a return visit.',
  },
  'Affiliate sales': {
    commissions: ['CPS', 'Recurring commission'],
    measure: 'Compare approved commissions after returns and check the attribution window.',
  },
  'Qualified referrals': {
    commissions: ['CPL', 'CPA', 'Bounty'],
    measure: 'Check which referrals qualify, the validation period and the reasons for rejection.',
  },
  'Content partnership': {
    commissions: [],
    measure: 'Check permitted content formats, disclosure rules and rights to reuse creative.',
  },
}

export function matchingChannels(items, market, goal) {
  const rule = objectives[goal]
  return items.filter((item) => {
    if (isPublisher(item) || !item.codes.includes(market)) return false
    if (rule.commissions) {
      return (
        isAffiliate(item) &&
        (!rule.commissions.length || rule.commissions.some((price) => item.prices.includes(price)))
      )
    }
    if (rule.exclude?.includes(item.id)) return false
    return rule.categories.includes(item.category) || rule.include?.includes(item.id)
  })
}

export function shortlist(items, goal) {
  // Give single-market profiles the first slot in their own category, then
  // include distinct categories before filling remaining spaces with repeats.
  const picks = new Map()
  for (const item of items) {
    const current = picks.get(item.category)
    if (!current || (current.codes.length > 1 && item.codes.length === 1)) {
      picks.set(item.category, item)
    }
  }
  const order = new Set([...(objectives[goal].categories || []), ...picks.keys()])
  const choices = [...order].map((category) => picks.get(category)).filter(Boolean)
  for (const item of items) {
    if (choices.length >= 3) break
    if (!choices.includes(item)) choices.push(item)
  }
  return choices.slice(0, 3)
}

// Editorial signals from the profiles. These never extend a channel's geography
// or objectives. A named profile is more specific than a channel type.
const software = [
  'linkedin',
  'product-hunt',
  'tldr',
  'ethicalads',
  'partnerstack',
  'hubspot-affiliates',
  'semrush-affiliates',
  'shopify-affiliates',
  'kinsta-affiliates',
  'wp-engine-affiliates',
  'cloudways-affiliates',
  'hostinger-affiliates',
  'namecheap-affiliates',
]
const shopping = [
  'amazon-associates',
  'ebay-partner-network',
  'walmart-affiliates',
  'target-partners',
  'etsy-affiliates',
  'aliexpress-portals',
  'rakuten-advertising',
  'skimlinks',
  'sovrn-commerce',
]
const nearby = ['nextdoor', 'yelp', 'daangn', 'kijiji', 'dubizzle', 'opensooq', 'leboncoin']
const delivery = ['doordash', 'uber', 'meituan', 'ifood', 'rappi', 'talabat', 'grabads', 'gojek']
const games = ['unity-ads', 'mintegral', 'mistplay', 'adjoe', 'discord']

export const products = {
  store: {
    label: 'Online store',
    profiles: ['google', 'microsoft', 'pinterest', 'criteo', 'rtb-house', 'adroll', ...shopping],
    categories: ['Search', 'Social'],
    test: 'Use one product page and check purchase tracking after checkout.',
  },
  marketplace: {
    label: 'Marketplace listings',
    profiles: shopping,
    categories: ['Retail media'],
    test: 'Check seller eligibility and test an in-stock listing with a known margin.',
  },
  software: {
    label: 'B2B software & services',
    profiles: software,
    categories: ['Search'],
    test: 'Use one customer problem in the creative and qualify responses by company fit.',
  },
  local: {
    label: 'Local services',
    profiles: nearby,
    categories: ['Search', 'Out of home'],
    test: 'Limit the test to one service area and verify enquiries by postcode.',
  },
  food: {
    label: 'Food & grocery',
    profiles: [...delivery, 'instacart', 'yelp'],
    categories: ['Search'],
    test: 'Check delivery coverage, hours and inventory before promoting a meal or basket.',
  },
  app: {
    label: 'Mobile app',
    profiles: ['apple', 'liftoff', 'moloco', 'remerge', 'appier'],
    categories: ['Mobile apps'],
    test: 'Verify the store page, device targeting and a first open on a test device.',
  },
  game: {
    label: 'Mobile game',
    profiles: games,
    categories: ['Mobile apps'],
    test: 'Test a gameplay clip and compare first-session completion across sources.',
  },
  travel: {
    label: 'Travel & experiences',
    profiles: [
      'booking-com-affiliates',
      'trip-com-affiliates',
      'viator-affiliates',
      'getyourguide-affiliates',
      'partnerize',
      'pinterest',
    ],
    categories: ['Search'],
    test: 'Start with one destination and separate confirmed bookings from cancellations.',
  },
  learning: {
    label: 'Courses & education',
    profiles: [
      'coursera-affiliates',
      'udemy-affiliates',
      'hotmart',
      'digistore24',
      'a8net',
      'quora',
      'youtube',
      'zhihu',
    ],
    categories: ['Search'],
    test: 'Offer a sample lesson and check which visits lead to enrolment.',
  },
}

export const audiences = {
  intent: {
    label: 'Active shoppers',
    categories: ['Search', 'Retail media'],
    profiles: [...shopping, 'criteo', 'heureka'],
  },
  business: {
    label: 'Business decision makers',
    profiles: [...software, 'morning-brew', 'dianomi', 'paved', 'fiverr-affiliates'],
  },
  nearby: {
    label: 'Nearby customers',
    profiles: [...nearby, ...delivery, 'simplifi'],
    categories: ['Local services', 'Out of home'],
  },
  discovery: {
    label: 'People discovering brands',
    profiles: ['tiktok', 'pinterest', 'xiaohongshu', 'youtube', 'bilibili', 'etsy-affiliates'],
    categories: ['Social', 'Video & audio'],
  },
  readers: {
    label: 'Readers & researchers',
    profiles: ['quora', 'reddit', 'zhihu', 'skimlinks', 'sovrn-commerce', 'avantlink'],
    categories: ['Content & media', 'Native'],
  },
  players: {
    label: 'Mobile gamers',
    profiles: games,
    categories: ['Mobile apps'],
  },
  returning: {
    label: 'Returning visitors',
    profiles: ['remerge', 'adroll', 'criteo', 'rtb-house', 'smadex', 'appier'],
  },
}

export function fit(item, product, audience) {
  const reasons = []
  let specific = 0
  for (const signal of [products[product], audiences[audience]]) {
    if (!signal) continue
    const direct = signal.profiles.includes(item.id)
    if (direct || signal.categories?.includes(item.category)) {
      reasons.push(signal.label)
      if (direct) specific++
    }
  }
  return { reasons, specific }
}

export function recommend(items, goal, product, audience) {
  if (!product && !audience) return shortlist(items, goal)
  const tiers = new Map()
  for (const item of items) {
    const { reasons, specific } = fit(item, product, audience)
    // Two signals always outrank one, then favor specific profile evidence.
    const tier = reasons.length * 3 + specific
    if (!tiers.has(tier)) tiers.set(tier, [])
    tiers.get(tier).push(item)
  }
  return [...tiers.keys()]
    .sort((a, b) => b - a)
    .flatMap((tier) => shortlist(tiers.get(tier), goal))
    .slice(0, 3)
}

// A listing, sponsorship or quoted package may have no daily buying option.
export function canAllocateDaily(item) {
  return item.prices.some(
    (price) => !['Sponsorship', 'Custom', 'Listing fee', 'Flat fee'].includes(price),
  )
}

// Divide in whole minor units (cents, fils, etc.). Leave any remainder
// unassigned so the sum of constant daily budgets never exceeds the user's cap.
export function testMix({ total, currency, days, target }, count) {
  if (!total?.toString().trim() || !Number.isInteger(count) || count < 1) return null
  if (!currencies.includes(currency) || !Number.isInteger(+days) || +days < 1 || +days > 365)
    return { error: 'Choose a currency and enter 1–365 whole days.' }
  const digits = decimals(currency)
  const scale = 10 ** digits
  const units = (v) => Math.round(+v * scale)
  const valid = (v) => Number.isSafeInteger(units(v)) && +v > 0 && units(v) / scale === +v
  const split = !!target?.toString().trim()
  if (!valid(total) || (split && !valid(target)))
    return {
      error: 'Enter positive ' + currency + ' amounts with at most ' + digits + ' decimal places.',
    }
  const available = units(total)
  const dailyTarget = split ? Math.ceil(units(target) / +days) : 1
  const slots = Math.min(3, split ? count : 1, Math.floor(available / +days / dailyTarget))
  if (!slots)
    return {
      error:
        'The total cannot cover one test after daily rounding. Shorten the test, lower your minimum or increase the total.',
    }
  const daily = Math.floor(available / +days / slots)
  const budget = (daily / scale).toFixed(digits)
  const amount = plannedSpend({ currency, budget, days })
  if (!amount)
    return { error: 'Reduce the budget or extend the test to stay within the daily planner limit.' }
  return {
    slots,
    amount,
    budget,
    currency,
    days: String(days),
    reserve: (available - daily * +days * slots) / scale,
  }
}
