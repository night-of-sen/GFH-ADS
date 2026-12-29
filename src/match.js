import { isAffiliate, isPublisher } from './catalog.js'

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
