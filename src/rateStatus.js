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
  adsux: 'ADSUX · winning bids',
  'apptweak-apple': 'AppTweak · Apple Ads',
  'agency-google': 'AgencyAnalytics · Google Ads',
  'gupta-social': 'Gupta Media · social advertising',
  ppcmate: 'PPCmate · pop and push campaigns',
  kiin: 'Kiin · LinkedIn Ads',
  'kiin-cpl': 'Kiin · LinkedIn lead costs',
  'snap-2025': 'Snap · advocacy archive 2025',
  'snap-2026': 'Snap · advocacy archive 2026',
  'dao-push': 'DAO.AD · Push',
  'dao-pops': 'DAO.AD · Popunder',
  'dao-inpage': 'DAO.AD · In Page',
  'dao-video': 'DAO.AD · Video',
  'google-adkit': 'AdKit · Google Search',
  'google-scaley': 'Scaley AI · Google product ads',
  'google-br': 'Marktech · Brazilian accounts',
  'google-pl': '1stplace.pl · Poland',
  'google-pl2': 'PremiumAds · Poland',
  'google-pl3': 'Piotr Ożóg · Poland',
  'google-sk': 'Prezart · Slovakia',
  'google-sk2': 'Peter Kocúr · Slovakia',
  'google-es': 'SEM Manager · Spain',
  'google-hu': 'Csabai · Hungarian accounts',
  'google-cl': 'Muller y Pérez · Chile',
  'google-fr': 'Talyco · French accounts',
  'adkit-meta': 'AdKit · Meta by country',
  'adkit-monthly': 'AdKit · monthly reports',
  'adkit-markets': 'AdKit · monthly country reports',
  'adkit-mtd': 'AdKit · month to date by country',
  'meta-survey': 'PNAS · Facebook recruitment campaigns',
  'kiin-country': 'Kiin · LinkedIn by country',
  'zenabm-country': 'ZenABM · LinkedIn by country',
  'tiktok-palmerston': 'City of Palmerston · Australia',
  'tiktok-brazil-health': 'Ministry of Health · Brazil',
  'tiktok-elrow': 'TikTok · elrow',
  'tiktok-lavera': 'TikTok · lavera',
  'tiktok-nonstop': 'TikTok · Nonstop',
  'tiktok-ninja': 'TikTok · Ninja',
  'tiktok-itforce': 'ITForce · TikTok',
  'tiktok-maskun': 'TikTok · Maskun',
  'linkedin-jp': 'IT Communications · LinkedIn Japan',
  'linkedin-cz': 'Effie · LinkedIn Czechia',
  'chatgpt-synter': 'Synter · ChatGPT Ads',
  'chatgpt-zoopa': 'Zoopa · ChatGPT Ads in Spain',
  'tiktok-mega-image': 'TikTok · Mega Image Romania',
  'tiktok-profesia': 'TikTok · Profesia Slovakia',
  'tiktok-bite': 'TikTok · Bite Latvia',
  'tiktok-wear-balaj': 'Adil Mumtaz · TikTok Pakistan',
  'giet-ghana': 'GIET · Ghanaian accounts',
  'tiktok-metricool': 'Metricool · TikTok Ads',
  'tiktok-methods-bites': 'Methods Bites · TikTok recruitment',
}

export function verificationLabel(row) {
  if (row.reviewRequired) return 'Prior evidence retained · review required'
  if (row.verification === 'evidence' && row.sourceSha256)
    return 'Manually read from the published report · file digest verified on refresh'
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
  if (row.archived) notes.push('Archived observation. Check the original reporting period before using this price.')
  if (row.withdrawnAt) notes.push('This market was absent from the ' + row.withdrawnAt.slice(0,10) +
    ' inventory update. The previous price is shown for reference only.')
  if (row.provisional) notes.push('Partial reporting period. Figures can change before the period closes. Reference only.')
  if (row.early) notes.push('Small advertiser sample. Use this result as a reference only.')
  if (row.ceilingConflict)
    notes.push('The brand and network use different payout events. Confirm which agreement applies before forecasting earnings.')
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
