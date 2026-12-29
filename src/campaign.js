import { country, isAffiliate } from './catalog.js'
import { currencies, decimals } from './metrics.js'
import { validateUrl } from './links.js'

export function createPlan(item, form) {
  const url = validateUrl(form.destination)
  const currency = form.currency || 'USD'
  if (!currencies.includes(currency)) throw new Error('Invalid currency.')
  const digits = decimals(currency)
  const affiliate = isAffiliate(item)
  const medium =
    {
      Search: 'paid_search',
      Social: 'paid_social',
      'Retail media': 'paid_shopping',
      Display: 'display',
      'Video & audio': 'paid_video',
      'Mobile apps': 'paid_app',
    }[item.category] || 'paid_media'
  if (!affiliate) {
    for (const key of [...url.searchParams.keys()]) {
      if (/^utm_(source|medium|campaign)$/i.test(key)) url.searchParams.delete(key)
    }
    url.searchParams.set('utm_source', item.id)
    url.searchParams.set('utm_medium', medium)
    url.searchParams.set('utm_campaign', form.name.trim())
  }
  return {
    Channel: item.name,
    Campaign: form.name.trim(),
    Market: country(form.country),
    Objective: form.goal,
    ...(affiliate
      ? {}
      : {
          ['Daily budget (' + currency + ')']: Number(form.budget).toFixed(digits),
          Days: Number(form.days),
          ['Planned spend (' + currency + ')']: (Number(form.budget) * Number(form.days)).toFixed(
            digits,
          ),
        }),
    'Landing page': affiliate ? form.destination.trim() : url.href,
    'Creative notes': form.notes.trim(),
  }
}

export function exportCSV(plan) {
  function escape(value) {
    const safe = /^\s*[=+@＝＋－＠-]/.test(value) ? "'" + value : value
    return '"' + String(safe).replaceAll('"', '""') + '"'
  }
  return [Object.keys(plan), Object.values(plan)]
    .map((row) => row.map(escape).join(','))
    .join('\r\n')
}
