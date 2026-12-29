export const feedNames = {
  'affiliate-feed': 'AdToolBench commissions',
  adapty: 'Adapty Apple Ads',
  ethicalads: 'EthicalAds base rates',
  spots: 'Awesome Ad Spots',
}

export function daysSince(day, today) {
  if (!day || !today) return null
  const days = (Date.parse(today) - Date.parse(day)) / 86400000
  return Number.isInteger(days) && days >= 0 ? days : null
}

export function reviewNotes(row, today) {
  const notes = []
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
