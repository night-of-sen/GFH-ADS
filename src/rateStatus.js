export const feedNames = {
  'affiliate-feed': 'AdToolBench commissions',
  adapty: 'Adapty Apple Ads',
  ethicalads: 'EthicalAds base rates',
  spots: 'Awesome Ad Spots',
  lebesgue: 'Lebesgue · Facebook CPM',
  remoby: 'Remoby · auction CPM',
  adflex: 'AdFlex · publisher rate card',
  'appsflyer-gaming': 'AppsFlyer · gaming installs',
  'adapty-meta': 'Adapty · Meta Ads',
  'bench-us': 'US search and Meta reports',
  'bench-ivitskiy': 'Ivitskiy · search compilation',
  'bench-sales': 'Triple Whale · ecommerce reports',
  'bench-amazon': 'Amazon Ads · industry reports',
  mandeta: 'Mandeta · ad formats',
  'carbon-ads': 'Carbon Ads · sponsorship research',
  'kakao-ads': 'Kakao · minimum bids',
  'naver-ads': 'Naver · minimum bids',
  'crypto-ads': 'Crypto ad network comparison',
  cointraffic: 'Cointraffic · placement research',
  'wechat-archive': 'WeChat · 2022 archive',
  'quote-market-mirror': 'Superads · India and Philippines',
  'quote-studio-kit': 'European advertising reports',
  'quote-japan': 'Amazon Associates · Japan',
  'quote-brazil': 'Brazil · affiliate references',
  'amazon-brazil': 'Amazon Brazil · official rate card',
  'yandex-direct': 'Yandex Direct · minimum CPM',
  ezmob: 'EZmob · minimum bids',
  openaffiliate: 'OpenAffiliate by Affitor',
}

export function verificationLabel(row) {
  if (row.reviewRequired) return 'Prior evidence retained · review required'
  if (row.verification === 'evidence') return 'Source file checked · manual interpretation of terms'
  if (row.verification === 'publisher') return 'Extracted from the publisher’s table'
  return 'Extracted from a versioned source file'
}

export function daysSince(day, today) {
  if (!day || !today) return null
  const days = (Date.parse(today) - Date.parse(day)) / 86400000
  return Number.isInteger(days) && days >= 0 ? days : null
}

export function reviewNotes(row, today) {
  const notes = []
  if (row.reviewRequired) notes.push(row.reviewRequired)
  if (row.lastFailure) notes.push('The check on ' + row.lastFailure + ' failed. Showing the last successful snapshot.')
  const age = daysSince(row.checked, today)
  if (age > 14)
    notes.push(
      'This feed was last checked ' + age + ' days ago. Verify the source before budgeting.',
    )
  if (row.category === 'Affiliates') {
    const date = /^Checked (\d{4}-\d{2}-\d{2})$/.exec(row.period)?.[1]
    const termsAge = daysSince(date, today)
    if (termsAge > 90)
      notes.push(
        'The program terms were checked ' +
          termsAge +
          ' days ago. Confirm the commission with the provider.',
      )
  }
  return notes
}

export function sourcePath(key) {
  return '/tools/trends/?' + new URLSearchParams({ view: 'updates', rate: key })
}
